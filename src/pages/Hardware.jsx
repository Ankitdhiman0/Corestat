import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CircuitBoard,
  Cpu,
  HardDrive,
  Laptop,
  MemoryStick,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Zap,
  CircleDot,
} from "lucide-react";

// --------------------------------------------------
// Helpers
// --------------------------------------------------

const isNum = (value) =>
  value !== null && value !== undefined && Number.isFinite(Number(value));

const show = (value, fallback = "--") =>
  value !== null && value !== undefined && value !== "" ? value : fallback;

const formatBytes = (bytes) => {
  if (!isNum(bytes) || bytes < 0) return "--";
  if (bytes === 0) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );

  return `${(bytes / 1024 ** index).toFixed(
    index === 0 ? 0 : 2,
  )} ${units[index]}`;
};

const formatGB = (bytes) => {
  if (!isNum(bytes)) return "--";
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
};

const formatVram = (gpu) => {
  if (!gpu) return "--";

  if (isNum(gpu.vram)) {
    return `${gpu.vram.toLocaleString()} MB`;
  }

  return gpu.vramDynamic ? "Shared / Dynamic" : "Not reported";
};

const formatClock = (value) =>
  isNum(value) ? `${Number(value).toFixed(2)} GHz` : "--";

const formatNumber = (value) =>
  isNum(value) ? Number(value).toLocaleString() : "--";

const formatSupport = (value) => {
  if (value === true) return "Supported";
  if (value === false) return "Not supported";
  return "--";
};

const formatTimestamp = (value) => {
  if (!isNum(value)) return "--";

  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
};

const formatDate = (value) => {
  if (!value) return "--";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
};

const TEXT = {
  lime: "text-lime",
  cyan: "text-cyan",
  violet: "text-violet",
  orange: "text-orange",
};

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
            <h3 className="truncate text-sm font-semibold text-fg">{title}</h3>

            {subtitle && (
              <p className="mt-0.5 truncate text-[11px] text-subtle">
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

function MetricCard({ label, value, detail, icon: Icon, color = "lime" }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="font-body text-[11px] font-medium text-mute">
          {label}
        </span>

        {Icon && <Icon size={14} className={TEXT[color] || "text-mute"} />}
      </div>

      <div className="truncate font-mono text-lg font-semibold tracking-tight text-fg">
        {value}
      </div>

      {detail && (
        <p className="mt-2 truncate font-mono text-[9px] text-subtle">
          {detail}
        </p>
      )}
    </div>
  );
}

function DetailRow({ label, value, mono = false, valueClass = "" }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 border-b border-line/70 px-4 py-2 last:border-0 hover:bg-white/2">
      <span className="shrink-0 font-body text-[10px] text-mute">{label}</span>

      <span
        className={`min-w-0 wrap-break-word text-right text-fg ${
          mono ? "font-mono text-[9px]" : "font-body text-[10px] font-medium"
        } ${valueClass}`}
        title={value == null ? "" : String(value)}
      >
        {show(value)}
      </span>
    </div>
  );
}

function InfoItem({ label, value, icon: Icon }) {
  return (
    <div className="flex min-w-0 items-start gap-2.5 rounded-md bg-elevated p-3">
      {Icon && <Icon size={14} className="mt-0.5 shrink-0 text-mute" />}

      <div className="min-w-0">
        <p className="font-body text-[9px] text-subtle">{label}</p>

        <p className="mt-1 wrap-break-word font-body text-[10px] font-medium text-fg">
          {show(value)}
        </p>
      </div>
    </div>
  );
}

function EmptyState({ children = "Information not available" }) {
  return (
    <div className="rounded-md border border-dashed border-line p-4 text-center font-body text-[10px] text-subtle">
      {children}
    </div>
  );
}

// --------------------------------------------------
// Hardware page
// --------------------------------------------------

