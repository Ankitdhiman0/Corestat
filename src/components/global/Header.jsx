import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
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
    linux: "Linux",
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

  if (platform === "win32") return "Windows";

  if (platform === "linux") {
    return (
      osInfo.distro?.replace(/LinuxMint/i, "Linux Mint")?.replace(/_/g, " ") ||
      "Linux"
    );
  }

  return "Unknown OS";
};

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

  return (
    <header className="flex shrink-0 flex-col justify-center gap-0.5 border-b border-line px-7 py-3">
      {/* Page information */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="font-display text-[17px] font-semibold tracking-tight text-fg">
          {title}
        </h1>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-mute">
          <span className="text-subtle">/</span>

          <span title={hostname}>{hostname}</span>

          <span className="text-subtle">·</span>

          <span>{distro}</span>

          {osInfo?.release && (
            <>
              <span className="text-subtle">·</span>
              <span>{osInfo.release}</span>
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
      <p className="font-body text-[12px] leading-5 text-mute">{description}</p>
    </header>
  );
}

export default Header;
