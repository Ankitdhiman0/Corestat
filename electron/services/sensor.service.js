const fs = require("fs/promises");
const path = require("path");
const os = require("os");
const { execFile, spawn } = require("child_process");
const { promisify } = require("util");
const si = require("systeminformation");

const execFileAsync = promisify(execFile);

const HWMON_PATH = "/sys/class/hwmon";
const THERMAL_PATH = "/sys/class/thermal";

const SENSOR_TYPES = {
  temp: { type: "temperature", unit: "°C", divisor: 1000 },
  fan: { type: "fan", unit: "RPM", divisor: 1 },
  in: { type: "voltage", unit: "V", divisor: 1000 },
  curr: { type: "current", unit: "A", divisor: 1000 },
  power: { type: "power", unit: "W", divisor: 1000000 },
};

const round = (value, digits = 1) => Number(value.toFixed(digits));

async function readFile(file) {
  try {
    return (await fs.readFile(file, "utf8")).trim();
  } catch {
    return null;
  }
}

async function readDirectory(dir) {
  try {
    return await fs.readdir(dir);
  } catch {
    return [];
  }
}

function getLabel(chip, label, type, index) {
  if (label) return label;

  if (chip === "acpitz") {
    return `ACPI Temperature ${index}`;
  }

  if (chip === "coretemp") {
    return index === "1" ? "CPU Package" : `CPU Core ${Number(index) - 2}`;
  }

  if (chip === "dell_smm") {
    return type === "temperature" ? `Dell ${index}` : `Processor ${type}`;
  }

  const names = {
    temperature: "Temperature",
    fan: "Fan",
    voltage: "Voltage",
    current: "Current",
    power: "Power",
  };

  return `${names[type] || type} ${index}`;
}

async function getHwmonSensors() {
  const sensors = [];
  const devices = await readDirectory(HWMON_PATH);

  for (const device of devices) {
    const devicePath = path.join(HWMON_PATH, device);
    const chip = (await readFile(path.join(devicePath, "name"))) || device;

    const files = await readDirectory(devicePath);

    for (const file of files) {
      const match = file.match(/^(temp|fan|in|curr|power)(\d+)_input$/);

      if (!match) continue;

      const [, prefix, index] = match;
      const config = SENSOR_TYPES[prefix];

      if (!config) continue;

      const raw = await readFile(path.join(devicePath, file));
      if (raw === null) continue;

      const number = Number(raw);
      if (!Number.isFinite(number)) continue;

      const value = number / config.divisor;

      const rawLabel = await readFile(
        path.join(devicePath, `${prefix}${index}_label`),
      );

      sensors.push({
        name: chip,
        label: getLabel(chip, rawLabel, config.type, index),
        type: config.type,
        value: round(value, config.type === "temperature" ? 1 : 3),
        unit: config.unit,
      });
    }
  }

  return sensors;
}

async function getThermalSensors() {
  const sensors = [];
  const zones = await readDirectory(THERMAL_PATH);

  for (const zone of zones) {
    if (!zone.startsWith("thermal_zone")) continue;

    const zonePath = path.join(THERMAL_PATH, zone);
    const raw = await readFile(path.join(zonePath, "temp"));

    if (raw === null) continue;

    const value = Number(raw);
    if (!Number.isFinite(value)) continue;

    const name = (await readFile(path.join(zonePath, "type"))) || zone;

    sensors.push({
      name,
      label: name,
      type: "temperature",
      value: round(value / 1000),
      unit: "°C",
    });
  }

  return sensors;
}

// ------------------------------------------------------------------
// WINDOWS SENSORS (ONLY USED ON WIN32)
// ------------------------------------------------------------------

let _winSensorWorker = null;
let _winSensorBusy = false;
let _winSensorCache = null;
let _winSensorIdleTimer = null;
let _winNvidiaCmd = undefined;

