const si = require("systeminformation");
const os = require("os");
const path = require("path");
const fs = require("fs/promises");
const { execFile, spawn } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);
const isWindows = process.platform === "win32";

// ------------------------------------------------------------------
// WINDOWS BATTERY HELPERS (ONLY USED ON WIN32)
// ------------------------------------------------------------------

const WIN_CHEMISTRY_CODES = {
  3: "Lead Acid",
  4: "NiCd",
  5: "NiMH",
  6: "Li-ion",
  7: "Zinc Air",
  8: "Li-Poly",
};

function cleanStr(value) {
  if (value == null) return null;
  const text = String(value).trim();
  return text ? text : null;
}

function mapChemistry(raw) {
  if (raw == null) return null;

  const numeric = Number(raw);
  if (Number.isFinite(numeric) && WIN_CHEMISTRY_CODES[numeric]) {
    return WIN_CHEMISTRY_CODES[numeric];
  }

  const text = String(raw).trim().toUpperCase();
  if (!text) return null;
  if (/^LION$|^LI-?ION$/.test(text)) return "Li-ion";
  if (/^LIP$|^LI-?P$|^LIPO$|^LI-?POLY$/.test(text)) return "Li-Poly";
  if (/^PBAC$/.test(text)) return "Lead Acid";
  if (/^NICD$/.test(text)) return "NiCd";
  if (/^NIMH$/.test(text)) return "NiMH";
  if (/^ZINC$/.test(text)) return "Zinc Air";

  return String(raw).trim();
}

let _winBatWorker = null;
let _winBatBusy = false;
let _winBatCache = null;
let _winBatIdleTimer = null;
let _winPowerCfgPromise = null;

function _stopWindowsBatteryWorker() {
  if (_winBatIdleTimer) {
    clearTimeout(_winBatIdleTimer);
    _winBatIdleTimer = null;
  }
  if (!_winBatWorker) return;
  const worker = _winBatWorker;
  _winBatWorker = null;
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

function _scheduleWindowsBatteryIdleStop() {
  if (_winBatIdleTimer) clearTimeout(_winBatIdleTimer);
  _winBatIdleTimer = setTimeout(() => {
    if (!_winBatBusy) {
      _stopWindowsBatteryWorker();
    }
  }, 60000);
  if (typeof _winBatIdleTimer.unref === "function") {
    _winBatIdleTimer.unref();
  }
}

function _ensureWindowsBatteryWorker() {
  if (_winBatWorker && !_winBatWorker.killed) {
    return _winBatWorker;
  }

  const psScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
try { Add-Type -AssemblyName System.Windows.Forms } catch {}

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq 'EXIT') { break }

  $w32 = @()
  $portable = @()
  $staticData = @()
  $cycle = @()
  $runtime = @()
  $status = @()
  $powerStatus = $null

  try {
    $w32 = @(Get-CimInstance -ClassName Win32_Battery | Select-Object DeviceID, Name, Chemistry, EstimatedRunTime, BatteryStatus, DesignVoltage)
  } catch {}

  try {
    $portable = @(Get-CimInstance -ClassName Win32_PortableBattery | Select-Object DeviceID, Name, Manufacturer, SerialNumber, Chemistry, DesignCapacity, DesignVoltage)
  } catch {}

  try {
    $staticData = @(Get-CimInstance -Namespace root\\wmi -ClassName BatteryStaticData | Select-Object InstanceName, ManufactureName, SerialNumber, DeviceName, Chemistry, DesignedCapacity, CycleCount)
  } catch {}

  try {
    $cycle = @(Get-CimInstance -Namespace root\\wmi -ClassName BatteryCycleCount | Select-Object InstanceName, CycleCount)
  } catch {}

  try {
    $runtime = @(Get-CimInstance -Namespace root\\wmi -ClassName BatteryRuntime | Select-Object InstanceName, EstimatedRuntime)
  } catch {}

  try {
    $status = @(Get-CimInstance -Namespace root\\wmi -ClassName BatteryStatus | Select-Object InstanceName, RemainingCapacity, DischargeRate, ChargeRate, Voltage, PowerOnline, Charging, Discharging)
  } catch {}

  try {
    $ps = [System.Windows.Forms.SystemInformation]::PowerStatus
    if ($ps) {
      $powerStatus = [PSCustomObject]@{
        BatteryLifeRemaining = $ps.BatteryLifeRemaining
        BatteryFullLifetime = $ps.BatteryFullLifetime
        PowerLineStatus = [string]$ps.PowerLineStatus
      }
    }
  } catch {}

  $out = @{
    w32 = @($w32)
    portable = @($portable)
    staticData = @($staticData)
    cycle = @($cycle)
    runtime = @($runtime)
    status = @($status)
    powerStatus = $powerStatus
  } | ConvertTo-Json -Compress -Depth 4

  [Console]::Out.WriteLine($out)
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
    if (_winBatWorker === worker) {
      _winBatWorker = null;
    }
    if (worker._pendingReject) {
      const reject = worker._pendingReject;
      worker._pendingResolve = null;
      worker._pendingReject = null;
      reject(new Error("PowerShell battery worker exited"));
    }
  };

  worker.on("error", handleExit);
  worker.on("exit", handleExit);

  _winBatWorker = worker;
  return worker;
}

