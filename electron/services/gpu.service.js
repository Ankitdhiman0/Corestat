const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { promisify } = require("util");
const si = require("systeminformation");

const execFileAsync = promisify(execFile);

const IS_LINUX = process.platform === "linux";
const IS_WINDOWS = process.platform === "win32";

let drmRoot = "/sys/class/drm";

// --------------------------------------------------
// Helpers
// --------------------------------------------------

const num = (value) => {
  if (value == null || value === "") return null;

  const n = Number(value);

  return Number.isFinite(n) ? n : null;
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const round1 = (value) => (value == null ? null : Number(value.toFixed(1)));

const readText = (file) => {
  try {
    return fs.readFileSync(file, "utf8").trim();
  } catch {
    return null;
  }
};

// First readable numeric file wins
const readFirstNumber = (base, files) => {
  for (const file of files) {
    const value = num(readText(path.join(base, file)));

    if (value != null) return value;
  }

  return null;
};

const isIntegrated = (gpu) =>
  /onboard|integrated/i.test(gpu.bus || "") ||
  (/intel/i.test(gpu.vendor || "") && !/\barc\b/i.test(gpu.model || ""));

// --------------------------------------------------
// Linux: sysfs readers (no root needed)
// --------------------------------------------------

// Maps a PCI address from systeminformation ("00:02.0") to /sys/class/drm/cardN
function findDrmCard(busAddress, root = drmRoot) {
  let names;

  try {
    names = fs.readdirSync(root).filter((name) => /^card\d+$/.test(name));
  } catch {
    return null;
  }

  const cards = [];

  for (const name of names) {
    const dir = path.join(root, name);

    try {
      const pci = path.basename(fs.realpathSync(path.join(dir, "device")));

      cards.push({ dir, pci: pci.toLowerCase() });
    } catch {
      // not a PCI-backed card
    }
  }

  const wanted = String(busAddress || "").toLowerCase();

  const match =
    wanted &&
    cards.find((c) => c.pci === wanted || c.pci.endsWith(`:${wanted}`));

  if (match) return match.dir;

  return cards.length === 1 ? cards[0].dir : null;
}

function readHwmonTemperature(card) {
  const base = path.join(card, "device", "hwmon");

  try {
    for (const entry of fs.readdirSync(base)) {
      const milli = num(readText(path.join(base, entry, "temp1_input")));

      if (milli != null) return milli / 1000;
    }
  } catch {
    // no hwmon for this GPU
  }

  return null;
}

// Intel (i915 / xe) has no "busy %" file that normal users can read.
// What it does expose is RC6 residency: how long the GPU sat in its idle
// state. busy% = 100 - idle%, measured between two reads. This is the same
// idea powertop and turbostat use, so it means "time not idle", which is
// an approximation of load rather than exact engine utilisation.
const RC6_FILES = [
  "power/rc6_residency_ms",
  "gt/gt0/rc6_residency_ms",
  "device/tile0/gt0/gtidle/idle_residency_ms",
];

const rc6Samples = new Map(); // card dir -> { ms, at, value }

function readIntelBusy(card) {
  const rc6Enabled =
    readText(path.join(card, "power/rc6_enable")) ??
    readText(path.join(card, "gt/gt0/rc6_enable"));

  // If RC6 is off the counter is meaningless
  if (rc6Enabled === "0") return null;

  const ms = readFirstNumber(card, RC6_FILES);

  if (ms == null) return null;

  const now = performance.now();
  const prev = rc6Samples.get(card);

  // Too soon for a meaningful window: reuse the last value
  if (prev && now - prev.at < 500) return { value: prev.value };

  let value = prev?.value ?? null;

  // The counter can wrap or reset (suspend/resume), so ignore negative deltas
  if (prev && ms >= prev.ms) {
    const idlePercent = ((ms - prev.ms) / (now - prev.at)) * 100;

    value = clamp(100 - idlePercent, 0, 100);
  }

  rc6Samples.set(card, { ms, at: now, value });

  return { value };
}

function readLinuxGpuStats(busAddress) {
  const card = findDrmCard(busAddress);

  if (!card) return {};

  const toMB = (bytes) => (bytes == null ? null : Math.round(bytes / 1048576));

  // AMD exposes real utilisation and VRAM numbers
  const amdBusy = num(readText(path.join(card, "device/gpu_busy_percent")));
  const intel = amdBusy == null ? readIntelBusy(card) : null;

  return {
    usage: amdBusy ?? intel?.value ?? null,
    usageSource: amdBusy != null ? "amdgpu-sysfs" : intel ? "i915-rc6" : null,

    temperature: readHwmonTemperature(card),

    clockCore: readFirstNumber(card, [
      "gt_act_freq_mhz",
      "gt_cur_freq_mhz",
      "gt/gt0/rps_act_freq_mhz",
      "gt/gt0/rps_cur_freq_mhz",
      "device/tile0/gt0/freq0/act_freq",
      "device/tile0/gt0/freq0/cur_freq",
    ]),

    memoryTotal: toMB(
      num(readText(path.join(card, "device/mem_info_vram_total"))),
    ),
    memoryUsed: toMB(
      num(readText(path.join(card, "device/mem_info_vram_used"))),
    ),
  };
}

// --------------------------------------------------
// Windows: GPU engine counters (same source as Task Manager)
// --------------------------------------------------

// Server-side filter on 3D engine rows: the unfiltered query returns hundreds
// of instances and can take several seconds. Counter names look like:
//   pid_4242_luid_0x00000000_0x0000BEEF_phys_0_eng_0_engtype_3D
const WIN_SCRIPT = `Get-CimInstance -Query "SELECT Name, UtilizationPercentage FROM Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine WHERE Name LIKE '%engtype_3D'" | Select-Object Name, UtilizationPercentage | ConvertTo-Json -Compress`;

// -EncodedCommand avoids every quoting problem with execFile on Windows
const WIN_ENCODED = Buffer.from(WIN_SCRIPT, "utf16le").toString("base64");

// rows -> Map(adapter luid -> percent). Per adapter: sum all processes on each
// engine type, then take the busiest engine type.
function aggregateWindowsEngines(rows) {
  const list = Array.isArray(rows) ? rows : rows ? [rows] : [];
  const adapters = new Map();

  for (const row of list) {
    const match = /luid_(0x[0-9a-f]+_0x[0-9a-f]+).*?engtype_(.+)$/i.exec(
      row?.Name ?? "",
    );
    const value = num(row?.UtilizationPercentage);

    if (!match || value == null) continue;

    const [, luid, engineType] = match;
    const engines = adapters.get(luid) ?? new Map();

    engines.set(engineType, (engines.get(engineType) ?? 0) + value);
    adapters.set(luid, engines);
  }

  const result = new Map();

  for (const [luid, engines] of adapters) {
    result.set(luid, clamp(Math.max(...engines.values()), 0, 100));
  }

  return result;
}

const win = { active: false, timer: null, usage: new Map(), at: 0 };

async function sampleWindowsGpu() {
  const started = Date.now();

  try {
    const { stdout } = await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-EncodedCommand", WIN_ENCODED],
      { windowsHide: true, timeout: 20000, maxBuffer: 8 * 1024 * 1024 },
    );

    const text = stdout.trim();

    win.usage = aggregateWindowsEngines(text ? JSON.parse(text) : []);
    win.at = Date.now();
  } catch {
    // keep the previous values
  }

  return Date.now() - started;
}

