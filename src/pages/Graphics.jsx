import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CircuitBoard,
  Cpu,
  Gauge,
  Laptop,
  MemoryStick,
  Monitor,
  RefreshCw,
  Thermometer,
  Zap,
} from "lucide-react";
import MainWireframe from "../components/wireframes/MainWireframe";

// Constants & Helpers

const POLL_INTERVAL = 1000;

const TEXT = {
  lime: "text-lime",
  cyan: "text-cyan",
  violet: "text-violet",
  orange: "text-orange",
};

const BAR = {
  lime: "bg-lime",
  cyan: "bg-cyan",
  violet: "bg-violet",
  orange: "bg-orange",
};

const isEmpty = (value) => value == null || value === "" || value === "—";

const format = (value, unit = "") => {
  if (value == null || value === "" || !Number.isFinite(Number(value))) {
    return "—";
  }

  return `${value}${unit}`;
};

const toPercent = (value, max) =>
  Number.isFinite(value) && Number.isFinite(max) && max > 0
    ? (value / max) * 100
    : undefined;

// Reusable Components (matched to Audio.jsx)

function Status({ active, label }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-body text-[10px]">
      <span
        className={`size-1.5 rounded-full ${active ? "bg-lime" : "bg-orange"}`}
      />

      <span className={active ? "text-lime" : "text-orange"}>{label}</span>
    </span>
  );
}

