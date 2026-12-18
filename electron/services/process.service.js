const si = require("systeminformation");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFile } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);

const IS_LINUX = process.platform === "linux";
const IS_WINDOWS = process.platform === "win32";
const PROC_PATH = "/proc";
const DEFAULT_CLK_TCK = 100;
const DEFAULT_PAGE_SIZE = 4096;

// --------------------------------------------------
// INTERNAL CACHES & CPU DELTA STATE
// --------------------------------------------------

let cachedPageSize = DEFAULT_PAGE_SIZE;
let cachedBootTimeSec = null;
let cachedUsers = new Map();
let cachedUsersAt = 0;

// Stores previous Linux /proc snapshot for live CPU% deltas
let prevLinuxSample = null; // { totalTicks, procs: Map<pid, { procTicks }> }

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

function round(value, decimals = 2) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(num * factor) / factor;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function clean(value, fallback = null) {
  if (value === null || value === undefined || value === "") return fallback;
  const str = String(value).replace(/\s+/g, " ").trim();
  return str || fallback;
}

async function execCmd(command, args = [], options = {}) {
  const { timeout = 8000, maxBuffer = 16 * 1024 * 1024 } = options;
  const { stdout } = await execFileAsync(command, args, {
    timeout,
    maxBuffer,
    windowsHide: true,
    env: {
      ...process.env,
      LC_ALL: "C",
      LANG: "C",
    },
  });
  return stdout || "";
}

