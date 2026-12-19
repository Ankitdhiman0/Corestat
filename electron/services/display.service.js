const si = require("systeminformation");
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);

const EXEC_OPTIONS = {
  timeout: 3500,
  maxBuffer: 2 * 1024 * 1024,
  windowsHide: true,
};

// --------------------------------------------------
// Helper Functions
// --------------------------------------------------

function round(value, decimals = 2) {
  if (value == null || !Number.isFinite(Number(value))) {
    return null;
  }

  return Number(Number(value).toFixed(decimals));
}

function getAspectRatio(width, height) {
  if (!width || !height) return null;

  const ratio = width / height;

  if (Math.abs(ratio - 16 / 9) < 0.02) return "16:9";
  if (Math.abs(ratio - 16 / 10) < 0.02) return "16:10";
  if (Math.abs(ratio - 4 / 3) < 0.02) return "4:3";
  if (Math.abs(ratio - 3 / 2) < 0.02) return "3:2";
  if (Math.abs(ratio - 21 / 9) < 0.02) return "21:9";
  if (Math.abs(ratio - 32 / 9) < 0.02) return "32:9";

  return `${width}:${height}`;
}

function getOrientation(width, height) {
  if (!width || !height) return null;

  if (width > height) return "landscape";
  if (height > width) return "portrait";

  return "square";
}

function getConnectionType(connection) {
  if (!connection) return null;

  if (/edp/i.test(connection)) return "eDP (Internal)";
  if (/lvds/i.test(connection)) return "LVDS (Internal)";
  if (/dsi/i.test(connection)) return "DSI (Internal)";
  if (/internal/i.test(connection)) return "Internal";
  if (/hdmi/i.test(connection)) return "HDMI";
  if (/displayport|^dp/i.test(connection)) return "DisplayPort";
  if (/dvi/i.test(connection)) return "DVI";
  if (/vga/i.test(connection)) return "VGA";
  if (/usb.?c|thunderbolt/i.test(connection)) {
    return "USB-C / Thunderbolt";
  }

  return connection;
}

function isBuiltInDisplay(connection) {
  return /^(eDP|LVDS|DSI|Internal|DisplayPort \(Internal\))/i.test(
    connection || "",
  );
}

function getPhysicalSize(widthMm, heightMm, widthCm, heightCm) {
  const width = widthMm || (widthCm ? widthCm * 10 : null);
  const height = heightMm || (heightCm ? heightCm * 10 : null);

  if (!width || !height) {
    return {
      widthMm: null,
      heightMm: null,
      widthCm: null,
      heightCm: null,
      diagonalInches: null,
    };
  }

  const diagonal = Math.sqrt(width ** 2 + height ** 2);

  return {
    widthMm: Math.round(width),
    heightMm: Math.round(height),
    widthCm: round(width / 10, 1),
    heightCm: round(height / 10, 1),
    diagonalInches: round(diagonal / 25.4, 1),
  };
}

function getPPI(width, height, diagonalInches) {
  if (!width || !height || !diagonalInches) return null;

  const diagonalPixels = Math.sqrt(width ** 2 + height ** 2);

  return Math.round(diagonalPixels / diagonalInches);
}

function normalizeConnector(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/^card\d+-/, "")
    .replace(/^hdmi-a-/, "hdmi-")
    .replace(/^displayport-/, "dp-");
}

// --------------------------------------------------
// EDID Information
// --------------------------------------------------

