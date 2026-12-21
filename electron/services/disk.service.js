const si = require("systeminformation");
const { spawn } = require("child_process");

const isWindows = process.platform === "win32";

const safeCall = async (method) => {
  try {
    return await method();
  } catch (error) {
    return null;
  }
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const toNumber = (value) => {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

// Filesystems that aren't real user-facing storage
const IGNORED_FS_TYPES = new Set([
  "efivarfs",
  "tmpfs",
  "devtmpfs",
  "squashfs",
  "overlay",
  "proc",
  "sysfs",
  "cgroup",
  "cgroup2",
  "devpts",
  "ramfs",
]);

const isRealPartition = (p) =>
  p && p.size > 0 && !IGNORED_FS_TYPES.has(String(p.type).toLowerCase());

// ---- Disk activity --------------------------------------------------------

// Linux / macOS: systeminformation needs two samples to compute rates
const getUnixActivity = async () => {
  await safeCall(() => si.disksIO());
  await safeCall(() => si.fsStats());

  await sleep(1000);

  const [io, stats] = await Promise.all([
    safeCall(() => si.disksIO()),
    safeCall(() => si.fsStats()),
  ]);

  if (!io) return null;

  return {
    readIOPS: io.rIO_sec ?? null,
    writeIOPS: io.wIO_sec ?? null,
    totalIOPS: io.tIO_sec ?? null,
    readBytesPerSec: stats?.rx_sec ?? null,
    writeBytesPerSec: stats?.wx_sec ?? null,
    busyPercent: io.busyPercent ?? null,
    totalReads: io.rIO ?? null,
    totalWrites: io.wIO ?? null,
    totalBytesRead: stats?.rx ?? null,
    totalBytesWritten: stats?.wx ?? null,
  };
};

// ---- Windows persistent WMI/CIM worker ------------------------------------

let _winDiskWorker = null;
let _winDiskBusy = false;
let _winDiskCache = null;
let _winDiskIdleTimer = null;

function _stopWindowsDiskWorker() {
  if (_winDiskIdleTimer) {
    clearTimeout(_winDiskIdleTimer);
    _winDiskIdleTimer = null;
  }
  if (!_winDiskWorker) return;
  const worker = _winDiskWorker;
  _winDiskWorker = null;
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

function _scheduleWindowsDiskIdleStop() {
  if (_winDiskIdleTimer) clearTimeout(_winDiskIdleTimer);
  _winDiskIdleTimer = setTimeout(() => {
    if (!_winDiskBusy) {
      _stopWindowsDiskWorker();
    }
  }, 60000);
  if (typeof _winDiskIdleTimer.unref === "function") {
    _winDiskIdleTimer.unref();
  }
}

function _ensureWindowsDiskWorker() {
  if (_winDiskWorker && !_winDiskWorker.killed) {
    return _winDiskWorker;
  }

  const psScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq 'EXIT') { break }

  $perfFmt = $null
  $perfRaw = $null
  $storageDisks = @()

  try {
    $perfFmt = Get-CimInstance -ClassName Win32_PerfFormattedData_PerfDisk_PhysicalDisk -Filter "Name='_Total'" |
      Select-Object -First 1 DiskReadsPersec, DiskWritesPersec, DiskTransfersPersec, DiskReadBytesPersec, DiskWriteBytesPersec, PercentDiskTime
  } catch {}

  try {
    $perfRaw = Get-CimInstance -ClassName Win32_PerfRawData_PerfDisk_PhysicalDisk -Filter "Name='_Total'" |
      Select-Object -First 1 DiskReadsPersec, DiskWritesPersec, DiskReadBytesPersec, DiskWriteBytesPersec
  } catch {}

  try {
    $pds = @(Get-CimInstance -Namespace root\\Microsoft\\Windows\\Storage -ClassName MSFT_PhysicalDisk)
    foreach ($pd in $pds) {
      $temp = $null
      try {
        $rel = Get-CimAssociatedInstance -InputObject $pd -ResultClassName MSFT_StorageReliabilityCounter | Select-Object -First 1 Temperature
        if ($rel -and $null -ne $rel.Temperature -and [int]$rel.Temperature -gt 0 -and [int]$rel.Temperature -lt 120) {
          $temp = [int]$rel.Temperature
        }
      } catch {}

      $storageDisks += [PSCustomObject]@{
        DeviceId = $pd.DeviceId
        FriendlyName = $pd.FriendlyName
        SerialNumber = $pd.SerialNumber
        FirmwareVersion = $pd.FirmwareVersion
        MediaType = $pd.MediaType
        BusType = $pd.BusType
        HealthStatus = $pd.HealthStatus
        Temperature = $temp
      }
    }
  } catch {}

  $out = @{
    fmt = $perfFmt
    raw = $perfRaw
    disks = @($storageDisks)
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
    if (_winDiskWorker === worker) {
      _winDiskWorker = null;
    }
    if (worker._pendingReject) {
      const reject = worker._pendingReject;
      worker._pendingResolve = null;
      worker._pendingReject = null;
      reject(new Error("PowerShell disk worker exited"));
    }
  };

  worker.on("error", handleExit);
  worker.on("exit", handleExit);

  _winDiskWorker = worker;
  return worker;
}

async function queryWindowsDiskData() {
  if (_winDiskBusy) return _winDiskCache;

  _winDiskBusy = true;
  try {
    const worker = _ensureWindowsDiskWorker();
    const timeoutMs = worker._isWarm ? 4000 : 8000;

    const rawJson = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        worker._pendingResolve = null;
        worker._pendingReject = null;
        _stopWindowsDiskWorker();
        reject(new Error("PowerShell disk worker timeout"));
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
    _winDiskCache = parsed;
    _scheduleWindowsDiskIdleStop();
    return parsed;
  } catch {
    return _winDiskCache;
  } finally {
    _winDiskBusy = false;
  }
}

const formatWindowsActivity = (winData) => {
  const fmt = winData?.fmt;
  if (!fmt) return null;

  const raw = winData?.raw;
  const busy = toNumber(fmt.PercentDiskTime);

  return {
    readIOPS: toNumber(fmt.DiskReadsPersec),
    writeIOPS: toNumber(fmt.DiskWritesPersec),
    totalIOPS: toNumber(fmt.DiskTransfersPersec),
    readBytesPerSec: toNumber(fmt.DiskReadBytesPersec),
    writeBytesPerSec: toNumber(fmt.DiskWriteBytesPersec),
    busyPercent: busy != null ? Math.min(Math.max(busy, 0), 100) : null,
    totalReads: toNumber(raw?.DiskReadsPersec),
    totalWrites: toNumber(raw?.DiskWritesPersec),
    totalBytesRead: toNumber(raw?.DiskReadBytesPersec),
    totalBytesWritten: toNumber(raw?.DiskWriteBytesPersec),
  };
};

const WIN_BUS_TYPES = {
  3: "ATA",
  7: "USB",
  8: "RAID",
  11: "SATA",
  12: "SD",
  13: "MMC",
  17: "NVMe",
};

const WIN_HEALTH_STATUS = {
  0: "Ok",
  1: "Warning",
  2: "Critical",
};

function enrichWindowsDrive(drive, winDisks) {
  if (!Array.isArray(winDisks) || winDisks.length === 0) return drive;

  const idMatch = String(drive.device || "").match(/PHYSICALDRIVE(\d+)$/i);
  const match =
    (idMatch &&
      winDisks.find((w) => String(w?.DeviceId) === String(idMatch[1]))) ||
    winDisks.find(
      (w) =>
        w?.FriendlyName &&
        drive.name &&
        String(drive.name)
          .toLowerCase()
          .includes(String(w.FriendlyName).toLowerCase()),
    );

  if (!match) return drive;

  const busType = WIN_BUS_TYPES[Number(match.BusType)] || null;
  const mediaNum = Number(match.MediaType);
  const inferredType =
    busType === "NVMe"
      ? "NVMe"
      : mediaNum === 4
        ? "SSD"
        : mediaNum === 3
          ? "HD"
          : null;

  const smartFromWin = WIN_HEALTH_STATUS[Number(match.HealthStatus)] || null;
  const isUnknownSmart =
    !drive.smartStatus || /^unknown$/i.test(String(drive.smartStatus));

  return {
    ...drive,
    type:
      drive.type && !/^unknown$/i.test(String(drive.type))
        ? drive.type
        : inferredType || drive.type,
    interfaceType: drive.interfaceType || busType || null,
    firmware:
      drive.firmware ||
      (match.FirmwareVersion ? String(match.FirmwareVersion).trim() : null),
    serialNum:
      drive.serialNum ||
      (match.SerialNumber ? String(match.SerialNumber).trim() : null),
    smartStatus: isUnknownSmart
      ? smartFromWin || drive.smartStatus
      : drive.smartStatus,
    temperature: drive.temperature ?? match.Temperature ?? null,
  };
}

// ---- Main -----------------------------------------------------------------

const getDiskInfo = async () => {
  const [layout, partitions, blockDevices, activityOrWin] = await Promise.all([
    safeCall(() => si.diskLayout()),
    safeCall(() => si.fsSize()),
    safeCall(() => si.blockDevices()),
    isWindows ? safeCall(queryWindowsDiskData) : safeCall(getUnixActivity),
  ]);

  const winData = isWindows ? activityOrWin : null;
  const activity = isWindows ? formatWindowsActivity(winData) : activityOrWin;

  const drives = (layout || []).map((d) => {
    const mapped = {
      device: d.device,
      name: d.name,
      vendor: d.vendor,
      type: d.type, // SSD / HD / NVMe
      interfaceType: d.interfaceType,
      size: d.size,
      firmware: d.firmwareRevision,
      serialNum: d.serialNum, // consider omitting if exposed to clients
      smartStatus: d.smartStatus,
      temperature: d.temperature,
    };

    return isWindows ? enrichWindowsDrive(mapped, winData?.disks) : mapped;
  });

  const filesystems = (partitions || []).filter(isRealPartition).map((p) => ({
    fs: p.fs,
    type: p.type,
    mount: p.mount,
    size: p.size,
    used: p.used,
    available: p.available,
    usePercent:
      p.use ??
      (p.size > 0 && p.used != null
        ? Number(((p.used / p.size) * 100).toFixed(2))
        : null),
    readOnly: p.rw === false,
  }));

  const devices = (blockDevices || []).map((b) => ({
    name: b.name,
    type: b.type,
    fsType: b.fsType,
    mount: b.mount,
    size: b.size,
    label: b.label,
    model: b.model,
    removable: b.removable,
  }));

  return { drives, filesystems, devices, activity };
};

module.exports = { getDiskInfo };
