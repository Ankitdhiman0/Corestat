const si = require("systeminformation");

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

async function getCPUInfo() {
  const [info, speed, load, temperature, cache, flags, fans, fullLoad] =
    await Promise.all([
      safeQuery("cpu", {}),
      safeQuery("cpuCurrentSpeed", {}),
      safeQuery("cpuCurrentLoad", {}),
      safeQuery("cpuTemperature", {}),
      safeQuery("cpuCache", {}),
      safeQuery("cpuFlags", ""),
      safeQuery("fans", []),
      safeQuery("fullLoad", null),
    ]);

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
    main: temperature.main ?? null,
    max: temperature.max ?? null,
    cores: temperature.cores ?? [],
    socket: temperature.socket ?? [],
    chipset: temperature.chipset ?? null,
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
    ...info,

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
    flags: flags || info.flags || "",
    fans: fans || [],
    fullLoad,
  };
}

module.exports = { getCPUInfo };