function parseEDID(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 128) {
    return null;
  }

  // Check EDID header
  const header = [0, 255, 255, 255, 255, 255, 255, 0];

  for (let i = 0; i < header.length; i++) {
    if (buffer[i] !== header[i]) return null;
  }

  // Get manufacturer name
  const manufacturerCode = buffer.readUInt16BE(8);

  const vendorId = [
    (manufacturerCode >> 10) & 31,
    (manufacturerCode >> 5) & 31,
    manufacturerCode & 31,
  ]
    .map((value) => String.fromCharCode(value + 64))
    .join("");

  // Convert manufacturer code into readable name
  const vendors = {
    DEL: "Dell",
    SAM: "Samsung",
    SDC: "Samsung Display",
    LGD: "LG Display",
    GSM: "LG Electronics",
    BOE: "BOE",
    AUO: "AU Optronics",
    ACR: "Acer",
    ACI: "ASUS",
    AUS: "ASUS",
    HPN: "HP",
    HPQ: "HP",
    LEN: "Lenovo",
    APP: "Apple",
    PHL: "Philips",
    BNQ: "BenQ",
    SHP: "Sharp",
    SNY: "Sony",
    VSC: "ViewSonic",
  };

  const vendor = vendors[vendorId] || vendorId;

  // Product code
  const productCode = buffer
    .readUInt16LE(10)
    .toString(16)
    .toUpperCase()
    .padStart(4, "0");

  // Serial number
  let serialNumber = buffer.readUInt32LE(12) || null;

  // Manufacturing date
  const week = buffer[16];
  const year = buffer[17];

  const manufactured =
    year > 0 && year < 100
      ? {
          week: week > 0 && week <= 54 ? week : null,
          year: 1990 + year,
        }
      : null;

  // Digital or analog display
  const digital = Boolean(buffer[20] & 128);

  // Color depth
  let colorDepth = null;

  if (digital && buffer[18] === 1 && buffer[19] >= 4) {
    const depths = [null, 6, 8, 10, 12, 14, 16];
    colorDepth = depths[(buffer[20] >> 4) & 7] || null;
  }

  // Physical dimensions
  const widthCm = buffer[21] || null;
  const heightCm = buffer[22] || null;

  let model = null;
  let nativeWidth = null;
  let nativeHeight = null;
  let nativeRefreshRate = null;
  let widthMm = null;
  let heightMm = null;
  let maxRefreshRate = null;

  // Read display descriptor blocks
  const descriptorPositions = [54, 72, 90, 108];

  for (const position of descriptorPositions) {
    const pixelClock = buffer.readUInt16LE(position);

    if (pixelClock === 0) {
      const type = buffer[position + 3];

      // Monitor name
      if (type === 252) {
        model =
          buffer
            .subarray(position + 5, position + 18)
            .toString("ascii")
            .replace(/[\0\n]/g, "")
            .trim() || null;
      }

      // Monitor serial number
      if (type === 255) {
        const serial = buffer
          .subarray(position + 5, position + 18)
          .toString("ascii")
          .replace(/[\0\n]/g, "")
          .trim();

        if (serial) serialNumber = serial;
      }

      // Maximum vertical refresh rate
      if (type === 253) {
        maxRefreshRate = buffer[position + 6] || null;
      }

      continue;
    }

    // Preferred resolution
    if (!nativeWidth) {
      const width = buffer[position + 2] | ((buffer[position + 4] & 240) << 4);

      const height = buffer[position + 5] | ((buffer[position + 7] & 240) << 4);

      const horizontalBlank =
        buffer[position + 3] | ((buffer[position + 4] & 15) << 8);

      const verticalBlank =
        buffer[position + 6] | ((buffer[position + 7] & 15) << 8);

      if (width && height) {
        nativeWidth = width;
        nativeHeight = height;

        const totalPixels =
          (width + horizontalBlank) * (height + verticalBlank);

        if (totalPixels) {
          nativeRefreshRate = round((pixelClock * 10000) / totalPixels);
        }
      }

      // Physical size from detailed timing
      const physicalWidth =
        buffer[position + 12] | ((buffer[position + 14] & 240) << 4);

      const physicalHeight =
        buffer[position + 13] | ((buffer[position + 14] & 15) << 8);

      if (physicalWidth && physicalHeight) {
        widthMm = physicalWidth;
        heightMm = physicalHeight;
      }
    }
  }

  return {
    vendorId,
    vendor,
    model,
    productCode,
    serialNumber,
    manufactured,
    edidVersion: `${buffer[18]}.${buffer[19]}`,
    digital,
    colorDepth,
    widthMm,
    heightMm,
    widthCm,
    heightCm,
    nativeWidth,
    nativeHeight,
    nativeRefreshRate,
    maxRefreshRate,
  };
}

// --------------------------------------------------
// Linux Display Information
// --------------------------------------------------

function getLinuxBacklight() {
  try {
    const folder = "/sys/class/backlight";

    if (!fs.existsSync(folder)) return null;

    const devices = fs.readdirSync(folder);

    if (!devices.length) return null;

    const devicePath = path.join(folder, devices[0]);

    const current = Number(
      fs.readFileSync(path.join(devicePath, "brightness"), "utf8"),
    );

    const maximum = Number(
      fs.readFileSync(path.join(devicePath, "max_brightness"), "utf8"),
    );

    if (!maximum) return null;

    return {
      percent: Math.round((current / maximum) * 100),
    };
  } catch {
    return null;
  }
}