// WMI can be slow, so it runs in the background and getGPUInfo() just reads
// the latest value. The next run waits at least twice as long as the last
// one took, so a slow machine is never hammered.
function startWindowsSampler() {
  if (!IS_WINDOWS || win.active) return;

  win.active = true;

  const loop = async () => {
    if (!win.active) return;

    const took = await sampleWindowsGpu();

    if (!win.active) return;

    win.timer = setTimeout(loop, Math.max(2000, took * 2));
    win.timer.unref?.();
  };

  loop();
}

function stopGPUSampler() {
  win.active = false;
  clearTimeout(win.timer);
  win.timer = null;
}

const freshWindowsUsage = () =>
  Date.now() - win.at < 30000 ? win.usage : new Map();

// --------------------------------------------------
// Cached data sources
// --------------------------------------------------

// si.graphics() is expensive (it spawns several processes; slow on Windows),
// so static data is cached. If a driver provides live numbers (NVIDIA via
// nvidia-smi) it is refreshed much more often.
let graphicsCache = { at: 0, promise: null, live: false };

function getGraphics() {
  const ttl = graphicsCache.live ? 1500 : 15000;

  if (graphicsCache.promise && Date.now() - graphicsCache.at < ttl) {
    return graphicsCache.promise;
  }

  const promise = si.graphics().then((graphics) => {
    graphicsCache.live = (graphics.controllers || []).some(
      (c) => num(c.utilizationGpu) != null,
    );

    return graphics;
  });

  graphicsCache = { ...graphicsCache, at: Date.now(), promise };

  promise.catch(() => {
    if (graphicsCache.promise === promise) graphicsCache.promise = null;
  });

  return promise;
}

// Integrated GPUs sit on the CPU die, so the CPU package temperature is the
// best available stand-in when the GPU has no sensor of its own.
let cpuTemp = { at: 0, value: null };

async function getCpuTemperature() {
  if (Date.now() - cpuTemp.at < 3000) return cpuTemp.value;

  cpuTemp.at = Date.now();

  try {
    cpuTemp.value = num((await si.cpuTemperature()).main);
  } catch {
    cpuTemp.value = null;
  }

  return cpuTemp.value;
}

// --------------------------------------------------
// Mapping
// --------------------------------------------------

