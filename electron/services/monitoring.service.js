const si = require("systeminformation");
const os = require("os");
const EventEmitter = require("events");
const { execFile, spawn } = require("child_process");
const { promisify } = require("util");
const { getGPUInfo } = require("./gpu.service");

const execFileAsync = promisify(execFile);

class MonitoringService extends EventEmitter {
  constructor() {
    super();

    this.interval = null;
    this.intervalMs = 1000;
    this.isCollecting = false;

    this.snapshot = null;
    this.history = [];
    this.maxHistory = 3600;

    // Information that does not need frequent updates.
    this.hardware = null;
    this.osInfo = null;
    this.interfaces = [];
    this.storage = [];

    // Windows-specific GPU helper state.
    this._winNvidiaSmiCmd = undefined;
    this._winPsWorker = null;
    this._winPsBusy = false;
    this._winPerfCache = null;
  }

  // INITIALIZE

  async initialize() {
    const [
      cpu,
      memory,
      graphics,
      motherboard,
      bios,
      osInfo,
      interfaces,
      storage,
    ] = await Promise.all([
      si.cpu(),
      si.memLayout(),
      si.graphics(),
      si.baseboard(),
      si.bios(),
      si.osInfo(),
      si.networkInterfaces(),
      si.fsSize(),
    ]);

    this.osInfo = osInfo;
    this.interfaces = interfaces;
    this.storage = storage;

    const display =
      graphics.displays?.find((item) => item.main) || graphics.displays?.[0];

    this.hardware = {
      processor: {
        manufacturer: cpu.manufacturer || null,
        brand: cpu.brand || null,
        model: cpu.model || null,
        cores: cpu.cores ?? null,
        physicalCores: cpu.physicalCores ?? null,
        speed: cpu.speed ?? null,
      },

      memory: {
        modules: memory.map((item) => ({
          size: item.size ?? null,
          type: item.type || null,
          clockSpeed: item.clockSpeed ?? null,
          manufacturer: item.manufacturer || null,
          partNum: item.partNum || null,
        })),
      },

      graphics: (graphics.controllers || []).map((item) => ({
        name: item.model || item.name || null,
        vendor: item.vendor || null,
        vram: item.vram ?? null,
        vramDynamic: item.vramDynamic ?? null,
      })),

      motherboard: {
        manufacturer: motherboard.manufacturer || null,
        model: motherboard.model || null,
        version: motherboard.version || null,
      },

      bios: {
        vendor: bios.vendor || null,
        version: bios.version || null,
        releaseDate: bios.releaseDate || null,
      },

      primaryDisplay: display
        ? {
            model: display.model || "not known",
            resolution:
              display.resolutionX && display.resolutionY
                ? `${display.resolutionX}x${display.resolutionY}`
                : null,
            refreshRate: display.refreshRate ?? null,
          }
        : "unavailable",
    };
  }

  // WINDOWS GPU HELPERS (ONLY USED ON WIN32)

  _parseWinNumber(value) {
    if (value == null) return null;
    const str = String(value).trim();
    if (!str || /n\/a|not supported|unknown/i.test(str)) return null;
    const num = Number(str);
    return Number.isFinite(num) ? num : null;
  }

  async _getWindowsNvidiaSmi() {
    if (this._winNvidiaSmiCmd === null) return [];

    const candidates = this._winNvidiaSmiCmd
      ? [this._winNvidiaSmiCmd]
      : [
          "nvidia-smi",
          "C:\\Windows\\System32\\nvidia-smi.exe",
          "C:\\Program Files\\NVIDIA Corporation\\NVSMI\\nvidia-smi.exe",
        ];

    const args = [
      "--query-gpu=index,name,utilization.gpu,memory.total,memory.used,memory.free,temperature.gpu,clocks.current.graphics,fan.speed",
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
        this._winNvidiaSmiCmd = cmd;
        break;
      } catch (err) {
        if (err && err.code === "ENOENT") {
          continue;
        }
        return [];
      }
    }

    if (!stdout) {
      if (this._winNvidiaSmiCmd === undefined) {
        this._winNvidiaSmiCmd = null;
      }
      return [];
    }

    return stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.split(",").map((p) => p.trim());
        const [
          idx,
          name,
          util,
          memTotal,
          memUsed,
          memFree,
          temp,
          clockCore,
          fanSpeed,
        ] = parts;

        const usageRaw = this._parseWinNumber(util);
        const memoryTotal = this._parseWinNumber(memTotal);
        const memoryUsed = this._parseWinNumber(memUsed);
        const memoryFree = this._parseWinNumber(memFree);
        const temperature = this._parseWinNumber(temp);

