import { useEffect, useMemo, useState } from "react";

import {
  Cpu,
  MemoryStick,
  Monitor,
  HardDrive,
  Network,
  Activity,
  ChevronRight,
  RefreshCw,
  CircleDot,
} from "lucide-react";

import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

// --------------------------------------------------
// Config
// --------------------------------------------------

// The UI (cards, tables AND graph) refreshes at most once per interval,
// no matter how often the backend emits updates.
const UI_UPDATE_INTERVAL_MS = 1000;
const MAX_HISTORY_POINTS = 3600;

// --------------------------------------------------
// Helpers
// --------------------------------------------------

const formatBytes = (bytes) => {
  if (bytes == null || !Number.isFinite(Number(bytes))) return "--";

  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = Number(bytes);
  let index = 0;

  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index++;
  }

  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
};

const formatSpeed = (bytes) => {
  if (bytes == null) return "--";

  return `${formatBytes(bytes)}/s`;
};

const formatUptime = (seconds = 0) => {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  return `Up ${days}d ${hours}h ${minutes}m`;
};

const formatPercent = (value) => {
  if (value == null || !Number.isFinite(Number(value))) return "--";

  return `${Number(value).toFixed(1)}%`;
};

const formatClock = (timestamp) => {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
};

// Supports both the previous nested history format
// and the new lightweight history format.
const normalizeHistory = (item) => ({
  timestamp: item.timestamp ?? Date.now(),
  cpu: item.cpu?.usage ?? item.cpu ?? null,
  memory: item.memory?.usage ?? item.memory ?? null,
  gpu: item.gpu?.controllers?.[0]?.usage ?? item.gpu ?? null,
});

// Merges history lists and keeps exactly ONE point per second.
// This also downsamples a backend history that was recorded faster than 1s,
// so the graph never shows more than 1 point/second.
// `newer` wins over `base` when both have a point in the same second.
const mergeHistory = (base, newer) => {
  const bySecond = new Map();

  for (const item of base) {
    bySecond.set(Math.floor(item.timestamp / 1000), item);
  }

  for (const item of newer) {
    bySecond.set(Math.floor(item.timestamp / 1000), item);
  }

  return Array.from(bySecond.values())
    .sort((a, b) => a.timestamp - b.timestamp)
    .slice(-MAX_HISTORY_POINTS);
};

// --------------------------------------------------
// Reusable Metric Card
// --------------------------------------------------

function MetricCard({
  title,
  icon: Icon,
  value,
  subtitle,
  progress,
  color = "lime",
  footer,
}) {
  const colors = {
    lime: "bg-lime",
    cyan: "bg-cyan",
    violet: "bg-violet",
    orange: "bg-orange",
  };

  const textColors = {
    lime: "text-lime",
    cyan: "text-cyan",
    violet: "text-violet",
    orange: "text-orange",
  };

  return (
    <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={`text-mute ${textColors[color]}`}>
            <Icon size={14} />
          </span>

          <span className="font-body text-[11px] font-medium text-mute">
            {title}
          </span>
        </div>

        <CircleDot size={11} className="text-subtle" />
      </div>

      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span
          className={`font-mono text-xl font-semibold tracking-tight ${textColors[color]}`}
        >
          {value}
        </span>

        <span className="font-mono text-[9px] text-mute">{subtitle}</span>
      </div>

      <div className="mt-3 h-1 overflow-hidden rounded-full bg-elevated">
        <div
          className={`h-full rounded-full transition-all duration-500 ${colors[color]}`}
          style={{
            width: `${Math.max(0, Math.min(progress ?? 0, 100))}%`,
          }}
        />
      </div>

      <div className="mt-2 font-mono text-[9px] text-subtle">{footer}</div>
    </div>
  );
}

// --------------------------------------------------
// Chart Tooltip
// --------------------------------------------------

function PerformanceTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-lg border border-line bg-[#17191c] p-3 shadow-xl">
      {/* label is a raw timestamp, so format it as a clock time */}
      <p className="mb-2 font-mono text-[10px] text-mute">
        {formatClock(label)}
      </p>

      {payload.map((item) => (
        <div
          key={item.dataKey}
          className="flex items-center justify-between gap-5 py-0.5"
        >
          <span className="font-body text-[10px] text-mute">{item.name}</span>

          <span className="font-mono text-[11px]" style={{ color: item.color }}>
            {formatPercent(item.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

// --------------------------------------------------
// Overview
// --------------------------------------------------

function Overview() {
  const [snapshot, setSnapshot] = useState(null);
  const [history, setHistory] = useState([]);
  const [range, setRange] = useState("1m");
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState(false);

  // ----------------------------------------------
  // Monitoring subscription (throttled to 1 update / second)
  // ----------------------------------------------

  useEffect(() => {
    const monitoring = window.corestat?.monitoring;

    if (!monitoring) {
      setLoading(false);
      setConnectionError(true);
      return;
    }

    let mounted = true;

    // `latest`        -> newest snapshot received from the backend (any rate)
    // `lastCommitted` -> last snapshot that was pushed into React state
    let latest = null;
    let lastCommitted = null;

    // Pushes the newest snapshot into state. This is the ONLY place that
    // updates the cards, the tables and the graph history, so they all
    // stay perfectly in sync and change once per second.
    const commit = () => {
      if (!mounted || !latest || latest === lastCommitted) return;

      const next = latest;
      lastCommitted = next;

      setSnapshot(next);
      setLoading(false);
      setConnectionError(false);

      setHistory((prev) => mergeHistory(prev, [normalizeHistory(next)]));
    };

    // Backend updates only store the latest data. No re-render here,
    // so a fast or duplicated emitter can no longer flood the UI.
    const unsubscribe = monitoring.onUpdate((data) => {
      if (!mounted || !data) return;

      latest = data;

      // Show the very first reading immediately instead of waiting 1s.
      if (!lastCommitted) commit();
    });

    // The one and only UI refresh clock.
    const timer = setInterval(commit, UI_UPDATE_INTERVAL_MS);

    const initialize = async () => {
      try {
        const result = await monitoring.start(UI_UPDATE_INTERVAL_MS);

        if (!mounted) return;

        const [current, previousHistory] = await Promise.all([
          monitoring.getSnapshot(),
          monitoring.getHistory(MAX_HISTORY_POINTS),
        ]);

        if (!mounted) return;

        // Seed the UI if no live update has arrived yet.
        const initial = result?.snapshot ?? current;

        if (!lastCommitted && initial) {
          latest = initial;
          commit();
        }

        // Backfill older history (downsampled to 1 point/second).
        // Live points win over backfilled ones in the same second.
        if (Array.isArray(previousHistory) && previousHistory.length) {
          setHistory((prev) =>
            mergeHistory(previousHistory.map(normalizeHistory), prev),
          );
        }

        setLoading(false);
        setConnectionError(false);
      } catch (error) {
        console.error("Overview monitoring error:", error);

        if (mounted) {
          setLoading(false);
          setConnectionError(true);
        }
      }
    };

    initialize();

    return () => {
      mounted = false;

      clearInterval(timer);

      if (typeof unsubscribe === "function") {
        unsubscribe();
      }

      monitoring.stop();
    };
  }, []);

  // ----------------------------------------------
  // Normalize snapshot data
  // ----------------------------------------------

  const device = snapshot?.device || {};
  const cpu = snapshot?.cpu || {};
  const memory = snapshot?.memory || {};
  const gpu = snapshot?.gpu?.controllers?.[0] || {};
  const storage = snapshot?.storage || {};
  const network = snapshot?.network || {};
  const processes = snapshot?.processes || [];
  const hardware = snapshot?.hardware || {};

  // ----------------------------------------------
  // Performance history
  // ----------------------------------------------

  // Recomputed only when history changes (once per second) or the range changes.
  const chartData = useMemo(() => {
    const seconds = {
      "1m": 60,
      "5m": 300,
      "15m": 900,
      "1h": 3600,
    }[range];

    const cutoff = Date.now() - seconds * 1000;

    return history
      .filter(
        (item) =>
          item.timestamp >= cutoff && item.cpu != null && item.memory != null,
      )
      .map((item) => ({
        ...item,
        time: item.timestamp,
      }))
      .sort((a, b) => a.timestamp - b.timestamp);
  }, [history, range]);

  // ----------------------------------------------
  // Hardware summary rows
  // ----------------------------------------------

  const hardwareRows = [
    {
      label: "Processor",
      value:
        hardware.processor?.brand ||
        hardware.processor?.model ||
        cpu.model ||
        "--",
    },
    {
      label: "Memory",
      value: hardware.memory?.modules?.length
        ? hardware.memory.modules
            .map((module) => {
              const size = formatBytes(module.size);
              const type = module.type || "RAM";
              const speed = module.clockSpeed ? `${module.clockSpeed} MHz` : "";

              return `${size} ${type} ${speed}`.trim();
            })
            .join(" / ")
        : `${formatBytes(memory.total)} Installed`,
    },
    {
      label: "Graphics",
      value:
        hardware.graphics
          ?.map((item) => item.name)
          .filter(Boolean)
          .join(", ") ||
        gpu.name ||
        "--",
    },
    {
      label: "Motherboard",
      value:
        [hardware.motherboard?.manufacturer, hardware.motherboard?.model]
          .filter(Boolean)
          .join(" ") || "--",
    },
    {
      label: "BIOS",
      value:
        [hardware.bios?.vendor, hardware.bios?.version]
          .filter(Boolean)
          .join(" ") || "--",
    },
    {
      label: "Primary Display",
      value: hardware.primaryDisplay
        ? [hardware.primaryDisplay.model, hardware.primaryDisplay.resolution]
            .filter(Boolean)
            .join(" · ") || "Display information unavailable"
        : "Display information unavailable",
    },
  ];

  // ----------------------------------------------
  // GPU and storage calculations
  // ----------------------------------------------

  const gpuUsage = gpu.usage ?? null;

  const storageUsage = storage.usage ?? null;

  // ----------------------------------------------
  // Render
  // ----------------------------------------------

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5">
      {/* Connection status */}

      {connectionError && (
        <div className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-xs text-danger">
          <Activity size={14} />
          Unable to connect to the monitoring service.
        </div>
      )}

      {/* Loading state */}

      {loading && !snapshot && (
        <div className="flex items-center gap-2 text-xs text-mute">
          <RefreshCw size={13} className="animate-spin" />
          Initializing system monitoring...
        </div>
      )}

      {/* DEVICE INFORMATION */}

      <section className="grid grid-cols-2 gap-3 rounded-lg border border-line bg-panel px-4 py-3 md:grid-cols-4 xl:grid-cols-5">
        <div>
          <p className="mb-1 font-body text-[9px] text-subtle">
            Device Hostname
          </p>

          <p className="truncate font-mono text-[11px] font-semibold text-fg">
            {device.hostname || "--"}
          </p>
        </div>

        <div>
          <p className="mb-1 font-body text-[9px] text-subtle">
            Operating System
          </p>

          <p className="truncate font-mono text-[11px] text-fg">
            {device.operatingSystem || "--"}
            {device.release ? ` · ${device.release}` : ""}
          </p>
        </div>

        <div>
          <p className="mb-1 font-body text-[9px] text-subtle">Platform</p>

          <p className="truncate font-mono text-[11px] text-fg">
            {device.platform || "--"} · {device.architecture || "--"}
          </p>
        </div>

        <div>
          <p className="mb-1 font-body text-[9px] text-subtle">Uptime</p>

          <p className="font-mono text-[11px] text-fg">
            {device.uptime != null ? formatUptime(device.uptime) : "--"}
          </p>
        </div>

        <div className="col-span-2 md:col-span-1">
          <p className="mb-1 font-body text-[9px] text-subtle">Processes</p>

          <p className="font-mono text-[11px] text-fg">
            {processes.length ? `${processes.length} shown` : "--"}
          </p>
        </div>
      </section>

      {/* METRIC CARDS */}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard
          title="Processor (CPU)"
          icon={Cpu}
          value={formatPercent(cpu.usage)}
          subtitle={
            cpu.frequency?.current != null
              ? `${cpu.frequency.current.toFixed(2)} GHz`
              : ""
          }
          progress={cpu.usage}
          color="lime"
          footer={`${cpu.cores ?? "--"} Logical Cores`}
        />

        <MetricCard
          title="Memory (RAM)"
          icon={MemoryStick}
          value={formatPercent(memory.usage)}
          subtitle={formatBytes(memory.used)}
          progress={memory.usage}
          color="cyan"
          footer={`of ${formatBytes(memory.total)} total`}
        />

        <MetricCard
          title="Graphics (GPU)"
          icon={Monitor}
          value={formatPercent(gpuUsage)}
          subtitle={gpu.temperature != null ? `${gpu.temperature}°C` : ""}
          progress={gpuUsage}
          color="violet"
          footer={gpu.name || "GPU telemetry"}
        />

        <MetricCard
          title="Storage"
          icon={HardDrive}
          value={formatPercent(storageUsage)}
          subtitle={formatBytes(storage.used)}
          progress={storageUsage}
          color="orange"
          footer={`${formatBytes(storage.available)} available`}
        />

        <MetricCard
          title="Network Activity"
          icon={Network}
          value={formatSpeed(network.download)}
          subtitle="DOWNLOAD"
          progress={null}
          color="lime"
          footer={`${network.interface || "--"} · ${formatSpeed(network.upload)} UP`}
        />
      </section>

      {/* PERFORMANCE HISTORY */}

      <section className="rounded-lg border border-line bg-panel">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-fg">
              System Performance History
            </h2>

            <p className="mt-0.5 font-body text-[10px] text-mute">
              Live CPU, memory, and graphics utilization
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-3 sm:flex">
              <span className="flex items-center gap-1.5 font-body text-[9px] text-mute">
                <span className="h-1.5 w-1.5 rounded-full bg-lime" />
                CPU Load
              </span>

              <span className="flex items-center gap-1.5 font-body text-[9px] text-mute">
                <span className="h-1.5 w-1.5 rounded-full bg-cyan" />
                Memory
              </span>

              <span className="flex items-center gap-1.5 font-body text-[9px] text-mute">
                <span className="h-1.5 w-1.5 rounded-full bg-violet" />
                GPU Load
              </span>
            </div>

            <div className="flex rounded-md border border-line bg-bg p-0.5">
              {["1m", "5m", "15m", "1h"].map((item) => (
                <button
                  key={item}
                  onClick={() => setRange(item)}
                  className={`rounded px-2 py-1 font-mono text-[9px] transition-colors ${
                    range === item
                      ? "bg-lime/10 text-lime"
                      : "text-mute hover:text-fg"
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="relative h-65 w-full p-3">
          {chartData.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2">
              <RefreshCw size={16} className="animate-spin text-lime" />

              <p className="font-body text-xs text-mute">
                {loading
                  ? "Initializing performance monitoring..."
                  : "Collecting performance data..."}
              </p>

              <p className="font-mono text-[9px] text-subtle">
                Waiting for system snapshots
              </p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{
                  top: 10,
                  right: 12,
                  left: -20,
                  bottom: 0,
                }}
              >
                <defs>
                  <linearGradient id="cpuGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#C8FF3D" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#C8FF3D" stopOpacity={0} />
                  </linearGradient>

                  <linearGradient
                    id="memoryGradient"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="0%" stopColor="#48D9E8" stopOpacity={0.15} />
                    <stop offset="95%" stopColor="#48D9E8" stopOpacity={0} />
                  </linearGradient>

                  <linearGradient id="gpuGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#A78BFA" stopOpacity={0.15} />
                    <stop offset="95%" stopColor="#A78BFA" stopOpacity={0} />
                  </linearGradient>
                </defs>

                <CartesianGrid
                  stroke="#272B30"
                  strokeDasharray="3 5"
                  vertical={false}
                />

                <XAxis
                  dataKey="time"
                  type="number"
                  scale="time"
                  domain={["dataMin", "dataMax"]}
                  tickFormatter={(value) => formatClock(value)}
                  stroke="#555C66"
                  tick={{
                    fill: "#858B95",
                    fontSize: 9,
                    fontFamily: "JetBrains Mono",
                  }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={35}
                />

                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 75, 100]}
                  tickFormatter={(value) => `${value}%`}
                  stroke="#555C66"
                  tick={{
                    fill: "#858B95",
                    fontSize: 9,
                    fontFamily: "JetBrains Mono",
                  }}
                  tickLine={false}
                  axisLine={false}
                />

                <Tooltip content={<PerformanceTooltip />} />

                <Area
                  type="monotone"
                  dataKey="cpu"
                  name="CPU Load"
                  stroke="#C8FF3D"
                  strokeWidth={1.5}
                  fill="url(#cpuGradient)"
                  connectNulls={false}
                  isAnimationActive={false}
                />

                <Area
                  type="monotone"
                  dataKey="memory"
                  name="Memory"
                  stroke="#48D9E8"
                  strokeWidth={1.5}
                  fill="url(#memoryGradient)"
                  connectNulls={false}
                  isAnimationActive={false}
                />

                <Area
                  type="monotone"
                  dataKey="gpu"
                  name="GPU Load"
                  stroke="#A78BFA"
                  strokeWidth={1.5}
                  fill="url(#gpuGradient)"
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* HARDWARE SUMMARY + PROCESSES */}

      <section className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {/* HARDWARE SUMMARY */}

        <div className="min-w-0 overflow-hidden rounded-lg border border-line bg-panel">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-display text-sm font-semibold text-fg">
              Hardware Summary
            </h2>

            <button className="flex items-center gap-1 font-body text-[10px] text-lime transition-colors hover:text-fg">
              Full Inventory
              <ChevronRight size={12} />
            </button>
          </div>

          <div>
            {hardwareRows.map((item) => (
              <div
                key={item.label}
                className="flex min-w-0 items-center justify-between gap-3 border-b border-line/70 px-4 py-2 last:border-0 hover:bg-white/2"
              >
                <span className="shrink-0 font-body text-[10px] text-mute">
                  {item.label}
                </span>

                <span className="truncate text-right font-mono text-[9px] text-fg">
                  {item.value}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* TOP PROCESSES */}

        <div className="min-w-0 overflow-hidden rounded-lg border border-line bg-panel">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-display text-sm font-semibold text-fg">
              Top Resource-Consuming Processes
            </h2>

            <button className="flex items-center gap-1 font-body text-[10px] text-lime transition-colors hover:text-fg">
              Manage Processes
              <ChevronRight size={12} />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-115 text-left">
              <thead>
                <tr className="border-b border-line bg-white/1.5">
                  {["PID", "Process", "User", "CPU %", "Memory"].map(
                    (heading) => (
                      <th
                        key={heading}
                        className="px-3 py-2 font-body text-[9px] font-medium text-subtle"
                      >
                        {heading}
                      </th>
                    ),
                  )}
                </tr>
              </thead>

              <tbody>
                {processes.map((process) => (
                  <tr
                    key={process.pid}
                    className="border-b border-line/60 transition-colors last:border-0 hover:bg-white/1.25"
                  >
                    <td className="px-3 py-2 font-mono text-[9px] text-mute">
                      {process.pid}
                    </td>

                    <td className="max-w-30 truncate px-3 py-2 font-body text-[10px] font-medium text-fg">
                      {process.name}
                    </td>

                    <td className="max-w-22.5 truncate px-3 py-2 font-mono text-[9px] text-mute">
                      {process.user}
                    </td>

                    <td className="px-3 py-2 font-mono text-[9px] text-lime">
                      {formatPercent(process.cpu)}
                    </td>

                    <td className="px-3 py-2 font-mono text-[9px] text-fg">
                      {process.memory != null
                        ? process.memory >= 1024 * 1024
                          ? `${(process.memory / (1024 * 1024)).toFixed(2)} GB`
                          : `${(process.memory / 1024).toFixed(1)} MB`
                        : "--"}
                    </td>
                  </tr>
                ))}

                {processes.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 text-center font-body text-xs text-mute"
                    >
                      Waiting for process information...
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}

export default Overview;
