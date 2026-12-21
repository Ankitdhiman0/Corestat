const si = require("systeminformation");
const { execFile, spawn } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);

const toGB = (bytes) => Number((bytes / 1024 ** 3).toFixed(2));

// RAM hardware layout

// systeminformation reads RAM modules with `dmidecode`, which needs root.
// Without it, memLayout() returns ONE fake module (size = total RAM, every
// other field empty). That is exactly what you are seeing.
const hasRealDetails = (layout) =>
  Array.isArray(layout) &&
  layout.some(
    (m) => m.type || m.manufacturer || m.partNum || m.clockSpeed || m.bank,
  );

const clean = (value) => {
  if (value == null) return null;

  const text = String(value).trim();

  if (!text || /out of spec|unknown|not specified/i.test(text)) return null;

  return text;
};

// Parses the output of `udevadm info -e`. Recent Linux distributions store
// SMBIOS memory info in the udev database, readable WITHOUT root:
//   E: MEMORY_DEVICE_0_SIZE=8589934592
//   E: MEMORY_DEVICE_0_TYPE=DDR4
//   E: MEMORY_DEVICE_0_SPEED_MTS=3200
function parseUdevMemory(output) {
  const devices = {};

  for (const line of output.split("\n")) {
    const match = line.match(/^E: MEMORY_DEVICE_(\d+)_([A-Z0-9_]+)=(.*)$/);

    if (!match) continue;

    const [, index, key, value] = match;

    (devices[index] ??= {})[key] = value.trim();
  }

  return Object.entries(devices)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, d]) => d)
    .filter((d) => d.PRESENT !== "0" && Number(d.SIZE) > 0)
    .map((d) => ({
      size: Number(d.SIZE),
      bank: clean(d.BANK_LOCATOR) || clean(d.LOCATOR),
      channel: null,
      type: clean(d.TYPE),
      // Reported in MT/s (what dmidecode calls "Speed"), same as systeminformation
      clockSpeed: Number(d.CONFIGURED_SPEED_MTS || d.SPEED_MTS) || null,
      formFactor: clean(d.FORM_FACTOR),
      manufacturer: clean(d.MANUFACTURER),
      partNum: clean(d.PART_NUMBER),
      ecc: null,
    }));
}

async function readUdevMemory() {
  const { stdout } = await execFileAsync("udevadm", ["info", "-e"], {
    maxBuffer: 32 * 1024 * 1024,
  });

  return parseUdevMemory(stdout);
}

// ------------------------------------------------------------------
// WINDOWS MEMORY HELPERS (ONLY USED ON WIN32)
// ------------------------------------------------------------------

const WIN_SMBIOS_MEMORY_TYPES = {
  20: "DDR",
  21: "DDR2",
  22: "DDR2 FB-DIMM",
  24: "DDR3",
  26: "DDR4",
  27: "LPDDR",
  28: "LPDDR2",
  29: "LPDDR3",
  30: "LPDDR4",
  34: "DDR5",
  35: "LPDDR5",
};

const WIN_FORM_FACTORS = {
  8: "DIMM",
  9: "SIP",
  10: "DIP",
  11: "ZIP",
  12: "SODIMM",
  13: "RIMM",
  14: "TSOP",
  15: "FB-DIMM",
};

function _cleanWinText(value) {
  const base = clean(value);
  if (!base) return null;
  if (
    /^(undefined|none|n\/a|default string|to be filled by o\.e\.m\.)$/i.test(
      base,
    )
  ) {
    return null;
  }
  return base;
}

function _inferWinChannel(bank, locator) {
  const combined = `${bank || ""} ${locator || ""}`.trim();
  if (!combined) return null;

  const chMatch = combined.match(/\bchannel[\s_-]*([a-z0-9]+)\b/i);
  if (chMatch) return `Channel ${chMatch[1].toUpperCase()}`;

  const dimmMatch = combined.match(/\bdimm[\s_-]*([a-z])\d*\b/i);
  if (dimmMatch) return `Channel ${dimmMatch[1].toUpperCase()}`;

  return null;
}

