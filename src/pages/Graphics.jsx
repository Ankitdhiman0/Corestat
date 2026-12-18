import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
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

const POLL_INTERVAL = 1500;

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

function StatCard({
  label,
  value,
  unit,
  subtitle,
  icon: Icon,
  color = "#c8ff3d",
  percentage,
}) {
  const progress =
    typeof percentage === "number" && Number.isFinite(percentage)
      ? Math.min(Math.max(percentage, 0), 100)
      : null;

  return (
    <div className="min-w-0 rounded-lg border border-[#292929] bg-[#151515] p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs text-gray-400">{label}</span>
        <Icon size={15} className="text-gray-500" />
      </div>

      <div className="mb-3 flex items-end gap-1.5">
        <h3 className="truncate text-xl font-semibold tracking-tight text-white">
          {value}
        </h3>
        {unit && <span className="mb-0.5 text-xs text-gray-400">{unit}</span>}
      </div>

      <div className="h-1.5 overflow-hidden rounded-full bg-[#292929]">
        {progress !== null && (
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{ width: `${progress}%`, backgroundColor: color }}
          />
        )}
      </div>

      <p className="mt-2 truncate text-[10px] text-gray-500">{subtitle}</p>
    </div>
  );
}

function Section({ title, subtitle, icon: Icon, children, className = "" }) {
  return (
    <section
      className={`rounded-lg border border-[#292929] bg-[#151515] ${className}`}
    >
      <div className="flex items-center gap-3 border-b border-[#292929] px-4 py-3">
        {Icon && <Icon size={15} className="text-lime" />}
        <div>
          <h2 className="text-sm font-medium text-white">{title}</h2>
          {subtitle && (
            <p className="mt-0.5 text-[10px] text-gray-500">{subtitle}</p>
          )}
        </div>
      </div>
      {children}
    </section>
  );
}

