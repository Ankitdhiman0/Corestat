const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile, spawn } = require("child_process");
const { promisify } = require("util");
const si = require("systeminformation");

const execFileAsync = promisify(execFile);

const IS_LINUX = process.platform === "linux";
const IS_WINDOWS = process.platform === "win32";

let drmRoot = "/sys/class/drm";

// Helpers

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

// Linux: sysfs readers (no root needed)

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

// Windows: persistent GPU sampler (GPU Engine + Adapter Memory + VideoController + Thermal + LHM)

const WIN_PS_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq 'EXIT') { break }
  $includeStatic = ($line -eq '1')

  $engines = @()
  $memory = @()
  $vc = @()
  $tz = @()
  $acpi = @()
  $hwm = @()

  try {
    $engines = @(Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine | Select-Object Name, UtilizationPercentage)
  } catch {}

  if ($engines.Count -eq 0) {
    try {
      $samples = (Get-Counter '\\GPU Engine(*)\\Utilization Percentage' -ErrorAction SilentlyContinue).CounterSamples
      if ($samples) {
        $engines = @($samples | ForEach-Object {
          [PSCustomObject]@{ Name = $_.InstanceName; UtilizationPercentage = $_.CookedValue }
        })
      }
    } catch {}
  }

  try {
    $memory = @(Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory | Select-Object Name, DedicatedUsage, SharedUsage)
  } catch {}

  if ($memory.Count -eq 0) {
    try {
      $ded = (Get-Counter '\\GPU Adapter Memory(*)\\Dedicated Usage' -ErrorAction SilentlyContinue).CounterSamples
      $shr = (Get-Counter '\\GPU Adapter Memory(*)\\Shared Usage' -ErrorAction SilentlyContinue).CounterSamples
      $shrMap = @{}
      if ($shr) {
        foreach ($s in $shr) { $shrMap[$s.InstanceName] = $s.CookedValue }
      }
      if ($ded) {
        $memory = @($ded | ForEach-Object {
          [PSCustomObject]@{
            Name = $_.InstanceName
            DedicatedUsage = $_.CookedValue
            SharedUsage = $shrMap[$_.InstanceName]
          }
        })
      }
    } catch {}
  }

  try {
    $tz = @(Get-CimInstance -ClassName Win32_PerfFormattedData_Counters_ThermalZoneInformation | Select-Object Name, Temperature, HighPrecisionTemperature)
  } catch {}

  if ($tz.Count -eq 0) {
    try {
      $acpi = @(Get-CimInstance -Namespace root\\wmi -ClassName MSAcpi_ThermalZoneTemperature | Select-Object InstanceName, CurrentTemperature)
    } catch {}
  }

  try {
    $hwm = @(Get-CimInstance -Namespace root\\LibreHardwareMonitor -ClassName Sensor | Where-Object { $_.SensorType -in @('Temperature', 'Clock', 'Fan', 'Control', 'Load', 'Power') } | Select-Object Name, SensorType, Value, Parent, Identifier)
  } catch {}

  if ($hwm.Count -eq 0) {
    try {
      $hwm = @(Get-CimInstance -Namespace root\\OpenHardwareMonitor -ClassName Sensor | Where-Object { $_.SensorType -in @('Temperature', 'Clock', 'Fan', 'Control', 'Load', 'Power') } | Select-Object Name, SensorType, Value, Parent, Identifier)
    } catch {}
  }

  if ($includeStatic) {
    try {
      $vc = @(Get-CimInstance -ClassName Win32_VideoController | ForEach-Object {
        [PSCustomObject]@{
          Name = $_.Name
          DriverVersion = $_.DriverVersion
          DriverDate = if ($_.DriverDate) { $_.DriverDate.ToString('yyyy-MM-dd') } else { $null }
          AdapterRAM = $_.AdapterRAM
          PNPDeviceID = $_.PNPDeviceID
        }
      })
    } catch {}
  }

  $out = @{
    engines = @($engines)
    memory = @($memory)
    vc = @($vc)
    tz = @($tz)
    acpi = @($acpi)
    hwm = @($hwm)
  } | ConvertTo-Json -Compress -Depth 4

  [Console]::Out.WriteLine($out)
  [Console]::Out.Flush()
}
`;

const WIN_ENCODED = Buffer.from(WIN_PS_SCRIPT, "utf16le").toString("base64");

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

function aggregateWindowsAdapters(engineRows, memoryRows) {
  const usageByLuid = aggregateWindowsEngines(engineRows);
  const memList = Array.isArray(memoryRows)
    ? memoryRows
    : memoryRows
      ? [memoryRows]
      : [];
  const engList = Array.isArray(engineRows)
    ? engineRows
    : engineRows
      ? [engineRows]
      : [];

  const physByLuid = new Map();
  for (const row of [...engList, ...memList]) {
    const match = /luid_(0x[0-9a-f]+_0x[0-9a-f]+).*?phys_(\d+)/i.exec(
      row?.Name ?? "",
    );
    if (match) {
      const luid = match[1];
      const phys = Number(match[2]);
      if (!physByLuid.has(luid) || phys < physByLuid.get(luid)) {
        physByLuid.set(luid, phys);
      }
    }
  }

  const memByLuid = new Map();
  for (const row of memList) {
    const match = /luid_(0x[0-9a-f]+_0x[0-9a-f]+)/i.exec(row?.Name ?? "");
    if (!match) continue;
    const luid = match[1];
    const ded = num(row?.DedicatedUsage);
    const shr = num(row?.SharedUsage);
    memByLuid.set(luid, {
      dedicatedMB: ded != null ? Number((ded / 1048576).toFixed(2)) : null,
      sharedMB: shr != null ? Number((shr / 1048576).toFixed(2)) : null,
    });
  }

  const allLuids = new Set([...usageByLuid.keys(), ...memByLuid.keys()]);
  const adapters = [];

  for (const luid of allLuids) {
    const mem = memByLuid.get(luid) || { dedicatedMB: null, sharedMB: null };
    adapters.push({
      luid,
      phys: physByLuid.get(luid) ?? 999,
      usage: usageByLuid.has(luid) ? usageByLuid.get(luid) : null,
      dedicatedMB: mem.dedicatedMB,
      sharedMB: mem.sharedMB,
    });
  }

  // Prefer hardware adapters with actual memory or utilization over Microsoft Basic Render Driver.
  adapters.sort((a, b) => {
    const aActive =
      (a.dedicatedMB ?? 0) > 0 || (a.sharedMB ?? 0) > 0 || (a.usage ?? 0) > 0;
    const bActive =
      (b.dedicatedMB ?? 0) > 0 || (b.sharedMB ?? 0) > 0 || (b.usage ?? 0) > 0;
    if (aActive !== bActive) return bActive ? 1 : -1;
    const aMem = (a.dedicatedMB ?? 0) + (a.sharedMB ?? 0);
    const bMem = (b.dedicatedMB ?? 0) + (b.sharedMB ?? 0);
    if (bMem > 0 !== aMem > 0) return bMem > 0 ? 1 : -1;
    return a.phys - b.phys;
  });

  return { usageByLuid, adapters };
}

function parseWindowsNumber(value) {
  if (value == null) return null;
  const str = String(value).trim();
  if (!str || /n\/a|not supported|unknown/i.test(str)) return null;
  const n = Number(str);
  return Number.isFinite(n) ? n : null;
}

function toWindowsCelsius(raw, unitHint = "auto") {
  const val = num(raw);
  if (val == null || val <= 0) return null;
  let c = null;
  if (unitHint === "tenthsK") {
    c = val / 10 - 273.15;
  } else if (unitHint === "celsius") {
    c = val;
  } else if (val > 1000) {
    c = val / 10 - 273.15;
  } else if (val > 150 && val < 500) {
    c = val - 273.15;
  }
  if (c == null || !Number.isFinite(c) || c <= 5 || c > 130) return null;
  return Number(c.toFixed(1));
}

function extractWindowsCpuTemp(tzRows, acpiRows, hwmRows) {
  const hwmList = Array.isArray(hwmRows) ? hwmRows : hwmRows ? [hwmRows] : [];
  const lhmCpuTemp = hwmList.find(
    (s) =>
      s?.SensorType === "Temperature" &&
      /cpu\s*package|core\s*(max|average)|tctl|tdie/i.test(
        String(s.Name || ""),
      ) &&
      toWindowsCelsius(s.Value, "celsius") != null,
  );
  if (lhmCpuTemp) {
    return toWindowsCelsius(lhmCpuTemp.Value, "celsius");
  }

  const tzList = Array.isArray(tzRows) ? tzRows : tzRows ? [tzRows] : [];
  for (const tz of tzList) {
    const c =
      toWindowsCelsius(tz?.HighPrecisionTemperature, "tenthsK") ??
      toWindowsCelsius(tz?.Temperature, "auto");
    if (c != null) return c;
  }

  const acpiList = Array.isArray(acpiRows)
    ? acpiRows
    : acpiRows
      ? [acpiRows]
      : [];
  for (const acpi of acpiList) {
    const c = toWindowsCelsius(acpi?.CurrentTemperature, "tenthsK");
    if (c != null) return c;
  }

  return null;
}

function extractWindowsHwmGpuSensors(gpu, hwmRows) {
  const list = Array.isArray(hwmRows) ? hwmRows : hwmRows ? [hwmRows] : [];
  if (list.length === 0) return {};

  const vendor = String(gpu.vendor || "").toLowerCase();
  const model = String(gpu.model || gpu.name || "").toLowerCase();

  const gpuSensors = list.filter((s) => {
    const parent = String(s?.Parent || "").toLowerCase();
    const id = String(s?.Identifier || "").toLowerCase();
    const name = String(s?.Name || "").toLowerCase();
    const isGpuNode =
      /gpu/.test(parent) || /gpu/.test(id) || /^gpu\b/.test(name);
    if (!isGpuNode) return false;

    if (/nvidia/.test(vendor) || /nvidia/.test(model)) {
      return (
        /nvidia/.test(parent) ||
        /nvidia/.test(id) ||
        !/intel|amd/.test(parent + id)
      );
    }
    if (/amd|ati/.test(vendor) || /radeon|amd/.test(model)) {
      return (
        /amd|ati/.test(parent) ||
        /amd|ati/.test(id) ||
        !/intel|nvidia/.test(parent + id)
      );
    }
    if (/intel/.test(vendor) || /intel/.test(model)) {
      return (
        /intel/.test(parent) ||
        /intel/.test(id) ||
        !/nvidia|amd/.test(parent + id)
      );
    }
    return true;
  });

  if (gpuSensors.length === 0) return {};

  const findSensor = (type, nameRegex) =>
    gpuSensors.find(
      (s) =>
        s?.SensorType === type &&
        nameRegex.test(String(s.Name || "")) &&
        num(s.Value) != null,
    );

  const coreClock =
    findSensor("Clock", /gpu\s*core|gpu\s*shader|graphics/i) ||
    findSensor("Clock", /gpu/i);
  const memClock = findSensor("Clock", /gpu\s*memory|memory/i);
  const tempSensor = findSensor("Temperature", /gpu\s*core|gpu/i);
  const fanControl = findSensor("Control", /gpu\s*fan|fan/i);

  return {
    clockCore: coreClock ? Math.round(num(coreClock.Value)) : null,
    clockMemory: memClock ? Math.round(num(memClock.Value)) : null,
    temperature: tempSensor
      ? toWindowsCelsius(tempSensor.Value, "celsius")
      : null,
    fanSpeed: fanControl ? Math.round(num(fanControl.Value)) : null,
  };
}

const win = {
  active: false,
  timer: null,
  worker: null,
  inFlight: null,
  nvidiaCmd: undefined,
  usage: new Map(),
  adapters: [],
  videoControllers: [],
  nvidiaGpus: [],
  cpuTemp: null,
  hwm: [],
  at: 0,
};

function stopWindowsWorker() {
  if (!win.worker) return;
  const worker = win.worker;
  win.worker = null;
  try {
    if (worker.stdin && !worker.stdin.destroyed) {
      worker.stdin.write("EXIT\n");
      worker.stdin.end();
    }
  } catch {
    // ignore cleanup errors
  }
  try {
    worker.kill();
  } catch {
    // ignore cleanup errors
  }
}

function ensureWindowsWorker() {
  if (win.worker && !win.worker.killed) return win.worker;

  const worker = spawn(
    "powershell.exe",
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-EncodedCommand",
      WIN_ENCODED,
    ],
    { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] },
  );

  worker.unref?.();
  worker._stdoutBuf = "";
  worker._isWarm = false;
  worker._pendingResolve = null;
  worker._pendingReject = null;

  worker.stdout.on("data", (chunk) => {
    worker._stdoutBuf += chunk.toString("utf8");
    let newlineIdx;
    while ((newlineIdx = worker._stdoutBuf.indexOf("\n")) !== -1) {
      const line = worker._stdoutBuf.slice(0, newlineIdx).trim();
      worker._stdoutBuf = worker._stdoutBuf.slice(newlineIdx + 1);
      if (line.startsWith("{") && worker._pendingResolve) {
        worker._isWarm = true;
        const resolve = worker._pendingResolve;
        worker._pendingResolve = null;
        worker._pendingReject = null;
        resolve(line);
      }
    }
  });

  const onExit = () => {
    if (win.worker === worker) win.worker = null;
    if (worker._pendingReject) {
      const reject = worker._pendingReject;
      worker._pendingResolve = null;
      worker._pendingReject = null;
      reject(new Error("Windows GPU worker exited"));
    }
  };

  worker.on("error", onExit);
  worker.on("exit", onExit);

  win.worker = worker;
  return worker;
}

async function queryWindowsNvidiaSmi() {
  if (win.nvidiaCmd === null) return [];

  const candidates = win.nvidiaCmd
    ? [win.nvidiaCmd]
    : [
        "nvidia-smi",
        "C:\\Windows\\System32\\nvidia-smi.exe",
        "C:\\Program Files\\NVIDIA Corporation\\NVSMI\\nvidia-smi.exe",
      ];

  const args = [
    "--query-gpu=index,name,utilization.gpu,memory.total,memory.used,memory.free,temperature.gpu,clocks.current.graphics,clocks.current.memory,fan.speed,power.limit,driver_version,uuid",
    "--format=csv,noheader,nounits",
  ];

  let stdout = null;
  for (const cmd of candidates) {
    try {
      const res = await execFileAsync(cmd, args, {
        timeout: 2000,
        windowsHide: true,
      });
      stdout = res.stdout;
      win.nvidiaCmd = cmd;
      break;
    } catch (err) {
      if (err && err.code === "ENOENT") continue;
      return [];
    }
  }

  if (!stdout) {
    if (win.nvidiaCmd === undefined) win.nvidiaCmd = null;
    return [];
  }

  return stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const [
        index,
        name,
        util,
        memTotal,
        memUsed,
        memFree,
        temp,
        clockCore,
        clockMem,
        fan,
        powerLimit,
        driverVersion,
        uuid,
      ] = line.split(",").map((p) => p.trim());

      return {
        index: parseWindowsNumber(index),
        name: name || "NVIDIA GPU",
        usage: parseWindowsNumber(util),
        memoryTotal: parseWindowsNumber(memTotal),
        memoryUsed: parseWindowsNumber(memUsed),
        memoryFree: parseWindowsNumber(memFree),
        temperature: parseWindowsNumber(temp),
        clockCore: parseWindowsNumber(clockCore),
        clockMemory: parseWindowsNumber(clockMem),
        fanSpeed: parseWindowsNumber(fan),
        powerLimit: parseWindowsNumber(powerLimit),
        driverVersion:
          driverVersion && !/n\/a/i.test(driverVersion) ? driverVersion : null,
        uuid: uuid && !/n\/a/i.test(uuid) ? uuid : null,
      };
    });
}

async function sampleWindowsGpu() {
  if (win.inFlight) return win.inFlight;

  const started = Date.now();
  const run = (async () => {
    try {
      const needStatic = win.videoControllers.length === 0;
      const worker = ensureWindowsWorker();
      const timeoutMs = worker._isWarm ? 5000 : 12000;

      const [rawJson, nvidiaGpus] = await Promise.all([
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            worker._pendingResolve = null;
            worker._pendingReject = null;
            stopWindowsWorker();
            reject(new Error("Windows GPU worker timeout"));
          }, timeoutMs);

          worker._pendingResolve = (line) => {
            clearTimeout(timer);
            resolve(line);
          };
          worker._pendingReject = (err) => {
            clearTimeout(timer);
            reject(err);
          };

          worker.stdin.write(`${needStatic ? "1" : "0"}\n`);
        }),
        queryWindowsNvidiaSmi(),
      ]);

      const parsed = JSON.parse(rawJson);
      const { usageByLuid, adapters } = aggregateWindowsAdapters(
        parsed.engines,
        parsed.memory,
      );

      win.usage = usageByLuid;
      win.adapters = adapters;
      win.nvidiaGpus = nvidiaGpus;
      win.cpuTemp = extractWindowsCpuTemp(parsed.tz, parsed.acpi, parsed.hwm);
      win.hwm = Array.isArray(parsed.hwm)
        ? parsed.hwm
        : parsed.hwm
          ? [parsed.hwm]
          : [];

      if (needStatic && parsed.vc) {
        win.videoControllers = Array.isArray(parsed.vc)
          ? parsed.vc
          : [parsed.vc];
      }

      win.at = Date.now();
    } catch {
      // keep previous cached values
    } finally {
      win.inFlight = null;
    }

    return Date.now() - started;
  })();

  win.inFlight = run;
  return run;
}

// WMI can be slow, so it runs in the background and getGPUInfo() reads the
// latest value (waiting once on the initial call so first snapshot has data).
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
  stopWindowsWorker();
}

const freshWindowsUsage = () =>
  Date.now() - win.at < 30000 ? win.usage : new Map();

const freshWindowsSnapshot = () =>
  Date.now() - win.at < 30000
    ? {
        usage: win.usage,
        adapters: win.adapters,
        videoControllers: win.videoControllers,
        nvidiaGpus: win.nvidiaGpus,
        cpuTemp: win.cpuTemp,
        hwm: win.hwm,
      }
    : null;

// Cached data sources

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

  if (IS_WINDOWS && cpuTemp.value == null && win.cpuTemp != null) {
    cpuTemp.value = win.cpuTemp;
  }

  return cpuTemp.value;
}

// Mapping

function matchWindowsVideoController(gpu, videoControllers, index) {
  if (!Array.isArray(videoControllers) || videoControllers.length === 0) {
    return null;
  }
  const name = String(gpu.model || gpu.name || "").toLowerCase();
  return (
    videoControllers.find((vc) => {
      const vcName = String(vc?.Name || "").toLowerCase();
      return name && vcName && (vcName.includes(name) || name.includes(vcName));
    }) ||
    videoControllers[index] ||
    null
  );
}

function matchWindowsNvidiaGpu(gpu, nvidiaGpus) {
  if (!Array.isArray(nvidiaGpus) || nvidiaGpus.length === 0) return null;
  const name = String(gpu.model || gpu.name || "").toLowerCase();
  const vendor = String(gpu.vendor || "").toLowerCase();
  return (
    nvidiaGpus.find((nv) => {
      const nvName = String(nv.name || "").toLowerCase();
      return name && nvName && (name.includes(nvName) || nvName.includes(name));
    }) ||
    (nvidiaGpus.length === 1 && /nvidia/.test(name + " " + vendor)
      ? nvidiaGpus[0]
      : null)
  );
}

async function buildController(gpu, index, ctx) {
  const name = gpu.model?.trim() || null;
  const integrated = isIntegrated(gpu);
  const sys = IS_LINUX ? readLinuxGpuStats(gpu.busAddress) : {};

  const winData = IS_WINDOWS ? ctx.windowsData || null : null;
  const winVc =
    IS_WINDOWS && winData
      ? matchWindowsVideoController(gpu, winData.videoControllers, index)
      : null;
  const winNv =
    IS_WINDOWS && winData
      ? matchWindowsNvidiaGpu(gpu, winData.nvidiaGpus)
      : null;
  const winHwm =
    IS_WINDOWS && winData ? extractWindowsHwmGpuSensors(gpu, winData.hwm) : {};

  // Usage: driver (nvidia-smi) > Linux sysfs > Windows engine counters
  let usage = num(gpu.utilizationGpu);
  let usageSource = usage != null ? "driver" : null;

  if (usage == null && winNv?.usage != null) {
    usage = winNv.usage;
    usageSource = "nvidia-smi";
  }

  if (usage == null && sys.usageSource) {
    usage = sys.usage;
    usageSource = sys.usageSource;
  }

  // Match Windows perf adapter (handles single GPU + Microsoft Basic Render Driver or hybrid GPUs)
  let winAdapter = null;
  if (IS_WINDOWS && winData && Array.isArray(winData.adapters)) {
    const matchedNvMems = (winData.nvidiaGpus || [])
      .map((n) => n.memoryUsed)
      .filter((m) => m != null);

    let candidates = winData.adapters;
    if (!winNv && matchedNvMems.length > 0 && candidates.length > 1) {
      const filtered = candidates.filter(
        (a) =>
          !matchedNvMems.some(
            (nvMem) =>
              a.dedicatedMB != null &&
              Math.abs(a.dedicatedMB - nvMem) <= Math.max(128, nvMem * 0.25),
          ),
      );
      if (filtered.length > 0) candidates = filtered;
    }

    if (candidates.length > 0) {
      if (ctx.controllersWithoutUsage === 1) {
        winAdapter = candidates[0];
      } else {
        winAdapter = candidates[index] || candidates[0];
      }
    }
  }

  if (usage == null && IS_WINDOWS) {
    if (winAdapter && winAdapter.usage != null) {
      usage = winAdapter.usage;
      usageSource = "windows-gpu-engine";
    } else if (
      ctx.controllersWithoutUsage === 1 &&
      ctx.windowsUsage?.size === 1
    ) {
      // Preserve compatibility with direct unit-test ctx.windowsUsage calls
      usage = [...ctx.windowsUsage.values()][0];
      usageSource = "windows-gpu-engine";
    }
  }

  // Temperature: driver > hwmon > LHM > CPU package (integrated GPUs only)
  let temperature = num(gpu.temperatureGpu);
  let temperatureSource = temperature != null ? "driver" : null;

  if (temperature == null && winNv?.temperature != null) {
    temperature = winNv.temperature;
    temperatureSource = "nvidia-smi";
  }

  if (temperature == null && sys.temperature != null) {
    temperature = sys.temperature;
    temperatureSource = "hwmon";
  }

  if (temperature == null && winHwm.temperature != null) {
    temperature = winHwm.temperature;
    temperatureSource = "librehardwaremonitor";
  }

  if (temperature == null && integrated) {
    const cpu = await getCpuTemperature();

    if (cpu != null) {
      temperature = cpu;
      temperatureSource = "cpu-package";
    }
  }

  const rawVram = num(gpu.vram);
  const isDynamicVram =
    gpu.vramDynamic === true || rawVram === 0 || rawVram == null;

  let memoryTotal =
    num(gpu.memoryTotal) ?? winNv?.memoryTotal ?? sys.memoryTotal ?? null; // MB
  let memoryUsed =
    num(gpu.memoryUsed) ?? winNv?.memoryUsed ?? sys.memoryUsed ?? null; // MB

  if (IS_WINDOWS && winAdapter) {
    if (memoryUsed == null) {
      if (isDynamicVram) {
        if (winAdapter.dedicatedMB != null || winAdapter.sharedMB != null) {
          memoryUsed = Number(
            (
              (winAdapter.dedicatedMB || 0) + (winAdapter.sharedMB || 0)
            ).toFixed(2),
          );
        }
      } else if (winAdapter.dedicatedMB != null) {
        memoryUsed = winAdapter.dedicatedMB;
      }
    }

    if (memoryTotal == null) {
      if (rawVram != null && rawVram > 0) {
        memoryTotal = rawVram;
      } else if (isDynamicVram) {
        memoryTotal = Math.round(os.totalmem() / 2 / 1048576);
      }
    }
  }

  const usageRounded = round1(usage);
  const temperatureRounded = round1(temperature);
  const memoryFree =
    num(gpu.memoryFree) ??
    winNv?.memoryFree ??
    (memoryTotal != null && memoryUsed != null
      ? Math.max(0, Number((memoryTotal - memoryUsed).toFixed(2)))
      : null);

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

    vram: rawVram, // MB, null/0 when shared with system RAM
    vramDynamic: gpu.vramDynamic ?? null,

    driverVersion:
      gpu.driverVersion ?? winNv?.driverVersion ?? winVc?.DriverVersion ?? null,
    driverDate: gpu.driverDate ?? winVc?.DriverDate ?? null,

    // Where the numbers came from, so the UI can label estimates
    usageSource,
    temperatureSource,

    // Legacy aliases
    utilizationGpu: usageRounded,
    temperatureGpu: temperatureRounded,

    fanSpeed: num(gpu.fanSpeed) ?? winNv?.fanSpeed ?? winHwm.fanSpeed ?? null,

    memoryTotal,
    memoryUsed,
    memoryFree,

    clockCore:
      sys.clockCore ??
      num(gpu.clockCore) ??
      winNv?.clockCore ??
      winHwm.clockCore ??
      null,
    clockMemory:
      num(gpu.clockMemory) ?? winNv?.clockMemory ?? winHwm.clockMemory ?? null,

    powerLimit: num(gpu.powerLimit) ?? winNv?.powerLimit ?? null,
    uuid: gpu.uuid ?? winNv?.uuid ?? null,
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

// Public API

async function getGPUInfo() {
  try {
    let graphicsPromise = getGraphics();

    if (IS_WINDOWS) {
      startWindowsSampler();
      // On the initial call (or when cached data has expired), await the
      // Windows sample so the first response has live GPU values.
      if (!freshWindowsSnapshot()) {
        await sampleWindowsGpu();
      }
    }

    const graphics = await graphicsPromise;
    const rawControllers = graphics.controllers || [];

    const ctx = {
      windowsUsage: freshWindowsUsage(),
      windowsData: IS_WINDOWS ? freshWindowsSnapshot() : null,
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