function Hardware() {
  const [hardware, setHardware] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadHardware = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const getHardware = window?.corestat?.system?.getHardware;

      if (typeof getHardware !== "function") {
        throw new Error("Hardware API is not available in preload.");
      }

      const result = await getHardware();

      if (!result || typeof result !== "object") {
        throw new Error("Hardware service returned an invalid response.");
      }

      setHardware(result);
    } catch (err) {
      console.error("Hardware fetch error:", err);
      setError(err?.message || "Unable to load hardware information.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHardware();
  }, [loadHardware]);

  // ------------------------------------------------
  // Hardware data
  // ------------------------------------------------

  const processor = hardware?.processor || {};
  const memory = hardware?.memory || {};

  const graphics = Array.isArray(hardware?.graphics) ? hardware.graphics : [];

  const displays = Array.isArray(hardware?.displays) ? hardware.displays : [];

  const motherboard = hardware?.motherboard || {};
  const bios = hardware?.bios || {};
  const chassis = hardware?.chassis || {};
  const system = hardware?.system || {};

  const primaryDisplay = hardware?.primaryDisplay || displays[0] || {};
  const modules = Array.isArray(memory.modules) ? memory.modules : [];
  const cache = processor.cache || {};

  // ------------------------------------------------
  // Derived values
  // ------------------------------------------------

  const cacheTotal = useMemo(() => {
    const values = [cache.l1d, cache.l1i, cache.l2, cache.l3];

    return values.reduce(
      (total, value) => total + (isNum(value) ? Number(value) : 0),
      0,
    );
  }, [cache]);

  const hasProcessor = Boolean(
    processor.name ||
    processor.brand ||
    isNum(processor.cores) ||
    isNum(processor.speed),
  );

  const hasMemory = Boolean(isNum(memory.total) || modules.length > 0);

  const hasSystem = Boolean(
    system.manufacturer ||
    system.model ||
    chassis.manufacturer ||
    chassis.type ||
    typeof system.virtual === "boolean",
  );

  // ------------------------------------------------
  // Loading state
  // ------------------------------------------------

  if (loading && !hardware) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center">
        <div className="flex items-center gap-2 text-xs text-mute">
          <RefreshCw size={13} className="animate-spin text-lime" />
          Loading hardware information...
        </div>
      </div>
    );
  }

  // ------------------------------------------------
  // Error state
  // ------------------------------------------------

  if (error && !hardware) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-lg border border-line bg-panel p-6 text-center">
          <AlertTriangle size={22} className="mx-auto text-orange" />

          <h2 className="mt-3 font-display text-sm font-semibold text-fg">
            Hardware information unavailable
          </h2>

          <p className="mt-2 wrap-break-word font-body text-[11px] text-mute">
            {error}
          </p>

          <button
            onClick={loadHardware}
            className="mt-5 inline-flex items-center gap-2 rounded-md bg-lime px-4 py-2 font-body text-[11px] font-semibold text-bg transition-opacity hover:opacity-90"
          >
            <RefreshCw size={12} />
            Try again
          </button>
        </div>
      </div>
    );
  }

  // ------------------------------------------------
  // Main UI
  // ------------------------------------------------

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5">
      {/* Header */}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-base font-semibold text-fg">
              Hardware
            </h1>
          </div>

          <p className="mt-0.5 font-body text-[10px] text-mute">
            Detailed information about your computer hardware.
          </p>
        </div>

        <button
          onClick={loadHardware}
          disabled={loading}
          className="flex h-7 items-center gap-2 rounded-md border border-line bg-panel px-3 font-body text-[10px] font-medium text-mute transition-colors hover:border-line-hover hover:text-lime disabled:opacity-50"
        >
          <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {/* Error banner */}

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-orange/30 bg-orange/5 px-4 py-3 font-body text-[11px] text-orange">
          <AlertTriangle size={13} />
          {error}
        </div>
      )}

      {/* System summary */}

      <section className="rounded-lg border border-line bg-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-elevated text-lime">
              <Laptop size={21} />
            </div>

            <div className="min-w-0">
              <h2 className="truncate font-display text-sm font-semibold text-fg">
                {show(system.model, "Your Computer")}
              </h2>

              <p className="mt-0.5 font-body text-[10px] text-mute">
                {show(system.manufacturer)} · {show(chassis.type, "Computer")}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-lime/20 bg-lime/5 px-2.5 py-1.5 font-body text-[9px] font-medium text-lime">
              <CircleDot size={10} />
              {system.virtual === true
                ? "Virtual machine"
                : system.virtual === false
                  ? "Physical machine"
                  : "Machine type unknown"}
            </span>

            <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-elevated px-2.5 py-1.5 font-body text-[9px] font-medium text-mute">
              <ShieldCheck size={10} />
              Hardware detected
            </span>
          </div>
        </div>
      </section>

      {/* Overview metrics */}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Processor"
          value={show(processor.name || processor.brand)}
          detail={
            isNum(processor.speed)
              ? `${processor.speed} GHz base speed`
              : "CPU information"
          }
          icon={Cpu}
          color="lime"
        />

        <MetricCard
          label="Memory"
          value={formatGB(memory.total)}
          detail={`${modules.length} detected module(s)`}
          icon={MemoryStick}
          color="cyan"
        />

        <MetricCard
          label="Graphics"
          value={`${graphics.length} GPU${graphics.length === 1 ? "" : "s"}`}
          detail={show(graphics[0]?.model || graphics[0]?.name)}
          icon={CircuitBoard}
          color="violet"
        />

        <MetricCard
          label="Display"
          value={show(primaryDisplay.resolution)}
          detail={
            isNum(primaryDisplay.refreshRate)
              ? `${primaryDisplay.refreshRate} Hz refresh rate`
              : "Primary display"
          }
          icon={Monitor}
          color="orange"
        />
      </section>

      {/* Processor */}

      <Panel
        title="Processor"
        subtitle="CPU architecture and specifications"
        icon={Cpu}
        right={
          <span className="rounded-md bg-lime/10 px-2 py-1 font-body text-[10px] font-medium text-lime">
            {show(processor.manufacturer)}
          </span>
        }
      >
        {!hasProcessor ? (
          <EmptyState>Processor information is unavailable.</EmptyState>
        ) : (
          <>
            <div className="mb-4 rounded-md bg-elevated p-4">
              <p className="font-body text-[9px] text-subtle">
                Processor model
              </p>

              <h3 className="mt-1.5 wrap-break-word font-display text-sm font-semibold text-fg">
                {show(processor.name || processor.brand)}
              </h3>

              <p className="mt-1 font-body text-[10px] text-mute">
                {show(processor.vendor || processor.manufacturer)}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <InfoItem
                label="Base speed"
                value={formatClock(processor.speed)}
                icon={Zap}
              />

              <InfoItem
                label="Minimum speed"
                value={formatClock(processor.speedMin)}
              />

              <InfoItem
                label="Maximum speed"
                value={formatClock(processor.speedMax)}
              />

              <InfoItem
                label="Logical processors"
                value={formatNumber(processor.cores)}
                icon={Cpu}
              />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-x-8 md:grid-cols-2">
              <div>
                <DetailRow
                  label="Physical cores"
                  value={formatNumber(processor.physicalCores)}
                />
                <DetailRow
                  label="Logical processors"
                  value={formatNumber(processor.cores)}
                />
                <DetailRow
                  label="Processor packages"
                  value={formatNumber(processor.processors)}
                />
                <DetailRow label="Socket" value={processor.socket} />
              </div>

              <div>
                <DetailRow label="Family" value={processor.family} />
                <DetailRow label="Model" value={processor.model} />
                <DetailRow label="Stepping" value={processor.stepping} />

                <DetailRow
                  label="Virtualization support"
                  value={formatSupport(processor.virtualization)}
                  valueClass={
                    processor.virtualization === true ? "text-lime" : ""
                  }
                />
              </div>
            </div>

            {/* CPU Cache */}

            <div className="mt-4 border-t border-line pt-4">
              <div className="mb-3 flex items-center justify-between">
                <h4 className="font-display text-xs font-semibold text-fg">
                  CPU Cache
                </h4>

                <span className="font-mono text-[9px] text-mute">
                  Total: {formatBytes(cacheTotal)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <InfoItem label="L1 Data" value={formatBytes(cache.l1d)} />
                <InfoItem
                  label="L1 Instruction"
                  value={formatBytes(cache.l1i)}
                />
                <InfoItem label="L2 Cache" value={formatBytes(cache.l2)} />
                <InfoItem label="L3 Cache" value={formatBytes(cache.l3)} />
              </div>
            </div>
          </>
        )}
      </Panel>

      {/* Memory */}

      <Panel
        title="Memory"
        subtitle="Installed physical memory and module information"
        icon={MemoryStick}
        right={
          <span className="rounded-md bg-cyan/10 px-2 py-1 font-body text-[10px] font-medium text-cyan">
            {formatGB(memory.total)}
          </span>
        }
      >
        {!hasMemory ? (
          <EmptyState>Memory information is unavailable.</EmptyState>
        ) : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <InfoItem
              label="Total memory"
              value={formatBytes(memory.total)}
              icon={MemoryStick}
            />
            <InfoItem label="Detected modules" value={modules.length} />
            <InfoItem label="Memory slots" value={show(memory.slots)} />
            <InfoItem
              label="Maximum capacity"
              value={
                isNum(memory.maxCapacity)
                  ? formatBytes(memory.maxCapacity)
                  : "--"
              }
            />
          </div>
        )}
      </Panel>

      {/* Graphics and Displays */}

      <section className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Panel
          title="Graphics"
          subtitle="Detected graphics processors"
          icon={CircuitBoard}
        >
          {graphics.length === 0 ? (
            <EmptyState>No graphics devices detected.</EmptyState>
          ) : (
            <div className="space-y-3">
              {graphics.map((gpu, index) => (
                <div
                  key={`gpu-${index}`}
                  className="rounded-md border border-line bg-elevated p-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-violet/10 text-violet">
                      <CircuitBoard size={15} />
                    </div>

                    <div className="min-w-0">
                      <h4 className="wrap-break-word font-display text-xs font-semibold text-fg">
                        {show(gpu.name || gpu.model)}
                      </h4>

                      <p className="mt-0.5 font-body text-[10px] text-mute">
                        {show(gpu.vendor)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3">
                    <DetailRow label="Model" value={gpu.model} />
                    <DetailRow label="Bus" value={gpu.bus} />
                    <DetailRow label="Video memory" value={formatVram(gpu)} />
                    <DetailRow
                      label="Memory type"
                      value={
                        gpu.vramDynamic
                          ? "Shared / Dynamic"
                          : "Dedicated / Unknown"
                      }
                    />
                    <DetailRow label="Kernel driver" value={gpu.driver} mono />
                    <DetailRow
                      label="Driver version"
                      value={gpu.driverVersion}
                      mono
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel
          title="Displays"
          subtitle="Connected monitors and display configuration"
          icon={Monitor}
          right={
            <span className="font-body text-[10px] text-mute">
              {displays.length} detected
            </span>
          }
        >
          {displays.length === 0 ? (
            <EmptyState>No displays detected.</EmptyState>
          ) : (
            <div className="space-y-3">
              {displays.map((display, index) => (
                <div
                  key={`display-${index}`}
                  className="rounded-md border border-line bg-elevated p-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-orange/10 text-orange">
                      <Monitor size={15} />
                    </div>

                    <div className="min-w-0">
                      <h4 className="font-display text-xs font-semibold text-fg">
                        {show(display.model, `Display ${index + 1}`)}
                      </h4>

                      <p className="mt-0.5 font-body text-[10px] text-mute">
                        {display.main ? "Primary display" : "Secondary display"}
                        {display.builtin ? " · Built-in" : ""}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3">
                    <DetailRow label="Resolution" value={display.resolution} />
                    <DetailRow
                      label="Refresh rate"
                      value={
                        isNum(display.refreshRate)
                          ? `${display.refreshRate} Hz`
                          : "--"
                      }
                    />
                    <DetailRow
                      label="Connection"
                      value={display.connection}
                      mono
                    />
                    <DetailRow label="Manufacturer" value={display.vendor} />
                    <DetailRow
                      label="Physical size"
                      value={
                        isNum(display.sizeX) && isNum(display.sizeY)
                          ? `${display.sizeX} × ${display.sizeY} mm`
                          : "--"
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </section>

      {/* Motherboard and BIOS */}

      <section className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Panel
          title="Motherboard"
          subtitle="Mainboard manufacturer and identification"
          icon={CircuitBoard}
        >
          <DetailRow label="Manufacturer" value={motherboard.manufacturer} />
          <DetailRow label="Model" value={motherboard.model} />
          <DetailRow label="Version" value={motherboard.version} />
        </Panel>

        <Panel
          title="BIOS / Firmware"
          subtitle="System firmware information"
          icon={ShieldCheck}
        >
          <DetailRow label="Vendor" value={bios.vendor} />
          <DetailRow label="Version" value={bios.version} />
          <DetailRow
            label="Release date"
            value={formatDate(bios.releaseDate)}
          />
        </Panel>
      </section>

      {/* Chassis and Device */}

      <section className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Panel
          title="Chassis"
          subtitle="Physical enclosure information"
          icon={Laptop}
        >
          <div className="mb-3 flex items-center gap-3 rounded-md bg-elevated p-3">
            <Laptop size={18} className="shrink-0 text-orange" />

            <div className="min-w-0">
              <p className="font-body text-[10px] font-semibold text-fg">
                {show(chassis.type, "Computer chassis")}
              </p>

              <p className="mt-0.5 font-body text-[10px] text-mute">
                {show(chassis.manufacturer)}
              </p>
            </div>
          </div>

          <DetailRow label="Manufacturer" value={chassis.manufacturer} />
          <DetailRow label="Chassis type" value={chassis.type} />
          <DetailRow label="Version" value={chassis.version} />
        </Panel>

        <Panel
          title="Device"
          subtitle="System identification and platform details"
          icon={HardDrive}
        >
          {!hasSystem ? (
            <EmptyState>Device information is unavailable.</EmptyState>
          ) : (
            <>
              <DetailRow label="Manufacturer" value={system.manufacturer} />
              <DetailRow label="Model" value={system.model} />
              <DetailRow label="Version" value={system.version} />
              <DetailRow
                label="Virtual machine"
                value={
                  system.virtual === true
                    ? "Yes"
                    : system.virtual === false
                      ? "No"
                      : "--"
                }
              />
            </>
          )}
        </Panel>
      </section>

      {/* Footer */}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-3">
        <p className="font-body text-[10px] text-subtle">
          Hardware information provided by the system.
        </p>

        <p className="font-body text-[10px] text-subtle">
          Last updated: {formatTimestamp(hardware?.timestamp)}
        </p>
      </div>
    </div>
  );
}

export default Hardware;
