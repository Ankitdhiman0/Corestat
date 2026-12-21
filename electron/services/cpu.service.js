const si = require("systeminformation");
const { spawn } = require("child_process");

async function safeQuery(method, fallback = null) {
  try {
    if (typeof si[method] !== "function") return fallback;

    const result = await si[method]();
    return result ?? fallback;
  } catch (error) {
    console.warn(`[CPU Service] ${method} failed:`, error.message);
    return fallback;
  }
}

// ------------------------------------------------------------------
// WINDOWS CPU SENSOR HELPERS (ONLY USED ON WIN32)
// ------------------------------------------------------------------

let _winCpuWorker = null;
let _winCpuBusy = false;
let _winCpuCache = null;
let _winCpuIdleTimer = null;

function _stopWindowsCpuWorker() {
  if (_winCpuIdleTimer) {
    clearTimeout(_winCpuIdleTimer);
    _winCpuIdleTimer = null;
  }
  if (!_winCpuWorker) return;
  const worker = _winCpuWorker;
  _winCpuWorker = null;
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

function _scheduleWindowsCpuIdleStop() {
  if (_winCpuIdleTimer) clearTimeout(_winCpuIdleTimer);
  _winCpuIdleTimer = setTimeout(() => {
    if (!_winCpuBusy) {
      _stopWindowsCpuWorker();
    }
  }, 60000);
  if (typeof _winCpuIdleTimer.unref === "function") {
    _winCpuIdleTimer.unref();
  }
}

function _ensureWindowsCpuWorker() {
  if (_winCpuWorker && !_winCpuWorker.killed) {
    return _winCpuWorker;
  }

  const psScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq 'EXIT') { break }

  $proc = @()
  $cs = @()
  $tz = @()
  $acpi = @()
  $tprobe = @()
  $vprobe = @()
  $fans = @()
  $dcimFans = @()
  $hwinfoFans = @()
  $hwm = @()
  $hwmSource = $null

  try {
    $proc = @(Get-CimInstance -ClassName Win32_Processor | Select-Object CurrentVoltage, VirtualizationFirmwareEnabled, VMMonitorModeExtensions, SecondLevelAddressTranslationExtensions)
  } catch {}

  try {
    $cs = @(Get-CimInstance -ClassName Win32_ComputerSystem | Select-Object HypervisorPresent)
  } catch {}

  try {
    $tz = @(Get-CimInstance -ClassName Win32_PerfFormattedData_Counters_ThermalZoneInformation | Select-Object Name, Temperature, HighPrecisionTemperature)
  } catch {}

  try {
    $acpi = @(Get-CimInstance -Namespace root\\wmi -ClassName MSAcpi_ThermalZoneTemperature | Select-Object InstanceName, CurrentTemperature)
  } catch {}

  try {
    $tprobe = @(Get-CimInstance -ClassName Win32_TemperatureProbe | Select-Object Name, Description, CurrentReading)
  } catch {}

  try {
    $vprobe = @(Get-CimInstance -ClassName Win32_VoltageProbe | Select-Object Name, Description, CurrentReading)
  } catch {}

  try {
    $fans = @(Get-CimInstance -ClassName Win32_Fan | Select-Object Name, Caption, Description, DesiredSpeed, Status)
  } catch {}

  try {
    $dcimFans = @(Get-CimInstance -Namespace root\\dcim\\sysman -ClassName DCIM_NumericSensor | Where-Object { $_.SensorType -eq 5 } | Select-Object ElementName, CurrentReading, UnitModifier)
  } catch {}

  try {
    foreach ($regPath in @('HKCU:\\Software\\HWiNFO64\\VSB', 'HKCU:\\Software\\HWiNFO32\\VSB')) {
      if (Test-Path $regPath) {
        $props = Get-ItemProperty -Path $regPath
        $names = $props.PSObject.Properties.Name
        foreach ($n in $names) {
          if ($n -match '^Value(\\d+)$') {
            $idx = $Matches[1]
            $valStr = [string]$props.$n
            if ($valStr -match 'RPM') {
              $lbl = [string]$props.("Label$idx")
              $rawVal = $props.("ValueRaw$idx")
              $hwinfoFans += [PSCustomObject]@{ Label = $lbl; Value = $valStr; Raw = $rawVal; Index = $idx }
            }
          }
        }
      }
    }
  } catch {}

  try {
    $hwm = @(Get-CimInstance -Namespace root\\LibreHardwareMonitor -ClassName Sensor | Where-Object { $_.SensorType -in @('Temperature', 'Fan', 'Control', 'Voltage') } | Select-Object Name, SensorType, Value, Parent, Identifier)
    if ($hwm.Count -gt 0) { $hwmSource = 'LibreHardwareMonitor' }
  } catch {}

  if ($hwm.Count -eq 0) {
    try {
      $hwm = @(Get-CimInstance -Namespace root\\OpenHardwareMonitor -ClassName Sensor | Where-Object { $_.SensorType -in @('Temperature', 'Fan', 'Control', 'Voltage') } | Select-Object Name, SensorType, Value, Parent, Identifier)
      if ($hwm.Count -gt 0) { $hwmSource = 'OpenHardwareMonitor' }
    } catch {}
  }

  $out = @{
    proc = @($proc)
    cs = @($cs)
    tz = @($tz)
    acpi = @($acpi)
    tprobe = @($tprobe)
    vprobe = @($vprobe)
    fans = @($fans)
    dcimFans = @($dcimFans)
    hwinfoFans = @($hwinfoFans)
    hwm = @($hwm)
    hwmSource = $hwmSource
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

  // Do not prevent Node/Electron from exiting cleanly.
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
    if (_winCpuWorker === worker) {
      _winCpuWorker = null;
    }
    if (worker._pendingReject) {
      const reject = worker._pendingReject;
      worker._pendingResolve = null;
      worker._pendingReject = null;
      reject(new Error("PowerShell CPU worker exited"));
    }
  };

  worker.on("error", handleExit);
  worker.on("exit", handleExit);

  _winCpuWorker = worker;
  return worker;
}

