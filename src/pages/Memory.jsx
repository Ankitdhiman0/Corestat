import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Database,
  HardDrive,
  MemoryStick,
  RefreshCw,
  Layers,
  Gauge,
  CircuitBoard,
  Cpu,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import MainWireframe from "../components/wireframes/MainWireframe";

// Constants & Helpers

const POLL_INTERVAL = 1000;
const MAX_HISTORY = 3600;

const RANGES = {
  "1m": 60 * 1000,
  "5m": 5 * 60 * 1000,
  "15m": 15 * 60 * 1000,
  "1h": 60 * 60 * 1000,
};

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

const formatGB = (bytes) => {
  if (typeof bytes !== "number" || !Number.isFinite(bytes)) return "—";
  return `${(bytes / 1024 ** 3).toFixed(2)} GiB`;
};

const formatPercent = (value) => {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return `${value.toFixed(1)}%`;
};

const formatTime = (timestamp) =>
  new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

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
  percentage,
  subtitle,
  icon: Icon,
  color = "lime",
}) {
  const progress = Math.min(Math.max(percentage || 0, 0), 100);

  return (
    <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="font-body text-[11px] font-medium text-mute">
          {label}
        </span>

        {Icon && <Icon size={14} className={TEXT[color] || "text-mute"} />}
      </div>

      <div className="flex items-end justify-between gap-2">
        <div className="truncate font-mono text-lg font-semibold tracking-tight text-fg">
          {value}
        </div>

        {percentage !== undefined && (
          <span className="shrink-0 font-mono text-[10px] text-mute">
            {formatPercent(percentage)}
          </span>
        )}
      </div>

      {percentage !== undefined && (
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

function InfoRow({ label, value, mono = false, valueClass = "" }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 border-b border-line/70 px-4 py-2 last:border-0 hover:bg-white/2">
      <span className="shrink-0 font-body text-[10px] text-mute">{label}</span>

      <span
        className={`min-w-0 wrap-break-word text-right text-fg ${
          mono ? "font-mono text-[9px]" : "font-body text-[10px] font-medium"
        } ${valueClass}`}
      >
        {value ?? "—"}
      </span>
    </div>
  );
}

function MemoryTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-md border border-line bg-elevated px-3 py-2 shadow-xl">
      <p className="mb-1.5 font-mono text-[9px] text-subtle">{label}</p>

      <div className="space-y-1">
        {payload.map((entry) => (
          <div
            key={entry.dataKey}
            className="flex items-center justify-between gap-4"
          >
            <span className="flex items-center gap-1.5 font-body text-[10px] text-mute">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: entry.color }}
              />
              {entry.name}
            </span>
            <span className="font-mono text-[10px] font-semibold text-fg">
              {Number(entry.value).toFixed(2)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Memory() {
  const [memory, setMemory] = useState(null);
  const [history, setHistory] = useState([]);
  const [range, setRange] = useState("1m");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchMemory = useCallback(async () => {
    try {
      const getMemoryInfo = window.corestat?.system?.getMemory;

      if (!getMemoryInfo) {
        throw new Error("Memory API is not available in preload.");
      }

      const data = await getMemoryInfo();

      if (!data) {
        throw new Error("No memory data received.");
      }

      setMemory(data);
      setError("");

      const timestamp = Date.now();

      setHistory((previous) =>
        [
          ...previous,
          {
            timestamp,
            usage: data.usage ?? 0,
            swapUsage: data.swap?.usage ?? null,
          },
        ].slice(-MAX_HISTORY),
      );
    } catch (err) {
      setError(err.message || "Unable to retrieve memory information.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMemory();

    const interval = setInterval(fetchMemory, POLL_INTERVAL);
    return () => clearInterval(interval);
  }, [fetchMemory]);

  const chartData = useMemo(() => {
    const cutoff = Date.now() - RANGES[range];

    return history
      .filter((item) => item.timestamp >= cutoff)
      .map((item) => ({
        ...item,
        time: formatTime(item.timestamp),
      }));
  }, [history, range]);

  if (loading && !memory) {
    return <MainWireframe />;
  }

  if (error && !memory) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-lg border border-line bg-panel p-6 text-center">
          <AlertTriangle size={22} className="mx-auto text-orange" />

          <h2 className="mt-3 font-display text-sm font-semibold text-fg">
            Memory information unavailable
          </h2>

          <p className="mt-2 font-body text-[11px] text-mute">{error}</p>

          <button
            onClick={fetchMemory}
            className="mt-5 inline-flex items-center gap-2 rounded-md bg-lime px-4 py-2 font-body text-[11px] font-semibold text-bg transition-opacity hover:opacity-90"
          >
            <RefreshCw size={12} />
            Retry
          </button>
        </div>
      </div>
    );
  }

  // Main memory values
  const total = memory?.total ?? 0;
  const used = memory?.used ?? 0;
  const free = memory?.free ?? 0;
  const available = memory?.available ?? 0;
  const usage = memory?.usage ?? 0;

  // Memory distribution
  const distribution = memory?.distribution ?? {};
  const active = distribution.active ?? 0;
  const cached = distribution.cached ?? 0;
  const buffers = distribution.buffers ?? 0;
  const slab = distribution.slab ?? 0;
  const buffcache = distribution.buffcache ?? 0;
  const reclaimable = distribution.reclaimable ?? 0;
  const dirty = distribution.dirty ?? 0;
  const writeback = distribution.writeback ?? 0;

  const usedPercent = total ? (used / total) * 100 : 0;
  const freePercent = total ? (free / total) * 100 : 0;
  const availablePercent = total ? (available / total) * 100 : 0;

  // Swap values
  const swap = memory?.swap ?? {};
  const swapTotal = swap.total ?? 0;
  const swapUsed = swap.used ?? 0;
  const swapFree = swap.free ?? 0;
  const swapUsage = swap.usage ?? 0;

  // Hardware memory modules
  const hardware = memory?.hardware ?? {};
  const sticks = hardware.sticks ?? [];

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-base font-semibold text-fg">
              Memory
            </h1>

            <Status active={!error} label={error ? "Issue" : "LIVE"} />
          </div>

          <p className="mt-0.5 font-body text-[10px] text-mute">
            Physical memory and memory utilization
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-body text-[10px] text-subtle">
            Updating every second
          </span>

          <button
            onClick={fetchMemory}
            disabled={loading}
            title="Refresh memory information"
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

      {/* Overview cards */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Memory In Use"
          value={formatGB(used)}
          percentage={usedPercent}
          subtitle={`Total: ${formatGB(total)}`}
          icon={Database}
          color="lime"
        />

        <StatCard
          label="Available Memory"
          value={formatGB(available)}
          percentage={availablePercent}
          subtitle={`Free: ${formatGB(free)}`}
          icon={Layers}
          color="cyan"
        />

        <StatCard
          label="Page Cache & Buffers"
          value={formatGB(cached + buffers)}
          subtitle={`Cached: ${formatGB(cached)} · Buffers: ${formatGB(buffers)}`}
          icon={HardDrive}
          color="violet"
        />

        <StatCard
          label="Swap In Use"
          value={formatGB(swapUsed)}
          percentage={swapUsage}
          subtitle={`Total: ${formatGB(swapTotal)}`}
          icon={Activity}
          color="orange"
        />
      </section>

      {/* Physical memory composition */}
      <Section
        title="Physical Memory Composition"
        subtitle="Current RAM utilization"
        icon={Layers}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <span className="font-body text-[10px] text-mute">
            Total physical memory
          </span>
          <span className="font-mono text-[10px] font-medium text-fg">
            {formatGB(total)}
          </span>
        </div>

        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-elevated">
          <div
            className="h-full bg-lime transition-all duration-500"
            style={{ width: `${Math.min(usedPercent, 100)}%` }}
            title={`Used: ${formatGB(used)}`}
          />
          <div
            className="h-full bg-cyan transition-all duration-500"
            style={{ width: `${Math.min(freePercent, 100)}%` }}
            title={`Free: ${formatGB(free)}`}
          />
        </div>

        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
          {[
            { label: "Used", value: used, color: "bg-lime" },
            { label: "Free", value: free, color: "bg-cyan" },
            { label: "Available", value: available, color: "bg-violet" },
          ].map((item) => (
            <div key={item.label} className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-sm ${item.color}`} />
              <span className="font-body text-[10px] text-mute">
                {item.label}{" "}
                <span className="font-mono text-[9px] text-fg">
                  {formatGB(item.value)}
                </span>
              </span>
            </div>
          ))}
        </div>

        <div className="mt-3 rounded-md border border-line bg-elevated p-3">
          <p className="font-body text-[10px] leading-relaxed text-mute">
            Available memory includes memory that can be reclaimed by the
            operating system. It is not an additional segment to add to Used and
            Free.
          </p>
        </div>
      </Section>

      {/* Memory distribution */}
      <Section
        title="Memory Distribution"
        subtitle="Detailed breakdown reported by the operating system"
        icon={Database}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
          <InfoRow label="Active Memory" value={formatGB(active)} mono />
          <InfoRow label="Cached Memory" value={formatGB(cached)} mono />
          <InfoRow label="Buffers" value={formatGB(buffers)} mono />
          <InfoRow label="Buffer Cache" value={formatGB(buffcache)} mono />
          <InfoRow label="Slab Memory" value={formatGB(slab)} mono />
          <InfoRow
            label="Reclaimable Memory"
            value={formatGB(reclaimable)}
            mono
          />
          <InfoRow label="Dirty Memory" value={formatGB(dirty)} mono />
          <InfoRow label="Writeback Memory" value={formatGB(writeback)} mono />
        </div>
      </Section>

      {/* History chart */}
      <Section
        title="Memory & Swap Utilization History"
        subtitle="Live memory usage over time"
        icon={Activity}
        right={
          <div className="flex rounded-md border border-line bg-elevated p-0.5">
            {Object.keys(RANGES).map((item) => (
              <button
                key={item}
                onClick={() => setRange(item)}
                className={`rounded px-2.5 py-1 font-mono text-[9px] transition ${
                  range === item
                    ? "bg-lime font-semibold text-bg"
                    : "text-mute hover:text-fg"
                }`}
              >
                {item}
              </button>
            ))}
          </div>
        }
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span
                className="h-2 w-2 rounded-sm"
                style={{ backgroundColor: "#60a5fa" }}
              />
              <span className="font-body text-[10px] text-mute">
                Physical RAM
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span
                className="h-2 w-2 rounded-sm"
                style={{ backgroundColor: "#f59e0b" }}
              />
              <span className="font-body text-[10px] text-mute">
                Swap Space
              </span>
            </div>
          </div>

          <span className="font-mono text-[9px] text-subtle">
            {chartData.length} samples
          </span>
        </div>

        <div className="h-65 w-full">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 5, right: 12, left: -20, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="ramGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#60a5fa" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#60a5fa" stopOpacity={0} />
                  </linearGradient>

                  <linearGradient id="swapGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                  </linearGradient>
                </defs>

                <CartesianGrid
                  stroke="#ffffff0c"
                  strokeDasharray="3 5"
                  vertical={false}
                />

                <XAxis
                  dataKey="time"
                  tick={{ fill: "#777", fontSize: 9 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={35}
                />

                <YAxis
                  domain={[0, 100]}
                  tickFormatter={(value) => `${value}%`}
                  tick={{ fill: "#777", fontSize: 9 }}
                  axisLine={false}
                  tickLine={false}
                />

                <Tooltip content={<MemoryTooltip />} />

                <Area
                  type="monotone"
                  dataKey="usage"
                  name="Physical RAM"
                  stroke="#60a5fa"
                  strokeWidth={1.8}
                  fill="url(#ramGradient)"
                  isAnimationActive={false}
                />

                {swapTotal > 0 && (
                  <Area
                    type="monotone"
                    dataKey="swapUsage"
                    name="Swap Space"
                    stroke="#f59e0b"
                    strokeWidth={1.5}
                    fill="url(#swapGradient)"
                    connectNulls
                    isAnimationActive={false}
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center font-body text-[10px] text-subtle">
              Collecting memory history...
            </div>
          )}
        </div>
      </Section>

      {/* Detailed information */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Section
          title="Memory Subsystem"
          subtitle="Physical memory statistics"
          icon={MemoryStick}
        >
          <InfoRow label="Total Physical RAM" value={formatGB(total)} mono />
          <InfoRow label="Memory In Use" value={formatGB(used)} mono />
          <InfoRow label="Memory Usage" value={formatPercent(usage)} mono />
          <InfoRow label="Available Memory" value={formatGB(available)} mono />
          <InfoRow label="Free Memory" value={formatGB(free)} mono />
          <InfoRow
            label="Available Percentage"
            value={formatPercent(availablePercent)}
            mono
          />
        </Section>

        <Section
          title="Swap Memory"
          subtitle="Virtual memory and swap utilization"
          icon={HardDrive}
        >
          <InfoRow label="Total Swap" value={formatGB(swapTotal)} mono />
          <InfoRow label="Used Swap" value={formatGB(swapUsed)} mono />
          <InfoRow label="Free Swap" value={formatGB(swapFree)} mono />
          <InfoRow label="Swap Usage" value={formatPercent(swapUsage)} mono />
        </Section>
      </div>

      {/* Installed memory modules */}
      <Section
        title="Installed Memory Modules"
        subtitle={`${hardware.modules ?? sticks.length} physical memory module(s) detected`}
        icon={Gauge}
        right={
          <Tag color="cyan">{hardware.modules ?? sticks.length} modules</Tag>
        }
      >
        {sticks.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {sticks.map((stick, index) => (
              <div
                key={`${stick.bank}-${index}`}
                className="min-w-0 rounded-md border border-line bg-elevated p-3 transition-colors hover:border-line-hover"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-panel text-lime">
                      <MemoryStick size={17} />
                    </div>
                    <span className="truncate font-display text-[11px] font-semibold text-fg">
                      Memory Module {index + 1}
                    </span>
                  </div>

                  <Tag color="lime">{formatGB(stick.size)}</Tag>
                </div>

                <div>
                  <InfoRow label="Capacity" value={formatGB(stick.size)} mono />
                  <InfoRow label="Bank / Slot" value={stick.bank} mono />
                  <InfoRow label="Memory Type" value={stick.type} />
                  <InfoRow
                    label="Clock Speed"
                    value={
                      stick.clockSpeed ? `${stick.clockSpeed} MHz` : "Unknown"
                    }
                    mono
                  />
                  <InfoRow label="Form Factor" value={stick.formFactor} />
                  <InfoRow label="Manufacturer" value={stick.manufacturer} />
                  <InfoRow label="Part Number" value={stick.partNum} mono />
                  <InfoRow label="Channel" value={stick.channel} />
                  <InfoRow
                    label="ECC Support"
                    value={
                      stick.ecc === null || stick.ecc === undefined
                        ? "Unknown"
                        : stick.ecc
                          ? "Supported"
                          : "Not supported"
                    }
                    valueClass={
                      stick.ecc === true
                        ? "text-lime"
                        : stick.ecc === false
                          ? "text-orange"
                          : ""
                    }
                  />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState>
            <MemoryStick size={20} className="mx-auto mb-2 text-subtle" />
            Memory module information is unavailable.
          </EmptyState>
        )}
      </Section>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-3">
        <div className="flex items-center gap-2 font-body text-[10px] text-subtle">
          <Activity size={12} className="text-lime" />
          Memory information provided by Corestat.
        </div>

        <span className="font-mono text-[9px] text-subtle">Interval: 1s</span>
      </div>
    </div>
  );
}

export default Memory;
