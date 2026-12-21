const si = require("systeminformation");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFile, spawn } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);

const SYS_USB_PATH = "/sys/bus/usb/devices";
const PROC_ASOUND_PATH = "/proc/asound";
const IS_LINUX = process.platform === "linux";
const IS_WINDOWS = process.platform === "win32";

// OPTIONAL LIGHTWEIGHT VENDOR LOOKUP (FALLBACK ONLY)
// Used only when udev/hwdb or Windows driver leaves
// manufacturer blank or prints raw hex IDs (e.g. "0cf3").

const KNOWN_USB_VENDORS = {
  "046d": "Logitech",
  "045e": "Microsoft",
  "04ca": "Lite-On Technology",
  "05ac": "Apple",
  "0781": "SanDisk",
  "090c": "Silicon Motion",
  "0951": "Kingston",
  "0b05": "ASUSTeK",
  "0bda": "Realtek Semiconductor",
  "0c45": "Sonix Technology",
  "0cf3": "Qualcomm Atheros Communications",
  "0d8c": "C-Media Electronics",
  1038: "SteelSeries",
  1058: "Western Digital",
  1235: "Focusrite-Novation",
  "13d3": "IMC Networks",
  1532: "Razer",
  "174c": "ASMedia Technology",
  "17ef": "Lenovo",
  "1b1c": "Corsair",
  "1d6b": "Linux Foundation",
  2109: "VIA Labs",
  2357: "TP-Link",
  2516: "Cooler Master",
  "2dc8": "8BitDo",
  "346d": "SanDisk / USB Disk",
  "413c": "Dell",
  8086: "Intel",
  8087: "Intel Corp.",
};

// GENERIC HELPERS

async function readFile(filePath) {
  try {
    return (await fs.promises.readFile(filePath, "utf8")).trim();
  } catch {
    return null;
  }
}

async function readLink(linkPath) {
  try {
    return await fs.promises.realpath(linkPath);
  } catch {
    return null;
  }
}

async function execCmd(command, args = [], options = {}) {
  const { timeout = 3500, maxBuffer = 8 * 1024 * 1024, env } = options;
  const { stdout } = await execFileAsync(command, args, {
    timeout,
    maxBuffer,
    windowsHide: true,
    env: {
      ...process.env,
      LC_ALL: "C",
      LANG: "C",
      ...(env || {}),
    },
  });
  return stdout || "";
}

function parseNumber(value, radix = 10) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = parseInt(String(value), radix);
  return Number.isNaN(parsed) ? null : parsed;
}

function clean(value, fallback = null) {
  if (value === null || value === undefined || value === "") return fallback;
  const str = String(value).replace(/\s+/g, " ").trim();
  return str || fallback;
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function norm(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function isHexId(value) {
  return /^[0-9a-f]{4}$/i.test(String(value ?? "").trim());
}

function resolveVendor(rawVendor, vendorId, udevVendorDb = null) {
  if (udevVendorDb && !isHexId(udevVendorDb)) return clean(udevVendorDb);
  const cleaned = clean(rawVendor);
  if (cleaned && !isHexId(cleaned) && cleaned.toLowerCase() !== "unknown") {
    return cleaned;
  }
  const vid = clean(vendorId)?.toLowerCase();
  if (vid && KNOWN_USB_VENDORS[vid]) return KNOWN_USB_VENDORS[vid];
  return cleaned || "Unknown";
}

async function safeCall(fn, fallback = []) {
  try {
    if (typeof fn !== "function") return fallback;
    const result = await fn();
    return result ?? fallback;
  } catch {
    return fallback;
  }
}

function makeId(source, ...parts) {
  return [
    String(source || "device")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-"),
    ...parts
      .filter((p) => p !== null && p !== undefined && p !== "")
      .map((part) =>
        String(part)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, ""),
      ),
  ]
    .filter(Boolean)
    .join("-");
}

function parseRemovableValue(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  const val = String(raw).trim().toLowerCase();
  // Linux 5.14+ returns "removable" | "fixed" | "unknown"; older kernels return "1" | "0"
  if (val === "removable" || val === "1" || val === "true" || val === "yes") {
    return true;
  }
  if (val === "fixed" || val === "0" || val === "false" || val === "no") {
    return false;
  }
  return null;
}

function parseVidPidFromInstanceId(instanceId = "") {
  const str = String(instanceId || "");
  const vidMatch = str.match(/VID_([0-9A-Fa-f]{4})/);
  const pidMatch = str.match(/PID_([0-9A-Fa-f]{4})/);
  const miMatch = str.match(/MI_([0-9A-Fa-f]{2})/);
  return {
    vendorId: vidMatch ? vidMatch[1].toLowerCase() : null,
    productId: pidMatch ? pidMatch[1].toLowerCase() : null,
    interfaceNumber: miMatch ? miMatch[1].toLowerCase() : null,
  };
}

function parseSpeed(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? `${raw} Mbps` : null;
  }
  const str = String(raw).trim();
  if (!str) return null;
  if (/mbps|gbps|kbps/i.test(str)) return str;
  const num = Number(str);
  if (Number.isFinite(num) && num > 0) return `${num} Mbps`;
  return str;
}

// NORMALIZED DEVICE FORMAT

function normalizeConnection(connection, channel = "", extra = {}) {
  const value = `${connection || ""} ${channel || ""}`.toLowerCase();

  if (extra.builtin === true) return "internal";
  if (extra.removable === true) return "external";
  if (extra.removable === false && !/usb|bluetooth|hdmi|dp/i.test(value)) {
    return "internal";
  }

  if (
    /\b(internal|built[\s-]?in|builtin|onboard|pcie|pci|sata|nvme|ata|ps\/?2|i2c|acpi|smb|edp|lvds|dsi|hda|platform|soundwire)\b/.test(
      value,
    )
  ) {
    return "internal";
  }

  if (
    /\b(usb|bluetooth|bth|external|wireless|thunderbolt|hdmi|displayport|vga|dvi|jack|3\.5mm|headphone|headset|earphone|line[\s-]?out|line[\s-]?in|removable)\b/.test(
      value,
    )
  ) {
    return "external";
  }

  if (/\bdp[-_]?\d+\b/.test(value)) return "external";

  return "unknown";
}

function getConfidence(connection, explicit) {
  if (explicit) return explicit;
  if (connection === "internal" || connection === "external") return "medium";
  if (connection === "system") return "high";
  return "low";
}

function createDevice({
  id,
  name,
  manufacturer,
  vendor,
  vendorId,
  productId,
  type,
  category,
  connection,
  confidence,
  reason,
  source,
  bus,
  deviceId,
  port,
  speed,
  serial,
  removable,
  driver,
  interfaces,
  udev,
  status,
  details,
}) {
  const conn = connection || "unknown";
  return {
    id: id || makeId(source || "device", name, vendorId, productId),
    name: clean(name, "Unknown device"),
    manufacturer: clean(manufacturer || vendor, "Unknown"),
    vendor: clean(vendor || manufacturer, "Unknown"),
    vendorId: clean(vendorId)?.toLowerCase() || null,
    productId: clean(productId)?.toLowerCase() || null,
    type: clean(type, "Device"),
    category: clean(category, "Other"),
    connection: conn,
    confidence: getConfidence(conn, confidence),
    classificationReason: reason || "Detected by system hardware API",
    source: source || "system",
    bus: bus ?? null,
    deviceId: deviceId ?? null,
    port: clean(port),
    speed: parseSpeed(speed),
    serial: clean(serial),
    removable: typeof removable === "boolean" ? removable : null,
    driver: Array.isArray(driver) ? unique(driver.map((d) => clean(d))) : [],
    interfaces: Array.isArray(interfaces) ? interfaces : [],
    udev: udev || null,
    status: clean(status, "detected"),
    details: details && typeof details === "object" ? details : {},
  };
}

// USB & PNP CLASSIFICATION

const USB_CLASSES = {
  "01": ["Audio", "Audio"],
  "02": ["Communications", "Network"],
  "03": ["HID", "Input"],
  "05": ["Physical", "Other"],
  "06": ["Imaging", "Imaging"],
  "07": ["Printer", "Printer"],
  "08": ["Storage", "Storage"],
  "09": ["Hub", "Hub"],
  "0a": ["CDC Data", "Network"],
  "0e": ["Video", "Camera"],
  e0: ["Wireless", "Wireless"],
  ef: ["Miscellaneous", "Other"],
  ff: ["Vendor Specific", "Other"],
};

function getUSBDeviceType(
  deviceClass,
  interfaces = [],
  drivers = [],
  name = "",
) {
  const classes = [deviceClass, ...interfaces.map((item) => item?.class)]
    .filter(Boolean)
    .map((c) => String(c).toLowerCase());

  const lowerDrivers = drivers.map((d) => String(d).toLowerCase());
  const lowerName = String(name || "").toLowerCase();

  if (lowerDrivers.includes("btusb") || /bluetooth/.test(lowerName)) {
    return { type: "Bluetooth", category: "Wireless" };
  }
  if (
    lowerDrivers.includes("snd-usb-audio") ||
    lowerDrivers.includes("usbaudio")
  ) {
    if (/headphone|earphone/.test(lowerName))
      return { type: "Headphones", category: "Audio" };
    if (/headset/.test(lowerName))
      return { type: "Headset", category: "Audio" };
    if (/mic|microphone/.test(lowerName))
      return { type: "Microphone", category: "Audio" };
    return { type: "USB Audio", category: "Audio" };
  }
  if (lowerDrivers.includes("uvcvideo") || /camera|webcam/.test(lowerName)) {
    return { type: "Camera", category: "Camera" };
  }
  if (lowerDrivers.includes("usb-storage") || lowerDrivers.includes("uas")) {
    return { type: "Storage", category: "Storage" };
  }
  if (lowerDrivers.includes("usbhid") || lowerDrivers.includes("hid-generic")) {
    if (/keyboard/.test(lowerName))
      return { type: "Keyboard", category: "Input" };
    if (/mouse|trackpad|touchpad/.test(lowerName))
      return { type: "Mouse", category: "Input" };
    if (/headset|headphone|earphone/.test(lowerName))
      return { type: "Headset", category: "Audio" };
    return { type: "HID", category: "Input" };
  }
  if (
    lowerDrivers.some((d) => /cdc_ether|r8152|ax88|rndis|asix|rtl815/.test(d))
  ) {
    return { type: "USB Network", category: "Network" };
  }
  if (lowerDrivers.some((d) => /cp210x|ch341|ftdi|pl2303|cdc_acm/.test(d))) {
    return { type: "Serial device", category: "Serial" };
  }
  if (lowerDrivers.includes("usblp")) {
    return { type: "Printer", category: "Printer" };
  }

  for (const code of classes) {
    if (code === "00" || code === "ff" || code === "ef") continue;
    if (USB_CLASSES[code]) {
      const [type, category] = USB_CLASSES[code];
      return { type, category };
    }
  }

  if (/headphone|earphone/.test(lowerName))
    return { type: "Headphones", category: "Audio" };
  if (/headset/.test(lowerName)) return { type: "Headset", category: "Audio" };
  if (/speaker|audio|sound|dac|microphone|\bmic\b/.test(lowerName)) {
    return { type: "USB Audio", category: "Audio" };
  }
  if (/camera|webcam/.test(lowerName))
    return { type: "Camera", category: "Camera" };
  if (/keyboard/.test(lowerName))
    return { type: "Keyboard", category: "Input" };
  if (/mouse|trackpad|touchpad/.test(lowerName))
    return { type: "Mouse", category: "Input" };
  if (/hub/.test(lowerName)) return { type: "Hub", category: "Hub" };
  if (/printer/.test(lowerName))
    return { type: "Printer", category: "Printer" };
  if (/mass storage|flash|thumb|ssd|hdd/.test(lowerName)) {
    return { type: "Storage", category: "Storage" };
  }
  if (/ethernet|lan|network|wi-?fi|wireless|802\.11/.test(lowerName)) {
    return /wi-?fi|wireless|802\.11/.test(lowerName)
      ? { type: "Wireless adapter", category: "Wireless" }
      : { type: "Network adapter", category: "Network" };
  }
  if (/phone|android|iphone|ipad/.test(lowerName)) {
    return { type: "Phone", category: "Mobile" };
  }
  if (/serial|uart|com\d+/.test(lowerName)) {
    return { type: "Serial device", category: "Serial" };
  }

  return { type: "USB Device", category: "Other" };
}

