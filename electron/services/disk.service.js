const si = require("systeminformation");
const { execFile } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);
const isWindows = process.platform === "win32";

const safeCall = async (method) => {
  try {
    return await method();
  } catch (error) {
    return null;
  }
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

// Windows: CIM performance counters (locale independent)
const getWindowsActivity = async () => {
  const script = `
    Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk -Filter "Name='_Total'" |
    Select-Object DiskReadsPersec, DiskWritesPersec, DiskTransfersPersec,
                  DiskReadBytesPersec, DiskWriteBytesPersec, PercentDiskTime |
    ConvertTo-Json`;
  try {
    const { stdout } = await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      { timeout: 8000, windowsHide: true },
    );
    const d = JSON.parse(stdout);
    return {
      readIOPS: d.DiskReadsPersec,
      writeIOPS: d.DiskWritesPersec,
      totalIOPS: d.DiskTransfersPersec,
      readBytesPerSec: d.DiskReadBytesPersec,
      writeBytesPerSec: d.DiskWriteBytesPersec,
      busyPercent: Math.min(d.PercentDiskTime, 100),
      totalReads: null,
      totalWrites: null,
      totalBytesRead: null,
      totalBytesWritten: null,
    };
  } catch (e) {
    return null;
  }
};

const getActivity = () =>
  isWindows ? getWindowsActivity() : getUnixActivity();

// ---- Main -----------------------------------------------------------------

const getDiskInfo = async () => {
  const [layout, partitions, blockDevices, activity] = await Promise.all([
    safeCall(() => si.diskLayout()),
    safeCall(() => si.fsSize()),
    safeCall(() => si.blockDevices()),
    safeCall(getActivity),
  ]);

  const drives = (layout || []).map((d) => ({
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
  }));

  const filesystems = (partitions || []).filter(isRealPartition).map((p) => ({
    fs: p.fs,
    type: p.type,
    mount: p.mount,
    size: p.size,
    used: p.used,
    available: p.available,
    usePercent: p.use,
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
