const si = require("systeminformation");
const { execFile } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);

const toGB = (bytes) => Number((bytes / 1024 ** 3).toFixed(2));

// --------------------------------------------------
// RAM hardware layout
// --------------------------------------------------

// systeminformation reads RAM modules with `dmidecode`, which needs root.
// Without it, memLayout() returns ONE fake module (size = total RAM, every
// other field empty). That is exactly what you are seeing.
const hasRealDetails = (layout) =>
  Array.isArray(layout) &&
  layout.some(
    (m) => m.type || m.manufacturer || m.partNum || m.clockSpeed || m.bank,
  );

const clean = (value) => {
  if (value == null) return null;

  const text = String(value).trim();

  if (!text || /out of spec|unknown|not specified/i.test(text)) return null;

  return text;
};

// Parses the output of `udevadm info -e`. Recent Linux distributions store
// SMBIOS memory info in the udev database, readable WITHOUT root:
//   E: MEMORY_DEVICE_0_SIZE=8589934592
//   E: MEMORY_DEVICE_0_TYPE=DDR4
//   E: MEMORY_DEVICE_0_SPEED_MTS=3200
function parseUdevMemory(output) {
  const devices = {};

  for (const line of output.split("\n")) {
    const match = line.match(/^E: MEMORY_DEVICE_(\d+)_([A-Z0-9_]+)=(.*)$/);

    if (!match) continue;

    const [, index, key, value] = match;

    (devices[index] ??= {})[key] = value.trim();
  }

  return Object.entries(devices)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, d]) => d)
    .filter((d) => d.PRESENT !== "0" && Number(d.SIZE) > 0)
    .map((d) => ({
      size: Number(d.SIZE),
      bank: clean(d.BANK_LOCATOR) || clean(d.LOCATOR),
      channel: null,
      type: clean(d.TYPE),
      // Reported in MT/s (what dmidecode calls "Speed"), same as systeminformation
      clockSpeed: Number(d.CONFIGURED_SPEED_MTS || d.SPEED_MTS) || null,
      formFactor: clean(d.FORM_FACTOR),
      manufacturer: clean(d.MANUFACTURER),
      partNum: clean(d.PART_NUMBER),
      ecc: null,
    }));
}

async function readUdevMemory() {
  const { stdout } = await execFileAsync("udevadm", ["info", "-e"], {
    maxBuffer: 32 * 1024 * 1024,
  });

  return parseUdevMemory(stdout);
}

async function readMemoryLayout() {
  let siLayout = [];

  // 1) systeminformation (full details when dmidecode is allowed to run)
  try {
    siLayout = await si.memLayout();

    if (hasRealDetails(siLayout)) {
      return { detailsAvailable: true, modules: siLayout };
    }
  } catch {
    // fall through
  }

  // 2) Linux without root: udev database
  if (process.platform === "linux") {
    try {
      const modules = await readUdevMemory();

      if (modules.length) {
        return { detailsAvailable: true, modules };
      }
    } catch {
      // udevadm missing or failed, fall through
    }
  }

  // 3) Nothing better available: size only
  return { detailsAvailable: false, modules: siLayout };
}

// RAM modules never change while the app runs, so read them once.
// (Otherwise a dmidecode / udevadm process is spawned on every update.)
let layoutPromise = null;

const getMemoryLayout = () => (layoutPromise ??= readMemoryLayout());

// --------------------------------------------------
// Memory info
// --------------------------------------------------

async function getMemoryInfo() {
  const [memory, layout] = await Promise.all([si.mem(), getMemoryLayout()]);

  const total = memory.total;
  const used = memory.used;
  const free = memory.free;

  return {
    // Main memory summary
    total,
    used,
    free,
    available: memory.available,

    usage: total ? Number(((used / total) * 100).toFixed(2)) : 0,

    totalGB: toGB(total),
    usedGB: toGB(used),
    freeGB: toGB(free),
    availableGB: toGB(memory.available),

    // Memory distribution
    distribution: {
      active: memory.active,
      cached: memory.cached,
      buffers: memory.buffers,
      slab: memory.slab,
      buffcache: memory.buffcache,
      reclaimable: memory.reclaimable,
      dirty: memory.dirty,
      writeback: memory.writeback,
    },

    // Swap memory
    swap: {
      total: memory.swaptotal,
      used: memory.swapused,
      free: memory.swapfree,

      usage: memory.swaptotal
        ? Number(((memory.swapused / memory.swaptotal) * 100).toFixed(2))
        : 0,

      totalGB: toGB(memory.swaptotal),
      usedGB: toGB(memory.swapused),
      freeGB: toGB(memory.swapfree),
    },

    // Physical RAM information
    hardware: {
      // false => only the total size is known (no dmidecode / udev data)
      detailsAvailable: layout.detailsAvailable,

      modules: layout.modules.length,

      sticks: layout.modules.map((item) => ({
        size: item.size,
        sizeGB: toGB(item.size),
        bank: item.bank || null,
        channel: item.channel ?? null,
        type: item.type || null,
        clockSpeed: item.clockSpeed || null,
        formFactor: item.formFactor || null,
        manufacturer: item.manufacturer || null,
        partNum: item.partNum || null,
        ecc: item.ecc ?? null,
      })),
    },
  };
}

module.exports = { getMemoryInfo, parseUdevMemory };