function classifyConnection({
  isHub,
  removable,
  serial,
  name,
  manufacturer,
  category,
  udevPath,
  busType,
}) {
  if (isHub) {
    return {
      connection: "system",
      confidence: "high",
      reason: "USB hub infrastructure",
    };
  }
  if (removable === true) {
    return {
      connection: "external",
      confidence: "high",
      reason: "OS reports device is removable",
    };
  }
  if (removable === false) {
    return {
      connection: "internal",
      confidence: "high",
      reason: "OS reports device is fixed/integrated",
    };
  }

  const description = `${name || ""} ${manufacturer || ""}`;
  if (
    /\b(integrated|internal|built[\s-]?in|embedded|onboard)\b/i.test(
      description,
    )
  ) {
    return {
      connection: "internal",
      confidence: "medium",
      reason: "Device metadata identifies integrated hardware",
    };
  }
  if (
    category === "Bluetooth" ||
    /headphone|earphone|headset/i.test(description)
  ) {
    return {
      connection: "external",
      confidence: "medium",
      reason: "Peripheral device type is external",
    };
  }
  if (
    serial &&
    !isHexId(serial) &&
    !/^[0-9a-f]{4}_[0-9a-f]{4}$/i.test(serial)
  ) {
    return {
      connection: "external",
      confidence: "medium",
      reason: "Device reports a unique hardware serial number",
    };
  }
  if (
    busType &&
    /^(pci|pcie|acpi|platform|sata|nvme|ps2|i2c)$/i.test(busType)
  ) {
    return {
      connection: "internal",
      confidence: "high",
      reason: `Attached to internal ${busType.toUpperCase()} bus`,
    };
  }
  if (udevPath && /-usb-/.test(udevPath)) {
    return {
      connection: "unknown",
      confidence: "low",
      reason: "USB device did not expose removable state",
    };
  }

  return {
    connection: "unknown",
    confidence: "low",
    reason: "Physical connection could not be determined",
  };
}

// LINUX: UDEV + SYSFS USB

function parseUdev(output = "") {
  const properties = {};
  for (const line of String(output).split(/\r?\n/)) {
    const index = line.indexOf("=");
    if (index === -1) continue;
    properties[line.slice(0, index).trim()] = line.slice(index + 1).trim();
  }
  return properties;
}

async function getUdevInfo(devicePath) {
  try {
    const stdout = await execCmd(
      "udevadm",
      ["info", "--query=property", `--path=${devicePath}`],
      {
        timeout: 2000,
      },
    );
    return parseUdev(stdout);
  } catch {
    return {};
  }
}

async function getLinuxInterfaces(devicePath) {
  let entries = [];
  try {
    entries = await fs.promises.readdir(devicePath);
  } catch {
    return [];
  }

  const ifaceEntries = entries.filter((entry) => entry.includes(":"));
  return Promise.all(
    ifaceEntries.map(async (entry) => {
      const ifacePath = path.join(devicePath, entry);
      const [classCode, subclass, protocol, driverPath] = await Promise.all([
        readFile(path.join(ifacePath, "bInterfaceClass")),
        readFile(path.join(ifacePath, "bInterfaceSubClass")),
        readFile(path.join(ifacePath, "bInterfaceProtocol")),
        readLink(path.join(ifacePath, "driver")),
      ]);
      return {
        name: entry,
        class: classCode,
        subclass,
        protocol,
        driver: driverPath ? path.basename(driverPath) : null,
      };
    }),
  );
}

async function getLinuxUSBDevices() {
  let entries = [];
  try {
    entries = await fs.promises.readdir(SYS_USB_PATH);
  } catch {
    return { devices: [], systemDevices: [] };
  }

  const portEntries = entries.filter((entry) =>
    /^\d+-\d+(?:\.\d+)*$/.test(entry),
  );

  const results = await Promise.all(
    portEntries.map(async (entry) => {
      const devicePath = path.join(SYS_USB_PATH, entry);
      const [
        bus,
        deviceId,
        vendorId,
        productId,
        product,
        manufacturer,
        serial,
        speed,
        deviceClass,
        removableValue,
        interfaces,
        udev,
      ] = await Promise.all([
        readFile(path.join(devicePath, "busnum")),
        readFile(path.join(devicePath, "devnum")),
        readFile(path.join(devicePath, "idVendor")),
        readFile(path.join(devicePath, "idProduct")),
        readFile(path.join(devicePath, "product")),
        readFile(path.join(devicePath, "manufacturer")),
        readFile(path.join(devicePath, "serial")),
        readFile(path.join(devicePath, "speed")),
        readFile(path.join(devicePath, "bDeviceClass")),
        readFile(path.join(devicePath, "removable")),
        getLinuxInterfaces(devicePath),
        getUdevInfo(devicePath),
      ]);

      const vendor = resolveVendor(
        manufacturer || udev.ID_VENDOR,
        vendorId,
        udev.ID_VENDOR_FROM_DATABASE,
      );
      const dbModel = clean(udev.ID_MODEL_FROM_DATABASE);
      const rawModel =
        clean(product) ||
        clean(udev.ID_MODEL ? udev.ID_MODEL.replace(/_/g, " ") : null);
      const name =
        rawModel && !isHexId(rawModel)
          ? rawModel
          : dbModel || rawModel || "Unknown USB Device";

      const actualSerial = clean(serial) || clean(udev.ID_SERIAL_SHORT) || null;
      const drivers = unique(interfaces.map((item) => item.driver));
      const isHub =
        deviceClass === "09" ||
        drivers.includes("hub") ||
        /\b(root hub|integrated hub|usb hub)\b/i.test(name);

      const typeInfo = isHub
        ? { type: "Hub", category: "Hub" }
        : getUSBDeviceType(deviceClass, interfaces, drivers, name);

      const removable = parseRemovableValue(removableValue);
      const connectionInfo = classifyConnection({
        isHub,
        removable,
        serial: actualSerial,
        name,
        manufacturer: vendor,
        category: typeInfo.category,
        udevPath: udev.ID_PATH,
      });

      const device = createDevice({
        id: makeId("usb", vendorId, productId, entry),
        name,
        manufacturer: vendor,
        vendor,
        vendorId,
        productId,
        type: typeInfo.type,
        category: typeInfo.category,
        connection: connectionInfo.connection,
        confidence: connectionInfo.confidence,
        reason: connectionInfo.reason,
        source: "USB",
        bus: parseNumber(bus),
        deviceId: parseNumber(deviceId),
        port: entry,
        speed,
        serial: actualSerial,
        removable,
        driver: drivers,
        interfaces,
        udev: {
          model: udev.ID_MODEL || null,
          modelFromDb: udev.ID_MODEL_FROM_DATABASE || null,
          vendor: udev.ID_VENDOR || null,
          vendorFromDb: udev.ID_VENDOR_FROM_DATABASE || null,
          serial: udev.ID_SERIAL || null,
          path: udev.ID_PATH || null,
          removable: removableValue || null,
        },
        status: "connected",
        details: {
          bus: "USB",
          usbClass: deviceClass || null,
          model: dbModel || rawModel || null,
        },
      });

      return { isHub, device };
    }),
  );

  const devices = [];
  const systemDevices = [];
  for (const { isHub, device } of results) {
    if (isHub) systemDevices.push(device);
    else devices.push(device);
  }
  return { devices, systemDevices };
}

// LINUX: AUDIO JACK / EARPHONE / PORT DETECTION
// Supports PipeWire-Pulse, PulseAudio (new & old),
// `pactl list cards`, and ALSA `amixer` fallback.

function parseAvailabilityFromParen(parenText = "") {
  const text = String(parenText).toLowerCase();
  const legacy = text.match(/available:\s*(yes|no|unknown)/i);
  if (legacy) return legacy[1].toLowerCase();
  if (/\bnot available\b/.test(text)) return "no";
  if (/\bavailability unknown\b/.test(text)) return "unknown";
  if (/(^|,|\s)available(\s|,|$)/.test(text)) return "yes";
  return "unknown";
}

function parsePactlSection(output, headingRegex, kind) {
  const positions = [];
  const regex = new RegExp(headingRegex.source, "gm");
  let match;
  while ((match = regex.exec(String(output))) !== null) {
    positions.push(match.index);
  }
  return positions.map((start, idx) => {
    const end = positions[idx + 1] ?? output.length;
    return parsePactlBlock(output.slice(start, end), kind);
  });
}

function parsePactlBlock(block, kind) {
  const lines = String(block).split(/\r?\n/);

  const getTopValue = (key) => {
    const rx = new RegExp(`^\\s*${key}:\\s*(.*)$`, "i");
    for (const line of lines) {
      const m = line.match(rx);
      if (m) return m[1].trim();
    }
    return null;
  };

  const properties = {};
  let inProps = false;
  let inPorts = false;
  let portIndent = -1;
  const ports = [];
  let currentPort = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Top-level headers only (1 tab or 1-4 spaces; never match nested port Properties)
    if (
      /^\tProperties:\s*$/i.test(line) ||
      /^ {1,4}Properties:\s*$/i.test(line)
    ) {
      inProps = true;
      inPorts = false;
      currentPort = null;
      continue;
    }

    if (/^\tPorts:\s*$/i.test(line) || /^ {1,4}Ports:\s*$/i.test(line)) {
      inPorts = true;
      inProps = false;
      currentPort = null;
      continue;
    }

    if (inProps) {
      const indent = line.match(/^\s*/)[0].length;
      if (
        indent <= 1 &&
        /^[A-Z][\w\s]+:/.test(trimmed) &&
        !trimmed.includes("=")
      ) {
        inProps = false;
      } else {
        const pm = trimmed.match(/^([a-zA-Z0-9_.-]+)\s*=\s*"?(.*?)"?$/);
        if (pm) properties[pm[1]] = pm[2];
        continue;
      }
    }

    if (inPorts) {
      const indent = line.match(/^\s*/)[0].length;
      if (portIndent === -1) portIndent = indent;

      if (indent < portIndent && !trimmed.startsWith("Properties:")) {
        inPorts = false;
        currentPort = null;
        continue;
      }

      if (indent === portIndent) {
        const pm = trimmed.match(
          /^([a-zA-Z0-9_.:[\]-]+):\s*(.*?)\s*\(([^)]*)\)\s*$/,
        );
        if (pm) {
          currentPort = {
            name: pm[1],
            description: pm[2].trim(),
            available: parseAvailabilityFromParen(pm[3]),
            rawMeta: pm[3],
            properties: {},
          };
          ports.push(currentPort);
        }
      } else if (currentPort) {
        const propMatch = trimmed.match(/^([a-zA-Z0-9_.-]+)\s*=\s*"?(.*?)"?$/);
        if (propMatch) currentPort.properties[propMatch[1]] = propMatch[2];
        const profMatch = trimmed.match(/^Part of profile\(s\):\s*(.+)$/i);
        if (profMatch) currentPort.profiles = profMatch[1].trim();
      }
    }
  }

  return {
    kind,
    name: getTopValue("Name"),
    description:
      getTopValue("Description") || properties["device.description"] || null,
    driver: getTopValue("Driver"),
    state: getTopValue("State"),
    activePort: getTopValue("Active Port"),
    activeProfile: getTopValue("Active Profile"),
    properties,
    ports,
  };
}

