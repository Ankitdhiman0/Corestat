const os = require("os");
const path = require("path");
const fs = require("fs/promises");
const si = require("systeminformation");
const { execFile } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);
const isWindows = process.platform === "win32";
const isLinux = process.platform === "linux";

const DEFAULT_TIMEOUT_MS = 10000;
const GRAPHICS_TIMEOUT_MS = 20000; // graphics is the slowest call on Windows
const CACHE_TTL_MS = 5 * 60 * 1000;

// ---- Helpers --------------------------------------------------------------

const withTimeout = (promise, ms) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

const safeCall = async (method, ms = DEFAULT_TIMEOUT_MS) => {
  try {
    return await withTimeout(Promise.resolve(method()), ms);
  } catch (error) {
    return null;
  }
};

// Firmware often ships junk like "To Be Filled By O.E.M." or "Default string"
const PLACEHOLDER =
  /^(to be filled|default string|system (product name|manufacturer|version|serial)|not (specified|applicable|available|provided)|none|unknown|undefined|n\/a|o\.e\.m\.?)/i;

const clean = (value) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text || PLACEHOLDER.test(text)) return null;
  return text;
};

const num = (value) => {
  const n = Number(value);
  return value !== null && value !== "" && Number.isFinite(n) && n > 0
    ? n
    : null;
};

const first = (...values) =>
  values.find((v) => v !== null && v !== undefined) ?? null;

const toArray = (v) => (Array.isArray(v) ? v : v ? [v] : []);

const runCommand = async (file, args, timeout = 5000) => {
  try {
    const { stdout } = await execFileAsync(file, args, {
      timeout,
      windowsHide: true,
      maxBuffer: 8 * 1024 * 1024,
    });
    return stdout;
  } catch (error) {
    return null;
  }
};

