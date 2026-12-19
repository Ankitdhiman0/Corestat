import {
  LayoutDashboard,
  Cpu,
  MemoryStick,
  HardDrive,
  Monitor,
  Network,
  BatteryFull,
  CircuitBoard,
  Activity,
  List,
  AudioLines,
  Usb,
  Thermometer,
  Laptop,
  Server,
  Settings,
  Contact,
  HelpCircle,
  Person,
} from "lucide-react";

export const navigation = [
  {
    title: "OVERVIEW",
    items: [{ name: "Overview", to: "/", icon: LayoutDashboard }],
  },
  {
    title: "TELEMETRY",
    items: [
      { name: "Processor", to: "/processor", icon: Cpu },
      { name: "Memory", to: "/memory", icon: MemoryStick },
      { name: "Graphics", to: "/graphics", icon: Monitor },
      { name: "Storage", to: "/storage", icon: HardDrive },
      { name: "Network", to: "/network", icon: Network },
      { name: "Battery", to: "/battery", icon: BatteryFull },
      { name: "Sensors", to: "/sensors", icon: Thermometer },
    ],
  },
  {
    title: "HARDWARE",
    items: [
      { name: "System", to: "/system", icon: Server },
      { name: "Hardware", to: "/hardware", icon: CircuitBoard },
      { name: "Operating System", to: "/os", icon: Laptop },
      { name: "Display", to: "/display", icon: Monitor },
      { name: "Audio", to: "/audio", icon: AudioLines },
      { name: "Devices", to: "/devices", icon: Usb },
    ],
  },
  {
    title: "MONITORING",
    items: [{ name: "Processes", to: "/processes", icon: List }],
  },
  {
    title: "DEVELOPER",
    items: [
      { name: "Support", to: "/support", icon: HelpCircle },
      { name: "Developer", to: "/developer", icon: Person },
    ],
  },
];