function classifyAudioPort(port, endpoint = {}) {
  const combined =
    `${port.name || ""} ${port.description || ""} ${port.properties?.["device.icon_name"] || ""}`.toLowerCase();
  const bus = (endpoint.properties?.["device.bus"] || "").toLowerCase();
  if (/\.monitor$/i.test(endpoint.name || "")) return null;

  const isHeadsetMic =
    /headset.*mic|mic.*headset|headphone.*mic|input-microphone-headset/.test(
      combined,
    );
  const isHeadphone =
    /headphone|headset|earphone|earbud|audio-headphones/.test(combined) &&
    !/input-microphone|source|capture/.test(combined);
  const isExternalMic =
    isHeadsetMic ||
    (/mic|microphone/.test(combined) &&
      !/internal-mic|digital-mic|dmic|array|built-?in/.test(combined));
  const isInternalMic =
    /internal-mic|digital-mic|dmic|built-?in.*mic|internal microphone/.test(
      combined,
    );
  const isInternalSpeaker =
    /\bspeaker\b/.test(combined) &&
    !/external|bluetooth|usb|hdmi|displayport/.test(`${combined} ${bus}`);
  const isHdmi = /\b(hdmi|displayport|dp)\b/.test(combined);
  const isLine = /line[\s-]?out|line[\s-]?in|spdif|optical|aux/.test(combined);
  const isBluetooth =
    bus === "bluetooth" ||
    /bluez|bluetooth/.test(`${endpoint.name || ""} ${combined}`);
  const isUsb =
    bus === "usb" || /usb/i.test(`${endpoint.name || ""} ${combined}`);

  const isInput =
    endpoint.kind === "source" ||
    /input|mic|capture/.test((port.name || "").toLowerCase()) ||
    isHeadsetMic;

  let type = isInput ? "Audio input" : "Audio output";
  let connection = "unknown";
  let jackType = "Audio";

  if (isBluetooth) {
    jackType = "Bluetooth";
    connection = "external";
    type = isInput
      ? "Bluetooth Microphone"
      : isHeadphone
        ? "Bluetooth Headphones"
        : "Bluetooth Audio";
  } else if (isUsb) {
    jackType = "USB";
    connection = "external";
    type = isHeadsetMic
      ? "USB Headset Mic"
      : isHeadphone
        ? "USB Headphones"
        : isInput
          ? "USB Microphone"
          : "USB Audio Output";
  } else if (isHdmi) {
    jackType = "HDMI/DP";
    connection = "external";
    type = "HDMI/DP Audio";
  } else if (isHeadsetMic) {
    jackType = "3.5mm";
    connection = "external";
    type = "Headset Microphone";
  } else if (isHeadphone) {
    jackType = "3.5mm";
    connection = "external";
    type = "Headphones";
  } else if (isExternalMic) {
    jackType = "3.5mm";
    connection = "external";
    type = "External Microphone";
  } else if (isLine) {
    jackType = "3.5mm / Line";
    connection = "external";
    type = isInput ? "Line Input" : "Line Output";
  } else if (isInternalMic) {
    jackType = "Internal";
    connection = "internal";
    type = "Internal Microphone";
  } else if (isInternalSpeaker) {
    jackType = "Internal";
    connection = "internal";
    type = "Internal Speakers";
  }

  return {
    type,
    connection,
    jackType,
    isInput,
    isHeadphone: isHeadphone || isHeadsetMic,
    isMicrophone: isExternalMic || isInternalMic || isHeadsetMic,
    isExternal: connection === "external",
    isUsb,
    isBluetooth,
  };
}

function parseAmixerContents(output = "", cardIndex = 0, cardName = "") {
  const devices = [];
  const blocks = String(output).split(/(?=numid=\d+)/);

  for (const block of blocks) {
    const header = block.match(/numid=\d+,iface=CARD,name='([^']+)'/i);
    if (!header) continue;
    const controlName = header[1].trim();
    if (!/jack$/i.test(controlName) || /phantom/i.test(controlName)) continue;

    const valMatch = block.match(/:\s*values=(on|off)/i);
    if (!valMatch || valMatch[1].toLowerCase() !== "on") continue;

    const lower = controlName.toLowerCase();
    const isHeadsetMic = /headset.*mic|headphone.*mic/.test(lower);
    const isHeadphone =
      /headphone|headset|earphone/.test(lower) && !isHeadsetMic;
    const isMic = /\bmic\b|microphone/.test(lower);
    const isHdmi = /\b(hdmi|dp|displayport)\b/.test(lower);

    let type = "Audio Jack";
    let jackType = "3.5mm";
    if (isHdmi) {
      type = "HDMI/DP Audio";
      jackType = "HDMI/DP";
    } else if (isHeadsetMic) {
      type = "Headset Microphone";
    } else if (isHeadphone) {
      type = "Headphones";
    } else if (isMic) {
      type = "External Microphone";
    } else if (/line/.test(lower)) {
      type = /in/.test(lower) ? "Line Input" : "Line Output";
    }

    const cleanName = controlName.replace(/\s+Jack$/i, "").trim();
    const displayName = cardName ? `${cleanName} (${cardName})` : cleanName;

    devices.push(
      createDevice({
        id: makeId("audio-jack", `card${cardIndex}`, cleanName),
        name: displayName,
        manufacturer: cardName || "ALSA Audio Jack",
        vendor: cardName || "ALSA Audio Jack",
        type,
        category: "Audio",
        connection: "external",
        confidence: "high",
        reason: `ALSA jack control '${controlName}' reports plugged in (on)`,
        source: "ALSA Jack",
        removable: true,
        driver: ["snd_hda_intel"],
        status: "connected",
        details: {
          model: `alsa-card${cardIndex}-${norm(cleanName)}`,
          card: cardIndex,
          cardName,
          controlName,
          jackType,
          direction: isMic ? "Input" : "Output",
          available: "yes",
          headphone: isHeadphone || isHeadsetMic,
          microphone: isMic,
          pluggedIn: true,
        },
      }),
    );
  }

  return devices;
}

async function getAlsaCards() {
  const raw = await readFile(path.join(PROC_ASOUND_PATH, "cards"));
  if (!raw) return [];
  const cards = [];
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*(\d+)\s+\[([^\]]+)\]:\s*(.+?)\s*-\s*(.+)$/);
    if (m) {
      cards.push({
        index: parseInt(m[1], 10),
        id: m[2].trim(),
        driver: m[3].trim(),
        name: m[4].trim(),
      });
    }
  }
  return cards;
}