async function queryWindowsBatteryWmi() {
  if (_winBatBusy) return _winBatCache;

  _winBatBusy = true;
  try {
    const worker = _ensureWindowsBatteryWorker();
    const timeoutMs = worker._isWarm ? 4000 : 10000;

    const rawJson = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        worker._pendingResolve = null;
        worker._pendingReject = null;
        _stopWindowsBatteryWorker();
        reject(new Error("PowerShell battery worker timeout"));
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

    const parsed = JSON.parse(rawJson);
    _winBatCache = parsed;
    _scheduleWindowsBatteryIdleStop();
    return parsed;
  } catch {
    return _winBatCache;
  } finally {
    _winBatBusy = false;
  }
}

function readTag(xml, tag) {
  const m = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? m[1].trim() : null;
}

async function readWindowsBatteryReportOnce() {
  if (_winPowerCfgPromise) return _winPowerCfgPromise;

  _winPowerCfgPromise = (async () => {
    const tmpPath = path.join(
      os.tmpdir(),
      `corestat-battery-${process.pid}.xml`,
    );
    try {
      await execFileAsync(
        "powercfg",
        ["/batteryreport", "/xml", "/output", tmpPath],
        { timeout: 6000, windowsHide: true },
      );
      const xml = await fs.readFile(tmpPath, "utf8");
      const batMatch = xml.match(/<Battery>([\s\S]*?)<\/Battery>/i);
      if (!batMatch) return null;

      const block = batMatch[1];
      const cycleRaw = Number(readTag(block, "CycleCount"));

      return {
        id: cleanStr(readTag(block, "Id")),
        manufacturer: cleanStr(readTag(block, "Manufacturer")),
        serial: cleanStr(readTag(block, "SerialNumber")),
        type: mapChemistry(readTag(block, "Chemistry")),
        cycleCount: Number.isFinite(cycleRaw) && cycleRaw > 0 ? cycleRaw : null,
      };
    } catch {
      return null;
    } finally {
      await fs.unlink(tmpPath).catch(() => {});
    }
  })();

  return _winPowerCfgPromise;
}