        return {
          index: this._parseWinNumber(idx),
          name: name || "NVIDIA GPU",
          usage:
            usageRaw != null
              ? Number(Math.max(0, Math.min(100, usageRaw)).toFixed(2))
              : null,
          usageSource: usageRaw != null ? "nvidia-smi" : null,
          memoryTotal,
          memoryUsed,
          memoryFree:
            memoryFree ??
            (memoryTotal != null && memoryUsed != null
              ? Math.max(0, Number((memoryTotal - memoryUsed).toFixed(2)))
              : null),
          temperature,
          temperatureSource: temperature != null ? "nvidia-smi" : null,
          clockCore: this._parseWinNumber(clockCore),
          fanSpeed: this._parseWinNumber(fanSpeed),
          vram: memoryTotal,
        };
      });
  }

  _stopWindowsPerfWorker() {
    if (!this._winPsWorker) return;
    const worker = this._winPsWorker;
    this._winPsWorker = null;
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

  _ensureWindowsPerfWorker() {
    if (this._winPsWorker && !this._winPsWorker.killed) {
      return this._winPsWorker;
    }

    const psScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq 'EXIT') { break }
  $includeVc = ($line -eq '1')
  $engines = @()
  $mem = @()
  $controllers = @()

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
    $mem = @(Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory | Select-Object Name, DedicatedUsage, SharedUsage)
  } catch {}

  if ($mem.Count -eq 0) {
    try {
      $ded = (Get-Counter '\\GPU Adapter Memory(*)\\Dedicated Usage' -ErrorAction SilentlyContinue).CounterSamples
      $shr = (Get-Counter '\\GPU Adapter Memory(*)\\Shared Usage' -ErrorAction SilentlyContinue).CounterSamples
      $shrMap = @{}
      if ($shr) {
        foreach ($s in $shr) { $shrMap[$s.InstanceName] = $s.CookedValue }
      }
      if ($ded) {
        $mem = @($ded | ForEach-Object {
          [PSCustomObject]@{
            Name = $_.InstanceName
            DedicatedUsage = $_.CookedValue
            SharedUsage = $shrMap[$_.InstanceName]
          }
        })
      }
    } catch {}
  }

  if ($includeVc) {
    try {
      $controllers = @(Get-CimInstance -ClassName Win32_VideoController | Select-Object Name, AdapterCompatibility, AdapterRAM)
    } catch {}
  }

  $out = @{
    engines = @($engines)
    memory = @($mem)
    controllers = @($controllers)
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
      if (this._winPsWorker === worker) {
        this._winPsWorker = null;
      }
      if (worker._pendingReject) {
        const reject = worker._pendingReject;
        worker._pendingResolve = null;
        worker._pendingReject = null;
        reject(new Error("PowerShell GPU worker exited"));
      }
    };

    worker.on("error", handleExit);
    worker.on("exit", handleExit);

    this._winPsWorker = worker;
    return worker;
  }

  _parseWindowsPerfPayload(rawJson) {
    const parsed = JSON.parse(rawJson);
    const adapterMap = new Map();

    const getKey = (name) => {
      if (!name) return null;
      const luidMatch = String(name).match(/luid_(0x[0-9a-f]+_0x[0-9a-f]+)/i);
      if (luidMatch) return luidMatch[1].toLowerCase();
      const physMatch = String(name).match(/phys_(\d+)/i);
      if (physMatch) return `phys_${physMatch[1]}`;
      return null;
    };

    const ensureAdapter = (key, name) => {
      if (!adapterMap.has(key)) {
        const physMatch = String(name || "").match(/phys_(\d+)/i);
        adapterMap.set(key, {
          key,
          phys: physMatch ? Number(physMatch[1]) : 999,
          engines: new Map(),
          dedicatedUsedMB: null,
          sharedUsedMB: null,
        });
      }
      return adapterMap.get(key);
    };

    for (const sample of parsed.engines || []) {
      const key = getKey(sample?.Name);
      const val = this._parseWinNumber(sample?.UtilizationPercentage);
      if (!key || val == null) continue;

      const adapter = ensureAdapter(key, sample.Name);
      const engMatch =
        String(sample.Name).match(/(eng_\d+_engtype_[^_]+)/i) ||
        String(sample.Name).match(/(engtype_[^_]+)/i) ||
        String(sample.Name).match(/(eng_\d+)/i);
      const engKey = engMatch ? engMatch[1].toLowerCase() : "default";

      adapter.engines.set(engKey, (adapter.engines.get(engKey) || 0) + val);
    }

    for (const sample of parsed.memory || []) {
      const key = getKey(sample?.Name);
      if (!key) continue;

      const adapter = ensureAdapter(key, sample.Name);
      const dedicated = this._parseWinNumber(sample?.DedicatedUsage);
      const shared = this._parseWinNumber(sample?.SharedUsage);

      if (dedicated != null) {
        adapter.dedicatedUsedMB = Number(
          (dedicated / (1024 * 1024)).toFixed(2),
        );
      }
      if (shared != null) {
        adapter.sharedUsedMB = Number((shared / (1024 * 1024)).toFixed(2));
      }
    }

    const adapters = Array.from(adapterMap.values())
      .map((adapter) => {
        const engineTotals = Array.from(adapter.engines.values());
        const peakUsage =
          engineTotals.length > 0 ? Math.max(...engineTotals) : null;
        return {
          key: adapter.key,
          phys: adapter.phys,
          usage:
            peakUsage != null
              ? Number(Math.max(0, Math.min(100, peakUsage)).toFixed(2))
              : null,
          dedicatedUsedMB: adapter.dedicatedUsedMB,
          sharedUsedMB: adapter.sharedUsedMB,
        };
      })
      .sort((a, b) => a.phys - b.phys);

    return {
      adapters,
      controllers: parsed.controllers || [],
    };
  }

  async _getWindowsPerfCounters(includeVideoControllers = false) {
    if (this._winPsBusy) {
      return this._winPerfCache;
    }

    this._winPsBusy = true;

    try {
      const worker = this._ensureWindowsPerfWorker();
      const timeoutMs = worker._isWarm ? 4000 : 8000;

      const rawJson = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          worker._pendingResolve = null;
          worker._pendingReject = null;
          this._stopWindowsPerfWorker();
          reject(new Error("PowerShell GPU worker timeout"));
        }, timeoutMs);

        worker._pendingResolve = (line) => {
          clearTimeout(timer);
          resolve(line);
        };
        worker._pendingReject = (err) => {
          clearTimeout(timer);
          reject(err);
        };

        worker.stdin.write(`${includeVideoControllers ? "1" : "0"}\n`);
      });

      const result = this._parseWindowsPerfPayload(rawJson);
      this._winPerfCache = result;
      return result;
    } catch {
      return this._winPerfCache;
    } finally {
      this._winPsBusy = false;
    }
  }

  async collectWindowsGPUInfo(gpuInfo) {
    const existing = Array.isArray(gpuInfo?.controllers)
      ? gpuInfo.controllers
      : [];

    let controllers =
      existing.length > 0
        ? existing.map((item) => ({ ...item }))
        : (this.hardware?.graphics || []).map((item) => ({
            name: item.name || "Unknown GPU",
            vendor: item.vendor || null,
            usage: null,
            usageSource: null,
            memoryTotal: item.vram > 0 ? item.vram : null,
            memoryUsed: null,
            memoryFree: null,
            temperature: null,
            temperatureSource: null,
            clockCore: null,
            fanSpeed: null,
            vram: item.vram ?? null,
            vramDynamic: item.vramDynamic ?? null,
          }));

    const nvidiaGpus = await this._getWindowsNvidiaSmi();
    const matchedNvidiaMemory = [];

    if (nvidiaGpus.length > 0) {
      if (controllers.length === 0) {
        controllers = nvidiaGpus.map((nv) => ({ ...nv }));
      } else {
        const unmatchedNv = [...nvidiaGpus];

        for (const ctrl of controllers) {
          const ctrlName = String(ctrl.name || ctrl.model || "").toLowerCase();
          let nvIndex = unmatchedNv.findIndex((nv) => {
            const nvName = String(nv.name || "").toLowerCase();
            return (
              ctrlName &&
              nvName &&
              (ctrlName.includes(nvName) || nvName.includes(ctrlName))
            );
          });

          if (
            nvIndex === -1 &&
            unmatchedNv.length === 1 &&
            /nvidia/i.test(ctrlName + " " + (ctrl.vendor || ""))
          ) {
            nvIndex = 0;
          }

          if (nvIndex !== -1) {
            const [nv] = unmatchedNv.splice(nvIndex, 1);
            ctrl.name = ctrl.name || ctrl.model || nv.name;
            ctrl.usage = ctrl.usage ?? nv.usage;
            ctrl.usageSource = ctrl.usageSource ?? nv.usageSource;
            ctrl.memoryTotal = ctrl.memoryTotal ?? nv.memoryTotal;
            ctrl.memoryUsed = ctrl.memoryUsed ?? nv.memoryUsed;
            ctrl.memoryFree = ctrl.memoryFree ?? nv.memoryFree;
            ctrl.temperature = ctrl.temperature ?? nv.temperature;
            ctrl.temperatureSource =
              ctrl.temperatureSource ?? nv.temperatureSource;
            ctrl.clockCore = ctrl.clockCore ?? nv.clockCore;
            ctrl.fanSpeed = ctrl.fanSpeed ?? nv.fanSpeed;
            ctrl.vram = ctrl.vram ?? nv.vram;
            if (nv.memoryUsed != null) {
              matchedNvidiaMemory.push(nv.memoryUsed);
            }
          }
        }
      }
    }

    const needsPerfCounters =
      controllers.length === 0 ||
      controllers.some((ctrl) => ctrl.usage == null || ctrl.memoryUsed == null);

    if (needsPerfCounters) {
      const perf = await this._getWindowsPerfCounters(controllers.length === 0);

      if (perf) {
        if (controllers.length === 0 && perf.controllers.length > 0) {
          controllers = perf.controllers.map((vc) => {
            const ramBytes = this._parseWinNumber(vc.AdapterRAM);
            const vramMB =
              ramBytes != null && ramBytes > 0
                ? Math.round(ramBytes / (1024 * 1024))
                : null;
            return {
              name: vc.Name || "Unknown GPU",
              vendor: vc.AdapterCompatibility || null,
              usage: null,
              usageSource: null,
              memoryTotal: vramMB,
              memoryUsed: null,
              memoryFree: null,
              temperature: null,
              temperatureSource: null,
              clockCore: null,
              fanSpeed: null,
              vram: vramMB,
              vramDynamic: null,
            };
          });
        }

        // Prefer active hardware adapters (with memory/utilization) over software/dummy adapters.
        let availableAdapters = perf.adapters.filter(
          (a) =>
            (a.usage != null && a.usage > 0) ||
            (a.dedicatedUsedMB ?? 0) > 0 ||
            (a.sharedUsedMB ?? 0) > 0,
        );
        if (availableAdapters.length === 0) {
          availableAdapters = perf.adapters.filter((a) => a.usage != null);
        }

        availableAdapters.sort((a, b) => {
          const aMem = (a.dedicatedUsedMB ?? 0) + (a.sharedUsedMB ?? 0);
          const bMem = (b.dedicatedUsedMB ?? 0) + (b.sharedUsedMB ?? 0);
          if (bMem > 0 !== aMem > 0) return bMem > 0 ? 1 : -1;
          return a.phys - b.phys;
        });

        if (matchedNvidiaMemory.length > 0 && availableAdapters.length > 1) {
          for (const nvMem of matchedNvidiaMemory) {
            const idx = availableAdapters.findIndex(
              (a) =>
                a.dedicatedUsedMB != null &&
                Math.abs(a.dedicatedUsedMB - nvMem) <=
                  Math.max(128, nvMem * 0.25),
            );
            if (idx !== -1 && availableAdapters.length > 1) {
              availableAdapters.splice(idx, 1);
            }
          }
        }

        const sharedTotalMB = Math.round(os.totalmem() / 2 / (1024 * 1024));
        let adapterIdx = 0;

        for (const ctrl of controllers) {
          if (ctrl.usage != null && ctrl.memoryUsed != null) continue;

          const adapter = availableAdapters[adapterIdx];
          if (!adapter) break;
          adapterIdx += 1;

          const isDynamicVram =
            ctrl.vramDynamic === true || ctrl.vram === 0 || ctrl.vram == null;

          if (ctrl.usage == null && adapter.usage != null) {
            ctrl.usage = adapter.usage;
            ctrl.usageSource = ctrl.usageSource ?? "windows-perf-counter";
          }

          if (ctrl.memoryUsed == null) {
            if (isDynamicVram) {
              if (
                adapter.dedicatedUsedMB != null ||
                adapter.sharedUsedMB != null
              ) {
                ctrl.memoryUsed = Number(
                  (
                    (adapter.dedicatedUsedMB || 0) + (adapter.sharedUsedMB || 0)
                  ).toFixed(2),
                );
              }
            } else if (adapter.dedicatedUsedMB != null) {
              ctrl.memoryUsed = adapter.dedicatedUsedMB;
            }
          }

          if (ctrl.memoryTotal == null) {
            if (ctrl.vram != null && ctrl.vram > 0) {
              ctrl.memoryTotal = ctrl.vram;
            } else if (isDynamicVram) {
              ctrl.memoryTotal = sharedTotalMB;
            }
          }

          if (
            ctrl.memoryFree == null &&
            ctrl.memoryTotal != null &&
            ctrl.memoryUsed != null
          ) {
            ctrl.memoryFree = Math.max(
              0,
              Number((ctrl.memoryTotal - ctrl.memoryUsed).toFixed(2)),
            );
          }
        }
      }
    }

    return {
      available: controllers.length > 0,
      controllers,
    };
  }

  // COLLECT SYSTEM INFORMATION

  async collect() {
    // Prevent two collections from running together.
    if (this.isCollecting) return this.snapshot;

    this.isCollecting = true;

    try {
      const [
        cpuLoad,
        cpuSpeed,
        memory,
        networkStats,
        diskIO,
        gpuInfo,
        processes,
      ] = await Promise.all([
        si.currentLoad(),
        si.cpuCurrentSpeed(),
        si.mem(),
        si.networkStats(),
        si.disksIO(),
        getGPUInfo(),
        si.processes(),
      ]);

      const now = Date.now();

      // ----------------------------------------------
      // DEVICE
      // ----------------------------------------------

      const device = {
        hostname: os.hostname(),
        platform: process.platform,
        architecture: os.arch(),
        operatingSystem:
          this.osInfo?.distro || this.osInfo?.platform || os.type(),
        release: this.osInfo?.release || os.release(),
        kernel: this.osInfo?.kernel || os.release(),
        uptime: os.uptime(),
      };

      // ----------------------------------------------
      // CPU
      // ----------------------------------------------

      const cpu = {
        ...this.hardware.processor,

        usage:
          cpuLoad.currentLoad != null
            ? Number(cpuLoad.currentLoad.toFixed(2))
            : null,

        user:
          cpuLoad.currentLoadUser != null
            ? Number(cpuLoad.currentLoadUser.toFixed(2))
            : null,

        system:
          cpuLoad.currentLoadSystem != null
            ? Number(cpuLoad.currentLoadSystem.toFixed(2))
            : null,

        frequency: {
          current: cpuSpeed.avg ?? null,
          min: cpuSpeed.min ?? null,
          max: cpuSpeed.max ?? null,
        },

        coresUsage: (cpuLoad.cpus || []).map((core, index) => ({
          id: index,
          usage: Number((core.load || 0).toFixed(2)),
        })),
      };

      // ----------------------------------------------
      // MEMORY
      // ----------------------------------------------

      const total = memory.total || 0;
      const available = memory.available ?? memory.free ?? 0;
      const used = Math.max(0, total - available);

      const ram = {
        total,
        used,
        free: memory.free ?? null,
        available,

        usage: total ? Number(((used / total) * 100).toFixed(2)) : null,

        swap: {
          total: memory.swaptotal || 0,
          used: memory.swapused || 0,
          free: memory.swapfree || 0,
        },
      };

      // ----------------------------------------------
      // GPU
      // ----------------------------------------------

      const resolvedGpuInfo =
        process.platform === "win32"
          ? await this.collectWindowsGPUInfo(gpuInfo)
          : gpuInfo;

      const gpuControllers = resolvedGpuInfo?.controllers || [];

      const gpu = {
        available: resolvedGpuInfo?.available ?? gpuControllers.length > 0,

        controllers: gpuControllers.map((item) => ({
          name: item.name || item.model || "Unknown GPU",

          // Use the value calculated by gpu.service.js.
          // null means utilization is not currently available.
          usage: item.usage ?? null,

          usageSource: item.usageSource ?? null,

          memoryTotal: item.memoryTotal ?? null,
          memoryUsed: item.memoryUsed ?? null,
          memoryFree: item.memoryFree ?? null,

          temperature: item.temperature ?? null,
          temperatureSource: item.temperatureSource ?? null,

          frequency: item.clockCore ?? null,

          fanSpeed: item.fanSpeed ?? null,
          vram: item.vram ?? null,
          vramDynamic: item.vramDynamic ?? null,
        })),
      };

      // ----------------------------------------------
      // STORAGE
      // ----------------------------------------------

      const partition =
        this.storage.find((item) => item.mount === "/") ||
        this.storage.find((item) => item.mount === "C:") ||
        this.storage[0];

      const storage = {
        total: partition?.size ?? null,
        used: partition?.used ?? null,
        available: partition?.available ?? null,
        usage: partition?.use ?? null,

        readSpeed: diskIO.rIO_sec ?? null,
        writeSpeed: diskIO.wIO_sec ?? null,

        partitions: this.storage.map((item) => ({
          filesystem: item.fs,
          mount: item.mount,
          type: item.type,
          total: item.size,
          used: item.used,
          available: item.available,
          usage: item.use,
        })),
      };

      // ----------------------------------------------
      // NETWORK
      // ----------------------------------------------

      const activeInterface =
        this.interfaces.find(
          (item) => item.default && item.operstate === "up",
        ) ||
        this.interfaces.find(
          (item) => item.operstate === "up" && !item.internal,
        );

      const activeNetwork = networkStats.find(
        (item) => item.iface === activeInterface?.iface,
      );

      const network = {
        interface: activeInterface?.iface || null,
        download: activeNetwork?.rx_sec ?? null,
        upload: activeNetwork?.tx_sec ?? null,
        totalDownloaded: activeNetwork?.rx_bytes ?? null,
        totalUploaded: activeNetwork?.tx_bytes ?? null,
        status: activeInterface?.operstate || "unknown",
      };

      // ----------------------------------------------
      // PROCESSES
      // ----------------------------------------------

      const topProcesses = (processes.list || [])
        .map((item) => ({
          pid: item.pid,
          name: item.name || item.command || "Unknown",
          user: item.user || "Unknown",
          cpu: Number(item.cpu || 0),
          memory: item.memRss ?? null,
          memoryPercent: Number(item.mem || 0),
        }))
        .sort((a, b) => b.cpu - a.cpu)
        .slice(0, 6);

      // ----------------------------------------------
      // FINAL SNAPSHOT
      // ----------------------------------------------

      const snapshot = {
        timestamp: now,
        device,
        cpu,
        memory: ram,
        gpu,
        storage,
        network,
        processes: topProcesses,
        hardware: this.hardware,
      };

      this.snapshot = snapshot;

      // Save one performance sample.
      this.history.push({
        timestamp: now,
        cpu: cpu.usage,
        memory: ram.usage,
        gpu: gpu.controllers[0]?.usage ?? null,
      });

      // Keep only the last hour.
      if (this.history.length > this.maxHistory) {
        this.history.shift();
      }

      // Send live update to Electron.
      this.emit("update", snapshot);

      return snapshot;
    } catch (error) {
      this.emit("error-monitoring", error);
      throw error;
    } finally {
      this.isCollecting = false;
    }
  }

  // START MONITORING

  async start(intervalMs = 1000) {
    this.stop();

    this.intervalMs = Math.max(
      1000,
      Math.min(Number(intervalMs) || 1000, 10000),
    );

    // Get hardware information once.
    if (!this.hardware) {
      await this.initialize();
    }

    // Collect the first snapshot immediately.
    await this.collect();

    // Continue collecting at the selected interval.
    this.interval = setInterval(() => {
      this.collect().catch((error) => {
        this.emit("error-monitoring", error);
      });
    }, this.intervalMs);

    return {
      running: true,
      interval: this.intervalMs,
      snapshot: this.snapshot,
    };
  }

  // STOP MONITORING

  stop() {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }

    if (process.platform === "win32") {
      this._stopWindowsPerfWorker();
    }

    return { running: false };
  }

  // GET LATEST SNAPSHOT

  getSnapshot() {
    return this.snapshot;
  }

  // GET PERFORMANCE HISTORY

  getHistory(range = "1m") {
    const ranges = {
      "1m": 60,
      "5m": 300,
      "15m": 900,
      "1h": 3600,
    };

    const seconds =
      typeof range === "number"
        ? Math.max(1, Math.min(range, this.maxHistory))
        : ranges[range] || 60;

    const cutoff = Date.now() - seconds * 1000;

    return this.history.filter((item) => item.timestamp >= cutoff);
  }

  // HARDWARE AND PROCESS INFORMATION

  getHardwareSummary() {
    return this.hardware;
  }

  getTopProcesses() {
    return this.snapshot?.processes || [];
  }

  // CLEAR HISTORY

  clearHistory() {
    this.history = [];
    return true;
  }

  // MONITORING STATUS

  getStatus() {
    return {
      running: Boolean(this.interval),
      interval: this.intervalMs,
      historyLength: this.history.length,
    };
  }
}

module.exports = new MonitoringService();
