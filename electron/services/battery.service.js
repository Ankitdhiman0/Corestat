const si = require("systeminformation");

async function getBatteryInfo() {
  try {
    const batteries = await si.battery();

    if (!batteries || batteries.length === 0) {
      return {
        available: false,
        message: "No battery detected",
      };
    }

    const battery = batteries[0];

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
