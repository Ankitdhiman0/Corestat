import React, { useEffect, useMemo, useState } from "react";
import {
  HardDrive,
  Database,
  Download,
  Upload,
  Activity,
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

const POLL_INTERVAL = 1000;
const MAX_HISTORY = 300;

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

function Storage() {
  const [disk, setDisk] = useState(null);
  const [history, setHistory] = useState([]);
  const [range, setRange] = useState("1m");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  // --------------------------------------------------
  // Fetch disk information
  // --------------------------------------------------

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

  // --------------------------------------------------
  // Derived storage information
  // --------------------------------------------------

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

  // --------------------------------------------------
  // History ranges
  // --------------------------------------------------

  const chartData = useMemo(() => {
    const limits = {
      "1m": 20,
      "5m": 100,
      "15m": 300,
    };

    return history.slice(-limits[range]);
  }, [history, range]);

  // --------------------------------------------------
  // UI
  // --------------------------------------------------

  return (
    <div className="w-full min-h-full bg-[#0c0c0d] text-[#f3efe8] p-5 lg:p-6 space-y-5">
      {/* Header */}

      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Storage</h1>
          <p className="text-xs text-[#77777e] mt-1">
            Physical drives, partitions and disk performance
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2 text-[10px] text-[#77777e]">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                error ? "bg-red-400" : "bg-lime"
              }`}
            />
            {error ? "Connection error" : "Live monitoring"}
          </div>

          <button
            onClick={() => {
              setLoading(true);
              setError(null);
              setHistory([]);
              setDisk(null);
            }}
            className="p-2 rounded-lg border border-[#29292c] hover:bg-[#1b1b1d] transition-colors"
            title="Refresh storage information"
          >
            <RefreshCw size={15} className="text-[#a1a1aa]" />
          </button>
        </div>
      </div>

      {/* Error */}

      {error && (
        <div className="p-3 rounded-lg border border-red-500/20 bg-red-500/5 text-red-400 text-xs">
          {error}
        </div>
      )}

      {/* Loading */}

      {loading && !disk && (
        <div className="flex min-h-[50vh] items-center justify-center text-sm text-gray-500">
          Loading Storage information...
        </div>
      )}

      {/* Overview Cards */}

      {disk && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {/* Total Capacity */}

            <div className="bg-[#171719] border border-[#29292c] rounded-xl p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-[#85858b]">
                  Total Capacity
                </span>
                <HardDrive size={14} className="text-[#77777e]" />
              </div>

              <div className="flex items-end justify-between mt-3">
                <h2 className="text-xl font-semibold font-mono">
                  {formatBytes(storage.total)}
                </h2>
                <span className="text-[9px] text-[#77777e]">
                  {drives.length} physical drives
                </span>
              </div>

              <div className="h-1.5 bg-[#29292c] rounded-full mt-3 overflow-hidden">
                <div
                  className="h-full bg-lime rounded-full"
                  style={{
                    width: `${Math.min(storage.total ? (storage.used / storage.total) * 100 : 0, 100)}%`,
                  }}
                />
              </div>

              <div className="flex justify-between mt-2 text-[9px] text-[#77777e]">
                <span>Used {formatBytes(storage.used)}</span>
                <span>Free {formatBytes(storage.available)}</span>
              </div>
            </div>

            {/* Space Used */}

            <div className="bg-[#171719] border border-[#29292c] rounded-xl p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-[#85858b]">
                  Space Utilized
                </span>
                <Database size={14} className="text-[#77777e]" />
              </div>

              <h2 className="text-xl font-semibold font-mono mt-3">
                {formatPercent(storage.usage)}
              </h2>

              <div className="h-1.5 bg-[#29292c] rounded-full mt-3 overflow-hidden">
                <div
                  className="h-full bg-[#f3efe8] rounded-full"
                  style={{ width: `${Math.min(storage.usage, 100)}%` }}
                />
              </div>

              <div className="flex justify-between mt-2 text-[9px] text-[#77777e]">
                <span>Across filesystems</span>
                <span>{filesystems.length} mounted volumes</span>
              </div>
            </div>

            {/* Read Speed */}

            <div className="bg-[#171719] border border-[#29292c] rounded-xl p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-[#85858b]">
                  Disk Read Rate
                </span>
                <Download size={14} className="text-[#77777e]" />
              </div>

              <h2 className="text-xl font-semibold font-mono mt-3 text-lime">
                {formatSpeed(activity.readBytesPerSec)}
              </h2>

              <div className="flex justify-between mt-4 text-[9px] text-[#77777e]">
                <span>Aggregate device reads</span>
                <span>{formatSpeed(activity.readBytesPerSec)}</span>
              </div>
            </div>

            {/* Write Speed */}

            <div className="bg-[#171719] border border-[#29292c] rounded-xl p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-[#85858b]">
                  Disk Write Rate
                </span>
                <Upload size={14} className="text-[#77777e]" />
              </div>

              <h2 className="text-xl font-semibold font-mono mt-3 text-[#f3efe8]">
                {formatSpeed(activity.writeBytesPerSec)}
              </h2>

              <div className="flex justify-between mt-4 text-[9px] text-[#77777e]">
                <span>Aggregate device writes</span>
                <span>{formatSpeed(activity.writeBytesPerSec)}</span>
              </div>
            </div>
          </div>

          {/* Physical Drives */}

          <section className="bg-[#171719] border border-[#29292c] rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#29292c]">
              <h3 className="text-sm font-semibold">Physical Drives</h3>
              <span className="text-[10px] text-[#77777e]">
                {drives.length} detected
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-190 text-left">
                <thead>
                  <tr className="text-[9px] text-[#77777e] border-b border-[#29292c]">
                    <th className="px-4 py-3 font-medium">Device</th>
                    <th className="px-4 py-3 font-medium">Model</th>
                    <th className="px-4 py-3 font-medium">Interface</th>
                    <th className="px-4 py-3 font-medium">Capacity</th>
                    <th className="px-4 py-3 font-medium">Temp</th>
                    <th className="px-4 py-3 font-medium">SMART</th>
                  </tr>
                </thead>

                <tbody>
                  {drives.map((drive, index) => {
                    const health = getHealth(drive.smartStatus);

                    return (
                      <tr
                        key={drive.device || index}
                        className="border-b last:border-0 border-[#29292c] hover:bg-[#1d1d20] transition-colors text-[10px]"
                      >
                        <td className="px-4 py-3 font-mono text-lime">
                          {drive.device || "Unknown"}
                        </td>

                        <td className="px-4 py-3 text-[#dedee1]">
                          {drive.name || "Unknown"}
                        </td>

                        <td className="px-4 py-3 text-[#a1a1aa]">
                          {formatInterface(drive)}
                        </td>

                        <td className="px-4 py-3 font-mono">
                          {formatBytes(drive.size)}
                        </td>

                        <td className="px-4 py-3 text-[#a1a1aa]">
                          {Number.isFinite(drive.temperature)
                            ? `${drive.temperature}°C`
                            : "N/A"}
                        </td>

                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1.5 ${
                              health === "healthy"
                                ? "text-lime"
                                : health === "critical"
                                  ? "text-red-400"
                                  : "text-[#85858b]"
                            }`}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-current" />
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
                        className="p-6 text-center text-xs text-[#77777e]"
                      >
                        No physical drives detected.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Partitions */}

          <section className="bg-[#171719] border border-[#29292c] rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#29292c]">
              <h3 className="text-sm font-semibold">
                Partitions & Mount Points
              </h3>
              <span className="text-[10px] text-[#77777e]">
                {filesystems.length} filesystems
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-190 text-left">
                <thead>
                  <tr className="text-[9px] text-[#77777e] border-b border-[#29292c]">
                    <th className="px-4 py-3 font-medium">Mount Point</th>
                    <th className="px-4 py-3 font-medium">Partition</th>
                    <th className="px-4 py-3 font-medium">Filesystem</th>
                    <th className="px-4 py-3 font-medium">Used</th>
                    <th className="px-4 py-3 font-medium">Available</th>
                    <th className="px-4 py-3 font-medium">Size</th>
                    <th className="px-4 py-3 font-medium">Utilization</th>
                  </tr>
                </thead>

                <tbody>
                  {filesystems.map((fs, index) => (
                    <tr
                      key={`${fs.mount}-${index}`}
                      className="border-b last:border-0 border-[#29292c] hover:bg-[#1d1d20] transition-colors text-[10px]"
                    >
                      <td className="px-4 py-3 font-mono text-lime">
                        {fs.mount}
                      </td>

                      <td className="px-4 py-3 font-mono text-[#a1a1aa]">
                        {fs.fs}
                      </td>

                      <td className="px-4 py-3 text-[#a1a1aa]">
                        {fs.type} · {fs.readOnly ? "RO" : "RW"}
                      </td>

                      <td className="px-4 py-3 font-mono">
                        {formatBytes(fs.used)}
                      </td>

                      <td className="px-4 py-3 font-mono">
                        {formatBytes(fs.available)}
                      </td>

                      <td className="px-4 py-3 font-mono">
                        {formatBytes(fs.size)}
                      </td>

                      <td className="px-4 py-3 min-w-32.5">
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-1.5 bg-[#303034] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                fs.usePercent >= 90
                                  ? "bg-red-400"
                                  : fs.usePercent >= 75
                                    ? "bg-orange-400"
                                    : "bg-lime"
                              }`}
                              style={{
                                width: `${Math.min(Math.max(fs.usePercent || 0, 0), 100)}%`,
                              }}
                            />
                          </div>

                          <span className="font-mono text-[#a1a1aa]">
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
                        className="p-6 text-center text-xs text-[#77777e]"
                      >
                        No mounted filesystems found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Disk I/O History */}

          <section className="bg-[#171719] border border-[#29292c] rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div>
                <h3 className="text-sm font-semibold">
                  Disk I/O Throughput History
                </h3>
                <p className="text-[10px] text-[#77777e] mt-1">
                  Aggregate read/write throughput over time
                </p>
              </div>

              <div className="flex items-center gap-4 text-[10px]">
                <span className="flex items-center gap-1.5 text-[#a1a1aa]">
                  <span className="w-2 h-2 rounded-sm bg-lime" />
                  Read
                </span>

                <span className="flex items-center gap-1.5 text-[#a1a1aa]">
                  <span className="w-2 h-2 rounded-sm bg-[#60a5fa]" />
                  Write
                </span>

                <div className="flex bg-[#101012] border border-[#29292c] rounded-md p-0.5">
                  {["1m", "5m", "15m"].map((item) => (
                    <button
                      key={item}
                      onClick={() => setRange(item)}
                      className={`px-2.5 py-1 rounded text-[9px] transition-colors ${
                        range === item
                          ? "bg-[#29292c] text-lime"
                          : "text-[#77777e] hover:text-white"
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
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
                      stroke="#29292c"
                      strokeDasharray="3 4"
                      vertical={false}
                    />

                    <XAxis
                      dataKey="time"
                      tick={{ fill: "#77777e", fontSize: 9 }}
                      axisLine={{ stroke: "#29292c" }}
                      tickLine={false}
                      minTickGap={30}
                    />

                    <YAxis
                      tick={{ fill: "#77777e", fontSize: 9 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(value) => `${value.toFixed(0)}`}
                      width={40}
                      label={{
                        value: "MB/s",
                        angle: -90,
                        position: "insideLeft",
                        fill: "#77777e",
                        fontSize: 9,
                      }}
                    />

                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#101012",
                        border: "1px solid #38383d",
                        borderRadius: "8px",
                        fontSize: "10px",
                      }}
                      labelStyle={{ color: "#a1a1aa" }}
                      formatter={(value, name) => [
                        value == null ? "N/A" : `${value.toFixed(2)} MB/s`,
                        name === "read" ? "Read" : "Write",
                      ]}
                    />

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
                <div className="h-full flex flex-col items-center justify-center gap-2 text-[#77777e]">
                  <Activity size={22} />
                  <span className="text-xs">
                    Collecting disk performance data...
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* Additional Statistics */}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-[#171719] border border-[#29292c] rounded-xl p-3">
              <div className="flex items-center gap-2 text-[#77777e] text-[10px]">
                <Activity size={13} />
                Read IOPS
              </div>
              <p className="font-mono text-sm mt-2">
                {Number.isFinite(activity.readIOPS)
                  ? activity.readIOPS.toFixed(0)
                  : "N/A"}
              </p>
            </div>

            <div className="bg-[#171719] border border-[#29292c] rounded-xl p-3">
              <div className="flex items-center gap-2 text-[#77777e] text-[10px]">
                <Activity size={13} />
                Write IOPS
              </div>
              <p className="font-mono text-sm mt-2">
                {Number.isFinite(activity.writeIOPS)
                  ? activity.writeIOPS.toFixed(0)
                  : "N/A"}
              </p>
            </div>

            <div className="bg-[#171719] border border-[#29292c] rounded-xl p-3">
              <div className="flex items-center gap-2 text-[#77777e] text-[10px]">
                <Gauge size={13} />
                Disk Busy
              </div>
              <p className="font-mono text-sm mt-2">
                {formatPercent(activity.busyPercent)}
              </p>
            </div>

            <div className="bg-[#171719] border border-[#29292c] rounded-xl p-3">
              <div className="flex items-center gap-2 text-[#77777e] text-[10px]">
                <HardDrive size={13} />
                Detected Devices
              </div>
              <p className="font-mono text-sm mt-2">{devices.length}</p>
            </div>
          </div>

          {/* Footer */}

          <div className="flex flex-wrap items-center justify-between gap-2 text-[9px] text-[#626269] pb-2">
            <span className="flex items-center gap-1.5">
              <CircleHelp size={11} />
              Disk statistics provided by systeminformation
            </span>

            <span>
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