function getLinuxDrmDisplays() {
  const displays = new Map();
  const folder = "/sys/class/drm";

  try {
    if (!fs.existsSync(folder)) return displays;

    const devices = fs.readdirSync(folder);

    for (const device of devices) {
      if (!/^card\d+-/.test(device)) continue;

      const devicePath = path.join(folder, device);
      const statusPath = path.join(devicePath, "status");

      if (!fs.existsSync(statusPath)) continue;

      const status = fs.readFileSync(statusPath, "utf8").trim();

      if (status !== "connected") continue;

      const connector = device.replace(/^card\d+-/, "");

      // Check if display is enabled
      let enabled = null;
      const enabledPath = path.join(devicePath, "enabled");

      if (fs.existsSync(enabledPath)) {
        enabled = fs.readFileSync(enabledPath, "utf8").trim() === "enabled";
      }

      // Read monitor EDID
      let edid = null;
      const edidPath = path.join(devicePath, "edid");

      if (fs.existsSync(edidPath)) {
        edid = parseEDID(fs.readFileSync(edidPath));
      }

      // Read supported resolutions
      const modes = [];
      const modesPath = path.join(devicePath, "modes");

      if (fs.existsSync(modesPath)) {
        const lines = fs.readFileSync(modesPath, "utf8").split("\n");

        for (const line of lines) {
          const match = line.trim().match(/^(\d+)x(\d+)$/);

          if (!match) continue;

          modes.push({
            width: Number(match[1]),
            height: Number(match[2]),
            refreshRates: [],
          });
        }
      }

      displays.set(normalizeConnector(connector), {
        connector,
        connected: true,
        enabled,
        edid,
        modes,
      });
    }
  } catch (error) {
    console.error("[Corestat DRM]", error.message);
  }

  return displays;
}

async function getLinuxXrandr() {
  const displays = new Map();

  try {
    const { stdout } = await execFileAsync("xrandr", ["--query"], EXEC_OPTIONS);

    let current = null;

    for (const line of stdout.split("\n")) {
      const header = line.match(
        /^(\S+)\s+connected\s+(primary\s+)?(?:(\d+)x(\d+)\+(\d+)\+(\d+)\s+)?(?:\(([^)]*)\))?(?:\s+(\d+)mm\s+x\s+(\d+)mm)?/,
      );

      if (header) {
        current = {
          connector: header[1],
          primary: Boolean(header[2]),
          currentWidth: header[3] ? Number(header[3]) : null,
          currentHeight: header[4] ? Number(header[4]) : null,
          posX: header[5] ? Number(header[5]) : null,
          posY: header[6] ? Number(header[6]) : null,
          rotation: "normal",
          widthMm: header[8] ? Number(header[8]) : null,
          heightMm: header[9] ? Number(header[9]) : null,
          currentRefreshRate: null,
          preferredWidth: null,
          preferredHeight: null,
          maxRefreshRate: null,
          modes: [],
        };

        displays.set(normalizeConnector(header[1]), current);

        continue;
      }

      if (/^\S+\s+disconnected/i.test(line)) {
        current = null;
        continue;
      }

      if (!current) continue;

      // Read resolution and refresh rates
      const mode = line.match(/^\s+(\d+)x(\d+)\s+(.+)$/);

      if (!mode) continue;

      const width = Number(mode[1]);
      const height = Number(mode[2]);

      const rates = [...mode[3].matchAll(/(\d+(?:\.\d+)?)([*+]?)/g)];

      const refreshRates = [];

      for (const rate of rates) {
        const hz = Number(rate[1]);
        const flags = rate[2];

        if (!refreshRates.includes(hz)) {
          refreshRates.push(hz);
        }

        current.maxRefreshRate = Math.max(current.maxRefreshRate || 0, hz);

        if (flags.includes("*")) {
          current.currentRefreshRate = hz;
        }

        if (flags.includes("+")) {
          current.preferredWidth = width;
          current.preferredHeight = height;
        }
      }

      current.modes.push({
        width,
        height,
        refreshRates,
      });
    }
  } catch {
    // xrandr might not be available on Wayland
  }

  return displays;
}

// --------------------------------------------------
// Windows Display Information
// --------------------------------------------------