// Rows without a value are hidden instead of rendering a column of dashes.
// (Many fields, e.g. fan speed or UUID, simply do not exist on integrated GPUs.)
function InfoRow({ label, value }) {
  if (isEmpty(value)) return null;

  return (
    <div className="flex items-center justify-between gap-4 border-b border-[#242424] px-4 py-3 last:border-0">
      <span className="text-xs text-gray-400">{label}</span>
      <span className="max-w-[60%] truncate text-right text-xs font-medium text-gray-200">
        {value}
      </span>
    </div>
  );
}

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

  if (loading && !gpuData) {
    return (
      <div className="flex min-h-100 items-center justify-center text-white">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw size={22} className="animate-spin text-lime" />
          <p className="text-xs text-gray-500">
            Reading graphics information...
          </p>
        </div>
      </div>
    );
  }

  if (!gpu && error) {
    return (
      <div className="flex min-h-75 flex-col items-center justify-center gap-3 p-5">
        <CircuitBoard size={28} className="text-red-400" />
        <p className="text-sm text-gray-300">{error}</p>
        <button
          onClick={fetchGPU}
          className="rounded-md border border-[#333] px-4 py-2 text-xs text-gray-300 hover:bg-[#222]"
        >
          Retry
        </button>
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
    <div className="space-y-5 p-5 text-white">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <CircuitBoard size={19} className="text-lime" />
            <h1 className="text-xl font-semibold tracking-tight">Graphics</h1>
            <span className="rounded border border-[#333] px-2 py-0.5 text-[9px] text-gray-400">
              LIVE
            </span>
          </div>
          <p className="mt-1 text-xs text-gray-500">
            GPU specifications, performance and display information
          </p>
        </div>

        <div className="flex items-center gap-2 text-[10px] text-gray-500">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-lime" />
          Updating every 1.5 seconds
          <button
            onClick={fetchGPU}
            title="Refresh GPU information"
            className="ml-2 rounded-md border border-[#333] p-2 text-gray-400 transition hover:bg-[#252525] hover:text-white"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-900/50 bg-red-950/20 px-4 py-2 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* GPU Identity */}
      <Section
        title="Graphics Processor"
        subtitle="Detected GPU hardware"
        icon={Cpu}
      >
        <div className="flex flex-col justify-between gap-5 p-4 md:flex-row md:items-center">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-lime">
              <Cpu size={27} className="text-lime" />
            </div>

            <div className="min-w-0">
              <h2 className="text-base font-semibold text-white">
                {gpu.name || gpu.model || "Unknown GPU"}
              </h2>
              <p className="mt-1 text-xs text-gray-500">
                {gpu.vendor || "Unknown manufacturer"} ·{" "}
                {gpu.integrated ? "Integrated Graphics" : "Dedicated Graphics"}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-6 md:min-w-55">
            <div>
              <p className="text-[10px] text-gray-500">GPU ID</p>
              <p className="mt-1 text-xs font-medium text-gray-200">
                GPU {gpu.id}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-gray-500">Bus Address</p>
              <p className="mt-1 text-xs font-medium text-gray-200">
                {gpu.busAddress || "—"}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-[#292929] px-4 py-3 text-[10px] text-gray-500">
          <span className="flex items-center gap-2">
            <CircuitBoard size={13} /> {gpu.bus || "Unknown bus"}
          </span>
          <span className="flex items-center gap-2">
            <Laptop size={13} />
            {gpu.integrated ? "Onboard graphics" : "External graphics"}
          </span>
          <span className="flex items-center gap-2">
            <Activity size={13} /> {gpuData.count} GPU detected
          </span>
        </div>
      </Section>

      {/* Monitoring */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-medium text-white">GPU Monitoring</h2>
          <span className="text-[10px] text-gray-500">Live readings</span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="GPU Usage"
            value={isUsageMeasuring ? "…" : format(gpu.usage)}
            unit={isUsageAvailable ? "%" : ""}
            subtitle={isUsageMeasuring ? "Measuring…" : usageLabel}
            icon={Activity}
            percentage={isUsageAvailable ? gpu.usage : undefined}
            color="#c8ff3d"
          />

          <StatCard
            label="Temperature"
            value={format(gpu.temperature)}
            unit={isTemperatureAvailable ? "°C" : ""}
            subtitle={temperatureLabel}
            icon={Thermometer}
            percentage={isTemperatureAvailable ? gpu.temperature : undefined}
            color="#f59e0b"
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
            color="#60a5fa"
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
            color="#a78bfa"
          />
        </div>
      </div>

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
          <InfoRow label="Bus Address" value={gpu.busAddress} />
          <InfoRow
            label="GPU Type"
            value={gpu.integrated ? "Integrated" : "Dedicated"}
          />
          <InfoRow label="Driver Version" value={gpu.driverVersion} />
          <InfoRow label="Driver Date" value={gpu.driverDate} />
          <InfoRow label="Core Clock" value={format(gpu.clockCore, " MHz")} />
          <InfoRow label="Max Clock" value={format(gpu.clockMax, " MHz")} />
          <InfoRow
            label="Memory Clock"
            value={format(gpu.clockMemory, " MHz")}
          />
          <InfoRow label="Fan Speed" value={format(gpu.fanSpeed, "%")} />
          <InfoRow label="Power Limit" value={format(gpu.powerLimit, " W")} />
          <InfoRow label="GPU UUID" value={gpu.uuid} />
        </Section>

        <Section
          title="Video Memory"
          subtitle="GPU memory architecture and allocation"
          icon={MemoryStick}
        >
          <div className="p-4">
            <div className="mb-4 rounded-md border border-[#292929] bg-[#111] p-4">
              <p className="text-[10px] text-gray-500">Memory Architecture</p>
              <p className="mt-2 text-sm font-semibold text-white">
                {gpu.vramDynamic === true
                  ? "Dynamic / Shared Memory"
                  : gpu.vramDynamic === false
                    ? "Dedicated Memory"
                    : "Unknown"}
              </p>
              <p className="mt-1 text-[10px] leading-relaxed text-gray-500">
                {gpu.integrated
                  ? "The integrated GPU can use system memory."
                  : "Memory architecture reported by the GPU driver."}
              </p>
            </div>
          </div>

          <InfoRow
            label="Total Video Memory"
            value={format(gpu.memoryTotal, " MB")}
          />
          <InfoRow
            label="Used Video Memory"
            value={format(gpu.memoryUsed, " MB")}
          />
          <InfoRow
            label="Free Video Memory"
            value={format(gpu.memoryFree, " MB")}
          />
          <InfoRow label="Dedicated VRAM" value={format(gpu.vram, " MB")} />
          <InfoRow
            label="Dynamic VRAM"
            value={
              gpu.vramDynamic == null
                ? "Unknown"
                : gpu.vramDynamic
                  ? "Supported"
                  : "Not supported"
            }
          />

          {showSharedMemoryNote && (
            <div className="m-4 rounded-md border border-[#292929] bg-[#111] p-3">
              <div className="flex items-start gap-3">
                <Zap size={15} className="mt-0.5 shrink-0 text-lime" />
                <div>
                  <p className="text-xs font-medium text-gray-200">
                    Shared System Memory
                  </p>
                  <p className="mt-1 text-[10px] leading-relaxed text-gray-500">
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
      >
        {displays.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 p-4 xl:grid-cols-1">
            {displays.map((item) => (
              <div
                key={item.id}
                className="rounded-md border border-[#292929] bg-[#111] p-4"
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Monitor size={16} className="text-lime" />
                    <span className="text-xs font-medium text-white">
                      {item.model || `Display ${item.id + 1}`}
                    </span>
                  </div>

                  {item.main && (
                    <span className="rounded border border-lime bg-lime/5 px-2 py-1 text-[9px] text-lime">
                      Primary Display
                    </span>
                  )}
                </div>

                <div className="mb-4 flex items-center justify-center rounded-md border border-[#292929] bg-[#151515] p-5">
                  <div className="flex aspect-video w-full max-w-55 items-center justify-center rounded border border-lime/30 bg-lime/25]">
                    <div className="text-center">
                      <Monitor size={26} className="mx-auto mb-2 text-lime" />
                      <p className="font-mono text-base font-semibold text-white">
                        {item.resolution || "—"}
                      </p>
                      <p className="mt-1 text-[10px] text-gray-500">
                        {format(item.refreshRate, " Hz")}
                      </p>
                    </div>
                  </div>
                </div>

                <InfoRow label="Resolution" value={item.resolution} />
                <InfoRow
                  label="Horizontal Resolution"
                  value={format(item.resolutionX, " px")}
                />
                <InfoRow
                  label="Vertical Resolution"
                  value={format(item.resolutionY, " px")}
                />
                <InfoRow
                  label="Refresh Rate"
                  value={format(item.refreshRate, " Hz")}
                />
                <InfoRow
                  label="Pixel Depth"
                  value={format(item.pixelDepth, "-bit")}
                />
                <InfoRow
                  label="Physical Size"
                  value={format(item.sizeInches, " inches")}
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
          <div className="flex min-h-28 flex-col items-center justify-center gap-2 p-5 text-center">
            <Monitor size={22} className="text-gray-600" />
            <p className="text-xs text-gray-400">
              No display information available.
            </p>
          </div>
        )}
      </Section>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#292929] pt-4 text-[10px] text-gray-500">
        <span>
          {lastUpdated
            ? `Last updated: ${lastUpdated.toLocaleTimeString()}`
            : "Waiting for data"}
        </span>
        <span>Refresh interval: 1.5 seconds</span>
      </div>
    </div>
  );
}

export default Graphics;