// "2019-25-11" / "11/25/2019" / "20191125000000.000000+000" -> "2019-11-25"
const normalizeDate = (value) => {
  const text = clean(value);
  if (!text) return null;

  let m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    let [, a, b, y] = m; // SMBIOS standard is MM/DD/YYYY
    if (Number(a) > 12) [a, b] = [b, a];
    return `${y}-${a.padStart(2, "0")}-${b.padStart(2, "0")}`;
  }

  m = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const [, y, a, b] = m;
    // Some libraries swap month and day
    return Number(a) > 12 && Number(b) <= 12
      ? `${y}-${b}-${a}`
      : `${y}-${a}-${b}`;
  }

  m = text.match(/^(\d{4})(\d{2})(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;

  return text;
};

// "Intel(R) Core(TM) i5-5200U CPU @ 2.20GHz" -> "Intel Core i5-5200U"
const cleanCpuName = (value) =>
  clean(
    String(value || "")
      .replace(/\((R|TM)\)|[®™]/gi, "")
      .replace(/\s+CPU\b.*$/i, "")
      .replace(/\s+@.*$/, "")
      .replace(/\s+\d+-Core Processor/i, "")
      .replace(/\s+/g, " "),
  );

// "Intel Corporation" -> "Intel", "Advanced Micro Devices, Inc. [AMD/ATI]" -> "Advanced Micro Devices"
const shortVendor = (value) =>
  clean(
    String(value || "")
      .replace(/\s*\[.*?\]/g, "")
      .replace(/,?\s*(Corporation|Corp\.?|Inc\.?)\s*$/i, "")
      .trim(),
  );

// ---- Monitor vendor names (PNP IDs from EDID) -----------------------------

const PNP_VENDORS = {
  AUO: "AU Optronics",
  BOE: "BOE",
  CMN: "Chimei Innolux",
  CPT: "Chunghwa Picture Tubes",
  HSD: "HannStar",
  IVO: "InfoVision",
  LGD: "LG Display",
  LPL: "LG Philips",
  SDC: "Samsung Display",
  SHP: "Sharp",
  DEL: "Dell",
  GSM: "LG Electronics",
  SAM: "Samsung",
  ACR: "Acer",
  AOC: "AOC",
  BNQ: "BenQ",
  PHL: "Philips",
  HWP: "HP",
  LEN: "Lenovo",
  ASU: "ASUS",
  MSI: "MSI",
  NEC: "NEC",
  VSC: "ViewSonic",
  APP: "Apple",
};

const pnpVendor = (id) => PNP_VENDORS[id] || clean(id);

// ---- Linux: DMI files (world-readable, no root needed) --------------------

const CHASSIS_TYPES = {
  1: "Other",
  3: "Desktop",
  4: "Low Profile Desktop",
  6: "Mini Tower",
  7: "Tower",
  8: "Portable",
  9: "Laptop",
  10: "Notebook",
  11: "Handheld",
  13: "All in One",
  14: "Sub Notebook",
  17: "Server",
  23: "Rack Mount",
  30: "Tablet",
  31: "Convertible",
  32: "Detachable",
};

const readDmi = async (name) => {
  try {
    return clean(await fs.readFile(`/sys/class/dmi/id/${name}`, "utf8"));
  } catch (error) {
    return null;
  }
};

const getLinuxDmi = async () => {
  if (!isLinux) return null;

  const [
    boardVendor,
    boardName,
    boardVersion,
    biosVendor,
    biosVersion,
    biosDate,
    chassisVendor,
    chassisType,
    chassisVersion,
    sysVendor,
    productName,
    productVersion,
  ] = await Promise.all([
    readDmi("board_vendor"),
    readDmi("board_name"),
    readDmi("board_version"),
    readDmi("bios_vendor"),
    readDmi("bios_version"),
    readDmi("bios_date"),
    readDmi("chassis_vendor"),
    readDmi("chassis_type"),
    readDmi("chassis_version"),
    readDmi("sys_vendor"),
    readDmi("product_name"),
    readDmi("product_version"),
  ]);

  return {
    baseboard: {
      manufacturer: boardVendor,
      model: boardName,
      version: boardVersion,
    },
    bios: { vendor: biosVendor, version: biosVersion, releaseDate: biosDate },
    chassis: {
      manufacturer: chassisVendor,
      type: CHASSIS_TYPES[Number(chassisType)] || null,
      version: chassisVersion,
    },
    system: {
      manufacturer: sysVendor,
      model: productName,
      version: productVersion,
    },
  };
};

// ---- Linux: dmidecode (RAM modules, slots, socket; needs root) ------------

const SIZE_UNITS = { kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4 };

const parseSize = (text) => {
  const m = String(text || "").match(/^(\d+(?:\.\d+)?)\s*(kB|MB|GB|TB)/i);
  return m ? Math.round(Number(m[1]) * SIZE_UNITS[m[2].toLowerCase()]) : null;
};

const parseKeyValues = (block) => {
  const out = {};
  for (const line of block.split("\n")) {
    const m = line.match(/^\s+([^:]+):\s*(.*)$/);
    if (m && !(m[1].trim() in out)) out[m[1].trim()] = m[2].trim();
  }
  return out;
};

const parseDmidecode = (text) => {
  const result = { modules: [], slots: null, maxCapacity: null, socket: null };

  for (const block of text.split(/\n\s*\n/)) {
    const kv = parseKeyValues(block);

    if (/DMI type 16\b/.test(block)) {
      result.maxCapacity =
        result.maxCapacity ?? parseSize(kv["Maximum Capacity"]);
      result.slots = result.slots ?? num(kv["Number Of Devices"]);
    } else if (/DMI type 17\b/.test(block)) {
      const size = parseSize(kv.Size);
      if (!size) continue; // empty slot ("No Module Installed")

      const totalWidth = num(parseInt(kv["Total Width"], 10));
      const dataWidth = num(parseInt(kv["Data Width"], 10));

      result.modules.push({
        size,
        bank: clean(kv["Bank Locator"]) || clean(kv.Locator),
        type: clean(kv.Type),
        formFactor: clean(kv["Form Factor"]),
        clockSpeed: num(
          parseInt(kv["Configured Memory Speed"] || kv.Speed, 10),
        ),
        manufacturer: clean(kv.Manufacturer),
        partNumber: clean(kv["Part Number"]),
        ecc: totalWidth && dataWidth ? totalWidth > dataWidth : null,
        voltage: num(parseFloat(kv["Configured Voltage"])),
      });
    } else if (/DMI type 4\b/.test(block) && !result.socket) {
      const upgrade = clean(kv.Upgrade);
      result.socket =
        upgrade && !/^(other|unknown)$/i.test(upgrade)
          ? upgrade.replace(/^Socket\s+/i, "")
          : clean(kv["Socket Designation"]);
    }
  }

  return result;
};

const getDmidecode = async () => {
  if (!isLinux) return null;

  const args = ["-t", "4,16,17"];
  const attempts = [
    ["/usr/sbin/dmidecode", args],
    ["dmidecode", args],
    ["sudo", ["-n", "/usr/sbin/dmidecode", ...args]], // only works with passwordless sudo
  ];

  for (const [file, fileArgs] of attempts) {
    const out = await runCommand(file, fileArgs);
    if (out && /DMI type/.test(out)) return parseDmidecode(out);
  }

  return null;
};

// ---- Linux: EDID (display model/vendor, no root needed) -------------------

const parseEdid = (buf) => {
  if (!buf || buf.length < 128) return null;

  const header = [0x00, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x00];
  if (!header.every((byte, i) => buf[i] === byte)) return null;

  const id = buf.readUInt16BE(8);
  const pnp = String.fromCharCode(
    ((id >> 10) & 31) + 64,
    ((id >> 5) & 31) + 64,
    (id & 31) + 64,
  );
  const product = buf.readUInt16LE(10);

  let name = null;
  for (const offset of [54, 72, 90, 108]) {
    if (
      buf[offset] === 0 &&
      buf[offset + 1] === 0 &&
      buf[offset + 3] === 0xfc
    ) {
      name = clean(
        buf.toString("ascii", offset + 5, offset + 18).split("\n")[0],
      );
    }
  }

  return {
    pnp,
    // Many laptop panels have no name descriptor, so fall back to the standard "AUO133C" style ID
    model:
      name || `${pnp}${product.toString(16).toUpperCase().padStart(4, "0")}`,
    vendor: pnpVendor(pnp),
    sizeX: buf[21] ? buf[21] * 10 : null, // cm -> mm
    sizeY: buf[22] ? buf[22] * 10 : null,
  };
};

const readEdid = async (connection) => {
  if (!isLinux || !connection) return null;

  const wanted = String(connection).replace(/-/g, "").toLowerCase();

  try {
    const entries = await fs.readdir("/sys/class/drm");
    const entry = entries.find(
      (e) =>
        e
          .replace(/^card\d+-/, "")
          .replace(/-/g, "")
          .toLowerCase() === wanted,
    );
    if (!entry) return null;

    return parseEdid(await fs.readFile(`/sys/class/drm/${entry}/edid`));
  } catch (error) {
    return null;
  }
};

// ---- Linux: GPU driver and VRAM from sysfs --------------------------------

const getLinuxGpuInfo = async (controllers) => {
  if (!isLinux) return [];

  let cards = [];
  try {
    cards = (await fs.readdir("/sys/class/drm"))
      .filter((e) => /^card\d+$/.test(e))
      .sort();
  } catch (error) {
    /* no drm subsystem */
  }

  return Promise.all(
    controllers.map(async (c, index) => {
      let address = null;

      if (c.busAddress) {
        address =
          c.busAddress.split(":").length >= 3
            ? c.busAddress
            : `0000:${c.busAddress}`;
      } else if (cards[index]) {
        try {
          const real = await fs.realpath(
            `/sys/class/drm/${cards[index]}/device`,
          );
          address = path.basename(real);
        } catch (error) {
          /* ignore */
        }
      }

      if (!address) return null;

      const base = `/sys/bus/pci/devices/${address}`;

      let driver = null;
      try {
        driver = path.basename(await fs.readlink(`${base}/driver`));
      } catch (error) {
        /* ignore */
      }

      // Exposed by amdgpu; Intel iGPUs share system memory so they have no value
      let vram = null;
      try {
        const bytes = Number(
          (await fs.readFile(`${base}/mem_info_vram_total`, "utf8")).trim(),
        );
        vram = num(Math.round(bytes / 1024 ** 2));
      } catch (error) {
        /* ignore */
      }

      return { driver, vram };
    }),
  );
};

// ---- Windows: one PowerShell call for everything si can't report well -----

const MEMORY_TYPES = {
  20: "DDR",
  21: "DDR2",
  24: "DDR3",
  26: "DDR4",
  27: "LPDDR",
  28: "LPDDR2",
  29: "LPDDR3",
  30: "LPDDR4",
  34: "DDR5",
  35: "LPDDR5",
};

const FORM_FACTORS = { 8: "DIMM", 9: "RIMM", 12: "SODIMM", 13: "SRIMM" };

const WINDOWS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
function Decode($a) { -join ($a | Where-Object { $_ -ne 0 } | ForEach-Object { [char]$_ }) }

$mem = @(Get-CimInstance Win32_PhysicalMemory | Select-Object BankLabel, DeviceLocator, Capacity, SMBIOSMemoryType, FormFactor, Speed, ConfiguredClockSpeed, Manufacturer, PartNumber, TotalWidth, DataWidth, ConfiguredVoltage)
$arr = Get-CimInstance Win32_PhysicalMemoryArray | Select-Object -First 1 MaxCapacity, MemoryDevices
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1 SocketDesignation
$gpu = @(Get-ItemProperty 'HKLM:\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*' | Where-Object { $_.'HardwareInformation.qwMemorySize' } | ForEach-Object { [pscustomobject]@{ Name = $_.DriverDesc; Vram = [uint64]$_.'HardwareInformation.qwMemorySize'; DriverVersion = $_.DriverVersion } })
$mon = @(Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorID | ForEach-Object { [pscustomobject]@{ Name = Decode $_.UserFriendlyName; Manufacturer = Decode $_.ManufacturerName; Product = Decode $_.ProductCodeID } })

[pscustomobject]@{ mem = $mem; arr = $arr; cpu = $cpu; gpu = $gpu; mon = $mon } | ConvertTo-Json -Depth 4 -Compress
`;

const getWindowsExtras = async () => {
  if (!isWindows) return null;

  const out = await runCommand(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_SCRIPT],
    15000,
  );
  if (!out) return null;

  try {
    const d = JSON.parse(out.trim());

    return {
      modules: toArray(d.mem)
        .filter((m) => num(m.Capacity))
        .map((m) => {
          const total = num(m.TotalWidth);
          const data = num(m.DataWidth);

          return {
            size: num(m.Capacity),
            bank: clean(m.BankLabel) || clean(m.DeviceLocator),
            type: MEMORY_TYPES[m.SMBIOSMemoryType] || null,
            formFactor: FORM_FACTORS[m.FormFactor] || null,
            clockSpeed: num(m.ConfiguredClockSpeed) ?? num(m.Speed),
            manufacturer: clean(m.Manufacturer),
            partNumber: clean(m.PartNumber),
            ecc: total && data ? total > data : null,
            voltage: num(m.ConfiguredVoltage)
              ? num(m.ConfiguredVoltage) / 1000
              : null,
          };
        }),
      slots: num(d.arr?.MemoryDevices),
      maxCapacity: num(d.arr?.MaxCapacity)
        ? Number(d.arr.MaxCapacity) * 1024
        : null, // KB -> bytes
      socket: clean(d.cpu?.SocketDesignation),
      gpu: toArray(d.gpu),
      monitors: toArray(d.mon),
    };
  } catch (error) {
    return null;
  }
};

// ---- Normalizers ----------------------------------------------------------

const normalizeCpu = (cpu, socketFallback) => {
  const fallbackCpu = os.cpus()[0];

  const manufacturer = clean(cpu?.manufacturer);
  const brand = cleanCpuName(cpu?.brand) || cleanCpuName(fallbackCpu?.model);

  // Full name incl. vendor, e.g. "Intel Core i5-5200U"
  const name =
    cleanCpuName(fallbackCpu?.model) ||
    [manufacturer, brand].filter(Boolean).join(" ") ||
    null;

  // systeminformation reports every core as a "performance" core on non-hybrid CPUs
  const efficiencyCores = num(cpu?.efficiencyCores);
  const performanceCores = efficiencyCores ? num(cpu?.performanceCores) : null;

  return {
    name,
    manufacturer,
    brand,
    vendor: clean(cpu?.vendor),
    family: clean(cpu?.family),
    model: clean(cpu?.model),
    stepping: clean(cpu?.stepping),
    speed:
      num(cpu?.speed) ??
      (fallbackCpu?.speed ? num(fallbackCpu.speed / 1000) : null), // GHz
    speedMin: num(cpu?.speedMin), // GHz
    speedMax: num(cpu?.speedMax), // GHz
    cores: num(cpu?.cores) ?? (os.cpus().length || null),
    physicalCores: num(cpu?.physicalCores),
    performanceCores,
    efficiencyCores,
    processors: num(cpu?.processors),
    socket: first(clean(cpu?.socket), socketFallback),
    virtualization:
      typeof cpu?.virtualization === "boolean" ? cpu.virtualization : null,
    cache: {
      l1d: num(cpu?.cache?.l1d),
      l1i: num(cpu?.cache?.l1i),
      l2: num(cpu?.cache?.l2),
      l3: num(cpu?.cache?.l3),
    },
  };
};

// Without root, si.memLayout() returns one fake module (size = total RAM, all other fields empty)
const isRealModule = (m) =>
  num(m?.size) &&
  [m.bank, m.type, m.manufacturer, m.partNum, m.formFactor, m.clockSpeed].some(
    (v) => clean(v) || num(v),
  );

const normalizeMemory = (layout, baseboard, extra) => {
  const siModules = (Array.isArray(layout) ? layout : [])
    .filter(isRealModule)
    .map((m) => ({
      size: num(m.size), // bytes
      bank: clean(m.bank),
      type: clean(m.type),
      formFactor: clean(m.formFactor),
      clockSpeed: num(m.clockSpeed), // MHz
      manufacturer: clean(m.manufacturer),
      partNumber: clean(m.partNum),
      ecc: typeof m.ecc === "boolean" ? m.ecc : null,
      voltage: num(m.voltageConfigured),
    }));

  // dmidecode / CIM data is richer, so it wins when available
  const modules = extra?.modules?.length ? extra.modules : siModules;

  return {
    total: os.totalmem(), // always available, even when module info is not
    slots: first(num(baseboard?.memSlots), num(extra?.slots)),
    maxCapacity: first(num(baseboard?.memMax), num(extra?.maxCapacity)), // bytes
    modules,
  };
};

const normalizeGraphics = (graphics) => {
  const controllers = (graphics?.controllers || []).map((c) => {
    const vendor = clean(c.vendor);
    const model = clean(c.model) || clean(c.name);
    const short = shortVendor(vendor);

    const name =
      model && short && model.toLowerCase().startsWith(short.toLowerCase())
        ? model
        : [short, model].filter(Boolean).join(" ") || null;

    return {
      name,
      vendor,
      model,
      bus: clean(c.bus),
      busAddress: clean(c.busAddress),
      vram: num(c.vram), // MB
      vramDynamic: typeof c.vramDynamic === "boolean" ? c.vramDynamic : null,
      driverVersion: clean(c.driverVersion),
    };
  });

  const displays = (graphics?.displays || []).map((d) => {
    const width = num(d.currentResX) ?? num(d.resolutionX);
    const height = num(d.currentResY) ?? num(d.resolutionY);

    return {
      model: clean(d.model) || clean(d.deviceName),
      vendor: clean(d.vendor),
      main: Boolean(d.main),
      builtin: typeof d.builtin === "boolean" ? d.builtin : null,
      connection: clean(d.connection),
      resolution: width && height ? `${width}x${height}` : null,
      refreshRate: num(d.currentRefreshRate), // Hz
      sizeX: num(d.sizeX), // mm
      sizeY: num(d.sizeY), // mm
    };
  });

  return { controllers, displays };
};

// Fill gaps in GPUs and displays from platform-specific sources
const enrichGraphics = async ({ controllers, displays }, extra) => {
  if (isLinux) {
    const gpuInfo = await getLinuxGpuInfo(controllers);

    controllers.forEach((c, i) => {
      const info = gpuInfo[i];
      if (!info) return;

      c.vram = c.vram ?? info.vram;
      c.driver = info.driver;
      // Kernel driver name is the best "version" available without root
      c.driverVersion =
        c.driverVersion ||
        (info.driver ? `${info.driver} (kernel ${os.release()})` : null);
    });

    await Promise.all(
      displays.map(async (d) => {
        const edid = await readEdid(d.connection);
        if (!edid) return;

        d.model = d.model || edid.model;
        d.vendor = d.vendor || edid.vendor;
        d.sizeX = d.sizeX ?? edid.sizeX;
        d.sizeY = d.sizeY ?? edid.sizeY;
      }),
    );
  }

  if (isWindows && extra) {
    for (const c of controllers) {
      const match = extra.gpu.find((g) => {
        const a = String(g.Name || "").toLowerCase();
        const b = String(c.model || "").toLowerCase();
        return a && b && (a.includes(b) || b.includes(a));
      });
      if (!match) continue;

      // Win32_VideoController caps VRAM at 4 GB; the registry value is accurate
      const registryMb = Math.round(Number(match.Vram) / 1024 ** 2);
      if (registryMb > (c.vram || 0)) c.vram = registryMb;
      c.driverVersion = c.driverVersion || clean(match.DriverVersion);
    }

    // Matched by order, which is correct for the usual single/dual monitor setups
    displays.forEach((d, i) => {
      const mon = extra.monitors[i];
      if (!mon) return;

      d.model =
        d.model ||
        clean(mon.Name) ||
        clean(`${mon.Manufacturer}${mon.Product}`);
      d.vendor = d.vendor || pnpVendor(mon.Manufacturer);
    });
  }

  controllers.forEach((c) => delete c.busAddress);

  const primary = displays.find((d) => d.main) || displays[0] || null;

  return {
    controllers,
    displays,
    primaryDisplay: primary
      ? {
          model: primary.model,
          resolution: primary.resolution,
          refreshRate: primary.refreshRate,
          connection: primary.connection,
        }
      : null,
  };
};

// ---- Loader ---------------------------------------------------------------

const loadHardware = async () => {
  const [
    cpu,
    memLayout,
    graphics,
    baseboard,
    bios,
    chassis,
    system,
    dmi,
    extra,
  ] = await Promise.all([
    safeCall(() => si.cpu()),
    safeCall(() => si.memLayout()),
    safeCall(() => si.graphics(), GRAPHICS_TIMEOUT_MS),
    safeCall(() => si.baseboard()),
    safeCall(() => si.bios()),
    safeCall(() => si.chassis()),
    safeCall(() => si.system()),
    getLinuxDmi(),
    isWindows ? getWindowsExtras() : getDmidecode(),
  ]);

  const graphicsInfo = await enrichGraphics(normalizeGraphics(graphics), extra);

  const data = {
    timestamp: Date.now(),

    processor: normalizeCpu(cpu, extra?.socket),

    memory: normalizeMemory(memLayout, baseboard, extra),

    // Array of controllers, so the UI can map over it directly
    graphics: graphicsInfo.controllers,
    displays: graphicsInfo.displays,
    primaryDisplay: graphicsInfo.primaryDisplay,

    motherboard: {
      manufacturer: first(
        clean(baseboard?.manufacturer),
        dmi?.baseboard.manufacturer,
      ),
      model: first(clean(baseboard?.model), dmi?.baseboard.model),
      version: first(clean(baseboard?.version), dmi?.baseboard.version),
    },

    bios: {
      vendor: first(clean(bios?.vendor), dmi?.bios.vendor),
      version: first(clean(bios?.version), dmi?.bios.version),
      releaseDate: normalizeDate(
        first(dmi?.bios.releaseDate, clean(bios?.releaseDate)),
      ),
    },

    chassis: {
      manufacturer: first(
        clean(chassis?.manufacturer),
        dmi?.chassis.manufacturer,
      ),
      type: first(clean(chassis?.type), dmi?.chassis.type),
      version: first(clean(chassis?.version), dmi?.chassis.version),
    },

    system: {
      manufacturer: first(
        clean(system?.manufacturer),
        dmi?.system.manufacturer,
      ),
      model: first(clean(system?.model), dmi?.system.model),
      version: first(clean(system?.version), dmi?.system.version),
      virtual: typeof system?.virtual === "boolean" ? system.virtual : null,
    },
  };

  // Don't cache a result where nothing worked, so the next call retries
  return { data, complete: Boolean(cpu || baseboard || system || graphics) };
};

// ---- Cache (hardware rarely changes, and these calls are slow on Windows) -

let cache = null;
let inflight = null;

// ---- Main -----------------------------------------------------------------

const getHardwareInfo = async () => {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.data;

  if (!inflight) {
    inflight = loadHardware()
      .then(({ data, complete }) => {
        if (complete) cache = { at: Date.now(), data };
        return data;
      })
      .finally(() => {
        inflight = null;
      });
  }

  return inflight;
};

module.exports = { getHardwareInfo };
