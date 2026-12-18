import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Thermometer,
  Fan,
  Zap,
  Gauge,
  Cpu,
  RefreshCw,
  CircuitBoard,
  Radio,
  AlertTriangle,
  CheckCircle2,
  CircleDot,
} from "lucide-react";

// --------------------------------------------------
// Config
// --------------------------------------------------

const REFRESH_INTERVAL = 1000;
const MAX_TEMP_BAR = 100; // °C that fills the bar completely

// --------------------------------------------------
// Helpers
// --------------------------------------------------

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

const clamp = (v, min = 0, max = 100) => Math.max(min, Math.min(v, max));

const getTemperatureStatus = (value) => {
  if (!isNum(value)) return "normal";
  if (value >= 85) return "critical";
  if (value >= 70) return "high";
  if (value >= 55) return "warm";
  return "normal";
};

const STATUS_TEXT = {
  normal: "text-lime",
  warm: "text-orange",
  high: "text-orange",
  critical: "text-danger",
};

const STATUS_BAR = {
  normal: "bg-lime",
  warm: "bg-orange",
  high: "bg-orange",
  critical: "bg-danger",
};

const TEXT = {
  lime: "text-lime",
  cyan: "text-cyan",
  violet: "text-violet",
  orange: "text-orange",
};

const getTypeIcon = (type) => {
  switch (type) {
    case "temperature":
      return Thermometer;
    case "fan":
      return Fan;
    case "voltage":
      return Zap;
    case "current":
      return Activity;
    case "power":
      return Gauge;
    default:
      return Radio;
  }
};

const formatValue = (value) =>
  isNum(value) ? Number(value.toFixed(2)).toString() : "--";

const getSensorGroup = (sensor) => {
  const name = sensor.name?.toLowerCase();

  if (name === "coretemp") return "Processor";
  if (name === "dell_smm") return "System";
  if (name === "acpitz") return "ACPI";
  if (name?.startsWith("bat")) return "Battery";

  return sensor.name || "Other";
};

const GROUP_ICONS = {
  Processor: Cpu,
  System: CircuitBoard,
  ACPI: Thermometer,
  Battery: Zap,
};

const panel = "rounded-lg border border-line bg-panel";

// --------------------------------------------------
// Reusable components
// --------------------------------------------------

function MetricCard({
  title,
  icon: Icon,
  value,
  subtitle,
  color = "lime",
  footer,
}) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={TEXT[color]}>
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
          className={`truncate font-mono text-xl font-semibold tracking-tight ${TEXT[color]}`}
        >
          {value}
        </span>
        {subtitle && (
          <span className="shrink-0 font-mono text-[9px] text-mute">
            {subtitle}
          </span>
        )}
      </div>

      {footer && (
        <div className="mt-2 truncate font-mono text-[9px] text-subtle">
          {footer}
        </div>
      )}
    </div>
  );
}

function InfoRow({ label, value, valueClass = "text-fg" }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line/70 px-4 py-2 last:border-0">
      <span className="font-body text-[10px] text-mute">{label}</span>
      <span
        className={`truncate text-right font-mono text-[10px] ${valueClass}`}
      >
        {value === null || value === undefined || value === "" ? "--" : value}
      </span>
    </div>
  );
}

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