async function getLinuxAudioPorts() {
  if (!IS_LINUX) return [];

  const devices = [];
  const activeJackKeys = new Set();
  let pactlWorked = false;

  try {
    const [sinkOut, sourceOut, cardOut] = await Promise.all([
      execCmd("pactl", ["list", "sinks"], { timeout: 3000 }),
      execCmd("pactl", ["list", "sources"], { timeout: 3000 }),
      execCmd("pactl", ["list", "cards"], { timeout: 3000 }).catch(() => ""),
    ]);

    pactlWorked = Boolean(sinkOut || sourceOut || cardOut);

    const sinks = parsePactlSection(sinkOut, /^Sink #/gm, "sink");
    const sources = parsePactlSection(sourceOut, /^Source #/gm, "source");
    const cards = cardOut
      ? parsePactlSection(cardOut, /^Card #/gm, "card")
      : [];

    for (const endpoint of [...sinks, ...sources]) {
      for (const port of endpoint.ports) {
        if (port.available !== "yes") continue;
        const info = classifyAudioPort(port, endpoint);
        if (!info) continue;

        const cardName =
          endpoint.properties?.["alsa.card_name"] ||
          endpoint.properties?.["device.product.name"] ||
          endpoint.description ||
          "Audio Device";

        const vendor =
          endpoint.properties?.["device.vendor.name"] ||
          endpoint.properties?.["alsa.card_name"] ||
          (info.jackType === "3.5mm" ? "3.5mm Audio Jack" : cardName);

        const isActivePort = endpoint.activePort === port.name;
        const jackKey = `${endpoint.properties?.["alsa.card"] ?? endpoint.name}-${norm(port.name)}`;
        activeJackKeys.add(jackKey);
        if (info.isHeadphone && !info.isInput)
          activeJackKeys.add("headphone-out");
        if (info.isMicrophone && info.isExternal)
          activeJackKeys.add("headset-mic-in");

        const displayName =
          port.description &&
          cardName &&
          !port.description.toLowerCase().includes(cardName.toLowerCase())
            ? `${port.description} (${cardName})`
            : port.description || cardName;

        devices.push(
          createDevice({
            id: makeId(
              "audio-port",
              endpoint.kind,
              endpoint.properties?.["alsa.card"] ?? endpoint.name,
              port.name,
            ),
            name: displayName,
            manufacturer: vendor,
            vendor,
            type: info.type,
            category: "Audio",
            connection: info.connection,
            confidence: "high",
            reason: `Audio port reports connected (${info.jackType}, ${isActivePort ? "active output/input" : "available"})`,
            source: "Audio Port",
            removable: info.isExternal,
            driver: unique([
              endpoint.properties?.["device.bus"],
              endpoint.driver,
            ]),
            status: "connected",
            details: {
              model: `port-${norm(port.name)}-${endpoint.properties?.["alsa.card"] ?? "0"}`,
              endpoint: endpoint.description,
              endpointName: endpoint.name,
              port: port.name,
              activePort: endpoint.activePort,
              isActivePort,
              state: endpoint.state,
              available: port.available,
              direction: info.isInput ? "Input" : "Output",
              jackType: info.jackType,
              bus: endpoint.properties?.["device.bus"] || null,
              card: endpoint.properties?.["alsa.card"] || null,
              cardName,
              headphone: info.isHeadphone,
              microphone: info.isMicrophone,
              pluggedIn: true,
            },
          }),
        );
      }
    }

    for (const card of cards) {
      for (const port of card.ports) {
        if (port.available !== "yes") continue;
        const info = classifyAudioPort(port, { ...card, kind: undefined });
        if (!info || !info.isExternal) continue;

        const cardIdx = card.properties?.["alsa.card"] ?? card.name;
        const jackKey = `${cardIdx}-${norm(port.name)}`;
        if (activeJackKeys.has(jackKey)) continue;
        if (
          info.isHeadphone &&
          !info.isInput &&
          activeJackKeys.has("headphone-out")
        )
          continue;
        if (
          info.isMicrophone &&
          info.isExternal &&
          activeJackKeys.has("headset-mic-in")
        )
          continue;

        activeJackKeys.add(jackKey);
        const cardName =
          card.properties?.["alsa.card_name"] ||
          card.properties?.["device.description"] ||
          card.description ||
          "Audio Card";

        devices.push(
          createDevice({
            id: makeId("audio-card-port", cardIdx, port.name),
            name: `${port.description || info.type} (${cardName})`,
            manufacturer:
              card.properties?.["device.vendor.name"] || "3.5mm Audio Jack",
            vendor:
              card.properties?.["device.vendor.name"] || "3.5mm Audio Jack",
            type: info.type,
            category: "Audio",
            connection: info.connection,
            confidence: "high",
            reason: `Audio card jack reports plugged in (${info.jackType})`,
            source: "Audio Port",
            removable: info.isExternal,
            status: "connected",
            details: {
              model: `port-${norm(port.name)}-${cardIdx}`,
              port: port.name,
              profiles: port.profiles || null,
              available: port.available,
              direction: info.isInput ? "Input" : "Output",
              jackType: info.jackType,
              card: cardIdx,
              cardName,
              headphone: info.isHeadphone,
              microphone: info.isMicrophone,
              pluggedIn: true,
            },
          }),
        );
      }
    }
  } catch {
    pactlWorked = false;
  }

  const hasExternalHeadphone = devices.some(
    (d) => d.details?.headphone === true && d.connection === "external",
  );
  if (!pactlWorked || !hasExternalHeadphone) {
    try {
      const cards = await getAlsaCards();
      const jackResults = await Promise.all(
        cards.map(async (card) => {
          try {
            const out = await execCmd(
              "amixer",
              ["-c", String(card.index), "contents"],
              { timeout: 2500 },
            );
            return parseAmixerContents(out, card.index, card.name);
          } catch {
            return [];
          }
        }),
      );

      for (const dev of jackResults.flat()) {
        const isDupHeadphone =
          dev.details?.headphone && activeJackKeys.has("headphone-out");
        const isDupMic =
          dev.details?.microphone && activeJackKeys.has("headset-mic-in");
        if (isDupHeadphone || isDupMic) continue;
        devices.push(dev);
      }
    } catch {
      // amixer unavailable
    }
  }

  return devices;
}

// WINDOWS: PERSISTENT CORE AUDIO + BFS 3.5MM JACK + FAST WIN32_PNPENTITY COLLECTOR

const WINDOWS_PERSISTENT_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'

$csharp = @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public class CorestatWinUsbAudio {
    [StructLayout(LayoutKind.Sequential)]
    struct PROPERTYKEY {
        public Guid fmtid;
        public uint pid;
    }

    [StructLayout(LayoutKind.Explicit)]
    struct PROPVARIANT {
        [FieldOffset(0)] public ushort vt;
        [FieldOffset(8)] public IntPtr ptr;
        [FieldOffset(8)] public uint uintVal;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct KSJACK_DESCRIPTION {
        public uint ChannelMapping;
        public uint Color;
        public int ConnectionType;
        public int GeoLocation;
        public int GenLocation;
        public int PortConnection;
        [MarshalAs(UnmanagedType.Bool)]
        public bool IsConnected;
    }

    [DllImport("ole32.dll")]
    static extern int PropVariantClear(ref PROPVARIANT pvar);

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class MMDeviceEnumeratorCom {}

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator {
        int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IMMDeviceCollection ppDevices);
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
        int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string pwstrId, out IMMDevice ppDevice);
        int RegisterEndpointNotificationCallback(IntPtr pClient);
        int UnregisterEndpointNotificationCallback(IntPtr pClient);
    }

    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceCollection {
        int GetCount(out int pcDevices);
        int Item(int nDevice, out IMMDevice ppDevice);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice {
        int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
        int OpenPropertyStore(int stgmAccess, out IPropertyStore ppProperties);
        int GetId([MarshalAs(UnmanagedType.LPWStr)] out string ppstrId);
        int GetState(out int pdwState);
    }

    [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore {
        int GetCount(out int cProps);
        int GetAt(int iProp, out PROPERTYKEY pkey);
        int GetValue(ref PROPERTYKEY key, out PROPVARIANT pv);
        int SetValue(ref PROPERTYKEY key, ref PROPVARIANT pv);
        int Commit();
    }

    [ComImport, Guid("2A07407E-6497-4A18-9787-32F79BD0D98F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDeviceTopology {
        int GetConnectorCount(out int pCount);
        int GetConnector(int nIndex, out IConnector ppConnector);
        int GetSubunitCount(out int pCount);
        int GetSubunit(int nIndex, out IntPtr ppSubunit);
        int GetPartById(int nId, out IntPtr ppPart);
        int GetDeviceId([MarshalAs(UnmanagedType.LPWStr)] out string ppwstrDeviceId);
        int GetSignalPath(IntPtr pIPartFrom, IntPtr pIPartTo, [MarshalAs(UnmanagedType.Bool)] bool bRejectMixedPaths, out IntPtr ppParts);
    }

    [ComImport, Guid("9C2C4058-23F5-41DE-877A-DF3AF236A09E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IConnector {
        int GetType(out int pType);
        int GetDataFlow(out int pFlow);
        int ConnectTo(IConnector pConnectTo);
        int Disconnect();
        int IsConnected([MarshalAs(UnmanagedType.Bool)] out bool pbConnected);
        int GetConnectedTo(out IConnector ppConTo);
        int GetConnectorIdConnectedTo([MarshalAs(UnmanagedType.LPWStr)] out string ppwstrConnectorId);
        int GetDeviceIdConnectedTo([MarshalAs(UnmanagedType.LPWStr)] out string ppwstrDeviceId);
    }

    [ComImport, Guid("AE2DE0E4-5BCA-4F2D-AA46-5D13F8FDB3A9"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPart {
        int GetName([MarshalAs(UnmanagedType.LPWStr)] out string ppwstrName);
        int GetLocalId(out uint pnId);
        int GetGlobalId([MarshalAs(UnmanagedType.LPWStr)] out string ppwstrGlobalId);
        int GetPartType(out int pPartType);
        int GetSubType(out Guid pSubType);
        int GetControlInterfaceCount(out uint pCount);
        int GetControlInterface(uint nIndex, out IntPtr ppInterface);
        int EnumPartsIncoming(out IntPtr ppParts);
        int EnumPartsOutgoing(out IntPtr ppParts);
        int GetTopologyObject(out IDeviceTopology ppTopology);
        int Activate(int dwClsContext, ref Guid refiid, [MarshalAs(UnmanagedType.IUnknown)] out object ppvObject);
        int RegisterControlChangeCallback(ref Guid refguidControl, IntPtr pNotify);
        int UnregisterControlChangeCallback(IntPtr pNotify);
    }

    [ComImport, Guid("4509F757-2D46-4637-8E62-CE7DB944F57B"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IKsJackDescription {
        int GetJackCount(out uint pcJacks);
        int GetJackDescription(uint nJack, out KSJACK_DESCRIPTION pDescription);
    }

    static readonly PROPERTYKEY PKEY_FriendlyName = new PROPERTYKEY {
        fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 14
    };
    static readonly PROPERTYKEY PKEY_DeviceDesc = new PROPERTYKEY {
        fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 2
    };
    static readonly PROPERTYKEY PKEY_AdapterName = new PROPERTYKEY {
        fmtid = new Guid("026e516e-b814-414b-83cd-856d6fef4822"), pid = 2
    };
    static readonly PROPERTYKEY PKEY_InstanceId = new PROPERTYKEY {
        fmtid = new Guid("b3f8fa53-0004-438e-9003-51a46e139bfc"), pid = 2
    };
    static readonly PROPERTYKEY PKEY_FormFactor = new PROPERTYKEY {
        fmtid = new Guid("1da5d803-d492-4edd-8c23-e0c0ffee7f0e"), pid = 0
    };

    static string ReadPropStr(IPropertyStore store, PROPERTYKEY key) {
        PROPVARIANT pv = new PROPVARIANT();
        try {
            if (store.GetValue(ref key, out pv) == 0 && pv.vt == 31 && pv.ptr != IntPtr.Zero) {
                return Marshal.PtrToStringUni(pv.ptr);
            }
        } catch {}
        finally { PropVariantClear(ref pv); }
        return null;
    }

    static int ReadPropInt(IPropertyStore store, PROPERTYKEY key, int fallback) {
        PROPVARIANT pv = new PROPVARIANT();
        try {
            if (store.GetValue(ref key, out pv) == 0 && (pv.vt == 19 || pv.vt == 23)) {
                return (int)pv.uintVal;
            }
        } catch {}
        finally { PropVariantClear(ref pv); }
        return fallback;
    }

    static void InspectConnector(IConnector hc, Guid iidJack, string epFlow, string adapter, string epName, string instId, List<object> jacks, HashSet<string> seenJackIds) {
        try {
            int cType = 0;
            hc.GetType(out cType);
            // 1 = Physical_Internal, 2 = Physical_External
            if (cType != 2 && cType != 1) return;

            int cFlow = 0; // 0 = In (Microphone), 1 = Out (Headphones/Speakers)
            hc.GetDataFlow(out cFlow);

            var part = hc as IPart;
            if (part == null) return;

            string globalId = null;
            part.GetGlobalId(out globalId);
            string partName = null;
            part.GetName(out partName);

            object jackObj;
            if (part.Activate(23, ref iidJack, out jackObj) != 0 || jackObj == null) return;
            var jackDesc = (IKsJackDescription)jackObj;

            uint jackCount = 0;
            if (jackDesc.GetJackCount(out jackCount) != 0 || jackCount == 0) return;

            for (uint j = 0; j < jackCount; j++) {
                KSJACK_DESCRIPTION desc;
                if (jackDesc.GetJackDescription(j, out desc) != 0) continue;
                // PortConnection: 0 = Jack, 1 = IntegratedDevice, 2 = BothIntegratedAndJack
                // ConnectionType: 3 = ATAPI internal
                if (!desc.IsConnected) continue;
                if (desc.PortConnection == 1 || desc.ConnectionType == 3) continue;

                string dedupeKey = (globalId ?? partName ?? adapter ?? "") + "#" + j + "#" + cFlow;
                if (!seenJackIds.Add(dedupeKey)) continue;

                jacks.Add(new {
                    id = dedupeKey,
                    flow = (cFlow == 0) ? "Capture" : "Render",
                    endpointFlow = epFlow,
                    name = partName ?? epName,
                    adapter = adapter,
                    instanceId = instId,
                    connectionType = desc.ConnectionType,
                    geoLocation = desc.GeoLocation,
                    portConnection = desc.PortConnection,
                    color = desc.Color
                });
            }
        } catch {}
    }

    static void CollectJacksBfs(IMMDevice dev, string flow, string adapter, string epName, string instId, List<object> jacks, HashSet<string> seenJackIds) {
        try {
            Guid iidTopo = new Guid("2A07407E-6497-4A18-9787-32F79BD0D98F");
            Guid iidJack = new Guid("4509F757-2D46-4637-8E62-CE7DB944F57B");

            object topoObj;
            if (dev.Activate(ref iidTopo, 23, IntPtr.Zero, out topoObj) != 0 || topoObj == null) return;

            var visitedTopos = new HashSet<string>();
            var queue = new Queue<IDeviceTopology>();
            queue.Enqueue((IDeviceTopology)topoObj);

            int hops = 0;
            while (queue.Count > 0 && hops++ < 24) {
                var topo = queue.Dequeue();
                string topoId = null;
                try { topo.GetDeviceId(out topoId); } catch {}
                if (!string.IsNullOrEmpty(topoId) && !visitedTopos.Add(topoId)) continue;

                int count = 0;
                if (topo.GetConnectorCount(out count) != 0) continue;

                for (int c = 0; c < count; c++) {
                    IConnector conn;
                    if (topo.GetConnector(c, out conn) != 0 || conn == null) continue;

                    InspectConnector(conn, iidJack, flow, adapter, epName, instId, jacks, seenJackIds);

                    try {
                        IConnector nextConn;
                        if (conn.GetConnectedTo(out nextConn) == 0 && nextConn != null) {
                            var nextPart = nextConn as IPart;
                            if (nextPart != null) {
                                IDeviceTopology nextTopo;
                                if (nextPart.GetTopologyObject(out nextTopo) == 0 && nextTopo != null) {
                                    queue.Enqueue(nextTopo);
                                }
                            }
                        }
                    } catch {}
                }
            }
        } catch {}
    }

    public static object QueryAudio() {
        var endpoints = new List<object>();
        var jacks = new List<object>();
        var seenJackIds = new HashSet<string>();

        try {
            var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
            for (int f = 0; f <= 1; f++) {
                string flow = (f == 0) ? "Render" : "Capture";
                IMMDeviceCollection col;
                // State mask 1 = DEVICE_STATE_ACTIVE
                if (enumerator.EnumAudioEndpoints(f, 1, out col) != 0 || col == null) continue;
                int count;
                if (col.GetCount(out count) != 0) continue;

                for (int i = 0; i < count; i++) {
                    IMMDevice dev;
                    if (col.Item(i, out dev) != 0 || dev == null) continue;
                    string id = null;
                    dev.GetId(out id);
                    int state = 1;
                    dev.GetState(out state);

                    string friendly = null;
                    string desc = null;
                    string adapter = null;
                    string instId = null;
                    int formFactor = 10;

                    IPropertyStore store;
                    if (dev.OpenPropertyStore(0, out store) == 0 && store != null) {
                        friendly = ReadPropStr(store, PKEY_FriendlyName);
                        desc = ReadPropStr(store, PKEY_DeviceDesc);
                        adapter = ReadPropStr(store, PKEY_AdapterName);
                        instId = ReadPropStr(store, PKEY_InstanceId);
                        formFactor = ReadPropInt(store, PKEY_FormFactor, 10);
                    }

                    endpoints.Add(new {
                        Id = id,
                        Flow = flow,
                        State = state,
                        Name = friendly ?? desc ?? adapter ?? id,
                        ShortName = desc ?? friendly,
                        Adapter = adapter,
                        InstanceId = instId,
                        FormFactor = formFactor
                    });

                    CollectJacksBfs(dev, flow, adapter ?? friendly, friendly ?? desc, instId, jacks, seenJackIds);
                }
            }
        } catch {}

        return new {
            endpoints = endpoints,
            jacks = jacks
        };
    }
}
"@

$compileErr = $null
try { Add-Type -TypeDefinition $csharp -Language CSharp } catch { $compileErr = $_.Exception.Message }

$pnpClasses = @('USB','HIDClass','Bluetooth','Camera','Image','Media','DiskDrive','Net','Monitor','Printer','Ports','AudioEndpoint')

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq 'EXIT') { break }

  $audioData = @{ endpoints = @(); jacks = @() }
  if (-not $compileErr) {
    try { $audioData = [CorestatWinUsbAudio]::QueryAudio() } catch {}
  }

  $pnp = @()
  try {
    $pnp = @(Get-CimInstance -ClassName Win32_PnPEntity -Filter "Present=TRUE" | Where-Object {
      $pnpClasses -contains $_.PNPClass
    } | ForEach-Object {
      $inst = $_.DeviceID
      $caps = $null
      if ($inst -match '^USB\\\\') {
        try {
          $regPath = "HKLM:\\SYSTEM\\CurrentControlSet\\Enum\\$inst"
          $caps = (Get-ItemProperty -Path $regPath -Name Capabilities).Capabilities
        } catch {}
      }
      [PSCustomObject]@{
        InstanceId   = [string]$inst
        FriendlyName = [string]$_.Name
        Manufacturer = [string]$_.Manufacturer
        Class        = [string]$_.PNPClass
        Service      = [string]$_.Service
        Status       = [string]$_.Status
        Capabilities = $caps
      }
    })
  } catch {}

  $out = @{
    audioEndpoints = @($audioData.endpoints)
    audioJacks     = @($audioData.jacks)
    pnpDevices     = @($pnp)
    err            = $compileErr
  } | ConvertTo-Json -Depth 5 -Compress

  [Console]::Out.WriteLine($out)
  [Console]::Out.Flush()
}
`;

const WIN_FORM_FACTOR = {
  0: "Remote Audio",
  1: "Speakers",
  2: "Line Level",
  3: "Headphones",
  4: "Microphone",
  5: "Headset",
  6: "Handset",
  7: "Digital Audio",
  8: "SPDIF",
  9: "HDMI/DP Audio",
  10: "Audio Device",
};

const WIN_JACK_CONN_TYPE = {
  1: "3.5mm",
  2: "1/4 inch",
  4: "RCA",
  5: "Optical",
  6: "Digital",
  7: "Analog",
  8: "Multichannel DIN",
  9: "XLR",
  10: "RJ11",
  11: "Combo Jack",
};

function parseWindowsSnapshot(rawJson = "") {
  let payload;
  try {
    payload =
      typeof rawJson === "string" ? JSON.parse(rawJson.trim()) : rawJson;
  } catch {
    return {
      usbDevices: [],
      systemDevices: [],
      audioPorts: [],
      pnpBluetooth: [],
    };
  }

  const audioEndpoints = Array.isArray(payload?.audioEndpoints)
    ? payload.audioEndpoints
    : payload?.audioEndpoints
      ? [payload.audioEndpoints]
      : [];

  const audioJacks = Array.isArray(payload?.audioJacks)
    ? payload.audioJacks
    : payload?.audioJacks
      ? [payload.audioJacks]
      : [];

  const pnpDevices = Array.isArray(payload?.pnpDevices)
    ? payload.pnpDevices
    : payload?.pnpDevices
      ? [payload.pnpDevices]
      : [];

  const usbDevices = [];
  const systemDevices = [];
  const audioPorts = [];
  const pnpBluetooth = [];
  const seenAudioNames = new Set();
  let hasExternalHeadphoneEndpoint = false;
  let hasExternalMicEndpoint = false;

  for (const ep of audioEndpoints) {
    const flow = String(ep.Flow || "").toLowerCase();
    const isInput = flow === "capture";
    const formFactor = Number(ep.FormFactor);
    const formLabel =
      WIN_FORM_FACTOR[formFactor] || (isInput ? "Audio input" : "Audio output");
    const rawName = clean(ep.Name, formLabel);
    const shortName = clean(ep.ShortName, rawName);
    const adapter = clean(ep.Adapter, "Windows Audio");
    const inst = String(ep.InstanceId || "");
    const lowerAll = `${rawName} ${adapter} ${inst}`.toLowerCase();

    const isBluetooth = /bth|bluetooth/.test(lowerAll);
    const isUsb = /\.usb\\|\\usb#|\busb\b/.test(lowerAll);
    const isHdmi =
      formFactor === 9 ||
      /hdmi|displayport|intel\(r\) display audio|nvidia high definition audio|amd high definition audio/.test(
        lowerAll,
      );
    const isHeadphone =
      formFactor === 3 ||
      formFactor === 5 ||
      /headphone|headset|earphone|earbud/.test(lowerAll);
    const isInternalSpeaker =
      !isBluetooth &&
      !isUsb &&
      !isHdmi &&
      !isHeadphone &&
      (formFactor === 1 || /\bspeaker\b/.test(lowerAll)) &&
      !/external/.test(lowerAll);
    const isInternalMic =
      !isBluetooth &&
      !isUsb &&
      isInput &&
      !isHeadphone &&
      /array|internal|built-?in|digital mic/.test(lowerAll);

    let connection = "external";
    let jackType = "3.5mm";
    let type = formLabel;

    if (isBluetooth) {
      jackType = "Bluetooth";
      type = isInput
        ? "Bluetooth Microphone"
        : isHeadphone
          ? "Bluetooth Headphones"
          : "Bluetooth Audio";
    } else if (isUsb) {
      jackType = "USB";
      type = isInput
        ? "USB Microphone"
        : isHeadphone
          ? "USB Headphones"
          : "USB Audio";
    } else if (isHdmi) {
      jackType = "HDMI/DP";
      type = "HDMI/DP Audio";
    } else if (isInternalSpeaker) {
      connection = "internal";
      jackType = "Internal";
      type = "Internal Speakers";
    } else if (isInternalMic) {
      connection = "internal";
      jackType = "Internal";
      type = "Internal Microphone";
    } else if (formFactor === 3 || /headphone|earphone/.test(lowerAll)) {
      type = "Headphones";
    } else if (formFactor === 5 || /headset/.test(lowerAll)) {
      type = isInput ? "Headset Microphone" : "Headset";
    } else if (formFactor === 4 || isInput) {
      type = "External Microphone";
    }

    if (connection === "external" && isHeadphone && !isInput) {
      hasExternalHeadphoneEndpoint = true;
    }
    if (connection === "external" && isInput) {
      hasExternalMicEndpoint = true;
    }

    const displayName =
      adapter && !rawName.toLowerCase().includes(adapter.toLowerCase())
        ? `${rawName} (${adapter})`
        : rawName;

    const { vendorId, productId } = parseVidPidFromInstanceId(inst);
    seenAudioNames.add(norm(shortName));
    seenAudioNames.add(norm(rawName));

    audioPorts.push(
      createDevice({
        id: makeId("audio-port-win", flow, ep.Id || rawName),
        name: displayName,
        manufacturer: adapter,
        vendor: adapter,
        vendorId,
        productId,
        type,
        category: "Audio",
        connection,
        confidence: "high",
        reason: `Windows MMDevice reports active (${jackType}, ${isInput ? "Input" : "Output"})`,
        source: "Audio Port",
        removable: connection === "external",
        status: "connected",
        details: {
          model: `win-endpoint-${norm(ep.Id || rawName)}`,
          endpoint: rawName,
          adapter,
          formFactor: formLabel,
          jackType,
          direction: isInput ? "Input" : "Output",
          available: "yes",
          headphone: isHeadphone,
          microphone: isInput,
          pluggedIn: true,
        },
      }),
    );
  }

  // Physical 3.5mm / external audio jacks detected via Core Audio IKsJackDescription
  for (const jack of audioJacks) {
    const flow = String(jack.flow || "").toLowerCase();
    const isInput = flow === "capture";
    const jackType = WIN_JACK_CONN_TYPE[Number(jack.connectionType)] || "3.5mm";
    const adapter = clean(jack.adapter, "Audio Device");
    const rawJackName = clean(jack.name, "");

    if (
      !isInput &&
      hasExternalHeadphoneEndpoint &&
      /3\.5mm|analog/i.test(jackType)
    ) {
      continue;
    }
    if (isInput && hasExternalMicEndpoint && /3\.5mm|analog/i.test(jackType)) {
      continue;
    }

    const isHdmi = /hdmi|displayport|\bdp\b/i.test(`${rawJackName} ${adapter}`);
    const isLine = /line[\s-]?in|line[\s-]?out|spdif|optical/i.test(
      rawJackName,
    );
    let type = isInput ? "External Microphone" : "Headphones";
    if (isHdmi) {
      type = "HDMI/DP Audio";
    } else if (isLine) {
      type = isInput ? "Line Input" : "Line Output";
    } else if (isInput && /headset/i.test(rawJackName)) {
      type = "Headset Microphone";
    }

    const labelPart =
      rawJackName && !/unknown/i.test(rawJackName)
        ? rawJackName
        : `${type} (${jackType})`;
    const displayName =
      adapter && !labelPart.toLowerCase().includes(adapter.toLowerCase())
        ? `${labelPart} (${adapter})`
        : labelPart;

    const { vendorId, productId } = parseVidPidFromInstanceId(jack.instanceId);

    audioPorts.push(
      createDevice({
        id: makeId("audio-jack-win", flow, jack.id || displayName),
        name: displayName,
        manufacturer: adapter,
        vendor: adapter,
        vendorId,
        productId,
        type,
        category: "Audio",
        connection: "external",
        confidence: "high",
        reason: `Windows IKsJackDescription reports jack plugged in (${jackType}, ${isInput ? "Input" : "Output"})`,
        source: "Audio Port",
        removable: true,
        status: "connected",
        details: {
          model: `win-jack-${norm(jack.id || displayName)}`,
          adapter,
          jackType,
          direction: isInput ? "Input" : "Output",
          available: "yes",
          headphone: !isInput && !isHdmi && !isLine,
          microphone: isInput,
          pluggedIn: true,
        },
      }),
    );
  }

  for (const item of pnpDevices) {
    const inst = String(item.InstanceId || "");
    const cls = String(item.Class || "");
    const name = clean(item.FriendlyName, "");
    if (!name || /^USB Composite Device$/i.test(name)) continue;

    const { vendorId, productId, interfaceNumber } =
      parseVidPidFromInstanceId(inst);
    const vendor = resolveVendor(item.Manufacturer, vendorId);
    const isPresent = String(item.Status || "").toUpperCase() === "OK";

    // CM_DEVCAP_REMOVABLE = 0x04 from HKLM\SYSTEM\CurrentControlSet\Enum\...\Capabilities
    let removable = null;
    if (
      item.Capabilities != null &&
      Number.isFinite(Number(item.Capabilities))
    ) {
      removable = Boolean(Number(item.Capabilities) & 0x04);
    }

    if (cls === "Bluetooth" && /^BTHENUM\\|^BTHLE\\/i.test(inst)) {
      if (/enumerator|protocol|transport|rfcomm|avrcp|service/i.test(name))
        continue;
      pnpBluetooth.push(
        createDevice({
          id: makeId("bluetooth-win", inst),
          name,
          manufacturer: vendor,
          vendor,
          vendorId,
          productId,
          type: "Bluetooth device",
          category: "Wireless",
          connection: "external",
          confidence: "high",
          reason: "Windows Bluetooth PnP device",
          source: "Bluetooth",
          removable: true,
          driver: item.Service ? [item.Service] : [],
          status: isPresent ? "connected" : "paired",
          details: {
            instanceId: inst,
            class: cls,
          },
        }),
      );
      continue;
    }

    if (cls === "AudioEndpoint") {
      if (isPresent && !seenAudioNames.has(norm(name.split("(")[0]))) {
        const lower = name.toLowerCase();
        const isInput = /mic|microphone|input/.test(lower);
        const isHeadphone = /headphone|headset|earphone/.test(lower);
        const isInternal =
          !isHeadphone && /\bspeaker\b|array|internal/.test(lower);
        audioPorts.push(
          createDevice({
            id: makeId("audio-ep-win", inst),
            name,
            manufacturer: vendor,
            vendor,
            type: isHeadphone
              ? "Headphones"
              : isInput
                ? "Audio input"
                : "Audio output",
            category: "Audio",
            connection: isInternal ? "internal" : "external",
            confidence: "medium",
            reason: "Windows AudioEndpoint reports active",
            source: "Audio Port",
            removable: !isInternal,
            status: "connected",
            details: {
              instanceId: inst,
              direction: isInput ? "Input" : "Output",
              headphone: isHeadphone,
              microphone: isInput,
              pluggedIn: true,
            },
          }),
        );
      }
      continue;
    }

    if (/^USB\\/i.test(inst) || cls === "USB") {
      const isHub =
        /\b(root hub|usb hub|generic.*hub|host controller)\b/i.test(name) ||
        /^ROOT_HUB/i.test(inst);
      const drivers = item.Service ? [item.Service] : [];
      const typeInfo = isHub
        ? { type: "Hub", category: "Hub" }
        : getUSBDeviceType(null, [], drivers, name);
      const connectionInfo = classifyConnection({
        isHub,
        removable,
        serial: null,
        name,
        manufacturer: vendor,
        category: typeInfo.category,
      });

      const device = createDevice({
        id: makeId("usb-win", vendorId, productId, inst),
        name,
        manufacturer: vendor,
        vendor,
        vendorId,
        productId,
        type: typeInfo.type,
        category: typeInfo.category,
        connection: connectionInfo.connection,
        confidence: connectionInfo.confidence,
        reason: connectionInfo.reason,
        source: "USB",
        port: interfaceNumber ? `MI_${interfaceNumber}` : null,
        removable,
        driver: drivers,
        status: isPresent ? "connected" : "disconnected",
        details: {
          bus: "USB",
          class: cls,
          instanceId: inst,
        },
      });

      if (isHub) systemDevices.push(device);
      else usbDevices.push(device);
    }
  }

  return { usbDevices, systemDevices, audioPorts, pnpBluetooth };
}

let _winUsbWorker = null;
let _winUsbBusy = false;
let _winUsbCache = null;
let _winUsbIdleTimer = null;

function _stopWindowsUsbWorker() {
  if (_winUsbIdleTimer) {
    clearTimeout(_winUsbIdleTimer);
    _winUsbIdleTimer = null;
  }
  if (!_winUsbWorker) return;
  const worker = _winUsbWorker;
  _winUsbWorker = null;
  try {
    if (worker.stdin && !worker.stdin.destroyed) {
      worker.stdin.write("EXIT\n");
      worker.stdin.end();
    }
  } catch {}
  try {
    worker.kill();
  } catch {}
}

function _scheduleWindowsUsbIdleStop() {
  if (_winUsbIdleTimer) clearTimeout(_winUsbIdleTimer);
  _winUsbIdleTimer = setTimeout(() => {
    if (!_winUsbBusy && !watcherState.active) {
      _stopWindowsUsbWorker();
    }
  }, 60000);
  if (typeof _winUsbIdleTimer.unref === "function") {
    _winUsbIdleTimer.unref();
  }
}

function _ensureWindowsUsbWorker() {
  if (_winUsbWorker && !_winUsbWorker.killed) {
    return _winUsbWorker;
  }

  const encoded = Buffer.from(WINDOWS_PERSISTENT_SCRIPT, "utf16le").toString(
    "base64",
  );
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
    if (_winUsbWorker === worker) {
      _winUsbWorker = null;
    }
    if (worker._pendingReject) {
      const reject = worker._pendingReject;
      worker._pendingResolve = null;
      worker._pendingReject = null;
      reject(new Error("PowerShell USB/Audio worker exited"));
    }
  };

  worker.on("error", handleExit);
  worker.on("exit", handleExit);

  _winUsbWorker = worker;
  return worker;
}

async function getWindowsSnapshot() {
  const empty = {
    usbDevices: [],
    systemDevices: [],
    audioPorts: [],
    pnpBluetooth: [],
  };
  if (!IS_WINDOWS) return empty;

  if (_winUsbBusy && _winUsbCache) {
    return _winUsbCache;
  }

  _winUsbBusy = true;
  try {
    const worker = _ensureWindowsUsbWorker();
    const timeoutMs = worker._isWarm ? 5000 : 12000;

    const stdout = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        worker._pendingResolve = null;
        worker._pendingReject = null;
        _stopWindowsUsbWorker();
        reject(new Error("PowerShell USB/Audio worker timeout"));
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

    const parsed = parseWindowsSnapshot(stdout);
    _winUsbCache = parsed;
    _scheduleWindowsUsbIdleStop();
    return parsed;
  } catch {
    return _winUsbCache || empty;
  } finally {
    _winUsbBusy = false;
  }
}

// GENERIC USB FALLBACK

async function getGenericUSBDevices() {
  const list = await safeCall(si.usb, []);
  const devices = [];
  const systemDevices = [];

  for (const item of list) {
    const name = clean(item.name, "Unknown USB Device");
    const isHub = /\b(root hub|usb hub|hub|host controller)\b/i.test(name);
    const typeInfo = isHub
      ? { type: "Hub", category: "Hub" }
      : getUSBDeviceType(null, [], [], name);
    const removable =
      typeof item.removable === "boolean" ? item.removable : null;
    const connectionInfo = classifyConnection({
      isHub,
      removable,
      serial: item.serialNumber,
      name,
      manufacturer: item.manufacturer,
      category: typeInfo.category,
    });

    const dev = createDevice({
      id: makeId(
        "usb",
        item.bus,
        item.deviceId,
        item.vendorId,
        item.productId,
        name,
      ),
      name,
      manufacturer: resolveVendor(item.manufacturer, item.vendorId),
      vendor: resolveVendor(item.manufacturer, item.vendorId),
      vendorId: item.vendorId,
      productId: item.productId,
      type: typeInfo.type,
      category: typeInfo.category,
      connection: connectionInfo.connection,
      confidence: connectionInfo.confidence,
      reason: connectionInfo.reason,
      source: "USB",
      bus: parseNumber(item.bus),
      deviceId: parseNumber(item.deviceId),
      serial: item.serialNumber,
      removable,
      status: "connected",
      details: { bus: "USB" },
    });

    if (isHub) systemDevices.push(dev);
    else devices.push(dev);
  }

  return { devices, systemDevices };
}

// CROSS-PLATFORM HARDWARE COLLECTORS

function addHardwareItems({
  items,
  source,
  category,
  type,
  getConnection,
  getName,
  getVendor,
}) {
  if (!Array.isArray(items)) return [];

  return items.map((item, index) => {
    const name = getName ? getName(item) : item.name;
    const vendor = getVendor
      ? getVendor(item)
      : item.manufacturer || item.vendor || "Unknown";
    const connResult = getConnection
      ? getConnection(item)
      : { connection: normalizeConnection(item.connection || item.channel) };

    const connection =
      typeof connResult === "string" ? connResult : connResult.connection;
    const confidence =
      typeof connResult === "object" ? connResult.confidence : undefined;
    const reason =
      typeof connResult === "object"
        ? connResult.reason
        : `${source} hardware detection`;

    return createDevice({
      id: makeId(
        source,
        item.id,
        item.vendor,
        item.model,
        item.serial,
        name,
        index,
      ),
      name,
      manufacturer: vendor,
      vendor,
      vendorId: item.vendorId,
      productId: item.productId,
      type: item.type || type || category,
      category,
      connection,
      confidence,
      reason,
      source,
      serial: item.serial || item.serialNumber,
      removable: typeof item.removable === "boolean" ? item.removable : null,
      driver: item.driver ? [item.driver] : [],
      status:
        item.status || (item.connected === true ? "connected" : "detected"),
      details: item,
    });
  });
}

async function getAudioDevices() {
  const audio = await safeCall(si.audio, []);

  return audio.map((item, index) => {
    const channel = clean(item.channel, "");
    const isInternal = /pci|pcie|hda|built-?in|onboard|acpi|soundwire/i.test(
      channel,
    );
    const connection = isInternal
      ? "internal"
      : normalizeConnection(channel || item.connection);
    const direction = [item.in ? "Input" : null, item.out ? "Output" : null]
      .filter(Boolean)
      .join(" / ");

    return createDevice({
      id: makeId("audio", item.id, item.name, item.channel, index),
      name: item.name || "Audio controller",
      manufacturer: item.manufacturer || "Unknown",
      vendor: item.manufacturer || "Unknown",
      type: item.type || "Controller",
      category: "Audio",
      connection,
      confidence: isInternal ? "high" : getConfidence(connection),
      reason: isInternal
        ? `Onboard audio controller (${channel})`
        : `Audio hardware detected (${channel || "unknown channel"})`,
      source: "Audio",
      removable: isInternal ? false : null,
      driver: item.driver ? [item.driver] : [],
      status: item.status || "detected",
      details: {
        channel: item.channel,
        direction,
        input: item.in ?? false,
        output: item.out ?? false,
        default: item.default ?? false,
        revision: item.revision,
      },
    });
  });
}

async function getBluetoothDevices(windowsBluetooth = []) {
  let list = await safeCall(si.bluetoothDevices, []);

  if (IS_LINUX && list.length === 0) {
    try {
      const stdout = await execCmd("bluetoothctl", ["devices", "Connected"], {
        timeout: 2500,
      });
      list = stdout
        .split(/\r?\n/)
        .map((line) => {
          const match = line.match(/Device\s+([0-9A-Fa-f:]{17})\s+(.+)/);
          if (!match) return null;
          return { mac: match[1], name: match[2].trim(), connected: true };
        })
        .filter(Boolean);
    } catch {
      list = [];
    }
  }

  const fromSi = list.map((item, index) => {
    const connected =
      item.connected === true ||
      item.isConnected === true ||
      String(item.state || "").toLowerCase() === "connected";

    return createDevice({
      id: makeId("bluetooth", item.mac || item.address, item.name, index),
      name: item.name || item.alias || "Bluetooth device",
      manufacturer: item.manufacturer || "Unknown",
      vendor: item.manufacturer || "Unknown",
      type: item.type ? `Bluetooth ${item.type}` : "Bluetooth device",
      category: "Wireless",
      connection: "external",
      confidence: "high",
      reason: `Detected through Bluetooth subsystem (${connected ? "connected" : "paired"})`,
      source: "Bluetooth",
      serial: item.mac || item.address,
      removable: true,
      status: connected ? "connected" : "paired",
      details: item,
    });
  });

  return [...fromSi, ...windowsBluetooth];
}

async function getCameras() {
  const list = await safeCall(si.camera, []);
  return addHardwareItems({
    items: list,
    source: "Camera",
    category: "Camera",
    type: "Camera",
    getConnection: (item) => normalizeConnection(item.connection),
    getName: (item) => item.name || item.model || "Camera",
  });
}

async function getKeyboards() {
  const list = await safeCall(si.keyboard, []);
  return addHardwareItems({
    items: list,
    source: "Keyboard",
    category: "Input",
    type: "Keyboard",
    getConnection: (item) => normalizeConnection(item.connection),
    getName: (item) => item.name || "Keyboard",
  });
}

async function getMice() {
  const list = await safeCall(si.mouse, []);
  return addHardwareItems({
    items: list,
    source: "Mouse",
    category: "Input",
    type: "Mouse",
    getConnection: (item) => normalizeConnection(item.connection),
    getName: (item) => item.name || item.type || "Pointing device",
  });
}

async function getDisplays() {
  const list = await safeCall(si.displays, []);
  return addHardwareItems({
    items: list,
    source: "Display",
    category: "Display",
    type: "Monitor",
    getConnection: (item) => {
      const connStr = String(item.connection || "");
      const isBuiltin =
        item.builtin === true || /\b(edp|lvds|dsi|internal)\b/i.test(connStr);
      if (isBuiltin) {
        return {
          connection: "internal",
          confidence: "high",
          reason: `Built-in display panel (${connStr || "internal"})`,
        };
      }
      if (
        /\b(hdmi|dp|displayport|vga|dvi|thunderbolt|usb-c)\b/i.test(connStr)
      ) {
        return {
          connection: "external",
          confidence: "high",
          reason: `External display interface (${connStr})`,
        };
      }
      return {
        connection: "unknown",
        confidence: "low",
        reason: "Display hardware detection",
      };
    },
    getName: (item) => {
      const model = clean(item.model) || clean(item.deviceName);
      if (model) return model;
      if (item.builtin === true) {
        return item.connection
          ? `Built-in Display (${item.connection})`
          : "Built-in Display";
      }
      return item.connection
        ? `External Display (${item.connection})`
        : "Display";
    },
    getVendor: (item) => clean(item.vendor) || "Unknown",
  });
}

async function getGPUs() {
  const list = await safeCall(si.gpu, []);
  return addHardwareItems({
    items: list,
    source: "GPU",
    category: "GPU",
    type: "Graphics controller",
    getConnection: () => ({
      connection: "internal",
      confidence: "high",
      reason: "Internal graphics processor",
    }),
    getName: (item) =>
      item.model || item.name || item.vendor || "Graphics controller",
  });
}

async function getStorageDevices() {
  const list = await safeCall(si.diskLayout, []);
  return addHardwareItems({
    items: list,
    source: "Storage",
    category: "Storage",
    type: "Storage device",
    getConnection: (item) => {
      const desc = `${item.interfaceType || ""} ${item.type || ""} ${item.name || ""}`;
      if (/\b(usb|external|thunderbolt|sd|mmc)\b/i.test(desc)) {
        return {
          connection: "external",
          confidence: "high",
          reason: `Removable/external storage (${item.interfaceType || item.type})`,
        };
      }
      return {
        connection: "internal",
        confidence: "high",
        reason: `Internal storage (${item.interfaceType || item.type || "SATA/NVMe"})`,
      };
    },
    getName: (item) =>
      item.name || item.device || item.model || "Storage device",
  });
}

async function getNetworkDevices() {
  const list = await safeCall(si.networkInterfaces, []);

  return list
    .filter((item) => {
      const iface = clean(item.iface, "");
      const ifaceName = clean(item.ifaceName, "");
      if (/^(lo|loopback)$/i.test(iface) || /^(lo|loopback)$/i.test(ifaceName))
        return false;
      if (item.internal === true && item.type === "virtual") return false;
      if (/^(docker|veth|br-|virbr|vmnet|tun|tap|zt|tailscale|wg)/i.test(iface))
        return false;
      return true;
    })
    .map((item, index) => {
      const iface = clean(item.iface || item.ifaceName, "Network adapter");
      const vendor =
        clean(item.vendor) || clean(item.manufacturer) || "Unknown";
      const model = clean(item.model);
      const displayName = model ? `${model} (${iface})` : iface;

      const isWireless =
        item.type === "wireless" ||
        /wlan|wlp|wifi|wi-fi|wireless/i.test(`${iface} ${model || ""}`);
      const isUsbNet = /usb/i.test(`${iface} ${model || ""}`);
      const status =
        item.operstate === "up"
          ? "connected"
          : item.operstate === "down"
            ? "disconnected"
            : item.operstate || "detected";

      return createDevice({
        id: makeId("network", iface, item.mac, index),
        name: displayName,
        manufacturer: vendor,
        vendor,
        type: isWireless ? "Wireless network adapter" : "Ethernet adapter",
        category: isWireless ? "Wireless" : "Network",
        connection: isUsbNet ? "external" : "internal",
        confidence: "high",
        reason: isUsbNet
          ? "USB network adapter"
          : isWireless
            ? "Onboard wireless network adapter"
            : "Onboard wired network adapter",
        source: "Network",
        removable: isUsbNet,
        status,
        details: item,
      });
    });
}

async function getPrinters() {
  const list = await safeCall(si.printer, []);
  return addHardwareItems({
    items: list,
    source: "Printer",
    category: "Printer",
    type: "Printer",
    getConnection: (item) => normalizeConnection(item.connection || item.uri),
    getName: (item) => item.name || item.model || "Printer",
  });
}

async function getSerialDevices() {
  const list = await safeCall(si.serialPorts, []);
  return addHardwareItems({
    items: list,
    source: "Serial",
    category: "Serial",
    type: "Serial device",
    getConnection: () => ({
      connection: "external",
      confidence: "medium",
      reason: "Serial port device",
    }),
    getName: (item) => item.name || item.device || "Serial device",
  });
}

async function getThunderboltDevices() {
  const list = await safeCall(si.thunderbolt, []);
  return addHardwareItems({
    items: list,
    source: "Thunderbolt",
    category: "Thunderbolt",
    type: "Thunderbolt device",
    getConnection: () => ({
      connection: "external",
      confidence: "high",
      reason: "Thunderbolt peripheral",
    }),
    getName: (item) => item.name || item.vendor || "Thunderbolt device",
  });
}

// CROSS-SOURCE DEDUPLICATION & CHANGE DIFFING

function getMergeKey(device) {
  if (!device) return null;
  if (device.source === "Audio Port" || device.source === "ALSA Jack") {
    return `audio-port-${device.id}`;
  }

  const category = norm(device.category);
  const vendor = norm(
    device.manufacturer !== "Unknown" ? device.manufacturer : device.vendor,
  );
  const model = norm(
    device.details?.model ||
      device.udev?.modelFromDb ||
      device.udev?.model ||
      device.name,
  );

  if (
    ["camera", "input", "storage"].includes(category) &&
    vendor &&
    vendor !== "unknown" &&
    model
  ) {
    return `${category}-${vendor}-${model}`;
  }
  return device.id;
}

function mergeTwoDevices(existing, incoming) {
  const pickBetterName =
    String(incoming.name || "").length > String(existing.name || "").length &&
    !isHexId(incoming.name)
      ? incoming.name
      : existing.name;

  const pickBetterVendor =
    existing.manufacturer &&
    existing.manufacturer !== "Unknown" &&
    !isHexId(existing.manufacturer)
      ? existing.manufacturer
      : incoming.manufacturer || existing.manufacturer;

  const rankConn = { external: 3, internal: 3, system: 2, unknown: 1 };
  const connWinner =
    incoming.confidence === "high" &&
    existing.confidence !== "high" &&
    incoming.connection !== "unknown"
      ? incoming
      : (rankConn[incoming.connection] || 0) >
          (rankConn[existing.connection] || 0)
        ? incoming
        : existing;

  const drivers = unique([
    ...(Array.isArray(existing.driver) ? existing.driver : []),
    ...(Array.isArray(incoming.driver) ? incoming.driver : []),
  ]);

  const interfaces = [...(existing.interfaces || [])];
  for (const item of incoming.interfaces || []) {
    if (
      !interfaces.some((e) => e.name === item.name && e.class === item.class)
    ) {
      interfaces.push(item);
    }
  }

  return {
    ...existing,
    ...incoming,
    id: existing.id || incoming.id,
    name: pickBetterName,
    manufacturer: pickBetterVendor,
    vendor: pickBetterVendor,
    vendorId: existing.vendorId || incoming.vendorId,
    productId: existing.productId || incoming.productId,
    bus: existing.bus ?? incoming.bus,
    deviceId: existing.deviceId ?? incoming.deviceId,
    port: existing.port || incoming.port,
    speed: existing.speed || incoming.speed,
    serial: existing.serial || incoming.serial,
    removable: existing.removable ?? incoming.removable,
    connection: connWinner.connection,
    confidence: connWinner.confidence,
    classificationReason: connWinner.classificationReason,
    driver: drivers,
    interfaces,
    udev: existing.udev || incoming.udev,
    details: { ...(existing.details || {}), ...(incoming.details || {}) },
    source:
      existing.source === incoming.source
        ? existing.source
        : unique([existing.source, incoming.source]).join(" + "),
    status:
      existing.status === "connected" || incoming.status === "connected"
        ? "connected"
        : incoming.status || existing.status,
  };
}

function deduplicateDevices(list) {
  const map = new Map();
  for (const device of list) {
    if (!device) continue;
    const key = getMergeKey(device);
    if (!key) continue;
    if (!map.has(key)) map.set(key, device);
    else map.set(key, mergeTwoDevices(map.get(key), device));
  }
  return [...map.values()];
}

function diffDevices(previousDevices = [], nextDevices = []) {
  const prevMap = new Map(previousDevices.map((d) => [d.id, d]));
  const nextMap = new Map(nextDevices.map((d) => [d.id, d]));

  const added = [];
  const removed = [];
  const updated = [];

  for (const [id, dev] of nextMap) {
    if (!prevMap.has(id)) {
      added.push(dev);
    } else {
      const prev = prevMap.get(id);
      if (prev.status !== dev.status || prev.connection !== dev.connection) {
        updated.push({ before: prev, after: dev });
      }
    }
  }
  for (const [id, dev] of prevMap) {
    if (!nextMap.has(id)) removed.push(dev);
  }

  return {
    added,
    removed,
    updated,
    hasChanges: added.length > 0 || removed.length > 0 || updated.length > 0,
  };
}

// MAIN DEVICE SERVICE

async function getUSBInfo() {
  const platform = os.platform();

  try {
    let usbDevices = [];
    let systemDevices = [];
    let audioPorts = [];
    let winBluetooth = [];

    if (IS_LINUX) {
      const [linuxUsb, linuxAudioPorts] = await Promise.all([
        getLinuxUSBDevices(),
        getLinuxAudioPorts(),
      ]);
      usbDevices = linuxUsb.devices;
      systemDevices = linuxUsb.systemDevices;
      audioPorts = linuxAudioPorts;
    } else if (IS_WINDOWS) {
      const winSnap = await getWindowsSnapshot();
      usbDevices = winSnap.usbDevices;
      systemDevices = winSnap.systemDevices;
      audioPorts = winSnap.audioPorts;
      winBluetooth = winSnap.pnpBluetooth;

      if (usbDevices.length === 0 && systemDevices.length === 0) {
        const fallbackUsb = await getGenericUSBDevices();
        usbDevices = fallbackUsb.devices;
        systemDevices = fallbackUsb.systemDevices;
      }
    } else {
      const genericUsb = await getGenericUSBDevices();
      usbDevices = genericUsb.devices;
      systemDevices = genericUsb.systemDevices;
    }

    const [
      audio,
      bluetooth,
      cameras,
      keyboards,
      mice,
      displays,
      gpus,
      storage,
      network,
      printers,
      serial,
      thunderbolt,
    ] = await Promise.all([
      getAudioDevices(),
      getBluetoothDevices(winBluetooth),
      getCameras(),
      getKeyboards(),
      getMice(),
      getDisplays(),
      getGPUs(),
      getStorageDevices(),
      getNetworkDevices(),
      getPrinters(),
      getSerialDevices(),
      getThunderboltDevices(),
    ]);

    const uniqueDevices = deduplicateDevices([
      ...audioPorts,
      ...usbDevices,
      ...bluetooth,
      ...audio,
      ...cameras,
      ...keyboards,
      ...mice,
      ...displays,
      ...gpus,
      ...storage,
      ...network,
      ...printers,
      ...serial,
      ...thunderbolt,
    ]);

    const externalDevices = uniqueDevices.filter(
      (d) => d.connection === "external",
    );
    const internalDevices = uniqueDevices.filter(
      (d) => d.connection === "internal",
    );
    const unknownDevices = uniqueDevices.filter(
      (d) => d.connection === "unknown",
    );
    const storageDevices = uniqueDevices.filter(
      (d) => d.category === "Storage",
    );
    const activeAudioPorts = uniqueDevices.filter(
      (d) => d.source === "Audio Port" || d.source === "ALSA Jack",
    );

    const countByCategory = (category) =>
      uniqueDevices.filter((d) => d.category === category).length;

    const bluetoothCount = uniqueDevices.filter(
      (d) =>
        d.source === "Bluetooth" ||
        String(d.type || "")
          .toLowerCase()
          .includes("bluetooth"),
    ).length;

    const summary = {
      total: uniqueDevices.length,
      external: externalDevices.length,
      internal: internalDevices.length,
      unknown: unknownDevices.length,
      storage: countByCategory("Storage"),
      hubs: systemDevices.length,
      cameras: countByCategory("Camera"),
      audio: countByCategory("Audio"),
      connectedAudioPorts: activeAudioPorts.length,
      input: countByCategory("Input"),
      wireless: countByCategory("Wireless"),
      network: countByCategory("Network"),
      displays: countByCategory("Display"),
      gpus: countByCategory("GPU"),
      printers: countByCategory("Printer"),
      serial: countByCategory("Serial"),
      thunderbolt: countByCategory("Thunderbolt"),
      usb: uniqueDevices.filter((d) => String(d.source || "").includes("USB"))
        .length,
      bluetooth: bluetoothCount,
    };

    return {
      available: true,
      platform,
      timestamp: new Date().toISOString(),
      count: uniqueDevices.length,
      connected: externalDevices.length > 0,
      liveWatching: watcherState.active,
      summary,
      devices: uniqueDevices,
      externalDevices,
      internalDevices,
      unknownDevices,
      storageDevices,
      audioPorts: activeAudioPorts,
      systemDevices,
    };
  } catch (error) {
    console.error("[Devices Service]", error);
    return {
      available: false,
      platform,
      timestamp: new Date().toISOString(),
      count: 0,
      connected: false,
      liveWatching: watcherState.active,
      summary: {
        total: 0,
        external: 0,
        internal: 0,
        unknown: 0,
        storage: 0,
        hubs: 0,
        cameras: 0,
        audio: 0,
        connectedAudioPorts: 0,
        input: 0,
        wireless: 0,
        network: 0,
        displays: 0,
        gpus: 0,
        printers: 0,
        serial: 0,
        thunderbolt: 0,
        usb: 0,
        bluetooth: 0,
      },
      devices: [],
      externalDevices: [],
      internalDevices: [],
      unknownDevices: [],
      storageDevices: [],
      audioPorts: [],
      systemDevices: [],
      error: error.message,
    };
  }
}

// REAL-TIME HOTPLUG WATCHER (LINUX + WINDOWS)

const watcherState = {
  active: false,
  processes: [],
  pollTimer: null,
  debounceTimer: null,
  lastSnapshot: null,
  listeners: new Set(),
  refreshing: false,
  pendingRefresh: false,
};

function spawnWatcherProcess(command, args, onEventLine) {
  try {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
      env: { ...process.env, LC_ALL: "C", LANG: "C" },
    });

    let buffer = "";
    child.stdout.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (line.trim()) onEventLine(line.trim());
      }
    });

    child.on("error", () => {});
    watcherState.processes.push(child);
    return child;
  } catch {
    return null;
  }
}

async function emitSnapshotIfChanged(force = false) {
  if (watcherState.refreshing) {
    watcherState.pendingRefresh = true;
    return;
  }
  watcherState.refreshing = true;
  try {
    const snapshot = await getUSBInfo();
    const prevDevices = watcherState.lastSnapshot?.devices || [];
    const changes = diffDevices(prevDevices, snapshot.devices);

    if (force || !watcherState.lastSnapshot || changes.hasChanges) {
      watcherState.lastSnapshot = snapshot;
      const payload = { ...snapshot, changes };
      for (const cb of watcherState.listeners) {
        try {
          cb(payload);
        } catch (err) {
          console.error("[Devices Watcher Listener]", err);
        }
      }
    }
  } finally {
    watcherState.refreshing = false;
    if (watcherState.pendingRefresh) {
      watcherState.pendingRefresh = false;
      scheduleRefresh(200);
    }
  }
}

function scheduleRefresh(delayMs = 250) {
  if (watcherState.debounceTimer) clearTimeout(watcherState.debounceTimer);
  watcherState.debounceTimer = setTimeout(
    () => emitSnapshotIfChanged(false),
    delayMs,
  );
}

function startDeviceWatcher(onChange, options = {}) {
  const { pollIntervalMs = 2500, emitInitial = true } = options;

  if (typeof onChange === "function") watcherState.listeners.add(onChange);

  if (!watcherState.active) {
    watcherState.active = true;

    if (IS_LINUX) {
      spawnWatcherProcess(
        "udevadm",
        [
          "monitor",
          "--udev",
          "--subsystem-match=usb",
          "--subsystem-match=sound",
          "--subsystem-match=input",
          "--subsystem-match=bluetooth",
          "--subsystem-match=drm",
          "--subsystem-match=block",
          "--subsystem-match=net",
        ],
        (line) => {
          if (/\b(add|remove|change|bind|unbind)\b/i.test(line))
            scheduleRefresh(250);
        },
      );

      spawnWatcherProcess("pactl", ["subscribe"], (line) => {
        if (/on (card|sink|source)\b/i.test(line)) scheduleRefresh(150);
      });
    } else if (IS_WINDOWS) {
      const psWatch = `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$watchCs = @"
using System;
using System.Runtime.InteropServices;

public class CorestatAudioNotify {
    [StructLayout(LayoutKind.Sequential)]
    public struct PROPERTYKEY { public Guid fmtid; public uint pid; }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class MMDeviceEnumeratorCom {}

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator {
        int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IntPtr ppEndpoint);
        int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string pwstrId, out IntPtr ppDevice);
        int RegisterEndpointNotificationCallback(IMMNotificationClient pClient);
        int UnregisterEndpointNotificationCallback(IMMNotificationClient pClient);
    }

    [ComImport, Guid("7991EEC9-7E89-4D85-8390-6C703CEC60C0"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IMMNotificationClient {
        void OnDeviceStateChanged([MarshalAs(UnmanagedType.LPWStr)] string pwstrDeviceId, int dwNewState);
        void OnDeviceAdded([MarshalAs(UnmanagedType.LPWStr)] string pwstrDeviceId);
        void OnDeviceRemoved([MarshalAs(UnmanagedType.LPWStr)] string pwstrDeviceId);
        void OnDefaultDeviceChanged(int flow, int role, [MarshalAs(UnmanagedType.LPWStr)] string pwstrDefaultDeviceId);
        void OnPropertyValueChanged([MarshalAs(UnmanagedType.LPWStr)] string pwstrDeviceId, PROPERTYKEY key);
    }

    [ComVisible(true), ClassInterface(ClassInterfaceType.None)]
    public class Client : IMMNotificationClient {
        public void OnDeviceStateChanged(string id, int state) { Console.Out.WriteLine("CHANGE:AUDIO_STATE"); Console.Out.Flush(); }
        public void OnDeviceAdded(string id) { Console.Out.WriteLine("CHANGE:AUDIO_ADD"); Console.Out.Flush(); }
        public void OnDeviceRemoved(string id) { Console.Out.WriteLine("CHANGE:AUDIO_REMOVE"); Console.Out.Flush(); }
        public void OnDefaultDeviceChanged(int flow, int role, string id) { Console.Out.WriteLine("CHANGE:AUDIO_DEFAULT"); Console.Out.Flush(); }
        public void OnPropertyValueChanged(string id, PROPERTYKEY key) { Console.Out.WriteLine("CHANGE:AUDIO_PROP"); Console.Out.Flush(); }
    }

    static IMMDeviceEnumerator _enum;
    static Client _client;

    public static void Start() {
        try {
            _enum = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
            _client = new Client();
            _enum.RegisterEndpointNotificationCallback(_client);
        } catch {}
    }
}
"@
try {
  Add-Type -TypeDefinition $watchCs -Language CSharp
  [CorestatAudioNotify]::Start()
} catch {}

Register-WmiEvent -Class Win32_DeviceChangeEvent -SourceIdentifier 'CorestatDevChange' | Out-Null
while ($true) {
  $evt = Wait-Event -SourceIdentifier 'CorestatDevChange' -Timeout 15
  if ($evt) {
    [Console]::Out.WriteLine('CHANGE:' + $evt.SourceEventArgs.NewEvent.EventType)
    [Console]::Out.Flush()
    Remove-Event -EventIdentifier $evt.EventIdentifier -ErrorAction SilentlyContinue
  }
}
`;
      const encoded = Buffer.from(psWatch, "utf16le").toString("base64");
      spawnWatcherProcess(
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
        (line) => {
          if (line.startsWith("CHANGE:")) scheduleRefresh(250);
        },
      );
    }

    watcherState.pollTimer = setInterval(
      () => emitSnapshotIfChanged(false),
      Math.max(1000, pollIntervalMs),
    );
  }

  if (emitInitial) emitSnapshotIfChanged(true);

  return {
    stop: () => {
      if (typeof onChange === "function")
        watcherState.listeners.delete(onChange);
      if (watcherState.listeners.size === 0) stopDeviceWatcher();
    },
  };
}

function stopDeviceWatcher() {
  watcherState.active = false;
  watcherState.listeners.clear();
  if (watcherState.pollTimer) {
    clearInterval(watcherState.pollTimer);
    watcherState.pollTimer = null;
  }
  if (watcherState.debounceTimer) {
    clearTimeout(watcherState.debounceTimer);
    watcherState.debounceTimer = null;
  }
  for (const child of watcherState.processes) {
    try {
      child.kill();
    } catch {}
  }
  watcherState.processes = [];
  _stopWindowsUsbWorker();
}

module.exports = {
  getUSBInfo,
  startDeviceWatcher,
  stopDeviceWatcher,
};