async function safeCall(fn, fallback = null) {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

function mapLinuxState(code = "") {
  const c = String(code).trim().toUpperCase();
  switch (c) {
    case "R":
      return "running";
    case "S":
    case "I":
      return "sleeping";
    case "D":
      return "blocked";
    case "Z":
      return "zombie";
    case "T":
    case "t":
      return "stopped";
    default:
      return "unknown";
  }
}

function normalizeState(raw = "") {
  const s = String(raw || "")
    .trim()
    .toLowerCase();
  if (!s) return "unknown";
  if (s === "r" || s.includes("run")) return "running";
  if (
    s === "s" ||
    s === "i" ||
    s.includes("sleep") ||
    s.includes("idle") ||
    s.includes("wait")
  ) {
    return "sleeping";
  }
  if (s === "d" || s.includes("block")) return "blocked";
  if (s === "z" || s.includes("zombie") || s.includes("defunct"))
    return "zombie";
  if (s === "t" || s.includes("stop") || s.includes("suspend"))
    return "stopped";
  return s;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getSystemMemoryStats() {
  const total = os.totalmem() || 0;
  const free = os.freemem() || 0;
  return {
    totalMemoryBytes: total,
    usedMemoryBytes: Math.max(0, total - free),
  };
}

function summarizeStates(processes) {
  let running = 0;
  let sleeping = 0;
  let blocked = 0;
  let zombie = 0;
  let stopped = 0;
  let unknown = 0;

  for (const proc of processes) {
    switch (proc.state) {
      case "running":
        running++;
        break;
      case "sleeping":
        sleeping++;
        break;
      case "blocked":
        blocked++;
        break;
      case "zombie":
        zombie++;
        break;
      case "stopped":
        stopped++;
        break;
      default:
        unknown++;
        break;
    }
  }

  return {
    total: processes.length,
    running,
    sleeping,
    blocked,
    zombie,
    stopped,
    unknown,
  };
}

// --------------------------------------------------
// LINUX: /etc/passwd UID -> USERNAME CACHE
// --------------------------------------------------

async function getLinuxUserMap() {
  const now = Date.now();
  if (cachedUsers.size > 0 && now - cachedUsersAt < 60_000) {
    return cachedUsers;
  }

  const map = new Map();
  try {
    const content = await fs.promises.readFile("/etc/passwd", "utf8");
    for (const line of content.split(/\r?\n/)) {
      if (!line || line.startsWith("#")) continue;
      const parts = line.split(":");
      if (parts.length >= 3) {
        const uid = parseInt(parts[2], 10);
        if (!Number.isNaN(uid)) {
          map.set(uid, parts[0]);
        }
      }
    }
  } catch {
    // ignore
  }

  cachedUsers = map;
  cachedUsersAt = now;
  return map;
}

// --------------------------------------------------
// LINUX: /proc COLLECTOR
// --------------------------------------------------

function parseProcStatCpuLine(statContent = "") {
  const firstLine = String(statContent).split(/\r?\n/)[0] || "";
  const parts = firstLine.trim().split(/\s+/);
  if (parts[0] !== "cpu") return null;

  let total = 0;
  // user nice system idle iowait irq softirq steal
  for (let i = 1; i < Math.min(parts.length, 9); i++) {
    const val = Number(parts[i]);
    if (Number.isFinite(val)) total += val;
  }

  let btime = null;
  const btimeMatch = String(statContent).match(/^btime\s+(\d+)/m);
  if (btimeMatch) btime = parseInt(btimeMatch[1], 10);

  return { totalTicks: total, btime };
}

function parsePidStat(raw = "") {
  const text = String(raw);
  const openIdx = text.indexOf("(");
  const closeIdx = text.lastIndexOf(")");
  if (openIdx === -1 || closeIdx === -1 || closeIdx <= openIdx) return null;

  const pid = parseInt(text.slice(0, openIdx).trim(), 10);
  if (Number.isNaN(pid)) return null;

  const comm = text.slice(openIdx + 1, closeIdx);
  const rest = text
    .slice(closeIdx + 2)
    .trim()
    .split(/\s+/);
  if (rest.length < 22) return null;

  const stateCode = rest[0];
  const parentPid = parseInt(rest[1], 10) || 0;
  const utime = Number(rest[11]) || 0;
  const stime = Number(rest[12]) || 0;
  const priority = parseInt(rest[15], 10);
  const nice = parseInt(rest[16], 10);
  const threads = parseInt(rest[17], 10) || 1;
  const startTicks = Number(rest[19]) || 0;
  const vsizeBytes = Number(rest[20]) || 0;
  const rssPages = Number(rest[21]) || 0;

  return {
    pid,
    parentPid,
    name: comm,
    state: mapLinuxState(stateCode),
    procTicks: utime + stime,
    priority: Number.isNaN(priority) ? null : priority,
    nice: Number.isNaN(nice) ? null : nice,
    threads,
    startTicks,
    vsizeBytes,
    rssBytes: Math.max(0, rssPages * cachedPageSize),
  };
}

function parsePidStatus(raw = "") {
  let uid = null;
  let vmRssBytes = null;
  let vmSizeBytes = null;

  for (const line of String(raw).split(/\r?\n/)) {
    if (line.startsWith("Uid:")) {
      const m = line.match(/^Uid:\s+(\d+)/);
      if (m) uid = parseInt(m[1], 10);
    } else if (line.startsWith("VmRSS:")) {
      const m = line.match(/^VmRSS:\s+(\d+)\s*kB/i);
      if (m) vmRssBytes = parseInt(m[1], 10) * 1024;
    } else if (line.startsWith("VmSize:")) {
      const m = line.match(/^VmSize:\s+(\d+)\s*kB/i);
      if (m) vmSizeBytes = parseInt(m[1], 10) * 1024;
    }
  }

  return { uid, vmRssBytes, vmSizeBytes };
}

function parseCmdline(raw = "") {
  if (!raw) return "";
  return String(raw).replace(/\0+/g, " ").replace(/\s+/g, " ").trim();
}

async function readLinuxSnapshotBasic() {
  const [statContent, entries] = await Promise.all([
    fs.promises.readFile(path.join(PROC_PATH, "stat"), "utf8"),
    fs.promises.readdir(PROC_PATH),
  ]);

  const cpuInfo = parseProcStatCpuLine(statContent);
  if (!cpuInfo) throw new Error("Failed to read /proc/stat");
  if (cpuInfo.btime) cachedBootTimeSec = cpuInfo.btime;

  const pids = entries.filter((entry) => /^\d+$/.test(entry));
  const procs = new Map();

  await Promise.all(
    pids.map(async (pidStr) => {
      try {
        const raw = await fs.promises.readFile(
          path.join(PROC_PATH, pidStr, "stat"),
          "utf8",
        );
        const parsed = parsePidStat(raw);
        if (parsed) procs.set(parsed.pid, parsed);
      } catch {
        // process exited during scan
      }
    }),
  );

  return {
    totalTicks: cpuInfo.totalTicks,
    procs,
  };
}

async function getLinuxProcesses() {
  const cpuCores = Math.max(1, os.cpus().length || 1);
  const { totalMemoryBytes, usedMemoryBytes } = getSystemMemoryStats();

  // First call baseline so CPU% is real immediately
  if (!prevLinuxSample) {
    prevLinuxSample = await readLinuxSnapshotBasic();
    await sleep(150);
  }

  const [current, userMap] = await Promise.all([
    readLinuxSnapshotBasic(),
    getLinuxUserMap(),
  ]);

  const totalDelta = current.totalTicks - prevLinuxSample.totalTicks;
  const prevProcs = prevLinuxSample.procs;

  const entries = [...current.procs.values()];
  const processes = await Promise.all(
    entries.map(async (proc) => {
      const pidDir = path.join(PROC_PATH, String(proc.pid));
      const [statusRaw, cmdlineRaw, exePath] = await Promise.all([
        fs.promises
          .readFile(path.join(pidDir, "status"), "utf8")
          .catch(() => ""),
        fs.promises
          .readFile(path.join(pidDir, "cmdline"), "utf8")
          .catch(() => ""),
        fs.promises.readlink(path.join(pidDir, "exe")).catch(() => null),
      ]);

      const statusInfo = statusRaw ? parsePidStatus(statusRaw) : {};
      const cmdline = parseCmdline(cmdlineRaw);
      const user =
        statusInfo.uid !== null && statusInfo.uid !== undefined
          ? userMap.get(statusInfo.uid) || String(statusInfo.uid)
          : "unknown";

      const memoryBytes = statusInfo.vmRssBytes ?? proc.rssBytes ?? 0;
      const memoryVirtualBytes = statusInfo.vmSizeBytes ?? proc.vsizeBytes ?? 0;
      const memoryPct =
        totalMemoryBytes > 0
          ? clamp((memoryBytes / totalMemoryBytes) * 100, 0, 100)
          : 0;

      const prevProc = prevProcs.get(proc.pid);
      let cpuPct = 0;
      if (prevProc && totalDelta > 0) {
        const procDelta = proc.procTicks - prevProc.procTicks;
        if (procDelta > 0) {
          cpuPct = clamp((procDelta / totalDelta) * 100, 0, 100);
        }
      }

      const started =
        cachedBootTimeSec && proc.startTicks >= 0
          ? new Date(
              (cachedBootTimeSec + proc.startTicks / DEFAULT_CLK_TCK) * 1000,
            ).toISOString()
          : null;

      return {
        pid: proc.pid,
        parentPid: proc.parentPid,
        name: clean(proc.name, "unknown"),
        user,
        state: proc.state,
        cpu: round(cpuPct, 2),
        cpuRaw: round(cpuPct * cpuCores, 2),
        memory: round(memoryPct, 2),
        memoryBytes,
        memoryRssBytes: memoryBytes,
        memoryVirtualBytes,
        threads: proc.threads,
        priority: proc.priority,
        nice: proc.nice,
        started,
        command: cmdline || proc.name,
        path: clean(exePath),
      };
    }),
  );

  const slimProcs = new Map();
  for (const [pid, proc] of current.procs) {
    slimProcs.set(pid, { procTicks: proc.procTicks });
  }
  prevLinuxSample = { totalTicks: current.totalTicks, procs: slimProcs };

  const counts = summarizeStates(processes);
  return {
    ...counts,
    platform: "linux",
    source: "procfs",
    timestamp: new Date().toISOString(),
    cpuCores,
    totalMemoryBytes,
    usedMemoryBytes,
    processes,
  };
}

// --------------------------------------------------
// WINDOWS: FAST BATCHED POWERSHELL CIM COLLECTOR
// --------------------------------------------------

const WINDOWS_PROCESS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$perfMap = @{}
Get-CimInstance -ClassName Win32_PerfFormattedData_PerfProc_Process | ForEach-Object {
  $id = [int]$_.IDProcess
  if ($id -gt 0 -and $_.Name -ne '_Total') {
    $perfMap[$id] = @{
      cpu = [double]$_.PercentProcessorTime
      wsPrivate = [double]$_.WorkingSetPrivate
    }
  }
}

$userMap = @{}
try {
  Get-Process -IncludeUserName | ForEach-Object {
    if ($_.Id -gt 0 -and $_.UserName) { $userMap[$_.Id] = [string]$_.UserName }
  }
} catch {}

$os = Get-CimInstance -ClassName Win32_OperatingSystem
$totalMemBytes = if ($os -and $os.TotalVisibleMemorySize) { [double]$os.TotalVisibleMemorySize * 1024 } else { 0 }

$list = Get-CimInstance -ClassName Win32_Process | Where-Object { $_.ProcessId -gt 0 } | ForEach-Object {
  $procId = [int]$_.ProcessId
  $perf = $perfMap[$procId]
  $started = $null
  if ($_.CreationDate) {
    try { $started = ([datetime]$_.CreationDate).ToUniversalTime().ToString('o') } catch {}
  }
  [PSCustomObject]@{
    pid         = $procId
    parentPid   = [int]$_.ParentProcessId
    name        = [string]$_.Name
    user        = if ($userMap.ContainsKey($procId)) { $userMap[$procId] } else { $null }
    cpuRaw      = if ($perf) { [double]$perf.cpu } else { 0 }
    memoryBytes = [double]$_.WorkingSetSize
    virtualBytes= [double]$_.VirtualSize
    privateBytes= if ($perf) { [double]$perf.wsPrivate } else { [double]$_.PrivatePageCount }
    threads     = [int]$_.ThreadCount
    priority    = [int]$_.Priority
    started     = $started
    command     = [string]$_.CommandLine
    path        = [string]$_.ExecutablePath
    status      = [string]$_.ExecutionState
  }
}

[PSCustomObject]@{
  totalMemoryBytes = $totalMemBytes
  processes        = @($list)
} | ConvertTo-Json -Depth 4 -Compress
`;

function parseWindowsProcesses(
  rawJson = "",
  cpuCores = Math.max(1, os.cpus().length || 1),
) {
  const payload =
    typeof rawJson === "string" ? JSON.parse(rawJson.trim()) : rawJson;
  const fallbackMem = getSystemMemoryStats();
  const totalMemoryBytes =
    Number(payload?.totalMemoryBytes) || fallbackMem.totalMemoryBytes || 0;
  const items = Array.isArray(payload?.processes)
    ? payload.processes
    : payload?.processes
      ? [payload.processes]
      : [];

  const processes = items
    .filter((item) => item && Number(item.pid) > 0 && item.name !== "_Total")
    .map((item) => {
      const cpuRaw = Math.max(0, Number(item.cpuRaw) || 0);
      const cpuPct = clamp(cpuRaw / cpuCores, 0, 100);
      const memoryBytes = Math.max(0, Number(item.memoryBytes) || 0);
      const memoryVirtualBytes = Math.max(0, Number(item.virtualBytes) || 0);
      const memoryPct =
        totalMemoryBytes > 0
          ? clamp((memoryBytes / totalMemoryBytes) * 100, 0, 100)
          : 0;
      const state = cpuRaw > 0.5 ? "running" : "sleeping";

      return {
        pid: Number(item.pid),
        parentPid: Number(item.parentPid) || 0,
        name: clean(item.name, "unknown"),
        user: clean(item.user, "Unknown"),
        state,
        cpu: round(cpuPct, 2),
        cpuRaw: round(cpuRaw, 2),
        memory: round(memoryPct, 2),
        memoryBytes,
        memoryRssBytes: memoryBytes,
        memoryVirtualBytes,
        threads: Number(item.threads) || null,
        priority: Number.isFinite(Number(item.priority))
          ? Number(item.priority)
          : null,
        nice: null,
        started: clean(item.started),
        command: clean(item.command) || clean(item.name, ""),
        path: clean(item.path),
      };
    });

  const counts = summarizeStates(processes);
  return {
    ...counts,
    platform: "win32",
    source: "windows-cim",
    timestamp: new Date().toISOString(),
    cpuCores,
    totalMemoryBytes,
    usedMemoryBytes: fallbackMem.usedMemoryBytes,
    processes,
  };
}

async function getWindowsProcesses() {
  const cpuCores = Math.max(1, os.cpus().length || 1);
  const encoded = Buffer.from(WINDOWS_PROCESS_SCRIPT, "utf16le").toString(
    "base64",
  );
  const stdout = await execCmd(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-EncodedCommand",
      encoded,
    ],
    { timeout: 12_000, maxBuffer: 20 * 1024 * 1024 },
  );
  return parseWindowsProcesses(stdout, cpuCores);
}

// --------------------------------------------------
// FALLBACK: SYSTEMINFORMATION (v5 + v4 SAFE)
// --------------------------------------------------

function normalizeSystemInformationResult(result, platform = os.platform()) {
  const cpuCores = Math.max(1, os.cpus().length || 1);
  const { totalMemoryBytes, usedMemoryBytes } = getSystemMemoryStats();

  const processes = (result?.list || []).map((item) => {
    const cpuRaw = Number(item.cpu ?? item.pcpu ?? 0);
    const cpuPct =
      platform === "linux" && cpuRaw > 100
        ? clamp(cpuRaw / cpuCores, 0, 100)
        : clamp(cpuRaw, 0, 100);

    const rssBytes =
      Number.isFinite(Number(item.memRss)) && Number(item.memRss) > 0
        ? Number(item.memRss) * 1024
        : totalMemoryBytes > 0 && Number(item.mem ?? item.pmem) > 0
          ? Math.round((Number(item.mem ?? item.pmem) / 100) * totalMemoryBytes)
          : 0;

    const virtualBytes =
      Number.isFinite(Number(item.memVsz)) && Number(item.memVsz) > 0
        ? Number(item.memVsz) * 1024
        : 0;

    const memoryPct = Number.isFinite(Number(item.mem ?? item.pmem))
      ? clamp(Number(item.mem ?? item.pmem), 0, 100)
      : totalMemoryBytes > 0
        ? clamp((rssBytes / totalMemoryBytes) * 100, 0, 100)
        : 0;

    return {
      pid: Number(item.pid),
      parentPid: Number(item.parentPid) || 0,
      name: clean(item.name, "unknown"),
      user: clean(item.user, "unknown"),
      state: normalizeState(item.state),
      cpu: round(cpuPct, 2),
      cpuRaw: round(cpuRaw, 2),
      memory: round(memoryPct, 2),
      memoryBytes: rssBytes,
      memoryRssBytes: rssBytes,
      memoryVirtualBytes: virtualBytes,
      threads: null,
      priority: Number.isFinite(Number(item.priority))
        ? Number(item.priority)
        : null,
      nice: Number.isFinite(Number(item.nice)) ? Number(item.nice) : null,
      started: clean(item.started),
      command: clean(item.command) || clean(item.name, ""),
      path: clean(item.path),
    };
  });

  const counts = summarizeStates(processes);
  return {
    ...counts,
    total: Number(result?.all) || counts.total,
    running: Number.isFinite(Number(result?.running))
      ? Number(result.running)
      : counts.running,
    sleeping: Number.isFinite(Number(result?.sleeping))
      ? Number(result.sleeping)
      : counts.sleeping,
    blocked: Number.isFinite(Number(result?.blocked))
      ? Number(result.blocked)
      : counts.blocked,
    platform,
    source: "systeminformation",
    timestamp: new Date().toISOString(),
    cpuCores,
    totalMemoryBytes,
    usedMemoryBytes,
    processes,
  };
}

async function getFallbackProcesses() {
  const result = await safeCall(() => si.processes(), null);
  if (!result) {
    const mem = getSystemMemoryStats();
    return {
      total: 0,
      running: 0,
      sleeping: 0,
      blocked: 0,
      zombie: 0,
      stopped: 0,
      unknown: 0,
      platform: os.platform(),
      source: "unavailable",
      timestamp: new Date().toISOString(),
      cpuCores: Math.max(1, os.cpus().length || 1),
      totalMemoryBytes: mem.totalMemoryBytes,
      usedMemoryBytes: mem.usedMemoryBytes,
      processes: [],
    };
  }
  return normalizeSystemInformationResult(result);
}

// --------------------------------------------------
// PUBLIC API
// --------------------------------------------------

async function getProcesses() {
  if (IS_LINUX) {
    const linuxData = await safeCall(() => getLinuxProcesses(), null);
    if (linuxData && linuxData.processes.length > 0) return linuxData;
  } else if (IS_WINDOWS) {
    const winData = await safeCall(() => getWindowsProcesses(), null);
    if (winData && winData.processes.length > 0) return winData;
  }

  return getFallbackProcesses();
}

async function getTopProcesses(limit = 10, sortBy = "cpu") {
  const result = await getProcesses();
  const safeLimit = Math.max(1, Math.min(Number(limit) || 10, 100));
  const field = sortBy === "memory" ? "memoryBytes" : "cpu";

  return [...result.processes]
    .sort(
      (a, b) =>
        (b[field] || 0) - (a[field] || 0) ||
        (b.memoryBytes || 0) - (a.memoryBytes || 0),
    )
    .slice(0, safeLimit);
}

async function getProcessById(pid) {
  const processId = Number(pid);
  if (!Number.isSafeInteger(processId) || processId <= 0) return null;

  const result = await getProcesses();
  return result.processes.find((item) => item.pid === processId) || null;
}

async function terminateProcess(pid, options = {}) {
  const processId = Number(pid);
  const force = options?.force === true;

  const protectedPids = new Set([0, 1, process.pid]);
  if (IS_WINDOWS) protectedPids.add(4); // Windows "System" process

  if (
    !Number.isSafeInteger(processId) ||
    processId < 0 ||
    protectedPids.has(processId)
  ) {
    throw new Error("Invalid or protected process ID");
  }

  const existing = await getProcessById(processId);
  if (!existing) {
    throw new Error("Process not found");
  }

  try {
    if (IS_WINDOWS) {
      const args = ["/PID", String(processId), "/T"];
      if (force) args.push("/F");
      await execCmd("taskkill.exe", args, { timeout: 5000 });
    } else {
      process.kill(processId, force ? "SIGKILL" : "SIGTERM");
    }

    return {
      success: true,
      pid: processId,
      name: existing.name,
      signal: force ? "SIGKILL" : "SIGTERM",
      message: force
        ? "Process forcefully terminated"
        : "Termination signal sent",
    };
  } catch (error) {
    if (error.code === "EPERM" || /access is denied/i.test(error.message)) {
      throw new Error("Permission denied");
    }
    if (error.code === "ESRCH" || /not found/i.test(error.message)) {
      throw new Error("Process has already exited");
    }
    throw new Error(error.message || "Failed to terminate process");
  }
}

module.exports = {
  getProcesses,
  getTopProcesses,
  getProcessById,
  terminateProcess,
};