function SensorRow({ sensor }) {
  const Icon = getTypeIcon(sensor.type);
  const isTemperature = sensor.type === "temperature";
  const status = isTemperature ? getTemperatureStatus(sensor.value) : "normal";

  return (
    <div className="px-4 py-2.5 transition-colors hover:bg-white/2">
      <div className="flex items-center gap-2.5">
        <div
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-elevated ${
            isTemperature ? "text-orange" : "text-mute"
          }`}
        >
          <Icon size={13} />
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate font-body text-[11px] font-medium text-fg">
            {sensor.label}
          </p>
          <p className="font-body text-[9px] capitalize text-subtle">
            {sensor.type}
          </p>
        </div>

        <div className="shrink-0 text-right">
          <p className="font-mono text-sm font-semibold tabular-nums text-fg">
            {formatValue(sensor.value)}
            <span className="ml-1 font-mono text-[9px] font-normal text-mute">
              {sensor.unit}
            </span>
          </p>

          {isTemperature && (
            <p
              className={`font-body text-[8px] font-semibold uppercase tracking-wider ${STATUS_TEXT[status]}`}
            >
              {status}
            </p>
          )}
        </div>
      </div>

      {isTemperature && isNum(sensor.value) && (
        <div className="ml-9.5 mt-2 h-1 overflow-hidden rounded-full bg-elevated">
          <div
            className={`h-full rounded-full transition-all duration-500 ${STATUS_BAR[status]}`}
            style={{ width: `${clamp((sensor.value / MAX_TEMP_BAR) * 100)}%` }}
          />
        </div>
      )}
    </div>
  );
}

// --------------------------------------------------
// Sensors
// --------------------------------------------------

function Sensors() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const fetchSensors = useCallback(async (manual = false) => {
    try {
      if (manual) setRefreshing(true);

      const result = await window?.corestat?.system?.getSensor();

      if (!result) throw new Error("No sensor data received.");

      setData(result);
      setError("");
    } catch (err) {
      console.error("Sensor fetch error:", err);
      setError("Unable to retrieve sensor information.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Chained timeout so slow requests never stack up
  useEffect(() => {
    let cancelled = false;
    let timer;

    const loop = async () => {
      await fetchSensors();
      if (!cancelled) timer = setTimeout(loop, REFRESH_INTERVAL);
    };
    loop();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [fetchSensors]);

  const sensors = useMemo(() => data?.sensors || [], [data]);

  const stats = useMemo(() => {
    const temperatures = sensors.filter(
      (s) => s.type === "temperature" && isNum(s.value),
    );
    const fans = sensors.filter((s) => s.type === "fan");
    const other = sensors.filter(
      (s) => !["temperature", "fan"].includes(s.type),
    );

    const coreTemps = temperatures.filter((s) => s.name === "coretemp");

    const highestTemperature = temperatures.length
      ? Math.max(...temperatures.map((s) => s.value))
      : null;

    const cpuTemperature =
      coreTemps.find((s) => s.label === "Package id 0")?.value ??
      (coreTemps.length ? Math.max(...coreTemps.map((s) => s.value)) : null);

    return {
      total: sensors.length,
      temperatures: temperatures.length,
      fans: fans.length,
      other: other.length,
      highestTemperature,
      cpuTemperature,
      critical: temperatures.filter(
        (s) => getTemperatureStatus(s.value) === "critical",
      ).length,
    };
  }, [sensors]);

  const groups = useMemo(() => {
    const grouped = {};
    sensors.forEach((sensor) => {
      const group = getSensorGroup(sensor);
      (grouped[group] ||= []).push(sensor);
    });
    return grouped;
  }, [sensors]);

  // ----------------------------------------------
  // States
  // ----------------------------------------------

  if (loading && !data) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-xs text-mute">
        <RefreshCw size={13} className="animate-spin" />
        Reading hardware sensors...
      </div>
    );
  }

  const unavailable = !data?.available;

  const cpuStatus = getTemperatureStatus(stats.cpuTemperature);
  const highStatus = getTemperatureStatus(stats.highestTemperature);

  // ----------------------------------------------
  // Render
  // ----------------------------------------------

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5">
      {/* HEADER */}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-base font-semibold text-fg">
            Sensors
          </h1>
          <p className="mt-0.5 font-body text-[10px] text-mute">
            Hardware temperatures, fan speeds and electrical readings
          </p>
        </div>

        <div className="flex items-center gap-3">
          {!unavailable && (
            <span className="flex items-center gap-1.5 font-body text-[9px] text-lime">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-lime" />
              LIVE
            </span>
          )}

          <button
            onClick={() => fetchSensors(true)}
            disabled={refreshing}
            className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-panel text-mute transition-colors hover:border-line-hover hover:text-lime disabled:opacity-50"
            title="Refresh sensors"
          >
            <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* ERROR (only when we have no better message to show) */}

      {error && !unavailable && (
        <div className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-xs text-danger">
          <AlertTriangle size={14} />
          {error} Showing the last successfully retrieved data.
        </div>
      )}

      {unavailable ? (
        <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3">
          <Activity size={26} className="text-subtle" />
          <h2 className="font-display text-sm font-semibold text-fg">
            Sensors unavailable
          </h2>
          <p className="font-body text-[11px] text-mute">
            {error ||
              "Your system is not currently providing hardware sensor readings."}
          </p>
        </div>
      ) : (
        <>
          {/* OVERVIEW CARDS */}

          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <MetricCard
              title="Total Sensors"
              icon={Activity}
              value={stats.total}
              color="lime"
              footer="Detected readings"
            />
            <MetricCard
              title="Temperatures"
              icon={Thermometer}
              value={stats.temperatures}
              color="orange"
              footer="Thermal readings"
            />
            <MetricCard
              title="Fan Sensors"
              icon={Fan}
              value={stats.fans}
              color="cyan"
              footer="Fan speed readings"
            />
            <MetricCard
              title="Other Readings"
              icon={Zap}
              value={stats.other}
              color="violet"
              footer="Voltage, current and power"
            />
          </section>

          {/* THERMAL + INFO */}

          <section className="grid grid-cols-1 gap-3 xl:grid-cols-3">
            <Panel
              title="Thermal Overview"
              subtitle="Current system temperature readings"
              className="xl:col-span-2"
              right={
                <span
                  className={`flex items-center gap-1.5 font-body text-[10px] ${
                    stats.critical > 0 ? "text-danger" : "text-lime"
                  }`}
                >
                  {stats.critical > 0 ? (
                    <AlertTriangle size={12} />
                  ) : (
                    <CheckCircle2 size={12} />
                  )}
                  {stats.critical > 0
                    ? `${stats.critical} critical reading${stats.critical > 1 ? "s" : ""}`
                    : "No critical readings"}
                </span>
              }
            >
              <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
                <div className="rounded-md border border-line bg-elevated/40 p-3">
                  <p className="font-body text-[9px] text-subtle">
                    CPU Package
                  </p>
                  <p
                    className={`mt-1 font-mono text-2xl font-semibold ${
                      stats.cpuTemperature == null
                        ? "text-fg"
                        : STATUS_TEXT[cpuStatus]
                    }`}
                  >
                    {stats.cpuTemperature != null
                      ? formatValue(stats.cpuTemperature)
                      : "--"}
                    <span className="ml-1 text-xs font-normal text-mute">
                      °C
                    </span>
                  </p>
                  <p className="mt-1 font-body text-[9px] text-subtle">
                    Processor temperature
                  </p>
                </div>

                <div className="rounded-md border border-line bg-elevated/40 p-3">
                  <p className="font-body text-[9px] text-subtle">
                    Highest Temperature
                  </p>
                  <p
                    className={`mt-1 font-mono text-2xl font-semibold ${
                      stats.highestTemperature == null
                        ? "text-fg"
                        : STATUS_TEXT[highStatus]
                    }`}
                  >
                    {stats.highestTemperature != null
                      ? formatValue(stats.highestTemperature)
                      : "--"}
                    <span className="ml-1 text-xs font-normal text-mute">
                      °C
                    </span>
                  </p>
                  <p className="mt-1 font-body text-[9px] text-subtle">
                    Across detected sensors
                  </p>
                </div>
              </div>
            </Panel>

            <Panel title="Sensor Information" subtitle="Monitoring details">
              <InfoRow label="Platform" value={data.platform} />
              <InfoRow
                label="Detected Sensors"
                value={data.count ?? stats.total}
              />
              <InfoRow label="Temperature Units" value="Celsius" />
              <InfoRow
                label="Update Interval"
                value={`${REFRESH_INTERVAL / 1000} second${REFRESH_INTERVAL === 1000 ? "" : "s"}`}
              />
              <InfoRow
                label="Status"
                value="Available"
                valueClass="text-lime"
              />
            </Panel>
          </section>

          {/* SENSOR GROUPS */}

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-sm font-semibold text-fg">
                  Hardware Sensors
                </h2>
                <p className="mt-0.5 font-body text-[10px] text-mute">
                  Individual readings reported by your hardware
                </p>
              </div>

              <span className="rounded-md border border-line bg-bg px-2 py-1 font-mono text-[9px] text-mute">
                {sensors.length} readings
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {Object.entries(groups).map(([group, items]) => {
                const GroupIcon = GROUP_ICONS[group] || Radio;

                return (
                  <div
                    key={group}
                    className={`min-w-0 overflow-hidden ${panel}`}
                  >
                    <div className="flex items-center justify-between border-b border-line px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-elevated text-lime">
                          <GroupIcon size={14} />
                        </div>

                        <div>
                          <h3 className="font-body text-[11px] font-semibold text-fg">
                            {group}
                          </h3>
                          <p className="font-body text-[9px] text-mute">
                            {items.length} sensor{items.length !== 1 ? "s" : ""}
                          </p>
                        </div>
                      </div>

                      <span className="font-mono text-[9px] text-subtle">
                        {items[0]?.name}
                      </span>
                    </div>

                    <div className="divide-y divide-line/60">
                      {items.map((sensor, index) => (
                        <SensorRow
                          key={`${sensor.name}-${sensor.label}-${index}`}
                          sensor={sensor}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

export default Sensors;
