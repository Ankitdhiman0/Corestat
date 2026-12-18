import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  AudioLines,
  Bluetooth,
  Cable,
  Camera,
  ChevronRight,
  CircleDot,
  CircuitBoard,
  Cpu,
  Fingerprint,
  HardDrive,
  Info,
  Keyboard,
  Laptop,
  Layers,
  Monitor,
  Mouse,
  Network,
  Plug,
  RefreshCw,
  Search,
  Smartphone,
  Usb,
  Wifi,
  Printer,
  Radio,
  Zap,
  ShieldCheck,
} from "lucide-react";

// --------------------------------------------------
// Config
// --------------------------------------------------

const POLL_MS = 2000;

// --------------------------------------------------
// Helpers
// --------------------------------------------------

const cn = (...classes) => classes.filter(Boolean).join(" ");

const show = (value, fallback = "--") =>
  value === null || value === undefined || value === ""
    ? fallback
    : String(value);

const normalize = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const getDeviceType = (device) =>
  device?.category || device?.type || "Unknown device";

const getDeviceModel = (device) =>
  device?.details?.model ||
  device?.udev?.modelFromDb ||
  device?.udev?.model ||
  device?.name ||
  "";

const getDeviceKey = (device) =>
  [
    device?.category,
    device?.vendorId,
    device?.productId,
    device?.bus,
    device?.port,
    device?.serial,
    device?.id,
  ]
    .filter(Boolean)
    .join("-");

const getDedupeKey = (device) => {
  const category = normalize(device?.category || device?.type);

  // USB and Camera API may report the same physical webcam.
  // Match using its shared hardware name.
  if (category === "camera") {
    const name = normalize(device?.name);
    const model = normalize(getDeviceModel(device));

    if (name.includes("usb20camera") || model.includes("usb20camera")) {
      return "physical-camera-usb20camera";
    }
  }

  const manufacturer = normalize(device?.manufacturer || device?.vendor);

  const model = normalize(getDeviceModel(device));

  if (category && manufacturer && model) {
    return `${category}-${manufacturer}-${model}`;
  }

  return getDeviceKey(device);
};

const getCategoryIcon = (category = "") => {
  const value = String(category).toLowerCase();

  if (value.includes("camera") || value.includes("video")) return Camera;

  if (value.includes("bluetooth")) return Bluetooth;

  if (value.includes("wireless") || value.includes("wifi")) return Wifi;

  if (value.includes("audio") || value.includes("sound")) return AudioLines;

  if (value.includes("storage") || value.includes("disk")) return HardDrive;

  if (value.includes("keyboard")) return Keyboard;

  if (value.includes("mouse") || value.includes("trackpad")) return Mouse;

  if (value.includes("input")) return Keyboard;

  if (value.includes("network") || value.includes("ethernet")) return Network;

  if (value.includes("hub")) return CircuitBoard;

  if (value.includes("phone") || value.includes("mobile")) return Smartphone;

  if (value.includes("monitor") || value.includes("display")) return Monitor;

  if (value.includes("gpu") || value.includes("graphics")) return Cpu;

  if (value.includes("printer")) return Printer;

  if (value.includes("serial") || value.includes("thunderbolt")) return Cable;

  if (value.includes("usb")) return Usb;

  if (value.includes("system")) return Cpu;

  return Cable;
};

const CONNECTION = {
  external: {
    label: "External",
    style: "bg-lime/10 text-lime",
  },
  internal: {
    label: "Internal",
    style: "bg-cyan/10 text-cyan",
  },
  system: {
    label: "System",
    style: "bg-violet/10 text-violet",
  },
  unknown: {
    label: "Unclassified",
    style: "bg-orange/10 text-orange",
  },
};

const getConnection = (connection) =>
  CONNECTION[connection] || CONNECTION.unknown;

const CONFIDENCE_STYLE = {
  high: "text-lime",
  medium: "text-cyan",
  low: "text-orange",
};

const TEXT = {
  lime: "text-lime",
  cyan: "text-cyan",
  violet: "text-violet",
  orange: "text-orange",
};

const getSpeed = (speed) => {
  if (speed === null || speed === undefined || speed === "") return "--";

  if (typeof speed === "number") {
    return Number.isFinite(speed) ? `${speed} Mbps` : "--";
  }

  return String(speed);
};