function _toCelsius(raw, unitHint = "auto") {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;

  let c = null;
  if (unitHint === "tenthsK") {
    c = num / 10 - 273.15;
  } else if (unitHint === "celsius") {
    c = num;
  } else if (unitHint === "tenthsC") {
    c = num > 1500 ? num / 10 - 273.15 : num > 150 ? num / 10 : num;
  } else {
    if (num > 1000) {
      c = num / 10 - 273.15;
    } else if (num > 150 && num < 500) {
      c = num - 273.15;
    }
  }

  if (c == null || !Number.isFinite(c)) return null;
  // Filter out dummy/unpopulated ACPI readings (e.g. 0 C / 273 K).
  if (c <= 5 || c > 130) return null;
  return Number(c.toFixed(1));
}

function _decodeSmbiosVoltage(raw) {
  const v = Number(raw);
  if (!Number.isFinite(v) || v <= 0) return null;

  // Millivolts (e.g. 1150 mV)
  if (v >= 500 && v <= 2500) {
    return Number((v / 1000).toFixed(3));
  }
  // SMBIOS Type 4 bit-7 format: bit 7 set => (v & 0x7F) / 10 V
  if ((v & 0x80) !== 0 && v < 256) {
    const volts = (v & 0x7f) / 10;
    return volts > 0 && volts <= 5 ? Number(volts.toFixed(2)) : null;
  }
  // Tenths of a volt directly (e.g. 8 => 0.8V, 12 => 1.2V)
  if (v >= 5 && v <= 30) {
    return Number((v / 10).toFixed(2));
  }
  // Legacy SMBIOS voltage capability flags
  if (v === 1) return 5.0;
  if (v === 2) return 3.3;
  if (v === 4) return 2.9;

  return null;
}

async function _queryWindowsCPUExtras() {
  if (_winCpuBusy) return _winCpuCache;

  _winCpuBusy = true;
  try {
    const worker = _ensureWindowsCpuWorker();
    const timeoutMs = worker._isWarm ? 4000 : 8000;

    const rawJson = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        worker._pendingResolve = null;
        worker._pendingReject = null;
        _stopWindowsCpuWorker();
        reject(new Error("PowerShell CPU worker timeout"));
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
    _winCpuCache = parsed;
    _scheduleWindowsCpuIdleStop();
    return parsed;
  } catch {
    return _winCpuCache;
  } finally {
    _winCpuBusy = false;
  }
}