async function enrichWindowsBattery(battery) {
  const wmi = await queryWindowsBatteryWmi();

  const w32 = (wmi?.w32 || [])[0] || {};
  const portable = (wmi?.portable || [])[0] || {};
  const stat = (wmi?.staticData || [])[0] || {};
  const cyc = (wmi?.cycle || [])[0] || {};
  const rt = (wmi?.runtime || [])[0] || {};
  const st = (wmi?.status || [])[0] || {};
  const ps = wmi?.powerStatus || {};

  let manufacturer =
    cleanStr(battery.manufacturer) ||
    cleanStr(stat.ManufactureName) ||
    cleanStr(portable.Manufacturer) ||
    null;

  let serial =
    cleanStr(battery.serial) ||
    cleanStr(stat.SerialNumber) ||
    cleanStr(portable.SerialNumber) ||
    null;

  let type =
    mapChemistry(battery.type) ||
    mapChemistry(stat.Chemistry) ||
    mapChemistry(portable.Chemistry) ||
    mapChemistry(w32.Chemistry) ||
    null;

  let cycleCount =
    battery.cycleCount != null && Number(battery.cycleCount) > 0
      ? Number(battery.cycleCount)
      : null;

  if (cycleCount == null) {
    const rawCyc = Number(cyc.CycleCount ?? stat.CycleCount);
    if (Number.isFinite(rawCyc) && rawCyc > 0) {
      cycleCount = rawCyc;
    }
  }

  // One-time fallback via `powercfg /batteryreport /xml` when WMI omits metadata
  if (!manufacturer || !serial || !type || cycleCount == null) {
    const report = await readWindowsBatteryReportOnce();
    if (report) {
      manufacturer = manufacturer || report.manufacturer;
      serial = serial || report.serial;
      type = type || report.type;
      cycleCount = cycleCount ?? report.cycleCount;
    }
  }

  let timeRemaining =
    battery.timeRemaining != null &&
    Number.isFinite(Number(battery.timeRemaining)) &&
    Number(battery.timeRemaining) > 0
      ? Number(battery.timeRemaining)
      : null;

  const isCharging = battery.isCharging ?? st.Charging ?? null;
  const acConnected = battery.acConnected ?? st.PowerOnline ?? null;

  if (timeRemaining == null) {
    const psSec = Number(ps.BatteryLifeRemaining);
    const rtSec = Number(rt.EstimatedRuntime);
    const w32Min = Number(w32.EstimatedRunTime);

    if (Number.isFinite(psSec) && psSec > 0 && psSec < 864000) {
      timeRemaining = Math.round(psSec / 60);
    } else if (Number.isFinite(rtSec) && rtSec > 0 && rtSec < 864000) {
      timeRemaining = Math.round(rtSec / 60);
    } else if (Number.isFinite(w32Min) && w32Min > 0 && w32Min < 6000) {
      timeRemaining = Math.round(w32Min);
    } else if (!isCharging && !acConnected) {
      const remCap = Number(st.RemainingCapacity ?? battery.currentCapacity);
      const rate = Number(st.DischargeRate);
      if (
        Number.isFinite(remCap) &&
        remCap > 0 &&
        Number.isFinite(rate) &&
        rate > 0
      ) {
        timeRemaining = Math.round((remCap / rate) * 60);
      }
    } else if (isCharging) {
      const maxCap = Number(battery.maxCapacity);
      const curCap = Number(st.RemainingCapacity ?? battery.currentCapacity);
      const rate = Number(st.ChargeRate);
      if (
        Number.isFinite(maxCap) &&
        Number.isFinite(curCap) &&
        maxCap > curCap &&
        Number.isFinite(rate) &&
        rate > 0
      ) {
        timeRemaining = Math.round(((maxCap - curCap) / rate) * 60);
      }
    }
  }

  return {
    ...battery,
    isCharging,
    acConnected,
    timeRemaining,
    cycleCount,
    manufacturer,
    model:
      cleanStr(battery.model) ||
      cleanStr(stat.DeviceName) ||
      cleanStr(w32.Name) ||
      null,
    serial,
    type,
  };
}

// ------------------------------------------------------------------
// MAIN BATTERY SERVICE
// ------------------------------------------------------------------

async function getBatteryInfo() {
  try {
    const batteries = await si.battery();

    if (!batteries || batteries.length === 0) {
      return {
        available: false,
        message: "No battery detected",
      };
    }

    const rawBattery = batteries[0];
    const battery = isWindows
      ? await enrichWindowsBattery(rawBattery)
      : rawBattery;

    const health =
      battery.designedCapacity && battery.maxCapacity
        ? Number(
            ((battery.maxCapacity / battery.designedCapacity) * 100).toFixed(1),
          )
        : null;

    const wearLevel =
      health !== null ? Number((100 - health).toFixed(1)) : null;

    return {
      available: true,
      percent: battery.percent ?? null,
      isCharging: battery.isCharging ?? null,
      acConnected: battery.acConnected ?? null,
      timeRemaining: battery.timeRemaining ?? null,
      currentCapacity: battery.currentCapacity ?? null,
      maxCapacity: battery.maxCapacity ?? null,
      designedCapacity: battery.designedCapacity ?? null,
      cycleCount: battery.cycleCount ?? null,
      voltage: battery.voltage ?? null,
      manufacturer: battery.manufacturer ?? null,
      model: battery.model ?? null,
      serial: battery.serial ?? null,
      type: battery.type ?? null,
      health,
      wearLevel,
    };
  } catch (error) {
    console.error("[Corestat Battery Service]", error);

    return {
      available: false,
      error: error.message,
    };
  }
}

module.exports = { getBatteryInfo };
