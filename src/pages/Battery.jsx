import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Battery as BatteryIcon,
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  Zap,
  Activity,
  Clock,
  Heart,
  RefreshCw,
  Cpu,
  Info,
  AlertTriangle,
  Plug,
  TrendingDown,
  CircleDot,
} from "lucide-react";

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
} from "recharts";

// --------------------------------------------------
// Config
// --------------------------------------------------

const POLL_MS = 1000;
const MAX_HISTORY_POINTS = 60;

// --------------------------------------------------
// Helpers
// --------------------------------------------------

const isNum = (v) =>
  v !== null && v !== undefined && Number.isFinite(Number(v));

const formatNumber = (value, decimals = 0) =>
  isNum(value) ? Number(value).toFixed(decimals) : "--";

const formatCapacity = (value) =>
  isNum(value) ? `${(Number(value) / 1000).toFixed(2)} Wh` : "--";

const formatTime = (minutes) => {
  if (!isNum(minutes) || Number(minutes) < 0) return "Calculating...";

  const total = Math.floor(Number(minutes));
  const hours = Math.floor(total / 60);
  const mins = total % 60;

  return hours === 0 ? `${mins} min` : `${hours}h ${mins}m`;
};

const formatClock = (timestamp) =>
  new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

const clamp = (v, min = 0, max = 100) => Math.max(min, Math.min(v, max));

// --------------------------------------------------
// Reusable components
// --------------------------------------------------

const panel = "rounded-lg border border-line bg-panel";