async function enrichWindowsCPU({ info, temperature, fans }) {
  const winData = await _queryWindowsCPUExtras();
  if (!winData) return { info, temperature, fans };

  const enrichedInfo = { ...info };
  const enrichedTemp = {
    main: temperature.main ?? null,
    max: temperature.max ?? null,
    cores: Array.isArray(temperature.cores) ? [...temperature.cores] : [],
    socket: Array.isArray(temperature.socket) ? [...temperature.socket] : [],
    chipset: temperature.chipset ?? null,
  };
  let enrichedFans = Array.isArray(fans) ? [...fans] : [];

  const procs = winData.proc || [];
  const csList = winData.cs || [];
  const hwm = winData.hwm || [];
  const hwmSource = winData.hwmSource || "LibreHardwareMonitor";

  // 1. Virtualization
  if (enrichedInfo.virtualization !== true) {
    const fwEnabled = procs.some(
      (p) => p?.VirtualizationFirmwareEnabled === true,
    );
    const hypervisor = csList.some((c) => c?.HypervisorPresent === true);
    const fwExplicitFalse = procs.some(
      (p) => p?.VirtualizationFirmwareEnabled === false,
    );

    if (fwEnabled || hypervisor) {
      enrichedInfo.virtualization = true;
    } else if (fwExplicitFalse && !hypervisor) {
      enrichedInfo.virtualization = false;
    }
  }

  // 2. Voltage (prefer LibreHardwareMonitor live VCore -> Win32_VoltageProbe -> Win32_Processor.CurrentVoltage)
  const hasExistingVoltage =
    enrichedInfo.voltage !== undefined &&
    enrichedInfo.voltage !== null &&
    String(enrichedInfo.voltage).trim() !== "";

  if (!hasExistingVoltage) {
    const lhmVolt = hwm.find(
      (s) =>
        s?.SensorType === "Voltage" &&
        /cpu\s*core|vcore|core\s*voltage|cpu\s*vid/i.test(
          String(s.Name || ""),
        ) &&
        Number.isFinite(Number(s.Value)) &&
        Number(s.Value) > 0,
    );

    if (lhmVolt) {
      enrichedInfo.voltage = String(Number(Number(lhmVolt.Value).toFixed(3)));
    } else {
      const vprobe = (winData.vprobe || []).find(
        (v) =>
          Number.isFinite(Number(v?.CurrentReading)) &&
          Number(v.CurrentReading) > 0,
      );
      if (vprobe) {
        const mv = Number(vprobe.CurrentReading);
        enrichedInfo.voltage = String(
          Number((mv > 100 ? mv / 1000 : mv).toFixed(3)),
        );
      } else {
        for (const p of procs) {
          const decoded = _decodeSmbiosVoltage(p?.CurrentVoltage);
          if (decoded != null) {
            enrichedInfo.voltage = String(decoded);
            break;
          }
        }
      }
    }
  }

  // 3. Temperatures (LibreHardwareMonitor/OHM -> MSAcpi_ThermalZone -> ThermalZoneInformation -> Win32_TemperatureProbe)
  const lhmTemps = hwm.filter(
    (s) =>
      s?.SensorType === "Temperature" && _toCelsius(s.Value, "celsius") != null,
  );

  if (lhmTemps.length > 0) {
    const coreSensors = lhmTemps.filter((s) =>
      /cpu\s*core\s*#?\d+|core\s*#?\d+/i.test(String(s.Name || "")),
    );
    const pkgSensor = lhmTemps.find((s) =>
      /cpu\s*package|core\s*(max|average)|tctl|tdie/i.test(
        String(s.Name || ""),
      ),
    );
    const chipsetSensor = lhmTemps.find((s) =>
      /chipset|pch|motherboard|system|systin/i.test(String(s.Name || "")),
    );

    if (enrichedTemp.cores.length === 0 && coreSensors.length > 0) {
      enrichedTemp.cores = coreSensors.map((s) =>
        _toCelsius(s.Value, "celsius"),
      );
    }
    if (enrichedTemp.main == null) {
      if (pkgSensor) {
        enrichedTemp.main = _toCelsius(pkgSensor.Value, "celsius");
      } else if (enrichedTemp.cores.length > 0) {
        const sum = enrichedTemp.cores.reduce((a, b) => a + b, 0);
        enrichedTemp.main = Number(
          (sum / enrichedTemp.cores.length).toFixed(1),
        );
      }
    }
    if (enrichedTemp.chipset == null && chipsetSensor) {
      enrichedTemp.chipset = _toCelsius(chipsetSensor.Value, "celsius");
    }
  }

  // Fallback to WMI ACPI / ThermalZoneInformation / TemperatureProbe
  if (enrichedTemp.main == null || enrichedTemp.chipset == null) {
    const zoneReadings = [];

    for (const acpi of winData.acpi || []) {
      const c = _toCelsius(acpi?.CurrentTemperature, "tenthsK");
      if (c != null) {
        zoneReadings.push({ name: String(acpi.InstanceName || ""), temp: c });
      }
    }

    for (const tz of winData.tz || []) {
      const c =
        _toCelsius(tz?.HighPrecisionTemperature, "tenthsK") ??
        _toCelsius(tz?.Temperature, "auto");
      if (c != null) {
        zoneReadings.push({ name: String(tz.Name || ""), temp: c });
      }
    }

    for (const tp of winData.tprobe || []) {
      const c = _toCelsius(tp?.CurrentReading, "tenthsC");
      if (c != null) {
        zoneReadings.push({
          name: String(tp.Name || tp.Description || ""),
          temp: c,
        });
      }
    }

    if (zoneReadings.length > 0) {
      const chipsetZone = zoneReadings.find((z) =>
        /pch|chipset|tz01|sys|mb|board|amb/i.test(z.name),
      );
      const cpuZones = zoneReadings.filter((z) => z !== chipsetZone);

      if (enrichedTemp.main == null) {
        const primary = cpuZones[0] || zoneReadings[0];
        if (primary) {
          enrichedTemp.main = primary.temp;
        }
      }

      if (enrichedTemp.chipset == null) {
        if (chipsetZone) {
          enrichedTemp.chipset = chipsetZone.temp;
        } else if (cpuZones.length > 1) {
          enrichedTemp.chipset = cpuZones[1].temp;
        }
      }

      if (enrichedTemp.socket.length === 0 && enrichedTemp.main != null) {
        enrichedTemp.socket = [enrichedTemp.main];
      }
    }
  }

  // Compute Maximum Temperature if missing
  if (enrichedTemp.max == null) {
    const allTemps = [
      enrichedTemp.main,
      enrichedTemp.chipset,
      ...enrichedTemp.cores,
      ...enrichedTemp.socket,
    ].filter((t) => typeof t === "number" && Number.isFinite(t));

    if (allTemps.length > 0) {
      enrichedTemp.max = Math.max(...allTemps);
    }
  }

  // 4. Fans (check if si.fans() actually provided any non-null rpm/pwm)
  const hasLiveFanData = enrichedFans.some(
    (f) => f?.rpm != null || f?.pwm != null,
  );

  if (!hasLiveFanData) {
    const resolvedFans = [];

    // Source A: LibreHardwareMonitor / OpenHardwareMonitor
    const lhmFans = hwm.filter(
      (s) =>
        s?.SensorType === "Fan" &&
        Number.isFinite(Number(s.Value)) &&
        Number(s.Value) >= 0,
    );
    const lhmControls = hwm.filter(
      (s) =>
        s?.SensorType === "Control" &&
        Number.isFinite(Number(s.Value)) &&
        Number(s.Value) >= 0,
    );

    if (lhmFans.length > 0) {
      lhmFans.forEach((f, idx) => {
        const rpm = Math.round(Number(f.Value));
        const ctrl =
          lhmControls.find(
            (c) =>
              (c.Name && f.Name && c.Name === f.Name) ||
              (c.Parent && f.Parent && c.Parent === f.Parent),
          ) || lhmControls[idx];
        const pwm = ctrl ? Math.round(Number(ctrl.Value)) : null;

        resolvedFans.push({
          id: f.Identifier || `${hwmSource} ${idx}`,
          label: f.Name || "System Fan",
          rpm,
          pwm,
          source: hwmSource,
        });
      });
    }

    // Source B: HWiNFO64 / HWiNFO32 Shared Memory Registry
    if (resolvedFans.length === 0 && (winData.hwinfoFans || []).length > 0) {
      winData.hwinfoFans.forEach((f, idx) => {
        const rawNum = Number(f?.Raw);
        const match = String(f?.Value || "").match(/([\d.]+)/);
        const rpm = Number.isFinite(rawNum)
          ? Math.round(rawNum)
          : match
            ? Math.round(Number(match[1]))
            : null;
        if (rpm != null) {
          resolvedFans.push({
            id: `hwinfo ${f.Index ?? idx}`,
            label: f.Label || "System Fan",
            rpm,
            pwm: null,
            source: "HWiNFO",
          });
        }
      });
    }

    // Source C: Dell Command | Monitor (root\dcim\sysman)
    if (resolvedFans.length === 0 && (winData.dcimFans || []).length > 0) {
      winData.dcimFans.forEach((f, idx) => {
        const base = Number(f?.CurrentReading);
        const mod = Number(f?.UnitModifier || 0);
        if (Number.isFinite(base)) {
          const rpm = Math.round(
            base * Math.pow(10, Number.isFinite(mod) ? mod : 0),
          );
          resolvedFans.push({
            id: `root\\dcim\\sysman ${idx}`,
            label: f.ElementName || "System Fan",
            rpm,
            pwm: null,
            source: "DCIM_NumericSensor",
          });
        }
      });
    }

    // Source D: Win32_Fan (only replace placeholder if DesiredSpeed is populated)
    if (resolvedFans.length === 0) {
      (winData.fans || []).forEach((f, idx) => {
        const rpm = Number(f?.DesiredSpeed);
        if (Number.isFinite(rpm) && rpm > 0) {
          resolvedFans.push({
            id: `root\\cimv2 ${idx}`,
            label: f.Name || f.Caption || f.Description || "System Fan",
            rpm: Math.round(rpm),
            pwm: null,
            source: "Win32_Fan",
          });
        }
      });
    }

    if (resolvedFans.length > 0) {
      enrichedFans = resolvedFans;
    }
  }

  return {
    info: enrichedInfo,
    temperature: enrichedTemp,
    fans: enrichedFans,
  };
}