const formatLabel = (value) =>
  String(value)
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());

const formatDetailValue = (value) => {
  if (value === null || value === undefined || value === "") return null;

  if (typeof value === "boolean") return value ? "Yes" : "No";

  if (Array.isArray(value)) return value.join(", ");

  if (typeof value === "object") return JSON.stringify(value);

  return String(value);
};

const formatTimestamp = (value) => {
  if (!value) return "--";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "--";

  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
};

const isLoopback = (device) =>
  device?.details?.iface === "lo" ||
  device?.name === "lo" ||
  device?.details?.ip4 === "127.0.0.1";

const getStatusStyle = (status) => {
  const value = String(status || "").toLowerCase();

  if (["connected", "online", "active", "detected"].includes(value)) {
    return "text-lime";
  }

  if (["disconnected", "offline"].includes(value)) {
    return "text-orange";
  }

  return "text-mute";
};

// --------------------------------------------------
// Device normalization
// --------------------------------------------------

const mergeDevices = (devices) => {
  const map = new Map();

  devices.forEach((device, index) => {
    if (!device) return;

    const key = getDedupeKey(device) || `device-${index}`;
    const existing = map.get(key);

    if (!existing) {
      map.set(key, { ...device });
      return;
    }

    const existingDriver = Array.isArray(existing.driver)
      ? existing.driver
      : existing.driver
        ? [existing.driver]
        : [];

    const incomingDriver = Array.isArray(device.driver)
      ? device.driver
      : device.driver
        ? [device.driver]
        : [];

    const existingInterfaces = Array.isArray(existing.interfaces)
      ? existing.interfaces
      : [];

    const incomingInterfaces = Array.isArray(device.interfaces)
      ? device.interfaces
      : [];

    const mergedConnection =
      existing.connection === "external" || device.connection === "external"
        ? "external"
        : existing.connection === "internal" || device.connection === "internal"
          ? "internal"
          : existing.connection || device.connection || "unknown";

    const preferredName =
      String(device.name || "").length > String(existing.name || "").length
        ? device.name
        : existing.name;

    const existingIsUSB = existing.source === "USB";
    const incomingIsUSB = device.source === "USB";

    map.set(key, {
      ...existing,
      ...device,

      id: existing.id || device.id,
      name: preferredName,

      manufacturer:
        existing.manufacturer && existing.manufacturer !== "Unknown"
          ? existing.manufacturer
          : device.manufacturer || existing.manufacturer,

      vendor: existing.vendor || device.vendor,
      vendorId: existing.vendorId || device.vendorId,
      productId: existing.productId || device.productId,

      bus: existing.bus ?? device.bus,
      deviceId: existing.deviceId ?? device.deviceId,
      port: existing.port || device.port,
      speed: existing.speed || device.speed,
      serial: existing.serial || device.serial,

      connection: mergedConnection,

      confidence:
        existing.confidence === "high" || device.confidence === "high"
          ? "high"
          : existing.confidence === "medium" || device.confidence === "medium"
            ? "medium"
            : "low",

      driver: [...new Set([...existingDriver, ...incomingDriver])],

      interfaces: [
        ...existingInterfaces,
        ...incomingInterfaces.filter(
          (item) =>
            !existingInterfaces.some(
              (existingItem) =>
                JSON.stringify(existingItem) === JSON.stringify(item),
            ),
        ),
      ],

      // Prefer USB hardware details when merging camera sources.
      details: existingIsUSB
        ? {
            ...(device.details || {}),
            ...(existing.details || {}),
          }
        : incomingIsUSB
          ? {
              ...(existing.details || {}),
              ...(device.details || {}),
            }
          : {
              ...(existing.details || {}),
              ...(device.details || {}),
            },

      udev: existing.udev || device.udev,

      source: [
        ...new Set(
          [
            ...String(existing.source || "").split(" + "),
            ...String(device.source || "").split(" + "),
          ].filter(Boolean),
        ),
      ].join(" + "),

      classificationReason:
        existing.confidence === "high"
          ? existing.classificationReason
          : device.classificationReason || existing.classificationReason,
    });
  });

  return [...map.values()];
};

// --------------------------------------------------
// Summary configuration
// --------------------------------------------------

