const os = require("os");
const fs = require("fs/promises");
const si = require("systeminformation");

const CALL_TIMEOUT_MS = 10000;

// ---- Helpers --------------------------------------------------------------

const withTimeout = (promise, ms) =>
  Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("timeout")), ms),
    ),
  ]);

const safeCall = async (method) => {
  try {
    return await withTimeout(Promise.resolve(method()), CALL_TIMEOUT_MS);
  } catch (error) {
    return null;
  }
};

// Firmware often ships junk like "To Be Filled By O.E.M." or "Default string"
const PLACEHOLDER =
  /^(to be filled|default string|system (product name|manufacturer|version|serial)|not (specified|applicable|available)|none|unknown|undefined|n\/a|o\.e\.m\.?)/i;

const clean = (value) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text || PLACEHOLDER.test(text)) return null;
  return text;
};

const readText = async (file) => {
  try {
    return clean(await fs.readFile(file, "utf8"));
  } catch (error) {
    return null;
  }
};

const fallbackOsName = () => {
  switch (os.type()) {
    case "Windows_NT":
      return "Windows";
    case "Darwin":
      return "macOS";
    default:
      return os.type();
  }
};

// ---- Linux fallbacks (no root needed) -------------------------------------

// si.system() can come back empty on some Linux setups. These DMI files are
// world-readable (unlike product_uuid / product_serial, which need root).
const getLinuxMachine = async () => {
  if (process.platform !== "linux") return null;

  const [manufacturer, model, version] = await Promise.all([
    readText("/sys/class/dmi/id/sys_vendor"),
    readText("/sys/class/dmi/id/product_name"),
    readText("/sys/class/dmi/id/product_version"),
  ]);

  return { manufacturer, model, version };
};

const getLinuxMachineId = async () => {
  if (process.platform !== "linux") return null;

  return (
    (await readText("/etc/machine-id")) ||
    (await readText("/var/lib/dbus/machine-id"))
  );
};

// ---- Static info (never changes while the app runs, so cache it) ----------

let cache = null;
let inflight = null;

const loadStaticInfo = async () => {
  const [osInfo, machine, identifiers, linuxMachine, linuxMachineId] =
    await Promise.all([
      safeCall(() => si.osInfo()),
      safeCall(() => si.system()),
      safeCall(() => si.uuid()),
      getLinuxMachine(),
      getLinuxMachineId(),
    ]);

  const data = {
    operatingSystem: clean(osInfo?.distro) || fallbackOsName(),
    release: clean(osInfo?.release) || os.release(),
    kernel: clean(osInfo?.kernel) || os.release(),
    build: clean(osInfo?.build),
    codename: clean(osInfo?.codename),

    manufacturer:
      clean(machine?.manufacturer) || clean(linuxMachine?.manufacturer),
    model: clean(machine?.model) || clean(linuxMachine?.model),
    version: clean(machine?.version) || clean(linuxMachine?.version),
    virtual: typeof machine?.virtual === "boolean" ? machine.virtual : null,

    // Hardware UUID needs root on Linux, so fall back to the OS machine id
    uuid:
      clean(identifiers?.hardware) ||
      clean(identifiers?.os) ||
      linuxMachineId ||
      null,
  };

  // If both systeminformation calls failed, don't cache so the next call retries
  return { data, complete: Boolean(osInfo || machine) };
};

const getStaticInfo = async () => {
  if (cache) return cache;

  if (!inflight) {
    inflight = loadStaticInfo()
      .then(({ data, complete }) => {
        if (complete) cache = data;
        return data;
      })
      .finally(() => {
        inflight = null;
      });
  }

  return inflight;
};

// ---- Main -----------------------------------------------------------------

const getSystemInfo = async () => {
  const staticInfo = await getStaticInfo();
  const uptime = os.uptime();

  return {
    hostname: os.hostname(),

    platform: os.platform(),
    architecture: os.arch(),

    operatingSystem: staticInfo.operatingSystem,
    release: staticInfo.release,
    kernel: staticInfo.kernel,
    build: staticInfo.build,
    codename: staticInfo.codename,

    uptime,
    bootTime: Math.floor(Date.now() / 1000 - uptime),

    manufacturer: staticInfo.manufacturer,
    model: staticInfo.model,
    version: staticInfo.version,
    virtual: staticInfo.virtual,

    uuid: staticInfo.uuid,
  };
};

module.exports = { getSystemInfo };