function _stopWindowsSensorWorker() {
  if (_winSensorIdleTimer) {
    clearTimeout(_winSensorIdleTimer);
    _winSensorIdleTimer = null;
  }
  if (!_winSensorWorker) return;
  const worker = _winSensorWorker;
  _winSensorWorker = null;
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

function _scheduleWindowsSensorIdleStop() {
  if (_winSensorIdleTimer) clearTimeout(_winSensorIdleTimer);
  _winSensorIdleTimer = setTimeout(() => {
    if (!_winSensorBusy) {
      _stopWindowsSensorWorker();
    }
  }, 60000);
  if (typeof _winSensorIdleTimer.unref === "function") {
    _winSensorIdleTimer.unref();
  }
}

function _ensureWindowsSensorWorker() {
  if (_winSensorWorker && !_winSensorWorker.killed) {
    return _winSensorWorker;
  }

  const psScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq 'EXIT') { break }

  $hwm = @()
  $hwmSource = $null
  $hwinfo = @()
  $tz = @()
  $acpi = @()
  $tprobe = @()
  $proc = @()
  $vprobe = @()
  $fans = @()
  $dcimFans = @()
  $batStatus = @()
  $powerMeters = @()
  $diskTemps = @()

  try {
    $hwm = @(Get-CimInstance -Namespace root\\LibreHardwareMonitor -ClassName Sensor | Where-Object { $_.SensorType -in @('Temperature', 'Fan', 'Voltage', 'Current', 'Power') } | Select-Object Name, SensorType, Value, Parent, Identifier)
    if ($hwm.Count -gt 0) { $hwmSource = 'librehardwaremonitor' }
  } catch {}

  if ($hwm.Count -eq 0) {
    try {
      $hwm = @(Get-CimInstance -Namespace root\\OpenHardwareMonitor -ClassName Sensor | Where-Object { $_.SensorType -in @('Temperature', 'Fan', 'Voltage', 'Current', 'Power') } | Select-Object Name, SensorType, Value, Parent, Identifier)
      if ($hwm.Count -gt 0) { $hwmSource = 'openhardwaremonitor' }
    } catch {}
  }

  try {
    foreach ($regPath in @('HKCU:\\Software\\HWiNFO64\\VSB', 'HKCU:\\Software\\HWiNFO32\\VSB')) {
      if (Test-Path $regPath) {
        $props = Get-ItemProperty -Path $regPath
        foreach ($n in $props.PSObject.Properties.Name) {
          if ($n -match '^Value(\\d+)$') {
            $idx = $Matches[1]
            $hwinfo += [PSCustomObject]@{
              Sensor = [string]$props.("Sensor$idx")
              Label = [string]$props.("Label$idx")
              Value = [string]$props.$n
              Raw = $props.("ValueRaw$idx")
            }
          }
        }
      }
    }
  } catch {}

  try {
    $tz = @(Get-CimInstance -ClassName Win32_PerfFormattedData_Counters_ThermalZoneInformation | Select-Object Name, Temperature, HighPrecisionTemperature)
  } catch {}

  if ($tz.Count -eq 0) {
    try {
      $acpi = @(Get-CimInstance -Namespace root\\wmi -ClassName MSAcpi_ThermalZoneTemperature | Select-Object InstanceName, CurrentTemperature)
    } catch {}
  }

  try {
    $tprobe = @(Get-CimInstance -ClassName Win32_TemperatureProbe | Select-Object Name, Description, CurrentReading)
  } catch {}

  try {
    $proc = @(Get-CimInstance -ClassName Win32_Processor | Select-Object Name, CurrentVoltage)
  } catch {}

  try {
    $vprobe = @(Get-CimInstance -ClassName Win32_VoltageProbe | Select-Object Name, Description, CurrentReading)
  } catch {}

  try {
    $fans = @(Get-CimInstance -ClassName Win32_Fan | Select-Object Name, Caption, Description, DesiredSpeed)
  } catch {}

  try {
    $dcimFans = @(Get-CimInstance -Namespace root\\dcim\\sysman -ClassName DCIM_NumericSensor | Where-Object { $_.SensorType -eq 5 } | Select-Object ElementName, CurrentReading, UnitModifier)
  } catch {}

  try {
    $batStatus = @(Get-CimInstance -Namespace root\\wmi -ClassName BatteryStatus | Select-Object InstanceName, Voltage, DischargeRate, ChargeRate, Charging, Discharging)
  } catch {}

  try {
    $powerMeters = @(Get-CimInstance -ClassName Win32_PerfFormattedData_Counters_PowerMeter | Select-Object Name, Power)
  } catch {}

  try {
    $pds = @(Get-CimInstance -Namespace root\\Microsoft\\Windows\\Storage -ClassName MSFT_PhysicalDisk)
    foreach ($pd in $pds) {
      $rel = Get-CimAssociatedInstance -InputObject $pd -ResultClassName MSFT_StorageReliabilityCounter | Select-Object -First 1 Temperature
      if ($rel -and $null -ne $rel.Temperature -and [int]$rel.Temperature -gt 0 -and [int]$rel.Temperature -lt 120) {
        $diskTemps += [PSCustomObject]@{
          Name = $pd.FriendlyName
          Temperature = [int]$rel.Temperature
        }
      }
    }
  } catch {}

  $out = @{
    hwm = @($hwm)
    hwmSource = $hwmSource
    hwinfo = @($hwinfo)
    tz = @($tz)
    acpi = @($acpi)
    tprobe = @($tprobe)
    proc = @($proc)
    vprobe = @($vprobe)
    fans = @($fans)
    dcimFans = @($dcimFans)
    batStatus = @($batStatus)
    powerMeters = @($powerMeters)
    diskTemps = @($diskTemps)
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
    if (_winSensorWorker === worker) {
      _winSensorWorker = null;
    }
    if (worker._pendingReject) {
      const reject = worker._pendingReject;
      worker._pendingResolve = null;
      worker._pendingReject = null;
      reject(new Error("PowerShell sensor worker exited"));
    }
  };

  worker.on("error", handleExit);
  worker.on("exit", handleExit);

  _winSensorWorker = worker;
  return worker;
}