const CATEGORY_CONFIG = [
  {
    key: "storage",
    label: "Storage",
    icon: HardDrive,
  },
  {
    key: "hubs",
    label: "Hubs",
    icon: CircuitBoard,
  },
  {
    key: "cameras",
    label: "Cameras",
    icon: Camera,
  },
  {
    key: "audio",
    label: "Audio",
    icon: AudioLines,
  },
  {
    key: "input",
    label: "Input",
    icon: Keyboard,
  },
  {
    key: "wireless",
    label: "Wireless",
    icon: Wifi,
  },
  {
    key: "network",
    label: "Network",
    icon: Network,
  },
  {
    key: "displays",
    label: "Displays",
    icon: Monitor,
  },
  {
    key: "gpus",
    label: "GPU",
    icon: Cpu,
  },
  {
    key: "printers",
    label: "Printers",
    icon: Printer,
  },
  {
    key: "usb",
    label: "USB",
    icon: Usb,
  },
  {
    key: "bluetooth",
    label: "Bluetooth",
    icon: Bluetooth,
  },
  {
    key: "serial",
    label: "Serial",
    icon: Cable,
  },
  {
    key: "thunderbolt",
    label: "Thunderbolt",
    icon: Zap,
  },
];

// --------------------------------------------------
// Reusable components
// --------------------------------------------------

function Panel({
  title,
  subtitle,
  icon: Icon,
  right,
  children,
  className = "",
}) {
  return (
    <section
      className={`min-w-0 shrink-0 overflow-hidden rounded-lg border border-line bg-panel ${className}`}
    >
      <div className="flex min-w-0 items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          {Icon && (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-elevated text-mute">
              <Icon size={16} />
            </div>
          )}

          <div className="min-w-0">
            <h3 className="truncate font-display text-sm font-semibold text-fg">
              {title}
            </h3>

            {subtitle && (
              <p className="mt-0.5 truncate font-body text-[10px] text-subtle">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {right && <div className="shrink-0">{right}</div>}
      </div>

      <div className="min-w-0 p-4">{children}</div>
    </section>
  );
}

function MetricCard({ title, icon: Icon, value, footer, color = "lime" }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={TEXT[color]}>
            <Icon size={14} />
          </span>

          <span className="font-body text-[11px] font-medium text-mute">
            {title}
          </span>
        </div>

        <CircleDot size={11} className="text-subtle" />
      </div>

      <div
        className={`truncate font-mono text-xl font-semibold tracking-tight ${TEXT[color]}`}
      >
        {value}
      </div>

      {footer && (
        <div className="mt-2 truncate font-mono text-[9px] text-subtle">
          {footer}
        </div>
      )}
    </div>
  );
}

function StatusBadge({ connection }) {
  const { label, style } = getConnection(connection);

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 font-body text-[9px] font-semibold",
        style,
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

function DetailRow({ label, value, mono = false }) {
  const formatted = formatDetailValue(value);

  if (formatted === null) return null;

  return (
    <div className="flex min-w-0 items-start justify-between gap-4 border-b border-line/70 py-2 last:border-0">
      <span className="shrink-0 font-body text-[10px] text-mute">{label}</span>

      <span
        className={cn(
          "min-w-0 break-all text-right text-fg",
          mono ? "font-mono text-[9px]" : "font-body text-[10px] font-medium",
        )}
      >
        {formatted}
      </span>
    </div>
  );
}

function DetailSection({
  icon: Icon,
  color = "text-lime",
  title,
  count,
  children,
}) {
  return (
    <div className="border-t border-line p-4 first:border-0">
      <div className="mb-2 flex items-center gap-2">
        <span className={color}>
          <Icon size={12} />
        </span>

        <h3 className="font-display text-[11px] font-semibold text-fg">
          {title}
        </h3>

        {count !== undefined && (
          <span className="ml-auto font-mono text-[9px] text-subtle">
            {count}
          </span>
        )}
      </div>

      {children}
    </div>
  );
}

// --------------------------------------------------
// Device row
// --------------------------------------------------

function DeviceRow({ device, selected, onClick }) {
  const Icon = getCategoryIcon(getDeviceType(device));

  const identifiers =
    device.vendorId && device.productId
      ? `${device.vendorId}:${device.productId}`
      : device.manufacturer || device.vendor || device.source || "Hardware";

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full min-w-0 items-center gap-2.5 px-4 py-2.5 text-left transition-colors",
        selected ? "bg-lime/5" : "hover:bg-white/2",
      )}
    >
      <div
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-md",
          selected ? "bg-lime/10 text-lime" : "bg-elevated text-mute",
        )}
      >
        <Icon size={14} />
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate font-body text-[11px] font-medium text-fg">
          {show(device.name, "Unnamed device")}
        </p>

        <p className="mt-0.5 truncate font-mono text-[9px] text-mute">
          {identifiers} · {getDeviceType(device)}
        </p>
      </div>

      <StatusBadge connection={device.connection} />

      <ChevronRight
        size={12}
        className={selected ? "text-lime" : "text-subtle"}
      />
    </button>
  );
}

