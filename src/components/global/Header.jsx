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
};

function Header() {
  const { pathname } = useLocation();

  const currentPage = navigation
    .flatMap((section) => section.items)
    .find((item) => item.to === pathname);

  const title = currentPage?.name || "Overview";
  const description = pageDescriptions[title] || "";

  return (
    <header className="flex shrink-0 flex-col justify-center gap-0.5 border-b border-line px-7 py-3">
      {/* Page information */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="font-display text-[17px] font-semibold tracking-tight text-fg">
          {title}
        </h1>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-mute">
          <span className="text-subtle">/</span>

          <span>workstation-x86</span>

          <span className="text-subtle">·</span>

          <span>Arch Linux</span>
        </div>
      </div>

      {/* Page description */}
      <p className="font-body text-[12px] leading-5 text-mute">{description}</p>
    </header>
  );
}

export default Header;
