import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Cpu,
  Gauge,
  Thermometer,
  Zap,
  Fan,
  Layers,
  CircuitBoard,
  RefreshCw,
  ShieldCheck,
  Clock,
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

// --------------------------------------------------
// Constants & Helpers
// --------------------------------------------------

const RANGES = [
  { label: "1m", seconds: 60 },
  { label: "5m", seconds: 300 },
  { label: "15m", seconds: 900 },
  { label: "1h", seconds: 3600 },
];

const TEXT = {
  lime: "text-lime",
  cyan: "text-cyan",
  violet: "text-violet",
  orange: "text-orange",
};

const formatGHz = (value) =>
  typeof value === "number" ? `${value.toFixed(2)} GHz` : "Unavailable";

const formatBytes = (bytes) => {
  if (typeof bytes !== "number") return "Unavailable";
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(2)} MB`
    : `${(bytes / 1024).toFixed(0)} KB`;
};

const formatTemp = (value) =>
  typeof value === "number" ? `${value.toFixed(1)}°C` : "Unavailable";

const formatPercent = (value) =>
  typeof value === "number" ? `${value.toFixed(1)}%` : "--";

const safeValue = (value) => value ?? "Unavailable";

const formatClock = (timestamp) =>
  new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

function ProgressBar({ value, color = "bg-lime", track = "bg-elevated" }) {
  const percentage = Math.min(100, Math.max(0, Number(value) || 0));

  return (
    <div className={`h-1.5 overflow-hidden rounded-full ${track}`}>
      <div
        className={`h-full rounded-full ${color} transition-all duration-500`}
        style={{ width: `${percentage}%` }}
      />
    </div>
  );
}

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
  title,
  value,
  subtitle,
  icon: Icon,
  progress,
  color = "lime",
}) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="font-body text-[11px] font-medium text-mute">
          {title}
        </span>

        {Icon && <Icon size={14} className={TEXT[color] || "text-mute"} />}
      </div>

      <div className="truncate font-mono text-lg font-semibold tracking-tight text-fg">
        {value}
      </div>

      {progress !== undefined && (
        <div className="mt-2.5">
          <ProgressBar value={progress} />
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

function CoreCard({ core, speed, index }) {
  const usage = Number(core.usage) || 0;

  return (
    <div className="min-w-0 rounded-md border border-line bg-elevated p-3 transition-colors hover:border-line-hover">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="font-body text-[10px] text-mute">
          Thread {String(index + 1).padStart(2, "0")}
        </span>

        <span className="font-mono text-sm font-semibold text-fg">
          {formatPercent(core.usage)}
        </span>
      </div>

      <ProgressBar value={usage} track="bg-panel" />

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="font-body text-[9px] text-subtle">Frequency</span>
        <span className="font-mono text-[9px] text-fg">{formatGHz(speed)}</span>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2 border-t border-line pt-2">
        <div>
          <p className="font-body text-[9px] text-subtle">User</p>
          <p className="mt-0.5 font-mono text-[9px] text-fg">
            {formatPercent(core.user)}
          </p>
        </div>

        <div>
          <p className="font-body text-[9px] text-subtle">System</p>
          <p className="mt-0.5 font-mono text-[9px] text-fg">
            {formatPercent(core.system)}
          </p>
        </div>
      </div>
    </div>
  );
}

function TemperatureCard({ label, value }) {
  return (
    <div className="min-w-0 rounded-md border border-line bg-elevated p-3 transition-colors hover:border-line-hover">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="truncate font-body text-[10px] text-mute">
          {label}
        </span>
        <Thermometer size={14} className="shrink-0 text-orange" />
      </div>

      <p className="font-mono text-lg font-semibold tracking-tight text-fg">
        {formatTemp(value)}
      </p>

      <div className="mt-3">
        {typeof value === "number" && (
          <ProgressBar
            value={(value / 100) * 100}
            color="bg-orange"
            track="bg-panel"
          />
        )}
      </div>
    </div>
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
        {safeValue(value)}
      </span>
    </div>
  );
}

function ProcessorTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-md border border-line bg-elevated px-3 py-2 shadow-xl">
      <p className="mb-1 font-mono text-[9px] text-subtle">
        {formatClock(label)}
      </p>
      <p className="font-mono text-sm font-semibold text-lime">
        {payload[0].value.toFixed(1)}%
      </p>
    </div>
  );
}

// --------------------------------------------------
// Main Processor Component
// --------------------------------------------------

function Processor() {
  const [cpu, setCpu] = useState(null);
  const [history, setHistory] = useState([]);
  const [range, setRange] = useState("1m");
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    let interval;

    const fetchCPU = async () => {
      try {
        const getInfo = window.corestat?.system?.getCPU;

        if (!getInfo) {
          throw new Error("CPU service is not available in preload.");
        }

        const data = await getInfo();

        if (!mounted || !data) return;

        setCpu(data);
        setError("");

        const point = {
          timestamp: Date.now(),
          usage: Number(data.usage) || 0,
          temperature: data.temperature?.main ?? null,
          frequency: data.currentSpeed ?? null,
        };

        setHistory((previous) => [...previous, point].slice(-3600));
      } catch (err) {
        console.error("CPU information error:", err);
        if (mounted) setError(err.message);
      }
    };

    fetchCPU();
    interval = setInterval(fetchCPU, 1000);

    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  const chartData = useMemo(() => {
    const selectedRange = RANGES.find((item) => item.label === range);
    const cutoff = Date.now() - selectedRange.seconds * 1000;

    return history.filter((item) => item.timestamp >= cutoff);
  }, [history, range]);

  const specifications = cpu
    ? [
        ["Manufacturer", cpu.manufacturer],
        ["Processor", cpu.brand],
        ["Family", cpu.family],
        ["Model ID", cpu.model],
        ["Stepping", cpu.stepping],
        ["Revision", cpu.revision || "Not reported"],
        ["Socket", cpu.socket || "Not reported"],
        ["Processors", cpu.processors],
        ["Physical Cores", cpu.physicalCores],
        ["Logical Threads", cpu.cores],
        ["Performance Cores", cpu.performanceCores],
        ["Efficiency Cores", cpu.efficiencyCores],
        ["Base Clock", formatGHz(cpu.speed)],
        ["Minimum Clock", formatGHz(cpu.speedMin)],
        ["Maximum Clock", formatGHz(cpu.speedMax)],
        ["Governor", cpu.governor],
        ["Virtualization", cpu.virtualization ? "Supported" : "Not supported"],
        ["Voltage", cpu.voltage || "Not reported"],
      ]
    : [];

  const loadItems = [
    { label: "User", value: cpu?.loadInfo?.user },
    { label: "System", value: cpu?.loadInfo?.system },
    { label: "Idle", value: cpu?.loadInfo?.idle },
    { label: "I/O Wait", value: cpu?.loadInfo?.iowait },
    { label: "Nice", value: cpu?.loadInfo?.nice },
    { label: "IRQ", value: cpu?.loadInfo?.irq },
    { label: "Steal", value: cpu?.loadInfo?.steal },
    { label: "Guest", value: cpu?.loadInfo?.guest },
  ];

  const cacheItems = [
    { label: "L1 Data Cache", value: cpu?.cache?.l1d },
    { label: "L1 Instruction Cache", value: cpu?.cache?.l1i },
    { label: "L2 Cache", value: cpu?.cache?.l2 },
    { label: "L3 Cache", value: cpu?.cache?.l3 },
  ];

  const capabilities = [
    "vmx",
    "sse",
    "sse2",
    "sse3",
    "ssse3",
    "sse4_1",
    "sse4_2",
    "avx",
    "avx2",
    "aes",
    "fma",
    "bmi1",
    "bmi2",
    "f16c",
    "rdrand",
    "rdseed",
    "smep",
    "smap",
  ];

  const supportedFlags = (cpu?.flags || "")
    .split(/\s+/)
    .filter((flag) => capabilities.includes(flag));

  if (!cpu && !error) {
    return <MainWireframe />;
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-base font-semibold text-fg">
              Processor
            </h1>

            <Status
              active={!error}
              label={error ? "Issue" : "Live monitoring"}
            />
          </div>

          <p className="mt-0.5 font-body text-[10px] text-mute">
            Processor performance and hardware telemetry
          </p>
        </div>

        <span className="rounded-md border border-line bg-panel px-2.5 py-1.5 font-mono text-[9px] text-cyan">
          {cpu?.cores ? `${cpu.cores} threads` : "Monitoring"}
        </span>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-orange/30 bg-orange/5 px-4 py-3 font-body text-[11px] text-orange">
          <AlertTriangle size={13} />
          {error}
        </div>
      )}

      {/* Processor identity */}
      <div className="rounded-lg border border-line bg-panel p-4 transition-colors hover:border-line-hover">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-lime/5 text-lime">
              <Cpu size={19} />
            </div>

            <div className="min-w-0">
              <h2 className="truncate font-display text-sm font-semibold text-fg">
                {cpu?.brand || "Unknown Processor"}
              </h2>
              <p className="mt-0.5 truncate font-body text-[10px] text-mute">
                {cpu?.manufacturer} · {cpu?.physicalCores} Physical Cores ·{" "}
                {cpu?.cores} Logical Threads
              </p>
            </div>
          </div>

          <div className="text-right">
            <p className="font-body text-[9px] text-subtle">
              Frequency Governor
            </p>
            <p className="mt-1 font-mono text-[10px] font-medium text-fg">
              {safeValue(cpu?.governor)}
            </p>
          </div>
        </div>
      </div>

      {/* Main statistics */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total Utilization"
          value={formatPercent(cpu?.usage)}
          subtitle={`User ${formatPercent(cpu?.user)} · System ${formatPercent(cpu?.system)}`}
          icon={Activity}
          progress={cpu?.usage}
          color="lime"
        />

        <StatCard
          title="Current Clock"
          value={formatGHz(cpu?.currentSpeed)}
          subtitle={`Base ${formatGHz(cpu?.speed)} · Max ${formatGHz(cpu?.speedMax)}`}
          icon={Gauge}
          color="cyan"
        />

        <StatCard
          title="CPU Temperature"
          value={formatTemp(cpu?.temperature?.main)}
          subtitle={`Maximum ${formatTemp(cpu?.temperature?.max)}`}
          icon={Thermometer}
          color="orange"
        />

        <StatCard
          title="Fan Speed"
          value={
            typeof cpu?.fans?.[0]?.rpm === "number"
              ? `${cpu.fans[0].rpm} RPM`
              : "Unavailable"
          }
          subtitle={
            cpu?.fans?.[0]
              ? `${cpu.fans[0].label || "Processor Fan"} · PWM ${cpu.fans[0].pwm ?? "--"}%`
              : "Fan sensor not available"
          }
          icon={Fan}
          color="violet"
        />
      </section>

      {/* CPU performance history */}
      <Section
        title="CPU Performance History"
        subtitle="Real-time processor utilization"
        icon={Activity}
        right={
          <div className="flex rounded-md border border-line bg-elevated p-0.5">
            {RANGES.map((item) => (
              <button
                key={item.label}
                onClick={() => setRange(item.label)}
                className={`rounded px-3 py-1 font-mono text-[9px] transition ${
                  range === item.label
                    ? "bg-lime font-semibold text-bg"
                    : "text-mute hover:text-fg"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        }
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-body text-[10px] text-mute">
            <span className="h-2 w-2 rounded-sm bg-lime" />
            CPU Utilization
          </div>

          <span className="font-mono text-[9px] text-subtle">
            {chartData.length} samples
          </span>
        </div>

        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="cpuGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#c8ff3d" stopOpacity={0.2} />
                  <stop offset="100%" stopColor="#c8ff3d" stopOpacity={0} />
                </linearGradient>
              </defs>

              <CartesianGrid
                stroke="#ffffff0c"
                vertical={false}
                strokeDasharray="3 3"
              />

              <XAxis
                dataKey="timestamp"
                type="number"
                scale="time"
                domain={["dataMin", "dataMax"]}
                tickFormatter={formatClock}
                stroke="#555"
                tick={{ fill: "#777", fontSize: 9 }}
                axisLine={false}
                tickLine={false}
                minTickGap={35}
              />

              <YAxis
                domain={[0, 100]}
                ticks={[0, 25, 50, 75, 100]}
                tick={{ fill: "#777", fontSize: 9 }}
                stroke="#555"
                axisLine={false}
                tickLine={false}
                tickFormatter={(value) => `${value}%`}
                width={35}
              />

              <Tooltip content={<ProcessorTooltip />} />

              <Area
                type="monotone"
                dataKey="usage"
                stroke="#c8ff3d"
                strokeWidth={1.5}
                fill="url(#cpuGradient)"
                isAnimationActive={false}
                dot={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {chartData.length === 0 && (
          <p className="mt-2 text-center font-body text-[10px] text-subtle">
            Collecting processor history...
          </p>
        )}
      </Section>

      {/* Thread telemetry and CPU temperatures */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[1.5fr_1fr]">
        <Section
          title="Logical Thread Telemetry"
          subtitle="Individual processor utilization and frequency"
          icon={CircuitBoard}
          right={<Tag color="cyan">{cpu?.perCore?.length || 0} Threads</Tag>}
        >
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {cpu?.perCore?.map((core, index) => (
              <CoreCard
                key={index}
                core={core}
                speed={cpu?.speedInfo?.cores?.[index]}
                index={index}
              />
            ))}
          </div>
        </Section>

        <Section
          title="Thermal Monitoring"
          subtitle="Physical processor core temperatures"
          icon={Thermometer}
        >
          <div className="grid grid-cols-2 gap-2">
            {cpu?.temperature?.cores?.map((temp, index) => (
              <TemperatureCard
                key={index}
                label={`Physical Core ${index + 1}`}
                value={temp}
              />
            ))}
          </div>

          <div className="mt-3">
            <InfoRow
              label="CPU Main Temperature"
              value={formatTemp(cpu?.temperature?.main)}
              mono
            />
            <InfoRow
              label="Maximum Temperature"
              value={formatTemp(cpu?.temperature?.max)}
              mono
            />
            <InfoRow
              label="Chipset Temperature"
              value={formatTemp(cpu?.temperature?.chipset)}
              mono
            />
          </div>

          {cpu?.temperature?.socket?.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 font-body text-[9px] text-subtle">
                Additional Socket Sensors
              </p>
              <div className="grid grid-cols-3 gap-2">
                {cpu.temperature.socket.map((temp, index) => (
                  <div
                    key={index}
                    className="rounded-md border border-line bg-elevated p-2 text-center"
                  >
                    <p className="font-body text-[9px] text-subtle">
                      Sensor {index + 1}
                    </p>
                    <p className="mt-1 font-mono text-[10px] font-medium text-fg">
                      {formatTemp(temp)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Section>
      </div>

      {/* Load breakdown and cache */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Section
          title="CPU Load Breakdown"
          subtitle="Detailed processor utilization distribution"
          icon={Activity}
        >
          <div className="mb-4 flex items-center justify-between rounded-md border border-line bg-elevated p-3">
            <div>
              <p className="font-body text-[9px] text-subtle">
                System Load Average
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-fg">
                {cpu?.loadInfo?.average?.toFixed(2) ?? "--"}
              </p>
            </div>

            <div className="text-right">
              <p className="font-body text-[9px] text-subtle">Full Load</p>
              <p className="mt-1 font-mono text-sm font-semibold text-fg">
                {formatPercent(cpu?.fullLoad)}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {loadItems.map((item) => (
              <div key={item.label}>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-body text-[10px] text-mute">
                    {item.label}
                  </span>
                  <span className="font-mono text-[10px] font-medium text-fg">
                    {formatPercent(item.value)}
                  </span>
                </div>

                <ProgressBar value={item.value} />
              </div>
            ))}
          </div>
        </Section>

        <Section
          title="Processor Cache"
          subtitle="CPU cache hierarchy and memory sizes"
          icon={Layers}
        >
          <div>
            {cacheItems.map((item) => (
              <InfoRow
                key={item.label}
                label={item.label}
                value={formatBytes(item.value)}
                mono
              />
            ))}
          </div>

          <div className="mt-4 rounded-md border border-line bg-elevated p-3">
            <p className="mb-2 font-body text-[9px] text-subtle">
              Cache Overview
            </p>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <p className="font-body text-[9px] text-subtle">L1 Total</p>
                <p className="mt-1 font-mono text-sm font-semibold text-fg">
                  {formatBytes((cpu?.cache?.l1d || 0) + (cpu?.cache?.l1i || 0))}
                </p>
              </div>

              <div>
                <p className="font-body text-[9px] text-subtle">L2</p>
                <p className="mt-1 font-mono text-sm font-semibold text-fg">
                  {formatBytes(cpu?.cache?.l2)}
                </p>
              </div>

              <div>
                <p className="font-body text-[9px] text-subtle">L3</p>
                <p className="mt-1 font-mono text-sm font-semibold text-fg">
                  {formatBytes(cpu?.cache?.l3)}
                </p>
              </div>
            </div>
          </div>
        </Section>
      </div>

      {/* Fan monitoring */}
      <Section
        title="Cooling System"
        subtitle="Detected fan hardware and controller information"
        icon={Fan}
      >
        {cpu?.fans?.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {cpu.fans.map((fan, index) => (
              <div
                key={fan.id || index}
                className="min-w-0 rounded-md border border-line bg-elevated p-3 transition-colors hover:border-line-hover"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="truncate font-display text-[11px] font-semibold text-fg">
                    {fan.label || `Fan ${index + 1}`}
                  </p>
                  <Fan size={14} className="shrink-0 text-violet" />
                </div>

                <p className="font-mono text-2xl font-semibold text-fg">
                  {typeof fan.rpm === "number"
                    ? `${fan.rpm} RPM`
                    : "Unavailable"}
                </p>

                <div className="mt-3 flex items-center justify-between font-body text-[9px] text-subtle">
                  <span>PWM</span>
                  <span className="font-mono text-[9px] text-fg">
                    {typeof fan.pwm === "number"
                      ? `${fan.pwm}%`
                      : "Unavailable"}
                  </span>
                </div>

                <div className="mt-2">
                  <ProgressBar value={fan.pwm} track="bg-panel" />
                </div>

                <p className="mt-3 truncate border-t border-line pt-2 font-mono text-[9px] text-subtle">
                  Source: {fan.source || "Unknown"} · {fan.id || "Unknown ID"}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState>No fan sensors detected.</EmptyState>
        )}
      </Section>

      {/* CPU capabilities */}
      <Section
        title="Processor Capabilities"
        subtitle="Detected instruction sets and hardware features"
        icon={ShieldCheck}
      >
        <div className="flex flex-wrap gap-1.5">
          {supportedFlags.map((flag) => (
            <Tag key={flag} color="neutral">
              {flag.toUpperCase()}
            </Tag>
          ))}
        </div>

        <div className="mt-4 border-t border-line pt-2">
          <InfoRow
            label="Virtualization"
            value={cpu?.virtualization ? "Supported" : "Not supported"}
            valueClass={cpu?.virtualization ? "text-lime" : "text-orange"}
          />
          <InfoRow
            label="Total CPU Flags"
            value={(cpu?.flags || "").split(/\s+/).filter(Boolean).length}
            mono
          />
        </div>
      </Section>

      {/* Specifications */}
      <Section
        title="Processor Specifications"
        subtitle="Complete hardware identification and specifications"
        icon={Cpu}
      >
        <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
          {specifications.map(([label, value]) => (
            <InfoRow key={label} label={label} value={value} />
          ))}
        </div>
      </Section>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-3">
        <div className="flex items-center gap-2 font-body text-[10px] text-subtle">
          <Activity size={12} className="text-lime" />
          Processor information provided by Corestat.
        </div>

        <span className="font-mono text-[9px] text-subtle">Interval: 1s</span>
      </div>
    </div>
  );
}

export default Processor;
