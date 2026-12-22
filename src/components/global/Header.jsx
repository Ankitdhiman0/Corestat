import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Minus, Square, Copy, X } from "lucide-react";

import { navigation } from "../../config/navigation";

const pageDescriptions = {
  Overview:
    "Real-time system health, resource utilization, and active workloads",
  Processor:
    "Processor specifications, utilization, frequency, and performance",
  Memory: "Memory capacity, usage, and allocation statistics",
  Graphics: "Graphics hardware, utilization, and rendering information",
  Storage: "Storage devices, capacity, and disk activity",
  Network: "Network interfaces, connectivity, and traffic statistics",
  Battery: "Battery health, charge level, and power consumption",
  Sensors: "Hardware temperatures, voltages, and sensor readings",
  System: "System specifications and hardware identification",
  Hardware: "Connected hardware components and device information",
  "Operating System":
    "Operating system version, kernel, and environment details",
  Display: "Display configuration, resolution, and refresh rate",
  Audio: "Audio devices, outputs, and sound configuration",
  "USB Devices": "Connected USB peripherals and device information",
  Processes: "Running processes, resource consumption, and workloads",
  Settings: "Configure Corestat preferences and application behavior",
  Support: "Contact developer if you face any problems",
  Developer: "Developer Information",
};

const getPlatformName = (platform) => {
  const platforms = {
    win32: "Windows",
    windows: "Windows",
    linux: "Linux",
    darwin: "macOS",
  };

  return platforms[platform?.toLowerCase()] || "Unknown OS";
};

const getArchitectureName = (arch) => {
  const architectures = {
    x64: "x64",
    ia32: "x86",
    arm64: "ARM64",
    arm: "ARM",
    armv7l: "ARM",
    ppc64: "PowerPC 64",
    s390x: "s390x",
  };

  return architectures[arch?.toLowerCase()] || arch || "";
};

const formatOSName = (osInfo) => {
  if (!osInfo) return "System";

  const platform = osInfo.platform?.toLowerCase();

  if (platform === "windows" || platform === "win32") {
    return osInfo.distro || "Windows";
  }

  if (platform === "linux") {
    return (
      osInfo.distro?.replace(/LinuxMint/i, "Linux Mint")?.replace(/_/g, " ") ||
      "Linux"
    );
  }

  if (platform === "darwin") {
    return osInfo.distro || "macOS";
  }

  return osInfo.distro || "Unknown OS";
};

// Normalize unavailable OS release values
const getOSRelease = (osInfo) => {
  const release = osInfo?.release?.trim();

  if (!release || release.toLowerCase() === "unknown") {
    return "";
  }

  return release;
};

// Get OS version information
const getOSVersion = (osInfo) => {
  if (!osInfo) return "";

  const platform = osInfo.platform?.toLowerCase();
  const release = getOSRelease(osInfo);
  const codename = osInfo.codename?.trim();
  const kernel = osInfo.kernel?.trim();
  const build = osInfo.build?.trim();

  if (platform === "linux") {
    return [
      release || (build && build !== "rolling" ? build : null),
      codename || null,
      kernel ? `Kernel ${kernel}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }

  return [release, build || null].filter(Boolean).join(" · ");
};

// Window controls
function WindowControls() {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    let mounted = true;

    window.corestat.window
      .getState()
      .then((state) => {
        if (mounted && state) {
          setIsMaximized(state.isMaximized);
        }
      })
      .catch((error) => {
        console.error("Failed to get window state:", error);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const handleMaximize = async () => {
    try {
      const result = await window.corestat.window.toggleMaximize();

      setIsMaximized(result);
    } catch (error) {
      console.error("Failed to toggle window:", error);
    }
  };

  return (
    <div className="flex shrink-0 items-center gap-1">
      {/* Minimize */}
      <button
        type="button"
        onClick={() => window.corestat.window.minimize()}
        title="Minimize"
        aria-label="Minimize window"
        className="flex h-8 w-8 items-center justify-center rounded-md text-mute transition-colors hover:bg-white/10 hover:text-fg"
      >
        <Minus size={15} strokeWidth={1.8} />
      </button>

      {/* Maximize / Restore */}
      <button
        type="button"
        onClick={handleMaximize}
        title={isMaximized ? "Restore" : "Maximize"}
        aria-label={isMaximized ? "Restore window" : "Maximize window"}
        className="flex h-8 w-8 items-center justify-center rounded-md text-mute transition-colors hover:bg-white/10 hover:text-fg"
      >
        {isMaximized ? (
          <Copy size={13} strokeWidth={1.8} />
        ) : (
          <Square size={13} strokeWidth={1.8} />
        )}
      </button>

      {/* Close */}
      <button
        type="button"
        onClick={() => window.corestat.window.close()}
        title="Close"
        aria-label="Close window"
        className="flex h-8 w-8 items-center justify-center rounded-md text-mute transition-colors hover:bg-red-500 hover:text-white"
      >
        <X size={16} strokeWidth={1.8} />
      </button>
    </div>
  );
}

function Header() {
  const [osInfo, setOsInfo] = useState(null);
  const { pathname } = useLocation();

  const currentPage = navigation
    .flatMap((section) => section.items)
    .find((item) => item.to === pathname);

  const title = currentPage?.name || "Overview";
  const description = pageDescriptions[title] || "";

  useEffect(() => {
    let mounted = true;

    const getOSInfo = async () => {
      try {
        const response = await window.corestat.system.getOS();

        if (mounted && response?.operatingSystem) {
          setOsInfo(response.operatingSystem);
        }
      } catch (error) {
        console.error("Failed to fetch OS information:", error);
      }
    };

    getOSInfo();

    return () => {
      mounted = false;
    };
  }, []);

  const hostname = osInfo?.hostname || "Workstation";
  const platform = getPlatformName(osInfo?.platform);
  const distro = formatOSName(osInfo);
  const architecture = getArchitectureName(osInfo?.arch);
  const osVersion = getOSVersion(osInfo);

  return (
    <header className="app-header flex min-h-19 shrink-0 items-center justify-between gap-4 border-b border-line px-7 py-3">
      {/* Left: Page information */}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="font-display text-[17px] font-semibold tracking-tight text-fg">
            {title}
          </h1>

          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-mute">
            <span className="text-subtle">/</span>

            <span title={hostname}>{hostname}</span>

            <span className="text-subtle">·</span>

            <span>{distro}</span>

            {osVersion && (
              <>
                <span className="text-subtle">·</span>
                <span title={osVersion}>{osVersion}</span>
              </>
            )}

            {architecture && (
              <>
                <span className="text-subtle">·</span>
                <span>{architecture}</span>
              </>
            )}
          </div>
        </div>

        {/* Page description */}
        <p className="mt-0.5 font-body text-[12px] leading-5 text-mute">
          {description}
        </p>
      </div>

      {/* Right: Window controls */}
      <div className="app-window-controls shrink-0">
        <WindowControls />
      </div>
    </header>
  );
}

export default Header;