async function getWindowsDisplays() {
  const script = `
$ErrorActionPreference = 'SilentlyContinue'

Add-Type -AssemblyName System.Windows.Forms

$ids = @(Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorID)
$params = @(Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorBasicDisplayParams)
$conns = @(Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorConnectionParams)
$brightness = @(Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorBrightness)
$controllers = @(Get-CimInstance Win32_VideoController)

function Decode($value) {
    if (-not $value) { return $null }

    $result = ($value | Where-Object { $_ -ne 0 } |
        ForEach-Object { [char]$_ }) -join ''

    return $result.Trim()
}

$screens = @(
    [System.Windows.Forms.Screen]::AllScreens |
    ForEach-Object {
        [PSCustomObject]@{
            deviceName = $_.DeviceName
            primary = $_.Primary
            width = $_.Bounds.Width
            height = $_.Bounds.Height
            x = $_.Bounds.X
            y = $_.Bounds.Y
            bitsPerPixel = $_.BitsPerPixel
        }
    }
)

$monitors = @(
    $ids | ForEach-Object {
        $id = $_.InstanceName

        $p = $params | Where-Object {
            $_.InstanceName -eq $id
        } | Select-Object -First 1

        $c = $conns | Where-Object {
            $_.InstanceName -eq $id
        } | Select-Object -First 1

        $b = $brightness | Where-Object {
            $_.InstanceName -eq $id
        } | Select-Object -First 1

        [PSCustomObject]@{
            instanceName = $id
            vendorId = Decode $_.ManufacturerName
            model = Decode $_.UserFriendlyName
            productCode = Decode $_.ProductCodeID
            serialNumber = Decode $_.SerialNumberID
            week = $_.WeekOfManufacture
            year = $_.YearOfManufacture
            widthCm = if ($p) { $p.MaxHorizontalImageSize } else { $null }
            heightCm = if ($p) { $p.MaxVerticalImageSize } else { $null }
            digital = if ($p) { [bool]($p.VideoInputType -eq 1) } else { $null }
            videoTech = if ($c) { $c.VideoOutputTechnology } else { $null }
            brightness = if ($b) { $b.CurrentBrightness } else { $null }
        }
    }
)

$gpu = @(
    $controllers | ForEach-Object {
        [PSCustomObject]@{
            name = $_.Name
            width = $_.CurrentHorizontalResolution
            height = $_.CurrentVerticalResolution
            refreshRate = $_.CurrentRefreshRate
            maxRefreshRate = $_.MaxRefreshRate
            bitsPerPixel = $_.CurrentBitsPerPixel
        }
    }
)

[PSCustomObject]@{
    monitors = $monitors
    screens = $screens
    controllers = $gpu
} | ConvertTo-Json -Depth 4 -Compress
`;

  try {
    const { stdout } = await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      EXEC_OPTIONS,
    );

    const result = JSON.parse(stdout || "{}");

    function toArray(value) {
      if (!value) return [];
      return Array.isArray(value) ? value : [value];
    }

    return {
      monitors: toArray(result.monitors),
      screens: toArray(result.screens),
      controllers: toArray(result.controllers),
    };
  } catch {
    return {
      monitors: [],
      screens: [],
      controllers: [],
    };
  }
}

// --------------------------------------------------
// Main Display Service
// --------------------------------------------------