async function buildController(gpu, index, ctx) {
  const name = gpu.model?.trim() || null;
  const integrated = isIntegrated(gpu);
  const sys = IS_LINUX ? readLinuxGpuStats(gpu.busAddress) : {};

  // Usage: driver (nvidia-smi) > Linux sysfs > Windows engine counters
  let usage = num(gpu.utilizationGpu);
  let usageSource = usage != null ? "driver" : null;

  if (usage == null && sys.usageSource) {
    usage = sys.usage;
    usageSource = sys.usageSource;
  }

  // Windows counters are keyed by adapter LUID, which cannot be matched to a
  // controller. So they are only used when there is exactly one candidate.
  if (
    usage == null &&
    IS_WINDOWS &&
    ctx.controllersWithoutUsage === 1 &&
    ctx.windowsUsage.size === 1
  ) {
    usage = [...ctx.windowsUsage.values()][0];
    usageSource = "windows-gpu-engine";
  }

  // Temperature: driver > hwmon > CPU package (integrated GPUs only)
  let temperature = num(gpu.temperatureGpu);
  let temperatureSource = temperature != null ? "driver" : null;

  if (temperature == null && sys.temperature != null) {
    temperature = sys.temperature;
    temperatureSource = "hwmon";
  }

  if (temperature == null && integrated) {
    const cpu = await getCpuTemperature();

    if (cpu != null) {
      temperature = cpu;
      temperatureSource = "cpu-package";
    }
  }

  const memoryTotal = num(gpu.memoryTotal) ?? sys.memoryTotal ?? null; // MB
  const memoryUsed = num(gpu.memoryUsed) ?? sys.memoryUsed ?? null; // MB

  const usageRounded = round1(usage);
  const temperatureRounded = round1(temperature);

  return {
    id: index,

    // Names the Overview UI reads
    name,
    usage: usageRounded,
    temperature: temperatureRounded,

    vendor: gpu.vendor?.trim() || null,
    model: name,
    bus: gpu.bus ?? null,
    busAddress: gpu.busAddress ?? null,
    integrated,

    vram: num(gpu.vram), // MB, null when shared with system RAM
    vramDynamic: gpu.vramDynamic ?? null,

    driverVersion: gpu.driverVersion ?? null,
    driverDate: gpu.driverDate ?? null,

    // Where the numbers came from, so the UI can label estimates
    usageSource,
    temperatureSource,

    // Legacy aliases
    utilizationGpu: usageRounded,
    temperatureGpu: temperatureRounded,

    fanSpeed: num(gpu.fanSpeed),

    memoryTotal,
    memoryUsed,
    memoryFree:
      num(gpu.memoryFree) ??
      (memoryTotal != null && memoryUsed != null
        ? memoryTotal - memoryUsed
        : null),

    clockCore: sys.clockCore ?? num(gpu.clockCore),
    clockMemory: num(gpu.clockMemory),

    powerLimit: num(gpu.powerLimit),
    uuid: gpu.uuid ?? null,
  };
}

function mapDisplay(display, index) {
  const width = num(display.currentResX) ?? num(display.resolutionX);
  const height = num(display.currentResY) ?? num(display.resolutionY);

  const sizeX = num(display.sizeX); // mm
  const sizeY = num(display.sizeY); // mm

  const connection = display.connection?.trim() || null;

  // Laptop panels often report no model, so fall back to something readable
  const model =
    display.model?.trim() ||
    (display.builtin ? "Built-in Display" : null) ||
    display.deviceName?.trim() ||
    (connection ? `Display (${connection})` : null) ||
    "Display";

  return {
    id: index,

    vendor: display.vendor?.trim() || null,
    model,

    resolution: width && height ? `${width}x${height}` : null,
    resolutionX: num(display.resolutionX),
    resolutionY: num(display.resolutionY),
    currentResX: width,
    currentResY: height,

    pixelDepth: num(display.pixelDepth),
    refreshRate: num(display.currentRefreshRate) ?? num(display.refreshRate),

    sizeInches: sizeX && sizeY ? round1(Math.hypot(sizeX, sizeY) / 25.4) : null,

    connection,
    main: display.main ?? null,
    builtin: display.builtin ?? null,
  };
}

// --------------------------------------------------
// Public API
// --------------------------------------------------

async function getGPUInfo() {
  try {
    startWindowsSampler();

    const graphics = await getGraphics();
    const rawControllers = graphics.controllers || [];

    const ctx = {
      windowsUsage: freshWindowsUsage(),
      controllersWithoutUsage: rawControllers.filter(
        (c) => num(c.utilizationGpu) == null,
      ).length,
    };

    const controllers = await Promise.all(
      rawControllers.map((gpu, index) => buildController(gpu, index, ctx)),
    );

    const displays = (graphics.displays || []).map(mapDisplay);

    return {
      available: controllers.length > 0,

      count: controllers.length,

      controllers,
      displays,

      primaryDisplay: displays.find((d) => d.main) ?? displays[0] ?? null,
    };
  } catch (error) {
    console.error("[Corestat GPU Service]", error);

    return {
      available: false,
      error: error.message,
      count: 0,
      controllers: [],
      displays: [],
      primaryDisplay: null,
    };
  }
}

module.exports = {
  getGPUInfo,
  stopGPUSampler,
  _internal: {
    buildController,
    mapDisplay,
    findDrmCard,
    aggregateWindowsEngines,
    setDrmRoot: (root) => {
      drmRoot = root;
    },
  },
};