async function readWindowsPhysicalMemory() {
  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$items = @(Get-CimInstance -ClassName Win32_PhysicalMemory | Select-Object Capacity, BankLabel, DeviceLocator, SMBIOSMemoryType, MemoryType, ConfiguredClockSpeed, Speed, FormFactor, Manufacturer, PartNumber, DataWidth, TotalWidth)
@($items) | ConvertTo-Json -Compress -Depth 3
`;
  try {
    const encoded = Buffer.from(psScript, "utf16le").toString("base64");
    const { stdout } = await execFileAsync(
      "powershell.exe",
      [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-EncodedCommand",
        encoded,
      ],
      { timeout: 6000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
    );

    if (!stdout || !stdout.trim()) return [];
    const raw = JSON.parse(stdout.trim());
    const list = Array.isArray(raw) ? raw : [raw];

    return list
      .filter((d) => Number(d?.Capacity) > 0)
      .map((d) => {
        const smbiosType = Number(d.SMBIOSMemoryType);
        const legacyType = Number(d.MemoryType);
        const type =
          WIN_SMBIOS_MEMORY_TYPES[smbiosType] ||
          WIN_SMBIOS_MEMORY_TYPES[legacyType] ||
          null;

        const bank =
          _cleanWinText(d.BankLabel) || _cleanWinText(d.DeviceLocator);
        const locator = _cleanWinText(d.DeviceLocator);
        const clockSpeed =
          Number(d.ConfiguredClockSpeed) || Number(d.Speed) || null;
        const formFactor = WIN_FORM_FACTORS[Number(d.FormFactor)] || null;

        const dataWidth = Number(d.DataWidth);
        const totalWidth = Number(d.TotalWidth);
        const ecc =
          dataWidth > 0 && totalWidth > 0 ? totalWidth > dataWidth : null;

        return {
          size: Number(d.Capacity),
          bank,
          channel: _inferWinChannel(bank, locator),
          type,
          clockSpeed,
          formFactor,
          manufacturer: _cleanWinText(d.Manufacturer),
          partNum: _cleanWinText(d.PartNumber),
          ecc,
        };
      });
  } catch {
    return [];
  }
}

let _winMemWorker = null;
let _winMemBusy = false;
let _winMemDistCache = null;
let _winMemIdleTimer = null;

function _stopWindowsMemWorker() {
  if (_winMemIdleTimer) {
    clearTimeout(_winMemIdleTimer);
    _winMemIdleTimer = null;
  }
  if (!_winMemWorker) return;
  const worker = _winMemWorker;
  _winMemWorker = null;
  try {
    if (worker.stdin && !worker.stdin.destroyed) {
      worker.stdin.write("EXIT\n");
      worker.stdin.end();
    }
  } catch {
    // Ignore cleanup errors.
  }
  try {
    worker.kill();
  } catch {
    // Ignore cleanup errors.
  }
}

function _scheduleWindowsMemIdleStop() {
  if (_winMemIdleTimer) clearTimeout(_winMemIdleTimer);
  _winMemIdleTimer = setTimeout(() => {
    if (!_winMemBusy) {
      _stopWindowsMemWorker();
    }
  }, 60000);
  if (typeof _winMemIdleTimer.unref === "function") {
    _winMemIdleTimer.unref();
  }
}

function _ensureWindowsMemWorker() {
  if (_winMemWorker && !_winMemWorker.killed) {
    return _winMemWorker;
  }

  const psScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq 'EXIT') { break }

  $perf = $null
  try {
    $perf = Get-CimInstance -ClassName Win32_PerfFormattedData_PerfOS_Memory | Select-Object -First 1 StandbyCacheCoreBytes, StandbyCacheNormalPriorityBytes, StandbyCacheReserveBytes, ModifiedPageListBytes, SystemCacheResidentBytes, PoolPagedBytes, PoolNonpagedBytes, FreeAndZeroPageListBytes
  } catch {}

  if ($null -eq $perf) {
    [Console]::Out.WriteLine('{}')
  } else {
    [Console]::Out.WriteLine(($perf | ConvertTo-Json -Compress))
  }
  [Console]::Out.Flush()
}
`;

  const encoded = Buffer.from(psScript, "utf16le").toString("base64");
  const worker = spawn(
    "powershell.exe",
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-EncodedCommand",
      encoded,
    ],
    {
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    },
  );

  if (typeof worker.unref === "function") {
    worker.unref();
  }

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

  const handleExit = () => {
    if (_winMemWorker === worker) {
      _winMemWorker = null;
    }
    if (worker._pendingReject) {
      const reject = worker._pendingReject;
      worker._pendingResolve = null;
      worker._pendingReject = null;
      reject(new Error("PowerShell memory worker exited"));
    }
  };

  worker.on("error", handleExit);
  worker.on("exit", handleExit);

  _winMemWorker = worker;
  return worker;
}

async function getWindowsMemoryDistribution() {
  if (_winMemBusy) return _winMemDistCache;

  _winMemBusy = true;
  try {
    const worker = _ensureWindowsMemWorker();
    const timeoutMs = worker._isWarm ? 3000 : 6000;

    const rawJson = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        worker._pendingResolve = null;
        worker._pendingReject = null;
        _stopWindowsMemWorker();
        reject(new Error("PowerShell memory worker timeout"));
      }, timeoutMs);

      worker._pendingResolve = (line) => {
        clearTimeout(timer);
        resolve(line);
      };
      worker._pendingReject = (err) => {
        clearTimeout(timer);
        reject(err);
      };

      worker.stdin.write("1\n");
    });

    const p = JSON.parse(rawJson);
    if (!p || Object.keys(p).length === 0) {
      return _winMemDistCache;
    }

    const toNum = (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    };

    const standby =
      toNum(p.StandbyCacheCoreBytes) +
      toNum(p.StandbyCacheNormalPriorityBytes) +
      toNum(p.StandbyCacheReserveBytes);
    const dirty = toNum(p.ModifiedPageListBytes);
    const buffers = toNum(p.SystemCacheResidentBytes);
    const slab = toNum(p.PoolPagedBytes) + toNum(p.PoolNonpagedBytes);
    const cached = standby + dirty;

    const dist = {
      cached,
      buffers,
      slab,
      buffcache: cached + buffers,
      reclaimable: standby,
      dirty,
    };

    _winMemDistCache = dist;
    _scheduleWindowsMemIdleStop();
    return dist;
  } catch {
    return _winMemDistCache;
  } finally {
    _winMemBusy = false;
  }
}

