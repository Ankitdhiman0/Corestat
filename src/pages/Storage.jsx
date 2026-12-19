import React, { useEffect, useMemo, useState } from "react";
import {
  HardDrive,
  Database,
  Download,
  Upload,
  Activity,
  AlertTriangle,
  RefreshCw,
  Gauge,
  CircleHelp,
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
import MainWireframe from "../components/wireframes/MainWireframe";

// Constants & Helpers

const POLL_INTERVAL = 1000;
const MAX_HISTORY = 300;

const TEXT = {
  lime: "text-lime",
  cyan: "text-cyan",
  violet: "text-violet",
  orange: "text-orange",
};

const formatBytes = (bytes = 0) => {
  if (!Number.isFinite(Number(bytes))) return "N/A";
  if (bytes === 0) return "0 B";

  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );

  return `${(bytes / Math.pow(1024, index)).toFixed(index >= 3 ? 2 : 1)} ${units[index]}`;
};

const formatSpeed = (bytes = 0) => {
  if (!Number.isFinite(Number(bytes))) return "N/A";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB/s`;
};

const formatPercent = (value) => {
  if (!Number.isFinite(Number(value))) return "N/A";
  return `${Number(value).toFixed(1)}%`;
};

const formatInterface = (drive) => {
  const interfaceType = drive.interfaceType || "Unknown";
  return interfaceType.toUpperCase();
};

const getHealth = (status) => {
  const value = String(status || "").toLowerCase();

  if (["ok", "healthy", "passed"].includes(value)) return "healthy";
  if (["bad", "failed", "error"].includes(value)) return "critical";

  return "unknown";
};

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

function Panel({
  title,
  subtitle,
  icon: Icon,
  right,
  children,
  className = "",
  bodyClassName = "p-4",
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

      <div className={`min-w-0 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

function StorageTooltip({ active, payload, label }) {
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
              {entry.name === "read" ? "Read" : "Write"}
            </span>
            <span className="font-mono text-[10px] font-semibold text-fg">
              {entry.value == null
                ? "N/A"
                : `${Number(entry.value).toFixed(2)} MB/s`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Main Storage Component

function Storage() {
  const [disk, setDisk] = useState(null);
  const [history, setHistory] = useState([]);
  const [range, setRange] = useState("1m");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  // Fetch disk information

  useEffect(() => {
    let active = true;
    let timer;

    const fetchDisk = async () => {
      try {
        const getDisk = window.corestat?.system?.getDisk;

        if (typeof getDisk !== "function") {
          throw new Error("Disk API is not available.");
        }

        const data = await getDisk();

        if (!active) return;

        setDisk(data);
        setError(null);
        setLastUpdated(new Date());
        setLoading(false);

        const activity = data.activity || {};

        const read = Number(activity.readBytesPerSec);
        const write = Number(activity.writeBytesPerSec);

        setHistory((previous) =>
          [
            ...previous,
            {
              timestamp: Date.now(),
              time: new Date().toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              }),
              read: Number.isFinite(read) ? read / (1024 * 1024) : null,
              write: Number.isFinite(write) ? write / (1024 * 1024) : null,
            },
          ].slice(-MAX_HISTORY),
        );
      } catch (err) {
        if (active) {
          setError(err.message || "Unable to retrieve disk information.");
          setLoading(false);
        }
      } finally {
        if (active) {
          timer = setTimeout(fetchDisk, POLL_INTERVAL);
        }
      }
    };

    fetchDisk();

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  // Derived storage information

  const drives = disk?.drives || [];
  const filesystems = disk?.filesystems || [];
  const devices = disk?.devices || [];
  const activity = disk?.activity || {};

  const storage = useMemo(() => {
    const total = drives.reduce(
      (sum, drive) => sum + (Number(drive.size) || 0),
      0,
    );

    const used = filesystems.reduce(
      (sum, fs) => sum + (Number(fs.used) || 0),
      0,
    );

    const available = filesystems.reduce(
      (sum, fs) => sum + (Number(fs.available) || 0),
      0,
    );

    const filesystemTotal = filesystems.reduce(
      (sum, fs) => sum + (Number(fs.size) || 0),
      0,
    );

    return {
      total,
      used,
      available,
      filesystemTotal,
      usage: filesystemTotal > 0 ? (used / filesystemTotal) * 100 : 0,
    };
  }, [drives, filesystems]);

  // History ranges

  const chartData = useMemo(() => {
    const limits = {
      "1m": 20,
      "5m": 100,
      "15m": 300,
    };

    return history.slice(-limits[range]);
  }, [history, range]);

  // UI

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-base font-semibold text-fg">
              Storage
            </h1>

            <Status
              active={!error}
              label={error ? "Connection error" : "Live monitoring"}
            />
          </div>

          <p className="mt-0.5 font-body text-[10px] text-mute">
            Physical drives, partitions and disk performance
          </p>
        </div>

        <button
          onClick={() => {
            setLoading(true);
            setError(null);
            setHistory([]);
            setDisk(null);
          }}
          disabled={loading && !disk}
          className="flex h-7 items-center gap-2 rounded-md border border-line bg-panel px-3 font-body text-[10px] font-medium text-mute transition-colors hover:border-line-hover hover:text-lime disabled:opacity-50"
          title="Refresh storage information"
        >
          <RefreshCw
            size={12}
            className={loading && !disk ? "animate-spin" : ""}
          />
          Refresh
        </button>
      </div>

      {/* Error */}
      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-orange/30 bg-orange/5 px-4 py-3 font-body text-[11px] text-orange">
          <AlertTriangle size={13} />
          {error}
        </div>
      )}

      {/* Loading */}
      {loading && !disk && <MainWireframe />}

      {/* Content */}
      {disk && (
        <>
          {/* Overview Cards */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {/* Total Capacity */}
            <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="font-body text-[11px] font-medium text-mute">
                  Total Capacity
                </span>
                <HardDrive size={14} className={TEXT.lime} />
              </div>

              <div className="flex items-end justify-between gap-2">
                <h2 className="truncate font-mono text-lg font-semibold tracking-tight text-fg">
                  {formatBytes(storage.total)}
                </h2>
                <span className="shrink-0 font-mono text-[9px] text-subtle">
                  {drives.length} physical drives
                </span>
              </div>

              <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-elevated">
                <div
                  className="h-full rounded-full bg-lime transition-all duration-500"
                  style={{
                    width: `${Math.min(
                      storage.total ? (storage.used / storage.total) * 100 : 0,
                      100,
                    )}%`,
                  }}
                />
              </div>

              <div className="mt-2 flex justify-between font-mono text-[9px] text-subtle">
                <span>Used {formatBytes(storage.used)}</span>
                <span>Free {formatBytes(storage.available)}</span>
              </div>
            </div>

            {/* Space Used */}
            <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="font-body text-[11px] font-medium text-mute">
                  Space Utilized
                </span>
                <Database size={14} className={TEXT.cyan} />
              </div>

              <h2 className="truncate font-mono text-lg font-semibold tracking-tight text-fg">
                {formatPercent(storage.usage)}
              </h2>

              <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-elevated">
                <div
                  className="h-full rounded-full bg-cyan transition-all duration-500"
                  style={{ width: `${Math.min(storage.usage, 100)}%` }}
                />
              </div>

              <div className="mt-2 flex justify-between font-mono text-[9px] text-subtle">
                <span>Across filesystems</span>
                <span>{filesystems.length} mounted volumes</span>
              </div>
            </div>

            {/* Read Speed */}
            <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="font-body text-[11px] font-medium text-mute">
                  Disk Read Rate
                </span>
                <Download size={14} className={TEXT.lime} />
              </div>

              <h2 className="truncate font-mono text-lg font-semibold tracking-tight text-lime">
                {formatSpeed(activity.readBytesPerSec)}
              </h2>

              <div className="mt-2 flex justify-between font-mono text-[9px] text-subtle">
                <span>Aggregate device reads</span>
                <span>{formatSpeed(activity.readBytesPerSec)}</span>
              </div>
            </div>

            {/* Write Speed */}
            <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="font-body text-[11px] font-medium text-mute">
                  Disk Write Rate
                </span>
                <Upload size={14} className={TEXT.violet} />
              </div>

              <h2 className="truncate font-mono text-lg font-semibold tracking-tight text-fg">
                {formatSpeed(activity.writeBytesPerSec)}
              </h2>

              <div className="mt-2 flex justify-between font-mono text-[9px] text-subtle">
                <span>Aggregate device writes</span>
                <span>{formatSpeed(activity.writeBytesPerSec)}</span>
              </div>
            </div>
          </section>

          {/* Physical Drives */}
          <Panel
            title="Physical Drives"
            subtitle="Detected block storage hardware"
            icon={HardDrive}
            right={<Tag color="cyan">{drives.length} detected</Tag>}
            bodyClassName="p-0"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-190 text-left">
                <thead>
                  <tr className="border-b border-line font-body text-[9px] text-subtle">
                    <th className="px-4 py-2.5 font-medium">Device</th>
                    <th className="px-4 py-2.5 font-medium">Model</th>
                    <th className="px-4 py-2.5 font-medium">Interface</th>
                    <th className="px-4 py-2.5 font-medium">Capacity</th>
                    <th className="px-4 py-2.5 font-medium">Temp</th>
                    <th className="px-4 py-2.5 font-medium">SMART</th>
                  </tr>
                </thead>

                <tbody>
                  {drives.map((drive, index) => {
                    const health = getHealth(drive.smartStatus);

                    return (
                      <tr
                        key={drive.device || index}
                        className="border-b border-line/70 transition-colors last:border-0 hover:bg-white/2"
                      >
                        <td className="px-4 py-2.5 font-mono text-[9px] text-lime">
                          {drive.device || "Unknown"}
                        </td>

                        <td className="px-4 py-2.5 font-body text-[10px] font-medium text-fg">
                          {drive.name || "Unknown"}
                        </td>

                        <td className="px-4 py-2.5 font-mono text-[9px] text-mute">
                          {formatInterface(drive)}
                        </td>

                        <td className="px-4 py-2.5 font-mono text-[9px] text-fg">
                          {formatBytes(drive.size)}
                        </td>

                        <td className="px-4 py-2.5 font-mono text-[9px] text-mute">
                          {Number.isFinite(drive.temperature)
                            ? `${drive.temperature}°C`
                            : "N/A"}
                        </td>

                        <td className="px-4 py-2.5">
                          <span
                            className={`inline-flex items-center gap-1.5 font-body text-[10px] ${
                              health === "healthy"
                                ? "text-lime"
                                : health === "critical"
                                  ? "text-orange"
                                  : "text-subtle"
                            }`}
                          >
                            <span className="size-1.5 rounded-full bg-current" />
                            {health === "healthy"
                              ? "Healthy"
                              : health === "critical"
                                ? "Critical"
                                : "Unknown"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}

                  {drives.length === 0 && (
                    <tr>
                      <td
                        colSpan="6"
                        className="p-6 text-center font-body text-[10px] text-subtle"
                      >
                        No physical drives detected.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Panel>

          {/* Partitions */}
          <Panel
            title="Partitions & Mount Points"
            subtitle="Mounted volumes and filesystem capacity"
            icon={Database}
            right={<Tag color="cyan">{filesystems.length} filesystems</Tag>}
            bodyClassName="p-0"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-190 text-left">
                <thead>
                  <tr className="border-b border-line font-body text-[9px] text-subtle">
                    <th className="px-4 py-2.5 font-medium">Mount Point</th>
                    <th className="px-4 py-2.5 font-medium">Partition</th>
                    <th className="px-4 py-2.5 font-medium">Filesystem</th>
                    <th className="px-4 py-2.5 font-medium">Used</th>
                    <th className="px-4 py-2.5 font-medium">Available</th>
                    <th className="px-4 py-2.5 font-medium">Size</th>
                    <th className="px-4 py-2.5 font-medium">Utilization</th>
                  </tr>
                </thead>

                <tbody>
                  {filesystems.map((fs, index) => (
                    <tr
                      key={`${fs.mount}-${index}`}
                      className="border-b border-line/70 transition-colors last:border-0 hover:bg-white/2"
                    >
                      <td className="px-4 py-2.5 font-mono text-[9px] text-lime">
                        {fs.mount}
                      </td>

                      <td className="px-4 py-2.5 font-mono text-[9px] text-mute">
                        {fs.fs}
                      </td>

                      <td className="px-4 py-2.5 font-mono text-[9px] text-mute">
                        {fs.type} · {fs.readOnly ? "RO" : "RW"}
                      </td>

                      <td className="px-4 py-2.5 font-mono text-[9px] text-fg">
                        {formatBytes(fs.used)}
                      </td>

                      <td className="px-4 py-2.5 font-mono text-[9px] text-fg">
                        {formatBytes(fs.available)}
                      </td>

                      <td className="px-4 py-2.5 font-mono text-[9px] text-fg">
                        {formatBytes(fs.size)}
                      </td>

                      <td className="min-w-32.5 px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-elevated">
                            <div
                              className={`h-full rounded-full ${
                                fs.usePercent >= 90
                                  ? "bg-orange"
                                  : fs.usePercent >= 75
                                    ? "bg-cyan"
                                    : "bg-lime"
                              }`}
                              style={{
                                width: `${Math.min(Math.max(fs.usePercent || 0, 0), 100)}%`,
                              }}
                            />
                          </div>

                          <span className="font-mono text-[9px] text-mute">
                            {formatPercent(fs.usePercent)}
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}

                  {filesystems.length === 0 && (
                    <tr>
                      <td
                        colSpan="7"
                        className="p-6 text-center font-body text-[10px] text-subtle"
                      >
                        No mounted filesystems found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Panel>

          {/* Disk I/O History */}
          <Panel
            title="Disk I/O Throughput History"
            subtitle="Aggregate read/write throughput over time"
            icon={Activity}
            right={
              <div className="flex rounded-md border border-line bg-elevated p-0.5">
                {["1m", "5m", "15m"].map((item) => (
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
                <span className="flex items-center gap-1.5 font-body text-[10px] text-mute">
                  <span
                    className="h-2 w-2 rounded-sm"
                    style={{ backgroundColor: "#c8ff3d" }}
                  />
                  Read
                </span>

                <span className="flex items-center gap-1.5 font-body text-[10px] text-mute">
                  <span
                    className="h-2 w-2 rounded-sm"
                    style={{ backgroundColor: "#60a5fa" }}
                  />
                  Write
                </span>
              </div>

              <span className="font-mono text-[9px] text-subtle">
                {chartData.length} samples
              </span>
            </div>

            <div className="h-65 w-full">
              {chartData.length > 1 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={chartData}
                    margin={{
                      top: 5,
                      right: 5,
                      left: -15,
                      bottom: 0,
                    }}
                  >
                    <defs>
                      <linearGradient
                        id="readGradient"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          stopColor="#c8ff3d"
                          stopOpacity={0.2}
                        />
                        <stop
                          offset="95%"
                          stopColor="#c8ff3d"
                          stopOpacity={0}
                        />
                      </linearGradient>

                      <linearGradient
                        id="writeGradient"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          stopColor="#60a5fa"
                          stopOpacity={0.15}
                        />
                        <stop
                          offset="95%"
                          stopColor="#60a5fa"
                          stopOpacity={0}
                        />
                      </linearGradient>
                    </defs>

                    <CartesianGrid
                      stroke="#ffffff0c"
                      strokeDasharray="3 4"
                      vertical={false}
                    />

                    <XAxis
                      dataKey="time"
                      tick={{ fill: "#777", fontSize: 9 }}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={30}
                    />

                    <YAxis
                      tick={{ fill: "#777", fontSize: 9 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(value) => `${value.toFixed(0)}`}
                      width={40}
                      label={{
                        value: "MB/s",
                        angle: -90,
                        position: "insideLeft",
                        fill: "#777",
                        fontSize: 9,
                      }}
                    />

                    <Tooltip content={<StorageTooltip />} />

                    <Area
                      type="monotone"
                      dataKey="read"
                      stroke="#c8ff3d"
                      strokeWidth={1.5}
                      fill="url(#readGradient)"
                      connectNulls={false}
                      isAnimationActive={false}
                      dot={false}
                    />

                    <Area
                      type="monotone"
                      dataKey="write"
                      stroke="#60a5fa"
                      strokeWidth={1.5}
                      fill="url(#writeGradient)"
                      connectNulls={false}
                      isAnimationActive={false}
                      dot={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 font-body text-[10px] text-subtle">
                  <Activity size={20} className="text-subtle" />
                  <span>Collecting disk performance data...</span>
                </div>
              )}
            </div>
          </Panel>

          {/* Additional Statistics */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
              <div className="flex items-center justify-between gap-2">
                <span className="font-body text-[11px] font-medium text-mute">
                  Read IOPS
                </span>
                <Activity size={14} className={TEXT.lime} />
              </div>
              <p className="mt-3 font-mono text-lg font-semibold tracking-tight text-fg">
                {Number.isFinite(activity.readIOPS)
                  ? activity.readIOPS.toFixed(0)
                  : "N/A"}
              </p>
            </div>

            <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
              <div className="flex items-center justify-between gap-2">
                <span className="font-body text-[11px] font-medium text-mute">
                  Write IOPS
                </span>
                <Activity size={14} className={TEXT.cyan} />
              </div>
              <p className="mt-3 font-mono text-lg font-semibold tracking-tight text-fg">
                {Number.isFinite(activity.writeIOPS)
                  ? activity.writeIOPS.toFixed(0)
                  : "N/A"}
              </p>
            </div>

            <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
              <div className="flex items-center justify-between gap-2">
                <span className="font-body text-[11px] font-medium text-mute">
                  Disk Busy
                </span>
                <Gauge size={14} className={TEXT.orange} />
              </div>
              <p className="mt-3 font-mono text-lg font-semibold tracking-tight text-fg">
                {formatPercent(activity.busyPercent)}
              </p>
            </div>

            <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
              <div className="flex items-center justify-between gap-2">
                <span className="font-body text-[11px] font-medium text-mute">
                  Detected Devices
                </span>
                <HardDrive size={14} className={TEXT.violet} />
              </div>
              <p className="mt-3 font-mono text-lg font-semibold tracking-tight text-fg">
                {devices.length}
              </p>
            </div>
          </section>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-3">
            <div className="flex items-center gap-2 font-body text-[10px] text-subtle">
              <CircleHelp size={12} className="text-lime" />
              Disk statistics provided by systeminformation
            </div>

            <span className="font-mono text-[9px] text-subtle">
              {lastUpdated
                ? `Last updated ${lastUpdated.toLocaleTimeString()}`
                : "Waiting for data"}
              {" · "}3s refresh interval
            </span>
          </div>
        </>
      )}
    </div>
  );
}

export default Storage;