// ------------------------------------------------------------------
// MAIN CPU SERVICE
// ------------------------------------------------------------------

async function getCPUInfo() {
  const isWin = process.platform === "win32";
  const loadMethod =
    isWin &&
    typeof si.cpuCurrentLoad !== "function" &&
    typeof si.currentLoad === "function"
      ? "currentLoad"
      : "cpuCurrentLoad";

  const [info, speed, load, temperature, cache, flags, fans, fullLoad] =
    await Promise.all([
      safeQuery("cpu", {}),
      safeQuery("cpuCurrentSpeed", {}),
      safeQuery(loadMethod, {}),
      safeQuery("cpuTemperature", {}),
      safeQuery("cpuCache", {}),
      safeQuery("cpuFlags", ""),
      safeQuery("fans", []),
      safeQuery("fullLoad", null),
    ]);

  let resolvedInfo = info;
  let resolvedTemp = temperature;
  let resolvedFans = fans;

  if (isWin) {
    const enriched = await enrichWindowsCPU({
      info,
      temperature,
      fans,
    });
    resolvedInfo = enriched.info;
    resolvedTemp = enriched.temperature;
    resolvedFans = enriched.fans;
  }

  // CPU frequency information
  const currentSpeed = {
    min: speed.min ?? null,
    max: speed.max ?? null,
    avg: speed.avg ?? null,
    cores: speed.cores ?? [],
  };

  // CPU utilization information
  const cpuLoad = {
    average: load.avgLoad ?? null,
    total: load.currentLoad ?? 0,
    user: load.currentLoadUser ?? 0,
    system: load.currentLoadSystem ?? 0,
    idle: load.currentLoadIdle ?? 0,
    nice: load.currentLoadNice ?? 0,
    iowait: load.currentLoadIowait ?? 0,
    irq: load.currentLoadIrq ?? 0,
    steal: load.currentLoadSteal ?? 0,
    guest: load.currentLoadGuest ?? 0,
  };

  // Individual logical processor utilization
  const perCore = (load.cpus || []).map((core, index) => ({
    core: index,
    usage: core.load ?? 0,
    user: core.loadUser ?? 0,
    system: core.loadSystem ?? 0,
    idle: core.loadIdle ?? 0,
    iowait: core.loadIowait ?? 0,
    irq: core.loadIrq ?? 0,
    coreId: core.coreId ?? null,
    socketId: core.socketId ?? null,
  }));

  // CPU temperature information
  const cpuTemperature = {
    main: resolvedTemp.main ?? null,
    max: resolvedTemp.max ?? null,
    cores: resolvedTemp.cores ?? [],
    socket: resolvedTemp.socket ?? [],
    chipset: resolvedTemp.chipset ?? null,
  };

  // CPU cache information
  const cpuCache = {
    l1d: cache.l1d ?? null,
    l1i: cache.l1i ?? null,
    l2: cache.l2 ?? null,
    l3: cache.l3 ?? null,
  };

  // Preserve existing CPU information fields
  return {
    ...resolvedInfo,

    // Existing fields for frontend compatibility
    currentSpeed: currentSpeed.avg,
    usage: cpuLoad.total,
    user: cpuLoad.user,
    system: cpuLoad.system,
    idle: cpuLoad.idle,
    perCore,

    // Extended CPU information
    speedInfo: currentSpeed,
    loadInfo: cpuLoad,
    temperature: cpuTemperature,
    cache: cpuCache,
    flags: flags || resolvedInfo.flags || "",
    fans: resolvedFans || [],
    fullLoad,
  };
}

module.exports = { getCPUInfo };