async function readMemoryLayout() {
  let siLayout = [];

  // 1) systeminformation (full details when dmidecode is allowed to run)
  try {
    siLayout = await si.memLayout();

    if (hasRealDetails(siLayout)) {
      if (process.platform === "win32") {
        const winModules = await readWindowsPhysicalMemory();
        if (winModules.length) {
          const merged = siLayout.map((item, idx) => {
            const win = winModules[idx];
            if (!win) return item;
            return {
              ...item,
              bank: clean(item.bank) || win.bank,
              channel: item.channel ?? win.channel,
              type: clean(item.type) || win.type,
              clockSpeed: item.clockSpeed || win.clockSpeed,
              formFactor: clean(item.formFactor) || win.formFactor,
              manufacturer:
                _cleanWinText(item.manufacturer) || win.manufacturer,
              partNum: _cleanWinText(item.partNum) || win.partNum,
              ecc: item.ecc ?? win.ecc,
            };
          });
          return { detailsAvailable: true, modules: merged };
        }
      }
      return { detailsAvailable: true, modules: siLayout };
    }
  } catch {
    // fall through
  }

  // 2) Linux without root: udev database
  if (process.platform === "linux") {
    try {
      const modules = await readUdevMemory();

      if (modules.length) {
        return { detailsAvailable: true, modules };
      }
    } catch {
      // udevadm missing or failed, fall through
    }
  }

  // 3) Windows fallback if si.memLayout() lacked details
  if (process.platform === "win32") {
    const winModules = await readWindowsPhysicalMemory();
    if (winModules.length) {
      return { detailsAvailable: true, modules: winModules };
    }
  }

  // 4) Nothing better available: size only
  return { detailsAvailable: false, modules: siLayout };
}

// RAM modules never change while the app runs, so read them once.
// (Otherwise a dmidecode / udevadm process is spawned on every update.)
let layoutPromise = null;

const getMemoryLayout = () => (layoutPromise ??= readMemoryLayout());

// Memory info

async function getMemoryInfo() {
  const isWin = process.platform === "win32";

  const [memory, layout, winDist] = await Promise.all([
    si.mem(),
    getMemoryLayout(),
    isWin ? getWindowsMemoryDistribution() : Promise.resolve(null),
  ]);

  const total = memory.total;
  const used = memory.used;
  const free = memory.free;

  const distribution =
    isWin && winDist
      ? {
          active: memory.active,
          cached: memory.cached || winDist.cached,
          buffers: memory.buffers || winDist.buffers,
          slab: memory.slab || winDist.slab,
          buffcache: memory.buffcache || winDist.buffcache,
          reclaimable: memory.reclaimable || winDist.reclaimable,
          dirty: memory.dirty || winDist.dirty,
          writeback: memory.writeback,
        }
      : {
          active: memory.active,
          cached: memory.cached,
          buffers: memory.buffers,
          slab: memory.slab,
          buffcache: memory.buffcache,
          reclaimable: memory.reclaimable,
          dirty: memory.dirty,
          writeback: memory.writeback,
        };

  return {
    // Main memory summary
    total,
    used,
    free,
    available: memory.available,

    usage: total ? Number(((used / total) * 100).toFixed(2)) : 0,

    totalGB: toGB(total),
    usedGB: toGB(used),
    freeGB: toGB(free),
    availableGB: toGB(memory.available),

    // Memory distribution
    distribution,

    // Swap memory
    swap: {
      total: memory.swaptotal,
      used: memory.swapused,
      free: memory.swapfree,

      usage: memory.swaptotal
        ? Number(((memory.swapused / memory.swaptotal) * 100).toFixed(2))
        : 0,

      totalGB: toGB(memory.swaptotal),
      usedGB: toGB(memory.swapused),
      freeGB: toGB(memory.swapfree),
    },

    // Physical RAM information
    hardware: {
      // false => only the total size is known (no dmidecode / udev data)
      detailsAvailable: layout.detailsAvailable,

      modules: layout.modules.length,

      sticks: layout.modules.map((item) => ({
        size: item.size,
        sizeGB: toGB(item.size),
        bank: item.bank || null,
        channel: item.channel ?? null,
        type: item.type || null,
        clockSpeed: item.clockSpeed || null,
        formFactor: item.formFactor || null,
        manufacturer: item.manufacturer || null,
        partNum: item.partNum || null,
        ecc: item.ecc ?? null,
      })),
    },
  };
}

module.exports = { getMemoryInfo, parseUdevMemory };
