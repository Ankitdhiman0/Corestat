const si = require("systeminformation");
const os = require("os");
const EventEmitter = require("events");
const { getGPUInfo } = require("./gpu.service");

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
  }

  // --------------------------------------------------
  // INITIALIZE
  // --------------------------------------------------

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

  // --------------------------------------------------
  // COLLECT SYSTEM INFORMATION
  // --------------------------------------------------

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

      const gpuControllers = gpuInfo?.controllers || [];

      const gpu = {
        available: gpuInfo?.available ?? gpuControllers.length > 0,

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

  // --------------------------------------------------
  // START MONITORING
  // --------------------------------------------------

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

  // --------------------------------------------------
  // STOP MONITORING
  // --------------------------------------------------

  stop() {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }

    return { running: false };
  }

  // --------------------------------------------------
  // GET LATEST SNAPSHOT
  // --------------------------------------------------

  getSnapshot() {
    return this.snapshot;
  }

  // --------------------------------------------------
  // GET PERFORMANCE HISTORY
  // --------------------------------------------------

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

  // --------------------------------------------------
  // HARDWARE AND PROCESS INFORMATION
  // --------------------------------------------------

  getHardwareSummary() {
    return this.hardware;
  }

  getTopProcesses() {
    return this.snapshot?.processes || [];
  }

  // --------------------------------------------------
  // CLEAR HISTORY
  // --------------------------------------------------

  clearHistory() {
    this.history = [];
    return true;
  }

  // --------------------------------------------------
  // MONITORING STATUS
  // --------------------------------------------------

  getStatus() {
    return {
      running: Boolean(this.interval),
      interval: this.intervalMs,
      historyLength: this.history.length,
    };
  }
}

module.exports = new MonitoringService();
