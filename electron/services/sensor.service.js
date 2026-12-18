const fs = require("fs/promises");
const path = require("path");
const os = require("os");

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

async function getSensorInfo() {
  const platform = os.platform();

  if (platform !== "linux") {
    return {
      available: false,
      platform,
      count: 0,
      sensors: [],
    };
  }

  try {
    const sensors = await getHwmonSensors();

    // Thermal zones are fallback only.
    if (!sensors.some((sensor) => sensor.type === "temperature")) {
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
