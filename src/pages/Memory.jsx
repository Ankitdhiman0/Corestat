import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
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

const POLL_INTERVAL = 1000;
const MAX_HISTORY = 3600;

const RANGES = {
  "1m": 60 * 1000,
  "5m": 5 * 60 * 1000,
  "15m": 15 * 60 * 1000,
  "1h": 60 * 60 * 1000,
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

function StatCard({ label, value, percentage, subtitle, icon: Icon, color }) {
  const progress = Math.min(Math.max(percentage || 0, 0), 100);

  return (
    <div className="min-w-0 rounded-lg border border-[#292929] bg-[#151515] p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs text-gray-400">{label}</span>
        <Icon size={15} className="text-gray-500" />
      </div>

      <div className="mb-3 flex items-end justify-between gap-2">
        <h3 className="truncate text-xl font-semibold tracking-tight text-white">
          {value}
        </h3>

        {percentage !== undefined && (
          <span className="shrink-0 text-xs text-gray-400">
            {formatPercent(percentage)}
          </span>
        )}
      </div>

      <div className="h-1.5 overflow-hidden rounded-full bg-[#292929]">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{
            width: `${progress}%`,
            backgroundColor: color || "#c8ff3d",
          }}
        />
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

function InfoRow({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-[#242424] px-4 py-3 last:border-0">
      <span className="text-xs text-gray-400">{label}</span>
      <span className="truncate text-right text-xs font-medium text-gray-200">
        {value ?? "—"}
      </span>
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
    return (
      <div className="flex min-h-100 items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw size={22} className="animate-spin text-lime" />
          <p className="text-xs text-gray-500">Reading memory information...</p>
        </div>
      </div>
    );
  }

  if (error && !memory) {
    return (
      <div className="flex min-h-75 flex-col items-center justify-center gap-3">
        <Database size={28} className="text-red-400" />
        <p className="text-sm text-gray-300">{error}</p>
        <button
          onClick={fetchMemory}
          className="rounded-md border border-[#333] px-4 py-2 text-xs text-gray-300 hover:bg-[#222]"
        >
          Retry
        </button>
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
    <div className="space-y-5 p-5 text-white">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <MemoryStick size={19} className="text-lime" />
            <h1 className="text-xl font-semibold tracking-tight">Memory</h1>
            <span className="rounded border border-[#333] px-2 py-0.5 text-[9px] text-gray-400">
              LIVE
            </span>
          </div>
          <p className="mt-1 text-xs text-gray-500">
            Physical memory and memory utilization
          </p>
        </div>

        <div className="flex items-center gap-2 text-[10px] text-gray-500">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-lime" />
          Updating every second
          <button
            onClick={fetchMemory}
            title="Refresh memory information"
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

      {/* Overview cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Memory In Use"
          value={formatGB(used)}
          percentage={usedPercent}
          subtitle={`Total: ${formatGB(total)}`}
          icon={Database}
          color="#c8ff3d"
        />

        <StatCard
          label="Available Memory"
          value={formatGB(available)}
          percentage={availablePercent}
          subtitle={`Free: ${formatGB(free)}`}
          icon={Layers}
          color="#60a5fa"
        />

        <StatCard
          label="Page Cache & Buffers"
          value={formatGB(cached + buffers)}
          subtitle={`Cached: ${formatGB(cached)} · Buffers: ${formatGB(buffers)}`}
          icon={HardDrive}
          color="#a78bfa"
        />

        <StatCard
          label="Swap In Use"
          value={formatGB(swapUsed)}
          percentage={swapUsage}
          subtitle={`Total: ${formatGB(swapTotal)}`}
          icon={Activity}
          color="#f59e0b"
        />
      </div>

      {/* Physical memory composition */}
      <Section
        title="Physical Memory Composition"
        subtitle="Current RAM utilization"
        icon={Layers}
      >
        <div className="p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <span className="text-xs text-gray-400">Total physical memory</span>
            <span className="text-xs font-medium text-white">
              {formatGB(total)}
            </span>
          </div>

          <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#292929]">
            <div
              className="h-full bg-lime transition-all duration-500"
              style={{ width: `${Math.min(usedPercent, 100)}%` }}
              title={`Used: ${formatGB(used)}`}
            />
            <div
              className="h-full bg-[#60a5fa] transition-all duration-500"
              style={{ width: `${Math.min(freePercent, 100)}%` }}
              title={`Free: ${formatGB(free)}`}
            />
          </div>

          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
            {[
              { label: "Used", value: used, color: "bg-lime" },
              { label: "Free", value: free, color: "bg-[#60a5fa]" },
              { label: "Available", value: available, color: "bg-[#a78bfa]" },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-sm ${item.color}`} />
                <span className="text-[11px] text-gray-400">
                  {item.label}{" "}
                  <span className="text-gray-200">{formatGB(item.value)}</span>
                </span>
              </div>
            ))}
          </div>

          <p className="mt-3 text-[10px] text-gray-600">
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
          <InfoRow label="Active Memory" value={formatGB(active)} />
          <InfoRow label="Cached Memory" value={formatGB(cached)} />
          <InfoRow label="Buffers" value={formatGB(buffers)} />
          <InfoRow label="Buffer Cache" value={formatGB(buffcache)} />
          <InfoRow label="Slab Memory" value={formatGB(slab)} />
          <InfoRow label="Reclaimable Memory" value={formatGB(reclaimable)} />
          <InfoRow label="Dirty Memory" value={formatGB(dirty)} />
          <InfoRow label="Writeback Memory" value={formatGB(writeback)} />
        </div>
      </Section>

      {/* History chart */}
      <Section
        title="Memory & Swap Utilization History"
        subtitle="Live memory usage over time"
        icon={Activity}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-sm bg-[#60a5fa]" />
              <span className="text-[10px] text-gray-400">Physical RAM</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-sm bg-[#f59e0b]" />
              <span className="text-[10px] text-gray-400">Swap Space</span>
            </div>
          </div>

          <div className="flex rounded-md border border-[#333] p-0.5">
            {Object.keys(RANGES).map((item) => (
              <button
                key={item}
                onClick={() => setRange(item)}
                className={`rounded px-2.5 py-1 text-[10px] transition ${
                  range === item
                    ? "bg-lime text-black"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div className="h-65 w-full px-2 pb-3 pt-4">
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
                  stroke="#292929"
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

                <Tooltip
                  contentStyle={{
                    background: "#1b1b1b",
                    border: "1px solid #333",
                    borderRadius: "6px",
                    fontSize: "11px",
                  }}
                  labelStyle={{ color: "#aaa" }}
                  formatter={(value, name) => [
                    `${Number(value).toFixed(2)}%`,
                    name,
                  ]}
                />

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
            <div className="flex h-full items-center justify-center text-xs text-gray-500">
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
          <InfoRow label="Total Physical RAM" value={formatGB(total)} />
          <InfoRow label="Memory In Use" value={formatGB(used)} />
          <InfoRow label="Memory Usage" value={formatPercent(usage)} />
          <InfoRow label="Available Memory" value={formatGB(available)} />
          <InfoRow label="Free Memory" value={formatGB(free)} />
          <InfoRow
            label="Available Percentage"
            value={formatPercent(availablePercent)}
          />
        </Section>

        <Section
          title="Swap Memory"
          subtitle="Virtual memory and swap utilization"
          icon={HardDrive}
        >
          <InfoRow label="Total Swap" value={formatGB(swapTotal)} />
          <InfoRow label="Used Swap" value={formatGB(swapUsed)} />
          <InfoRow label="Free Swap" value={formatGB(swapFree)} />
          <InfoRow label="Swap Usage" value={formatPercent(swapUsage)} />
        </Section>
      </div>

      {/* Installed memory modules */}
      <Section
        title="Installed Memory Modules"
        subtitle={`${hardware.modules ?? sticks.length} physical memory module(s) detected`}
        icon={Gauge}
      >
        {sticks.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-2">
            {sticks.map((stick, index) => (
              <div
                key={`${stick.bank}-${index}`}
                className="rounded-md border border-[#292929] bg-[#111] p-4"
              >
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MemoryStick size={17} className="text-lime" />
                    <span className="text-xs font-medium text-white">
                      Memory Module {index + 1}
                    </span>
                  </div>
                  <span className="rounded border border-[#333] px-2 py-1 text-[9px] text-gray-500">
                    {formatGB(stick.size)}
                  </span>
                </div>

                <div className="space-y-1">
                  <InfoRow label="Capacity" value={formatGB(stick.size)} />
                  <InfoRow label="Bank / Slot" value={stick.bank} />
                  <InfoRow label="Memory Type" value={stick.type} />
                  <InfoRow
                    label="Clock Speed"
                    value={
                      stick.clockSpeed ? `${stick.clockSpeed} MHz` : "Unknown"
                    }
                  />
                  <InfoRow label="Form Factor" value={stick.formFactor} />
                  <InfoRow label="Manufacturer" value={stick.manufacturer} />
                  <InfoRow label="Part Number" value={stick.partNum} />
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
                  />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex min-h-28 flex-col items-center justify-center gap-2 p-5 text-center">
            <MemoryStick size={22} className="text-gray-600" />
            <p className="text-xs text-gray-400">
              Memory module information is unavailable.
            </p>
          </div>
        )}
      </Section>
    </div>
  );
}

export default Memory;
