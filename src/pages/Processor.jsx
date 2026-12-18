import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Cpu,
  Gauge,
  Thermometer,
  Zap,
  Fan,
  Layers,
  CircuitBoard,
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

const RANGES = [
  { label: "1m", seconds: 60 },
  { label: "5m", seconds: 300 },
  { label: "15m", seconds: 900 },
  { label: "1h", seconds: 3600 },
];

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

function ProgressBar({ value, color = "bg-lime" }) {
  const percentage = Math.min(100, Math.max(0, Number(value) || 0));

  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
      <div
        className={`h-full rounded-full ${color} transition-all duration-500`}
        style={{ width: `${percentage}%` }}
      />
    </div>
  );
}

function StatCard({ title, value, subtitle, icon: Icon, progress }) {
  return (
    <div className="rounded-xl border border-white/10 bg-[#151516] p-4">
      <div className="mb-4 flex items-center justify-between">
        <span className="text-xs text-gray-400">{title}</span>
        <Icon size={16} className="text-gray-500" />
      </div>

      <div className="mb-3 text-2xl font-semibold tracking-tight text-white">
        {value}
      </div>

      {progress !== undefined && (
        <div className="mb-3">
          <ProgressBar value={progress} />
        </div>
      )}

      <p className="text-[11px] text-gray-500">{subtitle}</p>
    </div>
  );
}

function Section({ title, subtitle, icon: Icon, children }) {
  return (
    <section className="rounded-xl border border-white/10 bg-[#151516] p-4">
      <div className="mb-4 flex items-center gap-2">
        {Icon && <Icon size={16} className="text-lime" />}
        <div>
          <h2 className="text-sm font-semibold text-white">{title}</h2>
          {subtitle && (
            <p className="mt-1 text-[11px] text-gray-500">{subtitle}</p>
          )}
        </div>
      </div>

      {children}
    </section>
  );
}

function CoreCard({ core, speed, index }) {
  const usage = Number(core.usage) || 0;

  return (
    <div className="rounded-lg border border-white/10 bg-[#101011] p-3">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs text-gray-400">
          Thread {String(index + 1).padStart(2, "0")}
        </span>

        <span className="text-sm font-semibold text-white">
          {formatPercent(core.usage)}
        </span>
      </div>

      <ProgressBar value={usage} />

      <div className="mt-3 flex items-center justify-between">
        <span className="text-[10px] text-gray-500">Frequency</span>
        <span className="text-[11px] text-gray-300">{formatGHz(speed)}</span>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <div>
          <p className="text-[10px] text-gray-500">User</p>
          <p className="text-xs text-gray-300">{formatPercent(core.user)}</p>
        </div>

        <div>
          <p className="text-[10px] text-gray-500">System</p>
          <p className="text-xs text-gray-300">{formatPercent(core.system)}</p>
        </div>
      </div>
    </div>
  );
}

function TemperatureCard({ label, value }) {
  return (
    <div className="rounded-lg border border-white/10 bg-[#101011] p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs text-gray-400">{label}</span>
        <Thermometer size={14} className="text-gray-500" />
      </div>

      <p className="text-xl font-semibold text-white">{formatTemp(value)}</p>

      <div className="mt-3">
        {typeof value === "number" && (
          <ProgressBar value={(value / 100) * 100} color="bg-orange-400" />
        )}
      </div>
    </div>
  );
}

function InfoRow({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-white/5 py-3 text-[11px] last:border-0">
      <span className="text-gray-500">{label}</span>
      <span className="max-w-[65%] truncate text-right text-gray-300">
        {safeValue(value)}
      </span>
    </div>
  );
}

function ProcessorTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-lg border border-white/10 bg-[#202021] px-3 py-2 shadow-xl">
      <p className="mb-1 text-[10px] text-gray-400">{formatClock(label)}</p>
      <p className="text-sm font-semibold text-lime">
        {payload[0].value.toFixed(1)}%
      </p>
    </div>
  );
}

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
    return (
      <div className="flex min-h-[70vh] items-center justify-center text-sm text-gray-500">
        Loading processor information...
      </div>
    );
  }

  return (
    <div className="space-y-5 p-5 text-white">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Processor</h1>
          <p className="mt-1 text-xs text-gray-500">
            Processor performance and hardware telemetry
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-full border border-white/10 bg-[#151516] px-3 py-1.5">
          <span className="h-2 w-2 rounded-full bg-lime" />
          <span className="text-[11px] text-gray-400">Live monitoring</span>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-3 text-xs text-red-400">
          {error}
        </div>
      )}

      {/* Processor identity */}
      <div className="rounded-xl border border-white/10 bg-[#151516] p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-lime/10">
              <Cpu size={24} className="text-lime" />
            </div>

            <div>
              <h2 className="text-base font-semibold">
                {cpu?.brand || "Unknown Processor"}
              </h2>
              <p className="mt-1 text-[11px] text-gray-500">
                {cpu?.manufacturer} · {cpu?.physicalCores} Physical Cores ·{" "}
                {cpu?.cores} Logical Threads
              </p>
            </div>
          </div>

          <div className="text-right">
            <p className="text-[10px] text-gray-500">Frequency Governor</p>
            <p className="mt-1 text-xs text-gray-300">
              {safeValue(cpu?.governor)}
            </p>
          </div>
        </div>
      </div>

      {/* Main statistics */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total Utilization"
          value={formatPercent(cpu?.usage)}
          subtitle={`User ${formatPercent(cpu?.user)} · System ${formatPercent(cpu?.system)}`}
          icon={Activity}
          progress={cpu?.usage}
        />

        <StatCard
          title="Current Clock"
          value={formatGHz(cpu?.currentSpeed)}
          subtitle={`Base ${formatGHz(cpu?.speed)} · Max ${formatGHz(cpu?.speedMax)}`}
          icon={Gauge}
        />

        <StatCard
          title="CPU Temperature"
          value={formatTemp(cpu?.temperature?.main)}
          subtitle={`Maximum ${formatTemp(cpu?.temperature?.max)}`}
          icon={Thermometer}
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
        />
      </div>

      {/* CPU performance history */}
      <Section
        title="CPU Performance History"
        subtitle="Real-time processor utilization"
        icon={Activity}
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[10px] text-gray-400">
            <span className="h-2 w-2 rounded-sm bg-lime" />
            CPU Utilization
          </div>

          <div className="flex rounded-md border border-white/10 bg-[#101011] p-0.5">
            {RANGES.map((item) => (
              <button
                key={item.label}
                onClick={() => setRange(item.label)}
                className={`rounded px-3 py-1.5 text-[10px] transition ${
                  range === item.label
                    ? "bg-lime font-semibold text-black"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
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
          <p className="mt-2 text-center text-[11px] text-gray-500">
            Collecting processor history...
          </p>
        )}
      </Section>

      {/* Thread telemetry and CPU temperatures */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.5fr_1fr]">
        <Section
          title="Logical Thread Telemetry"
          subtitle="Individual processor utilization and frequency"
          icon={CircuitBoard}
        >
          <div className="mb-3 flex justify-end">
            <span className="text-[10px] text-gray-500">
              {cpu?.perCore?.length || 0} Threads
            </span>
          </div>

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

          <div className="mt-4 space-y-1">
            <InfoRow
              label="CPU Main Temperature"
              value={formatTemp(cpu?.temperature?.main)}
            />
            <InfoRow
              label="Maximum Temperature"
              value={formatTemp(cpu?.temperature?.max)}
            />
            <InfoRow
              label="Chipset Temperature"
              value={formatTemp(cpu?.temperature?.chipset)}
            />
          </div>

          {cpu?.temperature?.socket?.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-[10px] text-gray-500">
                Additional Socket Sensors
              </p>
              <div className="grid grid-cols-3 gap-2">
                {cpu.temperature.socket.map((temp, index) => (
                  <div
                    key={index}
                    className="rounded-lg bg-[#101011] p-2 text-center"
                  >
                    <p className="text-[10px] text-gray-500">
                      Sensor {index + 1}
                    </p>
                    <p className="mt-1 text-xs text-gray-300">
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
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Section
          title="CPU Load Breakdown"
          subtitle="Detailed processor utilization distribution"
          icon={Activity}
        >
          <div className="mb-4 flex items-center justify-between rounded-lg bg-[#101011] p-3">
            <div>
              <p className="text-[10px] text-gray-500">System Load Average</p>
              <p className="mt-1 text-xl font-semibold text-white">
                {cpu?.loadInfo?.average?.toFixed(2) ?? "--"}
              </p>
            </div>

            <div className="text-right">
              <p className="text-[10px] text-gray-500">Full Load</p>
              <p className="mt-1 text-sm font-semibold text-gray-300">
                {formatPercent(cpu?.fullLoad)}
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {loadItems.map((item) => (
              <div key={item.label}>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] text-gray-400">
                    {item.label}
                  </span>
                  <span className="text-[11px] text-gray-300">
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
          <div className="space-y-1">
            {cacheItems.map((item) => (
              <InfoRow
                key={item.label}
                label={item.label}
                value={formatBytes(item.value)}
              />
            ))}
          </div>

          <div className="mt-5 rounded-lg border border-white/5 bg-[#101011] p-3">
            <p className="mb-2 text-[10px] text-gray-500">Cache Overview</p>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <p className="text-[10px] text-gray-500">L1 Total</p>
                <p className="mt-1 text-sm font-semibold text-white">
                  {formatBytes((cpu?.cache?.l1d || 0) + (cpu?.cache?.l1i || 0))}
                </p>
              </div>

              <div>
                <p className="text-[10px] text-gray-500">L2</p>
                <p className="mt-1 text-sm font-semibold text-white">
                  {formatBytes(cpu?.cache?.l2)}
                </p>
              </div>

              <div>
                <p className="text-[10px] text-gray-500">L3</p>
                <p className="mt-1 text-sm font-semibold text-white">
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
                className="rounded-lg border border-white/10 bg-[#101011] p-3"
              >
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-xs font-medium text-white">
                    {fan.label || `Fan ${index + 1}`}
                  </p>
                  <Fan size={15} className="text-gray-500" />
                </div>

                <p className="text-2xl font-semibold text-white">
                  {typeof fan.rpm === "number"
                    ? `${fan.rpm} RPM`
                    : "Unavailable"}
                </p>

                <div className="mt-3 flex items-center justify-between text-[10px] text-gray-500">
                  <span>PWM</span>
                  <span>
                    {typeof fan.pwm === "number"
                      ? `${fan.pwm}%`
                      : "Unavailable"}
                  </span>
                </div>

                <div className="mt-2">
                  <ProgressBar value={fan.pwm} />
                </div>

                <p className="mt-3 text-[10px] text-gray-500">
                  Source: {fan.source || "Unknown"} · {fan.id || "Unknown ID"}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-gray-500">No fan sensors detected.</p>
        )}
      </Section>

      {/* CPU capabilities */}
      <Section
        title="Processor Capabilities"
        subtitle="Detected instruction sets and hardware features"
        icon={ShieldCheck}
      >
        <div className="flex flex-wrap gap-2">
          {supportedFlags.map((flag) => (
            <span
              key={flag}
              className="rounded-md border border-white/10 bg-[#101011] px-2.5 py-1.5 text-[10px] font-medium text-gray-300"
            >
              {flag.toUpperCase()}
            </span>
          ))}
        </div>

        <div className="mt-4 border-t border-white/5 pt-3">
          <InfoRow
            label="Virtualization"
            value={cpu?.virtualization ? "Supported" : "Not supported"}
          />
          <InfoRow
            label="Total CPU Flags"
            value={(cpu?.flags || "").split(/\s+/).filter(Boolean).length}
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
    </div>
  );
}

export default Processor;