function Panel({ title, subtitle, right, children, className = "" }) {
  return (
    <div className={`min-w-0 overflow-hidden ${panel} ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <h2 className="font-display text-sm font-semibold text-fg">
            {title}
          </h2>
          {subtitle && (
            <p className="mt-0.5 font-body text-[10px] text-mute">{subtitle}</p>
          )}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

function MetricCard({
  title,
  icon: Icon,
  value,
  subtitle,
  progress,
  color = "lime",
  footer,
}) {
  const bar = {
    lime: "bg-lime",
    cyan: "bg-cyan",
    violet: "bg-violet",
    orange: "bg-orange",
    danger: "bg-danger",
  };

  const text = {
    lime: "text-lime",
    cyan: "text-cyan",
    violet: "text-violet",
    orange: "text-orange",
    danger: "text-danger",
  };

  return (
    <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={text[color]}>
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
          className={`font-mono text-xl font-semibold tracking-tight ${text[color]}`}
        >
          {value}
        </span>
        {subtitle && (
          <span className="font-mono text-[9px] text-mute">{subtitle}</span>
        )}
      </div>

      {progress != null && (
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-elevated">
          <div
            className={`h-full rounded-full transition-all duration-500 ${bar[color]}`}
            style={{ width: `${clamp(progress)}%` }}
          />
        </div>
      )}

      {footer && (
        <div className="mt-2 font-mono text-[9px] text-subtle">{footer}</div>
      )}
    </div>
  );
}

function InfoItem({ label, value, mono = false }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="font-body text-[9px] text-subtle">{label}</span>
      <span
        className={`truncate text-[11px] text-fg ${
          mono ? "font-mono" : "font-body font-medium"
        }`}
        title={value == null ? "" : String(value)}
      >
        {value === null || value === undefined || value === ""
          ? "--"
          : String(value)}
      </span>
    </div>
  );
}

function BarRow({ label, value, valueClass = "text-fg", barClass, percent }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <span className="font-body text-[10px] text-mute">{label}</span>
        <span className={`font-mono text-[10px] ${valueClass}`}>{value}</span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-elevated">
        <div
          className={`h-full rounded-full transition-all duration-500 ${barClass}`}
          style={{ width: `${clamp(percent)}%` }}
        />
      </div>
    </div>
  );
}

function ChartTooltip({ active, payload, label, formatLabel, formatValue }) {
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-lg border border-line bg-[#17191c] p-3 shadow-xl">
      <p className="mb-2 font-mono text-[10px] text-mute">
        {formatLabel ? formatLabel(label) : label}
      </p>

      {payload.map((item) => (
        <div
          key={item.dataKey}
          className="flex items-center justify-between gap-5 py-0.5"
        >
          <span className="flex items-center gap-1.5 font-body text-[10px] text-mute">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: item.color || item.fill }}
            />
            {item.name}
          </span>
          <span className="font-mono text-[11px] text-fg">
            {formatValue(item.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

// --------------------------------------------------
// Battery
// --------------------------------------------------

function Battery() {
  const [data, setData] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  const fetchBattery = useCallback(async () => {
    try {
      const result = await window.corestat.system.getBattery();

      if (!result) throw new Error("No battery information received.");

      if (!result.available) {
        setData(result);
        setError(result.message || result.error || "No battery detected.");
        return;
      }

      const now = Date.now();

      setData(result);
      setError("");
      setLastUpdated(now);

      setHistory((prev) =>
        [...prev, { time: now, percent: Number(result.percent) || 0 }].slice(
          -MAX_HISTORY_POINTS,
        ),
      );
    } catch (err) {
      console.error("Battery fetch error:", err);
      setError(err.message || "Unable to retrieve battery information.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Chained timeout so requests never overlap
  useEffect(() => {
    let cancelled = false;
    let timer;

    const loop = async () => {
      await fetchBattery();
      if (!cancelled) timer = setTimeout(loop, POLL_MS);
    };
    loop();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [fetchBattery]);

  const health = Number(data?.health) || 0;
  const wear = Number(data?.wearLevel) || 0;
  const percent = Number(data?.percent) || 0;

  const batteryStatus = useMemo(() => {
    if (!data) return "Unknown";
    if (data.isCharging) return "Charging";
    if (data.acConnected) return "Connected to AC";
    return "Discharging";
  }, [data]);

  const healthTone = health >= 80 ? "lime" : health >= 60 ? "orange" : "danger";
  const healthText = {
    lime: "text-lime",
    orange: "text-orange",
    danger: "text-danger",
  }[healthTone];

  const BatteryStatusIcon = data?.isCharging
    ? BatteryCharging
    : percent <= 20
      ? BatteryLow
      : BatteryFull;

  const lostCapacity = Math.max(
    0,
    (data?.designedCapacity || 0) - (data?.maxCapacity || 0),
  );

  const healthChartData = [
    {
      name: "Capacity",
      usable: Math.max(0, data?.maxCapacity || 0),
      worn: lostCapacity,
    },
  ];

  const RING_R = 42;
  const RING_C = 2 * Math.PI * RING_R;

  // ----------------------------------------------
  // States
  // ----------------------------------------------

  if (loading && !data) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-xs text-mute">
        <RefreshCw size={13} className="animate-spin" />
        Collecting battery information...
      </div>
    );
  }

  if (data && !data.available) {
    return (
      <div className="flex min-h-[45vh] flex-col items-center justify-center gap-3">
        <BatteryIcon size={26} className="text-subtle" />
        <h2 className="font-display text-sm font-semibold text-fg">
          No Battery Detected
        </h2>
        <p className="font-body text-[11px] text-mute">
          {data.message || "This device does not have a detected battery."}
        </p>
        <button
          onClick={() => fetchBattery()}
          className="rounded-md bg-lime px-3 py-1.5 font-body text-[11px] font-semibold text-black transition hover:opacity-90"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3">
        <AlertTriangle size={22} className="text-orange" />
        <p className="font-body text-[11px] text-mute">{error}</p>
        <button
          onClick={() => fetchBattery()}
          className="rounded-md bg-lime px-3 py-1.5 font-body text-[11px] font-semibold text-black transition hover:opacity-90"
        >
          Retry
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
        <div>
          <h1 className="font-display text-base font-semibold text-fg">
            Battery
          </h1>
          <p className="mt-0.5 font-body text-[10px] text-mute">
            Battery level, health, capacity and power status
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="font-body text-[9px] text-subtle">Last Updated</p>
            <p className="font-mono text-[10px] text-mute">
              {lastUpdated ? formatClock(lastUpdated) : "--"}
            </p>
          </div>

          <button
            onClick={() => fetchBattery()}
            className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-panel text-mute transition-colors hover:border-line-hover hover:text-lime"
            title="Refresh battery data"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-xs text-danger">
          <AlertTriangle size={14} />
          {error} Showing the last successfully retrieved data.
        </div>
      )}

      {/* STATUS HERO */}

      <section className={`${panel} p-4`}>
        <div className="grid grid-cols-1 items-center gap-5 sm:grid-cols-[1fr_auto]">
          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="text-lime">
                <BatteryStatusIcon size={14} />
              </span>
              <span className="font-body text-[11px] font-medium text-mute">
                Battery Status
              </span>
              <span className="rounded-full bg-lime/10 px-2 py-0.5 font-body text-[9px] font-semibold text-lime">
                {batteryStatus}
              </span>
            </div>

            <div className="flex items-baseline gap-1">
              <span className="font-mono text-4xl font-semibold tracking-tight text-fg">
                {formatNumber(data.percent)}
              </span>
              <span className="font-mono text-lg text-lime">%</span>
              {data.isCharging && (
                <span className="ml-2 flex items-center gap-1 font-body text-[10px] text-lime">
                  <Zap size={11} />
                  Charging
                </span>
              )}
            </div>

            <p className="mt-1.5 font-body text-[10px] text-mute">
              {data.isCharging
                ? "Your battery is currently receiving power."
                : data.acConnected
                  ? "Your device is connected to external power."
                  : "Your device is running on battery power."}
            </p>

            <div className="mt-4 max-w-md">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-body text-[10px] text-mute">
                  Current Charge
                </span>
                <span className="font-mono text-[10px] text-fg">
                  {formatCapacity(data.currentCapacity)}
                </span>
              </div>

              <div className="h-1.5 overflow-hidden rounded-full bg-elevated">
                <div
                  className="h-full rounded-full bg-lime transition-all duration-700"
                  style={{ width: `${clamp(percent)}%` }}
                />
              </div>

              <div className="mt-1 flex justify-between font-mono text-[9px] text-subtle">
                <span>0%</span>
                <span>100%</span>
              </div>
            </div>
          </div>

          {/* Ring */}
          <div className="flex flex-col items-center gap-2">
            <div className="relative h-24 w-24">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r={RING_R}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="6"
                  className="text-elevated"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={RING_R}
                  fill="none"
                  stroke="#C8FF3D"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={`${(clamp(percent) / 100) * RING_C} ${RING_C}`}
                  className="transition-all duration-700"
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-lime">
                  <BatteryStatusIcon size={16} />
                </span>
                <span className="mt-0.5 font-mono text-sm font-semibold text-fg">
                  {formatNumber(percent)}%
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 font-body text-[10px] text-mute">
              <Plug size={11} />
              AC {data.acConnected ? "Connected" : "Disconnected"}
            </div>
          </div>
        </div>
      </section>

      {/* METRIC CARDS */}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title="Battery Health"
          icon={Heart}
          value={`${formatNumber(health, 1)}%`}
          subtitle="of design"
          progress={health}
          color={healthTone}
          footer="Maximum vs designed capacity"
        />

        <MetricCard
          title="Battery Wear"
          icon={TrendingDown}
          value={`${formatNumber(wear, 1)}%`}
          subtitle="lost"
          progress={wear}
          color="orange"
          footer="Capacity lost over lifespan"
        />

        <MetricCard
          title="Time Remaining"
          icon={Clock}
          value={formatTime(data.timeRemaining)}
          color="cyan"
          footer="System estimate"
        />

        <MetricCard
          title="Voltage"
          icon={Zap}
          value={`${formatNumber(data.voltage, 2)} V`}
          color="violet"
          footer="Current battery voltage"
        />
      </section>

      {/* LEVEL HISTORY */}

      <Panel
        title="Battery Level History"
        subtitle="Battery percentage recorded during this session"
        right={
          <div className="flex items-center gap-3">
            <span className="hidden font-mono text-[9px] text-subtle sm:block">
              {history.length} samples · {POLL_MS / 1000}s interval
            </span>
            <span className="flex items-center gap-1.5 font-body text-[9px] text-lime">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-lime" />
              LIVE
            </span>
          </div>
        }
      >
        <div className="relative h-56 w-full p-3">
          {history.length < 2 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2">
              <RefreshCw size={16} className="animate-spin text-lime" />
              <p className="font-body text-xs text-mute">
                Collecting battery samples...
              </p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={history}
                margin={{ top: 10, right: 12, left: -20, bottom: 0 }}
              >
                <defs>
                  <linearGradient
                    id="batteryGradient"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="0%" stopColor="#C8FF3D" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#C8FF3D" stopOpacity={0} />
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
                  tickFormatter={formatClock}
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
                  tickFormatter={(v) => `${v}%`}
                  stroke="#555C66"
                  tick={{
                    fill: "#858B95",
                    fontSize: 9,
                    fontFamily: "JetBrains Mono",
                  }}
                  tickLine={false}
                  axisLine={false}
                />

                <Tooltip
                  content={
                    <ChartTooltip
                      formatLabel={formatClock}
                      formatValue={(v) => `${v}%`}
                    />
                  }
                />

                <Area
                  type="monotone"
                  dataKey="percent"
                  name="Battery Level"
                  stroke="#C8FF3D"
                  strokeWidth={1.5}
                  fill="url(#batteryGradient)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </Panel>

      {/* HEALTH ANALYSIS */}

      <section className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Panel
          title="Battery Health Analysis"
          subtitle="Original capacity vs current maximum"
          right={
            <span className={`font-mono text-sm font-semibold ${healthText}`}>
              {formatNumber(health, 1)}%
            </span>
          }
        >
          <div className="p-4">
            <div className="h-24 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={healthChartData}
                  layout="vertical"
                  margin={{ top: 5, right: 10, left: 5, bottom: 5 }}
                >
                  <CartesianGrid
                    stroke="#272B30"
                    strokeDasharray="3 5"
                    horizontal={false}
                  />

                  <XAxis
                    type="number"
                    domain={[0, data.designedCapacity || 1]}
                    tickFormatter={(v) => `${(v / 1000).toFixed(0)} Wh`}
                    stroke="#555C66"
                    tick={{
                      fill: "#858B95",
                      fontSize: 9,
                      fontFamily: "JetBrains Mono",
                    }}
                    tickLine={false}
                    axisLine={false}
                  />

                  <YAxis type="category" dataKey="name" hide />

                  <Tooltip
                    cursor={{ fill: "rgba(255,255,255,0.03)" }}
                    content={<ChartTooltip formatValue={formatCapacity} />}
                  />

                  <Bar
                    dataKey="usable"
                    name="Available"
                    stackId="capacity"
                    fill="#C8FF3D"
                    radius={[4, 0, 0, 4]}
                    barSize={22}
                    isAnimationActive={false}
                  />

                  <Bar
                    dataKey="worn"
                    name="Lost"
                    stackId="capacity"
                    fill="#F97316"
                    radius={[0, 4, 4, 0]}
                    barSize={22}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-2 flex flex-wrap gap-4 border-t border-line pt-3">
              <span className="flex items-center gap-1.5 font-body text-[9px] text-mute">
                <span className="h-1.5 w-1.5 rounded-full bg-lime" />
                Available Capacity
              </span>
              <span className="flex items-center gap-1.5 font-body text-[9px] text-mute">
                <span className="h-1.5 w-1.5 rounded-full bg-orange" />
                Lost Capacity
              </span>
            </div>
          </div>
        </Panel>

        <Panel title="Capacity Breakdown" subtitle="Measured battery capacity">
          <div className="space-y-4 p-4">
            <BarRow
              label="Original Capacity"
              value={formatCapacity(data.designedCapacity)}
              barClass="bg-white/30"
              percent={100}
            />

            <BarRow
              label="Maximum Capacity"
              value={formatCapacity(data.maxCapacity)}
              valueClass="text-lime"
              barClass="bg-lime"
              percent={health}
            />

            <BarRow
              label="Capacity Lost"
              value={formatCapacity(lostCapacity)}
              valueClass="text-orange"
              barClass="bg-orange"
              percent={wear}
            />

            <div className="rounded-lg border border-line bg-elevated/40 p-3">
              <div className="flex items-center gap-1.5">
                <span className="text-lime">
                  <Info size={12} />
                </span>
                <span className="font-body text-[10px] font-medium text-fg">
                  Battery Condition
                </span>
              </div>

              <p className="mt-1.5 font-body text-[10px] leading-relaxed text-mute">
                Your battery retains {formatNumber(health, 1)}% of its original
                designed capacity. About {formatNumber(wear, 1)}% is no longer
                available.
              </p>
            </div>
          </div>
        </Panel>
      </section>

      {/* SPECIFICATIONS */}

      <Panel
        title="Battery Specifications"
        subtitle="Hardware information reported by the battery controller"
      >
        <div className="p-4">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-elevated text-lime">
              <Cpu size={14} />
            </div>

            <div className="min-w-0">
              <h3 className="truncate font-body text-[11px] font-semibold text-fg">
                {data.model || "Unknown Battery"}
              </h3>
              <p className="mt-0.5 truncate font-body text-[10px] text-mute">
                {data.manufacturer || "Unknown Manufacturer"} ·{" "}
                {data.type || "Unknown Type"}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-3 lg:grid-cols-4">
            <InfoItem label="Manufacturer" value={data.manufacturer} />
            <InfoItem label="Model" value={data.model} />
            <InfoItem label="Serial Number" value={data.serial} mono />
            <InfoItem label="Battery Type" value={data.type} />
            <InfoItem
              label="Voltage"
              value={`${formatNumber(data.voltage, 2)} V`}
              mono
            />
            <InfoItem label="Cycle Count" value={data.cycleCount} mono />
            <InfoItem
              label="Designed Capacity"
              value={formatCapacity(data.designedCapacity)}
              mono
            />
            <InfoItem
              label="Maximum Capacity"
              value={formatCapacity(data.maxCapacity)}
              mono
            />
            <InfoItem
              label="Current Capacity"
              value={formatCapacity(data.currentCapacity)}
              mono
            />
            <InfoItem
              label="Battery Health"
              value={`${formatNumber(data.health, 1)}%`}
              mono
            />
            <InfoItem
              label="Wear Level"
              value={`${formatNumber(data.wearLevel, 1)}%`}
              mono
            />
            <InfoItem label="Charging Status" value={batteryStatus} />
          </div>
        </div>
      </Panel>

      {/* POWER INFORMATION */}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className={`${panel} p-4`}>
          <div className="mb-3 flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-elevated text-lime">
              <Plug size={14} />
            </div>
            <div>
              <h3 className="font-body text-[11px] font-semibold text-fg">
                AC Power
              </h3>
              <p className="font-body text-[10px] text-mute">
                External power connection
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-line pt-3">
            <span className="font-body text-[10px] text-mute">Connection</span>
            <span
              className={`flex items-center gap-1.5 font-body text-[10px] font-semibold ${
                data.acConnected ? "text-lime" : "text-mute"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  data.acConnected ? "bg-lime" : "bg-subtle"
                }`}
              />
              {data.acConnected ? "Connected" : "Disconnected"}
            </span>
          </div>
        </div>

        <div className={`${panel} p-4`}>
          <div className="mb-3 flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-elevated text-cyan">
              <BatteryCharging size={14} />
            </div>
            <div>
              <h3 className="font-body text-[11px] font-semibold text-fg">
                Charging Status
              </h3>
              <p className="font-body text-[10px] text-mute">
                Battery charging activity
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-line pt-3">
            <span className="font-body text-[10px] text-mute">Status</span>
            <span
              className={`flex items-center gap-1.5 font-body text-[10px] font-semibold ${
                data.acConnected ? "text-lime" : "text-mute"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  data.acConnected ? "animate-pulse bg-lime" : "bg-subtle"
                }`}
              />
              {data.acConnected ? "Charging" : "Not Charging"}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}

export default Battery;