async function queryWindowsSensorWmi() {
  if (_winSensorBusy) return _winSensorCache;

  _winSensorBusy = true;
  try {
    const worker = _ensureWindowsSensorWorker();
    const timeoutMs = worker._isWarm ? 5000 : 12000;

    const rawJson = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        worker._pendingResolve = null;
        worker._pendingReject = null;
        _stopWindowsSensorWorker();
        reject(new Error("PowerShell sensor worker timeout"));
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
    _winSensorCache = parsed;
    _scheduleWindowsSensorIdleStop();
    return parsed;
  } catch {
    return _winSensorCache;
  } finally {
    _winSensorBusy = false;
  }
}

async function queryWindowsNvidiaSensors() {
  if (_winNvidiaCmd === null) return [];

  const candidates = _winNvidiaCmd
    ? [_winNvidiaCmd]
    : [
        "nvidia-smi",
        "C:\\Windows\\System32\\nvidia-smi.exe",
        "C:\\Program Files\\NVIDIA Corporation\\NVSMI\\nvidia-smi.exe",
      ];

  const args = [
    "--query-gpu=name,temperature.gpu,power.draw",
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
      _winNvidiaCmd = cmd;
      break;
    } catch (err) {
      if (err && err.code === "ENOENT") continue;
      return [];
    }
  }

  if (!stdout) {
    if (_winNvidiaCmd === undefined) _winNvidiaCmd = null;
    return [];
  }

  const sensors = [];
  stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line, idx) => {
      const [name, tempStr, powerStr] = line.split(",").map((p) => p.trim());
      const prefix = name || `NVIDIA GPU ${idx}`;

      const temp = Number(tempStr);
      if (Number.isFinite(temp) && temp > 0 && temp < 130) {
        sensors.push({
          name: "nvidia-smi",
          label: `${prefix} Temperature`,
          type: "temperature",
          value: round(temp, 1),
          unit: "°C",
        });
      }

      const power = Number(powerStr);
      if (Number.isFinite(power) && power >= 0) {
        sensors.push({
          name: "nvidia-smi",
          label: `${prefix} Power`,
          type: "power",
          value: round(power, 3),
          unit: "W",
        });
      }
    });

  return sensors;
}