function Tag({ children, color = "lime" }) {
  const styles = {
    lime: "border-lime/20 bg-lime/5 text-lime",
    cyan: "border-cyan/20 bg-cyan/5 text-cyan",
    violet: "border-violet/20 bg-violet/5 text-violet",
    orange: "border-orange/20 bg-orange/5 text-orange",
    neutral: "border-line bg-elevated text-mute",
  };

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-1 font-mono text-[9px] ${
        styles[color] || styles.neutral
      }`}
    >
      {children}
    </span>
  );
}

function EmptyState({ children }) {
  return (
    <div className="rounded-md border border-dashed border-line p-4 text-center font-body text-[10px] text-subtle">
      {children}
    </div>
  );
}

function StatCard({
  label,
  value,
  unit,
  subtitle,
  icon: Icon,
  color = "lime",
  percentage,
}) {
  const progress =
    typeof percentage === "number" && Number.isFinite(percentage)
      ? Math.min(Math.max(percentage, 0), 100)
      : null;

  return (
    <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="font-body text-[11px] font-medium text-mute">
          {label}
        </span>

        {Icon && <Icon size={14} className={TEXT[color] || "text-mute"} />}
      </div>

      <div className="flex items-end gap-1.5">
        <h3 className="truncate font-mono text-lg font-semibold tracking-tight text-fg">
          {value}
        </h3>
        {unit && (
          <span className="mb-0.5 font-mono text-[10px] text-mute">{unit}</span>
        )}
      </div>

      {progress !== null && (
        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-elevated">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              BAR[color] || "bg-lime"
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      <p className="mt-2 truncate font-mono text-[9px] text-subtle">
        {subtitle}
      </p>
    </div>
  );
}

function Section({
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
            <h2 className="truncate font-display text-sm font-semibold text-fg">
              {title}
            </h2>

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

// Rows without a value are hidden instead of rendering a column of dashes.
// (Many fields, e.g. fan speed or UUID, simply do not exist on integrated GPUs.)
function InfoRow({ label, value, mono = false, valueClass = "" }) {
  if (isEmpty(value)) return null;

  return (
    <div className="flex min-w-0 items-center justify-between gap-3 border-b border-line/70 px-4 py-2 last:border-0 hover:bg-white/2">
      <span className="shrink-0 font-body text-[10px] text-mute">{label}</span>

      <span
        className={`min-w-0 max-w-[60%] wrap-break-word text-right text-fg ${
          mono ? "font-mono text-[9px]" : "font-body text-[10px] font-medium"
        } ${valueClass}`}
      >
        {value}
      </span>
    </div>
  );
}

// Main Graphics Component

function Graphics() {
  const [gpuData, setGpuData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  const fetchGPU = useCallback(async () => {
    try {
      const getGPU = window.corestat?.system?.getGPU;

      if (!getGPU) {
        throw new Error("GPU API is not available in preload.");
      }

      const data = await getGPU();

      if (!data) {
        throw new Error("No GPU data received.");
      }

      setGpuData(data);
      setError(data.available ? "" : data.error || "No GPU detected.");
      setLastUpdated(new Date());
    } catch (err) {
      setError(err.message || "Unable to retrieve GPU information.");
    } finally {
      setLoading(false);
    }
  }, []);

  // The next poll is scheduled only AFTER the previous one finished, so slow
  // calls can never overlap and overwrite fresh data with an older response.
  useEffect(() => {
    let cancelled = false;
    let timer = null;

    const tick = async () => {
      await fetchGPU();

      if (!cancelled) {
        timer = setTimeout(tick, POLL_INTERVAL);
      }
    };

    tick();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [fetchGPU]);

  const gpu = gpuData?.controllers?.[0];
  const displays = gpuData?.displays ?? [];

  const temperatureLabel =
    gpu?.temperatureSource === "cpu-package"
      ? "CPU package temperature reference"
      : gpu?.temperatureSource === "hwmon"
        ? "GPU hardware sensor"
        : gpu?.temperatureSource === "driver"
          ? "GPU driver sensor"
          : "Sensor unavailable";

  const usageLabel =
    gpu?.usageSource === "i915-rc6"
      ? "Estimated GPU active time"
      : gpu?.usageSource === "amdgpu-sysfs"
        ? "Hardware-reported utilization"
        : gpu?.usageSource === "windows-gpu-engine"
          ? "Windows 3D engine"
          : gpu?.usageSource === "driver"
            ? "Driver-reported utilization"
            : "Utilization unavailable";

  // Loading State

  if (loading && !gpuData) {
    return <MainWireframe />;
  }

  // Error State

  if (!gpu && error) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-lg border border-line bg-panel p-6 text-center">
          <AlertTriangle size={22} className="mx-auto text-orange" />

          <h2 className="mt-3 font-display text-sm font-semibold text-fg">
            Graphics information unavailable
          </h2>

          <p className="mt-2 font-body text-[11px] text-mute">{error}</p>

          <button
            onClick={fetchGPU}
            className="mt-5 inline-flex items-center gap-2 rounded-md bg-lime px-4 py-2 font-body text-[11px] font-semibold text-bg transition-opacity hover:opacity-90"
          >
            <RefreshCw size={12} />
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!gpu) return null;

  const isUsageAvailable =
    typeof gpu.usage === "number" && Number.isFinite(gpu.usage);

  // The source is known but the first reading is still being measured
  const isUsageMeasuring = !isUsageAvailable && gpu.usageSource != null;

  const isTemperatureAvailable =
    typeof gpu.temperature === "number" && Number.isFinite(gpu.temperature);

  const hasMemoryStats = gpu.memoryTotal != null && gpu.memoryUsed != null;

  const memoryLabel =
    gpu.vramDynamic === true
      ? "Shared"
      : gpu.vram != null
        ? format(gpu.vram, " MB")
        : "—";

  const showSharedMemoryNote = gpu.integrated || gpu.vramDynamic === true;

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-base font-semibold text-fg">
              Graphics
            </h1>

            <Status active={!error} label={error ? "Issue" : "LIVE"} />
          </div>

          <p className="mt-0.5 font-body text-[10px] text-mute">
            GPU specifications, performance and display information
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-body text-[10px] text-subtle">
            Updating every 1.5 seconds
          </span>

          <button
            onClick={fetchGPU}
            disabled={loading}
            title="Refresh GPU information"
            className="flex h-7 items-center gap-2 rounded-md border border-line bg-panel px-3 font-body text-[10px] font-medium text-mute transition-colors hover:border-line-hover hover:text-lime disabled:opacity-50"
          >
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-orange/30 bg-orange/5 px-4 py-3 font-body text-[11px] text-orange">
          <AlertTriangle size={13} />
          {error}
        </div>
      )}

      {/* GPU Identity */}
      <Section
        title="Graphics Processor"
        subtitle="Detected GPU hardware"
        icon={Cpu}
        right={
          <Tag color={gpu.integrated ? "cyan" : "lime"}>
            {gpu.integrated ? "INTEGRATED" : "DEDICATED"}
          </Tag>
        }
      >
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-lime/5 text-lime">
              <Cpu size={19} />
            </div>

            <div className="min-w-0">
              <h2 className="truncate font-display text-sm font-semibold text-fg">
                {gpu.name || gpu.model || "Unknown GPU"}
              </h2>
              <p className="mt-0.5 truncate font-body text-[10px] text-mute">
                {gpu.vendor || "Unknown manufacturer"} ·{" "}
                {gpu.integrated ? "Integrated Graphics" : "Dedicated Graphics"}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-6 md:min-w-55">
            <div>
              <p className="font-body text-[9px] text-subtle">GPU ID</p>
              <p className="mt-1 font-mono text-[10px] font-medium text-fg">
                GPU {gpu.id}
              </p>
            </div>
            <div>
              <p className="font-body text-[9px] text-subtle">Bus Address</p>
              <p className="mt-1 font-mono text-[10px] font-medium text-fg">
                {gpu.busAddress || "—"}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-3 font-body text-[10px] text-subtle">
          <span className="flex items-center gap-2">
            <CircuitBoard size={12} className="text-mute" />{" "}
            {gpu.bus || "Unknown bus"}
          </span>
          <span className="flex items-center gap-2">
            <Laptop size={12} className="text-mute" />
            {gpu.integrated ? "Onboard graphics" : "External graphics"}
          </span>
          <span className="flex items-center gap-2">
            <Activity size={12} className="text-lime" /> {gpuData.count} GPU
            detected
          </span>
        </div>
      </Section>

      {/* Monitoring */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-fg">
              GPU Monitoring
            </h2>
            <p className="mt-0.5 font-body text-[10px] text-mute">
              Live hardware telemetry readings.
            </p>
          </div>

          <span className="font-mono text-[9px] text-subtle">
            Live readings
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="GPU Usage"
            value={isUsageMeasuring ? "…" : format(gpu.usage)}
            unit={isUsageAvailable ? "%" : ""}
            subtitle={isUsageMeasuring ? "Measuring…" : usageLabel}
            icon={Activity}
            percentage={isUsageAvailable ? gpu.usage : undefined}
            color="lime"
          />

          <StatCard
            label="Temperature"
            value={format(gpu.temperature)}
            unit={isTemperatureAvailable ? "°C" : ""}
            subtitle={temperatureLabel}
            icon={Thermometer}
            percentage={isTemperatureAvailable ? gpu.temperature : undefined}
            color="orange"
          />

          <StatCard
            label="Core Clock"
            value={format(gpu.clockCore)}
            unit={gpu.clockCore != null ? "MHz" : ""}
            subtitle={
              gpu.clockMax
                ? `of ${gpu.clockMax} MHz max`
                : "Reported GPU core frequency"
            }
            icon={Gauge}
            percentage={toPercent(gpu.clockCore, gpu.clockMax)}
            color="cyan"
          />

          <StatCard
            label="Video Memory"
            value={hasMemoryStats ? format(gpu.memoryUsed) : memoryLabel}
            unit={hasMemoryStats ? "MB" : ""}
            subtitle={
              hasMemoryStats
                ? `of ${format(gpu.memoryTotal, " MB")} total`
                : gpu.vramDynamic
                  ? "Uses shared system RAM"
                  : "Reported GPU memory"
            }
            icon={MemoryStick}
            percentage={
              hasMemoryStats
                ? toPercent(gpu.memoryUsed, gpu.memoryTotal)
                : undefined
            }
            color="violet"
          />
        </div>
      </section>

      {/* GPU Specifications and Memory */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Section
          title="GPU Specifications"
          subtitle="Hardware and driver details"
          icon={CircuitBoard}
        >
          <InfoRow label="Manufacturer" value={gpu.vendor} />
          <InfoRow label="GPU Model" value={gpu.model} />
          <InfoRow label="Bus Type" value={gpu.bus} />
          <InfoRow label="Bus Address" value={gpu.busAddress} mono />
          <InfoRow
            label="GPU Type"
            value={gpu.integrated ? "Integrated" : "Dedicated"}
          />
          <InfoRow label="Driver Version" value={gpu.driverVersion} mono />
          <InfoRow label="Driver Date" value={gpu.driverDate} mono />
          <InfoRow
            label="Core Clock"
            value={format(gpu.clockCore, " MHz")}
            mono
          />
          <InfoRow
            label="Max Clock"
            value={format(gpu.clockMax, " MHz")}
            mono
          />
          <InfoRow
            label="Memory Clock"
            value={format(gpu.clockMemory, " MHz")}
            mono
          />
          <InfoRow label="Fan Speed" value={format(gpu.fanSpeed, "%")} mono />
          <InfoRow
            label="Power Limit"
            value={format(gpu.powerLimit, " W")}
            mono
          />
          <InfoRow label="GPU UUID" value={gpu.uuid} mono />
        </Section>

        <Section
          title="Video Memory"
          subtitle="GPU memory architecture and allocation"
          icon={MemoryStick}
        >
          <div className="mb-3 rounded-md border border-line bg-elevated p-3">
            <p className="font-body text-[9px] text-subtle">
              Memory Architecture
            </p>
            <p className="mt-1 font-display text-[11px] font-semibold text-fg">
              {gpu.vramDynamic === true
                ? "Dynamic / Shared Memory"
                : gpu.vramDynamic === false
                  ? "Dedicated Memory"
                  : "Unknown"}
            </p>
            <p className="mt-1 font-body text-[10px] leading-relaxed text-mute">
              {gpu.integrated
                ? "The integrated GPU can use system memory."
                : "Memory architecture reported by the GPU driver."}
            </p>
          </div>

          <InfoRow
            label="Total Video Memory"
            value={format(gpu.memoryTotal, " MB")}
            mono
          />
          <InfoRow
            label="Used Video Memory"
            value={format(gpu.memoryUsed, " MB")}
            mono
          />
          <InfoRow
            label="Free Video Memory"
            value={format(gpu.memoryFree, " MB")}
            mono
          />
          <InfoRow
            label="Dedicated VRAM"
            value={format(gpu.vram, " MB")}
            mono
          />
          <InfoRow
            label="Dynamic VRAM"
            value={
              gpu.vramDynamic == null
                ? "Unknown"
                : gpu.vramDynamic
                  ? "Supported"
                  : "Not supported"
            }
            valueClass={
              gpu.vramDynamic === true
                ? "text-lime"
                : gpu.vramDynamic === false
                  ? "text-orange"
                  : ""
            }
          />

          {showSharedMemoryNote && (
            <div className="mt-3 rounded-md border border-line bg-elevated p-3">
              <div className="flex items-start gap-2.5">
                <Zap size={13} className="mt-0.5 shrink-0 text-lime" />
                <div>
                  <p className="font-display text-[11px] font-semibold text-fg">
                    Shared System Memory
                  </p>
                  <p className="mt-1 font-body text-[10px] leading-relaxed text-mute">
                    Integrated GPUs use part of the system RAM instead of their
                    own video memory, so the driver does not report a dedicated
                    VRAM size or usage.
                  </p>
                </div>
              </div>
            </div>
          )}
        </Section>
      </div>

      {/* Display Information */}
      <Section
        title="Display Information"
        subtitle={`${displays.length} connected display(s) detected`}
        icon={Monitor}
        right={<Tag color="cyan">{displays.length} displays</Tag>}
      >
        {displays.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-1">
            {displays.map((item) => (
              <div
                key={item.id}
                className="min-w-0 rounded-md border border-line bg-elevated p-3 transition-colors hover:border-line-hover"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-panel text-lime">
                      <Monitor size={17} />
                    </div>
                    <span className="truncate font-display text-[11px] font-semibold text-fg">
                      {item.model || `Display ${item.id + 1}`}
                    </span>
                  </div>

                  {item.main && <Tag color="lime">PRIMARY DISPLAY</Tag>}
                </div>

                <div className="mb-3 flex items-center justify-center rounded-md border border-line bg-panel p-5">
                  <div className="flex aspect-video w-full max-w-55 items-center justify-center rounded-md border border-lime/20 bg-lime/5">
                    <div className="text-center">
                      <Monitor size={24} className="mx-auto mb-2 text-lime" />
                      <p className="font-mono text-base font-semibold text-fg">
                        {item.resolution || "—"}
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-subtle">
                        {format(item.refreshRate, " Hz")}
                      </p>
                    </div>
                  </div>
                </div>

                <InfoRow label="Resolution" value={item.resolution} mono />
                <InfoRow
                  label="Horizontal Resolution"
                  value={format(item.resolutionX, " px")}
                  mono
                />
                <InfoRow
                  label="Vertical Resolution"
                  value={format(item.resolutionY, " px")}
                  mono
                />
                <InfoRow
                  label="Refresh Rate"
                  value={format(item.refreshRate, " Hz")}
                  mono
                />
                <InfoRow
                  label="Pixel Depth"
                  value={format(item.pixelDepth, "-bit")}
                  mono
                />
                <InfoRow
                  label="Physical Size"
                  value={format(item.sizeInches, " inches")}
                  mono
                />
                <InfoRow label="Connection" value={item.connection} />
                <InfoRow
                  label="Built-in Display"
                  value={
                    item.builtin == null ? null : item.builtin ? "Yes" : "No"
                  }
                />
              </div>
            ))}
          </div>
        ) : (
          <EmptyState>
            <Monitor size={20} className="mx-auto mb-2 text-subtle" />
            No display information available.
          </EmptyState>
        )}
      </Section>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-3">
        <div className="flex items-center gap-2 font-body text-[10px] text-subtle">
          <Activity size={12} className="text-lime" />
          {lastUpdated
            ? `Last updated: ${lastUpdated.toLocaleTimeString()}`
            : "Waiting for data"}
        </div>

        <span className="font-mono text-[9px] text-subtle">
          Refresh interval: 1.5 seconds
        </span>
      </div>
    </div>
  );
}

export default Graphics;