// --------------------------------------------------
// Device details
// --------------------------------------------------

function DeviceDetails({ device }) {
  if (!device) {
    return (
      <div className="flex min-h-65 flex-col items-center justify-center gap-2 px-6 text-center">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-elevated text-subtle">
          <Usb size={18} />
        </div>

        <p className="font-display text-xs font-semibold text-fg">
          No device selected
        </p>

        <p className="max-w-55 font-body text-[10px] text-mute">
          Select a device from the explorer to inspect it.
        </p>
      </div>
    );
  }

  const Icon = getCategoryIcon(getDeviceType(device));

  const drivers = Array.isArray(device.driver)
    ? device.driver
    : device.driver
      ? [device.driver]
      : [];

  const interfaces = Array.isArray(device.interfaces) ? device.interfaces : [];

  const udevEntries =
    device.udev && typeof device.udev === "object"
      ? Object.entries(device.udev).filter(
          ([, value]) =>
            value !== null &&
            value !== undefined &&
            typeof value !== "object" &&
            value !== "",
        )
      : [];

  const detailEntries = Object.entries(device.details || {}).filter(
    ([, value]) =>
      value !== null &&
      value !== undefined &&
      value !== "" &&
      typeof value !== "object",
  );

  const label = (item) =>
    typeof item === "string" ? item : JSON.stringify(item);

  return (
    <div className="min-w-0">
      {/* Identity */}

      <div className="p-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-elevated text-lime">
            <Icon size={18} strokeWidth={1.6} />
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="wrap-break-word font-display text-sm font-semibold text-fg">
              {show(device.name, "Unnamed device")}
            </h3>

            <p className="mt-0.5 font-mono text-[10px] text-mute">
              {show(
                device.manufacturer || device.vendor,
                "Unknown manufacturer",
              )}
            </p>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <StatusBadge connection={device.connection} />

              <span className="rounded-full bg-elevated px-2 py-0.5 font-body text-[9px] font-medium text-mute">
                {getDeviceType(device)}
              </span>

              {device.status && (
                <span
                  className={cn(
                    "rounded-full bg-elevated px-2 py-0.5 font-mono text-[9px]",
                    getStatusStyle(device.status),
                  )}
                >
                  {device.status}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Identification */}

      <DetailSection icon={Fingerprint} title="Identification">
        <DetailRow label="Manufacturer" value={device.manufacturer} />

        <DetailRow label="Vendor" value={device.vendor} />

        <DetailRow label="Vendor ID" value={device.vendorId} mono />

        <DetailRow label="Product ID" value={device.productId} mono />

        <DetailRow label="Device number" value={device.deviceId} mono />

        <DetailRow label="Serial number" value={device.serial} mono />

        <DetailRow label="Detection source" value={device.source} />

        <DetailRow label="Device identifier" value={device.id} mono />
      </DetailSection>

      {/* Connection */}

      <DetailSection icon={Plug} color="text-cyan" title="Connection">
        <DetailRow label="Connection type" value={device.connection} />

        <DetailRow label="Bus" value={device.bus} mono />

        <DetailRow label="Port" value={device.port} mono />

        <DetailRow
          label="Connection speed"
          value={getSpeed(device.speed)}
          mono
        />

        <DetailRow
          label="Removable"
          value={
            device.removable === true
              ? "Yes"
              : device.removable === false
                ? "No"
                : null
          }
        />

        <div className="flex items-center justify-between gap-3 py-2">
          <span className="font-body text-[10px] text-mute">
            Detection confidence
          </span>

          <span
            className={cn(
              "font-mono text-[9px] uppercase",
              CONFIDENCE_STYLE[device.confidence] || "text-mute",
            )}
          >
            {show(device.confidence, "Unknown")}
          </span>
        </div>

        {device.classificationReason && (
          <div className="mt-1 rounded-md border border-line bg-elevated/40 p-3">
            <div className="flex items-center gap-1.5">
              <span className="text-orange">
                <Info size={11} />
              </span>

              <span className="font-body text-[10px] font-medium text-fg">
                Classification details
              </span>
            </div>

            <p className="mt-1.5 font-body text-[10px] leading-relaxed text-mute">
              {device.classificationReason}
            </p>
          </div>
        )}
      </DetailSection>

      {/* Hardware information */}

      {detailEntries.length > 0 && (
        <DetailSection
          icon={CircuitBoard}
          color="text-cyan"
          title="Hardware information"
          count={detailEntries.length}
        >
          {detailEntries.map(([key, value]) => (
            <DetailRow
              key={key}
              label={formatLabel(key)}
              value={value}
              mono={
                key.toLowerCase().includes("address") ||
                key.toLowerCase().includes("mac") ||
                key.toLowerCase().includes("ip") ||
                key.toLowerCase().includes("device") ||
                key.toLowerCase().includes("serial")
              }
            />
          ))}
        </DetailSection>
      )}

      {/* Drivers */}

      <DetailSection
        icon={Cpu}
        color="text-violet"
        title="Drivers"
        count={drivers.length}
      >
        {drivers.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {drivers.map((driver, index) => (
              <span
                key={`${label(driver)}-${index}`}
                className="rounded bg-elevated px-2 py-1 font-mono text-[9px] text-cyan"
              >
                {label(driver)}
              </span>
            ))}
          </div>
        ) : (
          <p className="font-body text-[10px] text-subtle">
            No driver information available.
          </p>
        )}
      </DetailSection>

      {/* Interfaces */}

      <DetailSection icon={Layers} title="Interfaces" count={interfaces.length}>
        {interfaces.length > 0 ? (
          <div className="space-y-1.5">
            {interfaces.map((item, index) => (
              <div
                key={`${label(item)}-${index}`}
                className="flex min-w-0 items-start gap-2 rounded-md bg-elevated/40 px-2.5 py-2"
              >
                <span className="mt-0.5 shrink-0 text-lime">
                  <CircleDot size={10} />
                </span>

                <div className="min-w-0 flex-1">
                  {typeof item === "object" && item !== null ? (
                    Object.entries(item).map(([key, value]) => (
                      <div
                        key={key}
                        className="flex justify-between gap-3 py-0.5"
                      >
                        <span className="font-body text-[9px] text-mute">
                          {formatLabel(key)}
                        </span>

                        <span className="break-all text-right font-mono text-[9px] text-fg">
                          {show(value)}
                        </span>
                      </div>
                    ))
                  ) : (
                    <span className="break-all font-mono text-[9px] text-mute">
                      {label(item)}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="font-body text-[10px] text-subtle">
            No interface information available.
          </p>
        )}
      </DetailSection>

      {/* udev */}

      {udevEntries.length > 0 && (
        <DetailSection
          icon={Info}
          color="text-violet"
          title="System properties"
          count={udevEntries.length}
        >
          {udevEntries.map(([key, value]) => (
            <DetailRow key={key} label={formatLabel(key)} value={value} mono />
          ))}
        </DetailSection>
      )}
    </div>
  );
}

// --------------------------------------------------
// Filters
// --------------------------------------------------

const FILTERS = [
  { id: "all", label: "All" },
  { id: "external", label: "External" },
  { id: "internal", label: "Internal" },
  { id: "system", label: "System" },
  { id: "unknown", label: "Unclassified" },
  { id: "storage", label: "Storage" },
  { id: "camera", label: "Cameras" },
  { id: "audio", label: "Audio" },
  { id: "input", label: "Input" },
  { id: "wireless", label: "Wireless" },
  { id: "network", label: "Network" },
  { id: "display", label: "Displays" },
  { id: "gpu", label: "GPU" },
  { id: "bluetooth", label: "Bluetooth" },
  { id: "hub", label: "Hubs" },
  { id: "usb", label: "USB" },
  { id: "printer", label: "Printers" },
  { id: "serial", label: "Serial" },
  { id: "thunderbolt", label: "Thunderbolt" },
];

// --------------------------------------------------
// Devices page
// --------------------------------------------------

function Devices() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const [activeFilter, setActiveFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedKey, setSelectedKey] = useState("");

  // ----------------------------------------------
  // Fetch devices
  // ----------------------------------------------

  const fetchDevices = useCallback(async (manual = false) => {
    try {
      if (manual) setRefreshing(true);

      const getUSB = window?.corestat?.system?.getUSB;

      if (typeof getUSB !== "function") {
        throw new Error(
          "Devices API is unavailable. Check your Electron preload.js bridge.",
        );
      }

      const result = await getUSB();

      if (!result || typeof result !== "object") {
        throw new Error("Invalid device information received.");
      }

      setData(result);
      setError("");
    } catch (err) {
      console.error("Failed to fetch devices:", err);

      setError(err?.message || "Unable to retrieve device information.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // ----------------------------------------------
  // Automatic refresh
  // ----------------------------------------------

  useEffect(() => {
    let cancelled = false;
    let timer;

    const loop = async () => {
      await fetchDevices();

      if (!cancelled) {
        timer = setTimeout(loop, POLL_MS);
      }
    };

    loop();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [fetchDevices]);

  // ----------------------------------------------
  // Normalize all devices
  // ----------------------------------------------

  const allDevices = useMemo(() => {
    if (!data) return [];

    const combined = [
      ...(Array.isArray(data.devices) ? data.devices : []),

      ...(Array.isArray(data.systemDevices) ? data.systemDevices : []),
    ].filter((device) => !isLoopback(device));

    return mergeDevices(combined).map((device, index) => ({
      ...device,
      _key: getDeviceKey(device) || device.id || `device-${index}`,
    }));
  }, [data]);

  // ----------------------------------------------
  // Selected device
  // ----------------------------------------------

  const selectedDevice = useMemo(
    () =>
      allDevices.find((device) => device._key === selectedKey) ||
      allDevices[0] ||
      null,
    [allDevices, selectedKey],
  );

  // ----------------------------------------------
  // Summary
  // ----------------------------------------------

  const summary = data?.summary || {};

  // Prefer service summary, fall back to normalized devices.

  const getSummaryCount = useCallback(
    (key, fallback) => {
      const value = summary[key];

      return typeof value === "number" ? value : fallback;
    },
    [summary],
  );

  const countConnection = useCallback(
    (connection) =>
      getSummaryCount(
        connection,
        allDevices.filter((device) => device.connection === connection).length,
      ),
    [allDevices, getSummaryCount],
  );

  const categories = useMemo(
    () =>
      CATEGORY_CONFIG.map((item) => {
        const fallback = allDevices.filter(
          (device) =>
            String(device.category || "").toLowerCase() ===
            item.key.replace(/s$/, "").toLowerCase(),
        ).length;

        return {
          ...item,
          value: getSummaryCount(item.key, fallback),
        };
      }),
    [allDevices, getSummaryCount],
  );

  // ----------------------------------------------
  // Filter devices
  // ----------------------------------------------

  const filteredDevices = useMemo(() => {
    const query = search.trim().toLowerCase();

    return allDevices.filter((device) => {
      const category = String(device.category || "").toLowerCase();

      const type = String(device.type || "").toLowerCase();

      const source = String(device.source || "").toLowerCase();

      switch (activeFilter) {
        case "external":
        case "internal":
        case "system":
        case "unknown":
          if (device.connection !== activeFilter) return false;
          break;

        case "storage":
          if (category !== "storage") return false;
          break;

        case "camera":
          if (category !== "camera") return false;
          break;

        case "audio":
          if (category !== "audio") return false;
          break;

        case "input":
          if (category !== "input") return false;
          break;

        case "wireless":
          if (category !== "wireless") return false;
          break;

        case "network":
          if (category !== "network") return false;
          break;

        case "display":
          if (category !== "display") return false;
          break;

        case "gpu":
          if (category !== "gpu") return false;
          break;

        case "bluetooth":
          if (!type.includes("bluetooth") && !category.includes("bluetooth")) {
            return false;
          }
          break;

        case "hub":
          if (category !== "hub") return false;
          break;

        case "usb":
          if (
            !source.includes("usb") &&
            !String(device.details?.bus || "")
              .toLowerCase()
              .includes("usb")
          ) {
            return false;
          }
          break;

        case "printer":
          if (category !== "printer") return false;
          break;

        case "serial":
          if (category !== "serial") return false;
          break;

        case "thunderbolt":
          if (category !== "thunderbolt") return false;
          break;

        default:
          break;
      }

      if (!query) return true;

      const driverList = Array.isArray(device.driver)
        ? device.driver
        : [device.driver];

      const searchable = [
        device.name,
        device.manufacturer,
        device.vendor,
        device.vendorId,
        device.productId,
        device.type,
        device.category,
        device.connection,
        device.port,
        device.serial,
        device.source,
        device.status,
        device.confidence,
        device.classificationReason,
        ...driverList,
        ...Object.values(device.details || {}),
        ...Object.values(device.udev || {}),
      ]
        .filter((value) => value !== null && value !== undefined)
        .join(" ")
        .toLowerCase();

      return searchable.includes(query);
    });
  }, [allDevices, activeFilter, search]);

  // ----------------------------------------------
  // Loading and error states
  // ----------------------------------------------

  if (loading && !data) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-xs text-mute">
        <RefreshCw size={13} className="animate-spin" />
        Scanning connected devices...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3">
        <AlertTriangle size={22} className="text-danger" />

        <h2 className="font-display text-sm font-semibold text-fg">
          Device information unavailable
        </h2>

        <p className="max-w-md text-center font-body text-[11px] text-mute">
          {error}
        </p>

        <button
          onClick={() => fetchDevices(true)}
          className="flex items-center gap-1.5 rounded-md bg-lime px-3 py-1.5 font-body text-[11px] font-semibold text-black transition hover:opacity-90"
        >
          <RefreshCw size={12} />
          Try again
        </button>
      </div>
    );
  }

  // ----------------------------------------------
  // Render
  // ----------------------------------------------

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5">
      {/* HEADER */}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="font-display text-base font-semibold text-fg">
              Connected Devices
            </h1>

            <span className="rounded bg-elevated px-1.5 py-0.5 font-mono text-[9px] text-mute">
              HARDWARE
            </span>
          </div>

          <p className="mt-0.5 font-body text-[10px] text-mute">
            Connected peripherals, hardware interfaces and system components
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1.5 font-body text-[9px] text-lime">
            <span className="h-1.5 w-1.5 rounded-full bg-lime" />
            {data?.liveWatching ? "LIVE WATCHING" : "AUTO REFRESH"}
          </span>

          {data?.platform && (
            <span className="rounded-md border border-line bg-bg px-2 py-1 font-mono text-[9px] uppercase text-mute">
              {data.platform}
            </span>
          )}

          <button
            onClick={() => fetchDevices(true)}
            disabled={refreshing}
            className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-panel text-mute transition-colors hover:border-line-hover hover:text-lime disabled:opacity-50"
            title="Refresh devices"
          >
            <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* ERROR */}

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-xs text-danger">
          <AlertTriangle size={14} />
          {error} Showing the last successfully retrieved data.
        </div>
      )}

      {/* METRIC CARDS */}

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <MetricCard
          title="Detected"
          icon={Layers}
          value={getSummaryCount("total", allDevices.length)}
          color="lime"
          footer="Detected hardware devices"
        />

        <MetricCard
          title="External"
          icon={Plug}
          value={countConnection("external")}
          color="lime"
          footer="External connections"
        />

        <MetricCard
          title="Internal"
          icon={Laptop}
          value={countConnection("internal")}
          color="cyan"
          footer="Integrated hardware"
        />

        <MetricCard
          title="Unclassified"
          icon={Info}
          value={countConnection("unknown")}
          color="orange"
          footer="Needs identification"
        />

        <MetricCard
          title="System Hubs"
          icon={CircuitBoard}
          value={getSummaryCount(
            "hubs",
            allDevices.filter((device) => device.category === "Hub").length,
          )}
          color="violet"
          footer="USB infrastructure"
        />
      </section>

      {/* DEVICE CATEGORIES */}

      <Panel
        icon={Layers}
        title="Device Categories"
        subtitle="Detected hardware grouped by function"
        right={
          <span className="font-mono text-[9px] text-subtle">
            {categories.length} CATEGORIES
          </span>
        }
      >
        <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-3 xl:grid-cols-5">
          {categories.map(({ key, label, value, icon: Icon }) => (
            <div
              key={key}
              className="flex min-w-0 items-center gap-2.5 bg-panel px-4 py-3"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-elevated text-mute">
                <Icon size={14} />
              </div>

              <div className="min-w-0">
                <p className="font-mono text-sm font-semibold text-fg">
                  {value}
                </p>

                <p className="truncate font-body text-[9px] text-mute">
                  {label}
                </p>
              </div>
            </div>
          ))}
        </div>
      </Panel>

      {/* EXPLORER + DETAILS */}

      <div className="grid min-w-0 grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]">
        {/* EXPLORER */}

        <Panel
          icon={Usb}
          title="Device Explorer"
          subtitle={`${filteredDevices.length} of ${allDevices.length} unique devices shown`}
        >
          <div className="border-b border-line p-3">
            <div className="relative">
              <Search
                size={12}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-subtle"
              />

              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, vendor, ID, driver..."
                className="w-full rounded-md border border-line bg-bg py-1.5 pl-8 pr-3 font-mono text-[10px] text-fg outline-none transition-colors placeholder:text-subtle hover:border-line-hover focus:border-lime/40"
              />
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {FILTERS.map((filter) => {
                const active = activeFilter === filter.id;

                return (
                  <button
                    key={filter.id}
                    type="button"
                    onClick={() => setActiveFilter(filter.id)}
                    className={cn(
                      "rounded-md px-2 py-1 font-body text-[9px] font-medium transition-colors",
                      active
                        ? "bg-lime/10 text-lime"
                        : "bg-elevated text-mute hover:text-fg",
                    )}
                  >
                    {filter.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* DEVICE LIST */}

          {filteredDevices.length > 0 ? (
            <div className="max-h-130 divide-y divide-line overflow-y-auto">
              {filteredDevices.map((device) => (
                <DeviceRow
                  key={device._key}
                  device={device}
                  selected={selectedDevice?._key === device._key}
                  onClick={() => setSelectedKey(device._key)}
                />
              ))}
            </div>
          ) : (
            <div className="flex min-h-50 flex-col items-center justify-center gap-2 px-4 text-center">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-elevated text-subtle">
                <Search size={15} />
              </div>

              <p className="font-display text-xs font-semibold text-fg">
                No devices found
              </p>

              <p className="font-body text-[10px] text-mute">
                Try changing the filter or search query.
              </p>

              {(search || activeFilter !== "all") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setActiveFilter("all");
                  }}
                  className="font-body text-[10px] text-lime transition-colors hover:text-fg"
                >
                  Clear filters
                </button>
              )}
            </div>
          )}

          {/* EXPLORER FOOTER */}

          <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2">
            <span className="font-body text-[9px] text-subtle">
              Hardware detection
            </span>

            <span
              className={cn(
                "font-mono text-[9px]",
                data?.available ? "text-lime" : "text-orange",
              )}
            >
              {data?.available ? "Available" : "Limited"}
            </span>
          </div>
        </Panel>

        {/* DETAILS */}

        <div className="xl:sticky xl:top-0">
          <Panel
            icon={Info}
            title="Device Details"
            subtitle="Hardware identification and properties"
            right={
              selectedDevice && (
                <span className="font-mono text-[9px] text-subtle">
                  {selectedDevice.confidence?.toUpperCase() || "UNKNOWN"}
                </span>
              )
            }
          >
            <div className="max-h-[calc(100vh-9rem)] overflow-y-auto">
              <DeviceDetails device={selectedDevice} />
            </div>
          </Panel>
        </div>
      </div>

      {/* INFORMATION */}

      <div className="flex items-start gap-2 rounded-lg border border-line bg-panel px-4 py-3">
        <span className="mt-0.5 shrink-0 text-subtle">
          <Info size={12} />
        </span>

        <p className="font-body text-[10px] leading-relaxed text-mute">
          Corestat combines hardware information from USB, audio, camera, input,
          Bluetooth, display, GPU, storage and network subsystems. Duplicate
          detections are merged where possible. System infrastructure is
          displayed separately from regular hardware. Device classification
          confidence indicates how reliably the operating system identifies its
          connection type.
        </p>
      </div>
    </div>
  );
}

export default Devices;