async function getDisplayInfo() {
  try {
    const platform = process.platform;

    // Collect display information
    const [graphics, drm, xrandr, backlight, windows] = await Promise.all([
      si.graphics(),

      platform === "linux"
        ? Promise.resolve(getLinuxDrmDisplays())
        : Promise.resolve(new Map()),

      platform === "linux" ? getLinuxXrandr() : Promise.resolve(new Map()),

      platform === "linux"
        ? Promise.resolve(getLinuxBacklight())
        : Promise.resolve(null),

      platform === "win32"
        ? getWindowsDisplays()
        : Promise.resolve({
            monitors: [],
            screens: [],
            controllers: [],
          }),
    ]);

    const systemDisplays = graphics.displays || [];

    const displayCount = Math.max(
      systemDisplays.length,
      drm.size,
      windows.monitors.length,
    );

    const displays = [];

    // Process each detected display
    for (let i = 0; i < displayCount; i++) {
      const systemDisplay = systemDisplays[i] || {};

      const sources = [];

      if (systemDisplays[i]) {
        sources.push("systeminformation");
      }

      let connection = systemDisplay.connection || null;
      let vendor = systemDisplay.vendor || null;
      let vendorId = null;
      let model = systemDisplay.model || null;
      let serialNumber = systemDisplay.serial || null;

      let productCode = null;
      let manufactured = null;
      let edidVersion = null;
      let digital = null;
      let colorDepth = null;

      let pixelDepth = systemDisplay.pixelDepth ?? null;

      let widthMm = systemDisplay.sizeX ? systemDisplay.sizeX * 10 : null;

      let heightMm = systemDisplay.sizeY ? systemDisplay.sizeY * 10 : null;

      let widthCm = systemDisplay.sizeX || null;
      let heightCm = systemDisplay.sizeY || null;

      let resolutionWidth = systemDisplay.resolutionX ?? null;
      let resolutionHeight = systemDisplay.resolutionY ?? null;

      let currentWidth = systemDisplay.currentResX ?? null;
      let currentHeight = systemDisplay.currentResY ?? null;

      let refreshRate =
        systemDisplay.currentRefreshRate ?? systemDisplay.refreshRate ?? null;

      let maxRefreshRate = null;
      let main = Boolean(systemDisplay.main);
      let connected = true;
      let enabled = null;

      let position = null;
      let rotation = null;
      let brightness = null;
      let supportedModes = [];

      // ------------------------------------------
      // Linux Information
      // ------------------------------------------

      if (platform === "linux") {
        const connector = normalizeConnector(connection);

        const drmDisplay = drm.get(connector) || [...drm.values()][i] || null;

        const xrandrDisplay =
          xrandr.get(connector) ||
          (drmDisplay
            ? xrandr.get(normalizeConnector(drmDisplay.connector))
            : null);

        if (drmDisplay) {
          sources.push("linux-drm");

          connection = connection || drmDisplay.connector;
          connected = drmDisplay.connected;
          enabled = drmDisplay.enabled;

          supportedModes = drmDisplay.modes;

          const edid = drmDisplay.edid;

          if (edid) {
            sources.push("linux-edid");

            vendorId = edid.vendorId;
            vendor = edid.vendor || vendor;
            model = edid.model || model;

            productCode = edid.productCode;
            serialNumber = edid.serialNumber || serialNumber;

            manufactured = edid.manufactured;
            edidVersion = edid.edidVersion;

            digital = edid.digital;
            colorDepth = edid.colorDepth;

            widthMm = edid.widthMm || widthMm;
            heightMm = edid.heightMm || heightMm;

            widthCm = edid.widthCm || widthCm;
            heightCm = edid.heightCm || heightCm;

            resolutionWidth = edid.nativeWidth || resolutionWidth;

            resolutionHeight = edid.nativeHeight || resolutionHeight;

            refreshRate = refreshRate ?? edid.nativeRefreshRate;

            maxRefreshRate = edid.maxRefreshRate;
          }
        }

        if (xrandrDisplay) {
          sources.push("xrandr");

          if (xrandrDisplay.primary) main = true;

          refreshRate = xrandrDisplay.currentRefreshRate ?? refreshRate;

          maxRefreshRate =
            Math.max(maxRefreshRate || 0, xrandrDisplay.maxRefreshRate || 0) ||
            null;

          if (xrandrDisplay.preferredWidth && xrandrDisplay.preferredHeight) {
            resolutionWidth = xrandrDisplay.preferredWidth;
            resolutionHeight = xrandrDisplay.preferredHeight;
          }

          currentWidth = xrandrDisplay.currentWidth || currentWidth;

          currentHeight = xrandrDisplay.currentHeight || currentHeight;

          if (xrandrDisplay.posX != null && xrandrDisplay.posY != null) {
            position = {
              x: xrandrDisplay.posX,
              y: xrandrDisplay.posY,
            };
          }

          rotation = xrandrDisplay.rotation;

          widthMm = widthMm || xrandrDisplay.widthMm;
          heightMm = heightMm || xrandrDisplay.heightMm;

          if (xrandrDisplay.modes.length) {
            supportedModes = xrandrDisplay.modes;
          }
        }

        if (isBuiltInDisplay(connection)) {
          brightness = backlight;
        }
      }

      // ------------------------------------------
      // Windows Information
      // ------------------------------------------

      if (platform === "win32") {
        const monitor = windows.monitors[i] || null;

        const screen =
          windows.screens.find(
            (item) =>
              systemDisplay.deviceName &&
              item.deviceName?.toLowerCase() ===
                systemDisplay.deviceName.toLowerCase(),
          ) ||
          windows.screens[i] ||
          null;

        const controller =
          windows.controllers.find(
            (item) =>
              screen &&
              item.width === screen.width &&
              item.height === screen.height,
          ) ||
          windows.controllers[i] ||
          windows.controllers[0] ||
          null;

        if (monitor) {
          sources.push("windows-wmi");

          vendorId = monitor.vendorId || null;
          model = monitor.model || model;
          productCode = monitor.productCode || null;

          serialNumber = monitor.serialNumber || serialNumber;

          if (vendorId) {
            const vendors = {
              DEL: "Dell",
              SAM: "Samsung",
              SDC: "Samsung Display",
              LGD: "LG Display",
              GSM: "LG Electronics",
              BOE: "BOE",
              AUO: "AU Optronics",
              ACR: "Acer",
              ACI: "ASUS",
              AUS: "ASUS",
              HPN: "HP",
              HPQ: "HP",
              LEN: "Lenovo",
            };

            vendor = vendors[vendorId] || vendorId;
          }

          if (monitor.year > 1990) {
            manufactured = {
              week: monitor.week > 0 ? monitor.week : null,
              year: monitor.year,
            };
          }

          if (monitor.widthCm > 0) widthCm = monitor.widthCm;
          if (monitor.heightCm > 0) heightCm = monitor.heightCm;

          if (monitor.digital != null) {
            digital = monitor.digital;
          }

          const connections = {
            0: "VGA",
            1: "S-Video",
            2: "Composite",
            3: "Component",
            4: "DVI",
            5: "HDMI",
            6: "LVDS",
            10: "DisplayPort",
            11: "eDP",
            15: "Miracast",
            2147483648: "Internal",
          };

          connection = connection || connections[monitor.videoTech] || null;

          if (monitor.brightness != null) {
            brightness = {
              percent: Number(monitor.brightness),
            };
          }
        }

        if (screen) {
          sources.push("windows-screen");

          if (screen.primary) main = true;

          currentWidth = currentWidth || screen.width;
          currentHeight = currentHeight || screen.height;

          resolutionWidth = resolutionWidth || screen.width;
          resolutionHeight = resolutionHeight || screen.height;

          pixelDepth = pixelDepth || screen.bitsPerPixel;

          position = {
            x: screen.x,
            y: screen.y,
          };
        }

        if (controller) {
          refreshRate = refreshRate || controller.refreshRate || null;

          maxRefreshRate = controller.maxRefreshRate || maxRefreshRate;

          pixelDepth = pixelDepth || controller.bitsPerPixel;
        }
      }

      // ------------------------------------------
      // Final Display Information
      // ------------------------------------------

      vendor = vendor || null;

      const finalWidth = currentWidth ?? resolutionWidth;
      const finalHeight = currentHeight ?? resolutionHeight;

      const physicalSize = getPhysicalSize(
        widthMm,
        heightMm,
        widthCm,
        heightCm,
      );

      const ppi = getPPI(
        resolutionWidth,
        resolutionHeight,
        physicalSize.diagonalInches,
      );

      let displayName = systemDisplay.display || null;

      if (!displayName) {
        if (vendor && model) {
          displayName = model.toLowerCase().includes(vendor.toLowerCase())
            ? model
            : `${vendor} ${model}`;
        } else {
          displayName = model || vendor || connection || `Display ${i + 1}`;
        }
      }

      displays.push({
        id: i,

        vendor,
        vendorId,
        model,
        displayName,
        serialNumber,
        productCode,
        manufactured,

        resolution: {
          width: resolutionWidth,
          height: resolutionHeight,
        },

        currentResolution: {
          width: finalWidth,
          height: finalHeight,
        },

        aspectRatio: getAspectRatio(finalWidth, finalHeight),

        orientation: getOrientation(finalWidth, finalHeight),

        rotation,
        position,

        pixelDepth,
        colorDepth,

        refreshRate: round(refreshRate),
        maxRefreshRate: round(maxRefreshRate),

        physicalSize,
        ppi,
        brightness,

        connection,
        connectionType: getConnectionType(connection),

        digital,
        edidVersion,

        main,
        builtIn: isBuiltInDisplay(connection),
        connected,
        enabled,

        supportedModes,

        sources: [...new Set(sources)],
      });
    }

    // Find the primary display
    const primaryDisplay =
      displays.find((display) => display.main) || displays[0] || null;

    return {
      available: displays.length > 0,
      count: displays.length,
      platform,
      timestamp: Date.now(),
      primaryDisplay,
      displays,
    };
  } catch (error) {
    console.error("[Corestat Display Service]", error);

    return {
      available: false,
      error: error.message,
      count: 0,
      platform: process.platform,
      timestamp: Date.now(),
      primaryDisplay: null,
      displays: [],
    };
  }
}

// --------------------------------------------------
// Export
// --------------------------------------------------

module.exports = {
  getDisplayInfo,
};