function toWindowsCelsius(raw, unitHint = "auto") {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;

  let c = null;
  if (unitHint === "tenthsK") {
    c = num / 10 - 273.15;
  } else if (unitHint === "tenthsC") {
    c = num > 1500 ? num / 10 - 273.15 : num > 150 ? num / 10 : num;
  } else if (num > 1000) {
    c = num / 10 - 273.15;
  } else if (num > 150 && num < 500) {
    c = num - 273.15;
  }

  if (c == null || !Number.isFinite(c) || c <= 5 || c > 130) return null;
  return round(c, 1);
}

function decodeWinProcessorVoltage(raw) {
  const v = Number(raw);
  if (!Number.isFinite(v) || v <= 0) return null;
  if (v >= 500 && v <= 2500) return round(v / 1000, 3);
  if ((v & 0x80) !== 0 && v < 256) {
    const volts = (v & 0x7f) / 10;
    return volts > 0 && volts <= 5 ? round(volts, 3) : null;
  }
  if (v >= 5 && v <= 30) return round(v / 10, 3);
  if (v === 1) return 5;
  if (v === 2) return 3.3;
  if (v === 4) return 2.9;
  return null;
}

function formatThermalZoneLabel(rawName, index) {
  const name = String(rawName || "").trim();
  const short = name.replace(/^\\_TZ\./i, "");
  if (/pch|chipset|tz01/i.test(short)) {
    return `Chipset Thermal Zone (${short})`;
  }
  if (short) {
    return `ACPI Thermal Zone (${short})`;
  }
  return `ACPI Temperature ${index + 1}`;
}

async function getWindowsSensors() {
  const [wmi, nvidiaSensors, batteries] = await Promise.all([
    queryWindowsSensorWmi(),
    queryWindowsNvidiaSensors(),
    si.battery().catch(() => []),
  ]);

  const sensors = [];

  if (wmi) {
    // 1. LibreHardwareMonitor / OpenHardwareMonitor (full hardware sensors when running)
    const hwm = Array.isArray(wmi.hwm) ? wmi.hwm : [];
    const hwmName = wmi.hwmSource || "librehardwaremonitor";
    const hwmTypeMap = {
      Temperature: { type: "temperature", unit: "°C", digits: 1 },
      Fan: { type: "fan", unit: "RPM", digits: 0 },
      Voltage: { type: "voltage", unit: "V", digits: 3 },
      Current: { type: "current", unit: "A", digits: 3 },
      Power: { type: "power", unit: "W", digits: 3 },
    };

    for (const s of hwm) {
      const cfg = hwmTypeMap[s?.SensorType];
      const val = Number(s?.Value);
      if (!cfg || !Number.isFinite(val)) continue;
      if (cfg.type === "temperature" && (val <= 0 || val > 130)) continue;

      sensors.push({
        name: hwmName,
        label: s.Name || cfg.type,
        type: cfg.type,
        value: round(val, cfg.digits),
        unit: cfg.unit,
      });
    }

    // 2. HWiNFO64 / HWiNFO32 shared memory registry
    if (sensors.length === 0 && Array.isArray(wmi.hwinfo)) {
      for (const h of wmi.hwinfo) {
        const valStr = String(h?.Value || "");
        const raw = Number(h?.Raw);
        const parsedNum = Number.isFinite(raw)
          ? raw
          : Number((valStr.match(/(-?[\d.]+)/) || [])[1]);
        if (!Number.isFinite(parsedNum)) continue;

        let cfg = null;
        if (/°C|\bC\b/i.test(valStr)) {
          cfg = { type: "temperature", unit: "°C", digits: 1 };
        } else if (/RPM/i.test(valStr)) {
          cfg = { type: "fan", unit: "RPM", digits: 0 };
        } else if (/\bV\b/.test(valStr)) {
          cfg = { type: "voltage", unit: "V", digits: 3 };
        } else if (/\bA\b/.test(valStr)) {
          cfg = { type: "current", unit: "A", digits: 3 };
        } else if (/\bW\b/.test(valStr)) {
          cfg = { type: "power", unit: "W", digits: 3 };
        }
        if (!cfg) continue;

        sensors.push({
          name: (h.Sensor || "hwinfo").toLowerCase(),
          label: h.Label || cfg.type,
          type: cfg.type,
          value: round(parsedNum, cfg.digits),
          unit: cfg.unit,
        });
      }
    }

    // 3. Native Windows ACPI / CIM Thermal Zones (when LHM/HWiNFO didn't already supply temps)
    if (!sensors.some((s) => s.type === "temperature")) {
      (wmi.tz || []).forEach((tz, idx) => {
        const c =
          toWindowsCelsius(tz?.HighPrecisionTemperature, "tenthsK") ??
          toWindowsCelsius(tz?.Temperature, "auto");
        if (c != null) {
          sensors.push({
            name: "acpitz",
            label: formatThermalZoneLabel(tz.Name, idx),
            type: "temperature",
            value: c,
            unit: "°C",
          });
        }
      });

      if (!sensors.some((s) => s.type === "temperature")) {
        (wmi.acpi || []).forEach((acpi, idx) => {
          const c = toWindowsCelsius(acpi?.CurrentTemperature, "tenthsK");
          if (c != null) {
            sensors.push({
              name: "acpitz",
              label: formatThermalZoneLabel(acpi.InstanceName, idx),
              type: "temperature",
              value: c,
              unit: "°C",
            });
          }
        });
      }

      (wmi.tprobe || []).forEach((tp, idx) => {
        const c = toWindowsCelsius(tp?.CurrentReading, "tenthsC");
        if (c != null) {
          sensors.push({
            name: "smbios",
            label: tp.Name || tp.Description || `Temperature ${idx + 1}`,
            type: "temperature",
            value: c,
            unit: "°C",
          });
        }
      });
    }

    // 4. Storage Drive Temperatures
    for (const d of wmi.diskTemps || []) {
      const temp = Number(d?.Temperature);
      if (Number.isFinite(temp) && temp > 0 && temp < 120) {
        sensors.push({
          name: "storage",
          label: d.Name ? `${d.Name} Temperature` : "Disk Temperature",
          type: "temperature",
          value: round(temp, 1),
          unit: "°C",
        });
      }
    }

    // 5. Fan Speeds (when LHM/HWiNFO didn't already supply fans)
    if (!sensors.some((s) => s.type === "fan")) {
      (wmi.dcimFans || []).forEach((f, idx) => {
        const base = Number(f?.CurrentReading);
        const mod = Number(f?.UnitModifier || 0);
        if (Number.isFinite(base)) {
          const rpm = Math.round(
            base * Math.pow(10, Number.isFinite(mod) ? mod : 0),
          );
          sensors.push({
            name: "dcim",
            label: f.ElementName || `Fan ${idx + 1}`,
            type: "fan",
            value: rpm,
            unit: "RPM",
          });
        }
      });

      (wmi.fans || []).forEach((f, idx) => {
        const rpm = Number(f?.DesiredSpeed);
        if (Number.isFinite(rpm) && rpm > 0) {
          sensors.push({
            name: "acpi",
            label: f.Name || f.Caption || f.Description || `Fan ${idx + 1}`,
            type: "fan",
            value: Math.round(rpm),
            unit: "RPM",
          });
        }
      });
    }

    // 6. CPU & SMBIOS Voltage Probes
    if (!sensors.some((s) => s.type === "voltage")) {
      (wmi.proc || []).forEach((p, idx) => {
        const volts = decodeWinProcessorVoltage(p?.CurrentVoltage);
        if (volts != null) {
          sensors.push({
            name: "cpu",
            label:
              (wmi.proc || []).length > 1
                ? `CPU ${idx} Core Voltage`
                : "CPU Core Voltage",
            type: "voltage",
            value: volts,
            unit: "V",
          });
        }
      });

      (wmi.vprobe || []).forEach((vp, idx) => {
        const mv = Number(vp?.CurrentReading);
        if (Number.isFinite(mv) && mv > 0) {
          sensors.push({
            name: "smbios",
            label: vp.Name || vp.Description || `Voltage ${idx + 1}`,
            type: "voltage",
            value: round(mv > 100 ? mv / 1000 : mv, 3),
            unit: "V",
          });
        }
      });
    }

    // 7. Battery Voltage, Power (W), and Current (A)
    const batList = Array.isArray(wmi.batStatus) ? wmi.batStatus : [];
    batList.forEach((b, idx) => {
      const mv = Number(b?.Voltage);
      const volts = Number.isFinite(mv) && mv > 0 ? mv / 1000 : null;
      if (volts != null) {
        sensors.push({
          name: "battery",
          label:
            batList.length > 1
              ? `Battery ${idx + 1} Voltage`
              : "Battery Voltage",
          type: "voltage",
          value: round(volts, 3),
          unit: "V",
        });
      }

      const rawRate = b?.Charging ? b?.ChargeRate : b?.DischargeRate;
      const mw = Number(rawRate);
      if (Number.isFinite(mw) && mw > 0 && mw < 500000) {
        const watts = mw / 1000;
        sensors.push({
          name: "battery",
          label: b?.Charging
            ? "Battery Charge Power"
            : "Battery Discharge Power",
          type: "power",
          value: round(watts, 3),
          unit: "W",
        });

        if (volts != null && volts > 0) {
          sensors.push({
            name: "battery",
            label: "Battery Current",
            type: "current",
            value: round(watts / volts, 3),
            unit: "A",
          });
        }
      }
    });

    // 8. System Power Meter
    for (const pm of wmi.powerMeters || []) {
      const mw = Number(pm?.Power);
      if (Number.isFinite(mw) && mw > 0 && mw < 2000000) {
        sensors.push({
          name: "powermeter",
          label: pm.Name || "System Power",
          type: "power",
          value: round(mw / 1000, 3),
          unit: "W",
        });
      }
    }
  }

  // Battery voltage fallback via systeminformation if root\wmi BatteryStatus wasn't readable
  if (!sensors.some((s) => s.name === "battery" && s.type === "voltage")) {
    const batArr = Array.isArray(batteries)
      ? batteries
      : batteries?.hasBattery
        ? [batteries]
        : [];
    const batVolt = Number(batArr[0]?.voltage);
    if (Number.isFinite(batVolt) && batVolt > 0) {
      sensors.push({
        name: "battery",
        label: "Battery Voltage",
        type: "voltage",
        value: round(batVolt, 3),
        unit: "V",
      });
    }
  }

  // 9. NVIDIA GPU Temperature & Power via nvidia-smi
  for (const nv of nvidiaSensors) {
    if (
      nv.type === "temperature" &&
      sensors.some(
        (s) =>
          /nvidia/i.test(`${s.name} ${s.label}`) && s.type === "temperature",
      )
    ) {
      continue;
    }
    sensors.push(nv);
  }

  return sensors;
}

// ------------------------------------------------------------------
// MAIN SENSOR SERVICE
// ------------------------------------------------------------------

async function getSensorInfo() {
  const platform = os.platform();

  if (platform !== "linux" && platform !== "win32") {
    return {
      available: false,
      platform,
      count: 0,
      sensors: [],
    };
  }

  try {
    const sensors =
      platform === "win32"
        ? await getWindowsSensors()
        : await getHwmonSensors();

    // Thermal zones are fallback only (Linux).
    if (
      platform === "linux" &&
      !sensors.some((sensor) => sensor.type === "temperature")
    ) {
      sensors.push(...(await getThermalSensors()));
    }

    return {
      available: sensors.length > 0,
      platform,
      count: sensors.length,
      sensors,
    };
  } catch (error) {
    return {
      available: false,
      platform,
      count: 0,
      sensors: [],
      error: error.message,
    };
  }
}

module.exports = {
  getSensorInfo,
};
