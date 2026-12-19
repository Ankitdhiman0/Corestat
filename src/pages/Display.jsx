import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Monitor,
  MonitorCheck,
  RefreshCw,
  Maximize2,
  Gauge,
  Scan,
  Sun,
  Cable,
  Cpu,
  CalendarDays,
  Fingerprint,
  Layers,
  CheckCircle2,
  CircleDot,
  Info,
  PanelTop,
  Smartphone,
} from "lucide-react";
import MainWireframe from "../components/wireframes/MainWireframe";

// Constants & Helpers

const TEXT = {
  lime: "text-lime",
  cyan: "text-cyan",
  violet: "text-violet",
  orange: "text-orange",
};

const formatValue = (value, suffix = "") => {
  if (value === null || value === undefined || value === "") {
    return "—";
  }

  return `${value}${suffix}`;
};

const formatDate = (date) => {
  if (!date?.year) return "Unknown";

  return date.week ? `Week ${date.week}, ${date.year}` : `${date.year}`;
};

function getModeRatio(width, height) {
  if (!width || !height) return "—";

  const ratio = width / height;

  if (Math.abs(ratio - 16 / 9) < 0.02) return "16:9";
  if (Math.abs(ratio - 16 / 10) < 0.02) return "16:10";
  if (Math.abs(ratio - 4 / 3) < 0.02) return "4:3";
  if (Math.abs(ratio - 5 / 4) < 0.02) return "5:4";
  if (Math.abs(ratio - 3 / 2) < 0.02) return "3:2";
  if (Math.abs(ratio - 21 / 9) < 0.02) return "21:9";
  if (Math.abs(ratio - 32 / 9) < 0.02) return "32:9";

  return `${width}:${height}`;
}

// Reusable Components (matched to Audio.jsx)

function Panel({
  title,
  subtitle,
  icon: Icon,
  children,
  action,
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

        {action && <div className="shrink-0">{action}</div>}
      </div>

      <div className={`min-w-0 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

function MetricCard({
  label,
  value,
  unit,
  description,
  icon: Icon,
  accent = "lime",
  surface = "panel",
}) {
  const bg =
    surface === "elevated"
      ? "rounded-md border border-line bg-elevated"
      : "rounded-lg border border-line bg-panel";

  return (
    <div
      className={`min-w-0 p-3 transition-colors hover:border-line-hover ${bg}`}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="truncate font-body text-[11px] font-medium text-mute">
          {label}
        </span>

        {Icon && <Icon size={14} className={TEXT[accent] || "text-mute"} />}
      </div>

      <div className="flex items-baseline gap-1.5">
        <span className="truncate font-mono text-lg font-semibold tracking-tight text-fg">
          {value}
        </span>

        {unit && (
          <span className="shrink-0 font-mono text-[10px] text-subtle">
            {unit}
          </span>
        )}
      </div>

      {description && (
        <p className="mt-2 truncate font-mono text-[9px] text-subtle">
          {description}
        </p>
      )}
    </div>
  );
}

function DetailRow({ label, value, mono = false, valueClass = "" }) {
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

function Status({ active, label }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-body text-[10px]">
      <span
        className={`size-1.5 rounded-full ${active ? "bg-lime" : "bg-subtle"}`}
      />

      <span className={active ? "text-lime" : "text-mute"}>{label}</span>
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

// Main Display Component

function Display() {
  const [displayData, setDisplayData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const fetchDisplayInfo = useCallback(async (manual = false) => {
    if (manual) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");

    try {
      const getInfo = window.corestat?.system?.getDisplay;

      if (typeof getInfo !== "function") {
        throw new Error(
          "Display API not found. Check your Electron preload configuration.",
        );
      }

      const result = await getInfo();

      if (!result || result.available === false) {
        throw new Error(
          result?.error || "Unable to detect display information.",
        );
      }

      setDisplayData(result);
    } catch (err) {
      console.error("[Corestat Display]", err);
      setError(err.message || "Failed to load display information.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDisplayInfo();

    // Display hardware information does not need constant polling.
  }, [fetchDisplayInfo]);

  const display = displayData?.primaryDisplay;
  const modes = display?.supportedModes || [];

  // Loading State

  if (loading) {
    return (
     <MainWireframe />
    );
  }

  // Error State

  if (error && !displayData) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-lg border border-line bg-panel p-6 text-center">
          <AlertTriangle size={22} className="mx-auto text-orange" />

          <h2 className="mt-3 font-display text-sm font-semibold text-fg">
            Display information unavailable
          </h2>

          <p className="mt-2 font-body text-[11px] text-mute">{error}</p>

          <button
            onClick={() => fetchDisplayInfo()}
            className="mt-5 inline-flex items-center gap-2 rounded-md bg-lime px-4 py-2 font-body text-[11px] font-semibold text-bg transition-opacity hover:opacity-90"
          >
            <RefreshCw size={12} />
            Retry detection
          </button>
        </div>
      </div>
    );
  }

  if (!display) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center p-6">
        <div className="w-full max-w-md">
          <EmptyState>
            <Monitor size={20} className="mx-auto mb-2 text-subtle" />
            No primary display detected.
          </EmptyState>
        </div>
      </div>
    );
  }

  const nativeRes = display.resolution || {};
  const resolution = display.currentResolution || {};
  const physical = display.physicalSize || {};

  // UI

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5">
      {/* PAGE HEADER */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-base font-semibold text-fg">
              Display
            </h1>

            <Tag color="lime">{displayData.count} DETECTED</Tag>
          </div>

          <p className="mt-0.5 font-body text-[10px] text-mute">
            Monitor specifications, panel information and display configuration.
          </p>
        </div>

        <button
          onClick={() => fetchDisplayInfo(true)}
          disabled={refreshing}
          className="flex h-7 items-center gap-2 rounded-md border border-line bg-panel px-3 font-body text-[10px] font-medium text-mute transition-colors hover:border-line-hover hover:text-lime disabled:opacity-50"
        >
          <RefreshCw size={12} className={refreshing ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {/* ERROR BANNER */}
      {error && (
        <div className="flex shrink-0 items-center gap-2 rounded-lg border border-orange/30 bg-orange/5 px-4 py-3 font-body text-[11px] text-orange">
          <AlertTriangle size={13} />
          Refresh failed: {error}. Showing previous information.
        </div>
      )}

      {/* PRIMARY DISPLAY */}
      <section className="min-w-0 shrink-0 overflow-hidden rounded-lg border border-line bg-panel">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-lime/5 text-lime">
              <Monitor size={19} />
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate font-display text-sm font-semibold text-fg">
                  {display.displayName || `Display ${display.id + 1}`}
                </h2>

                <Tag color="lime">PRIMARY</Tag>
              </div>

              <p className="mt-0.5 truncate font-mono text-[9px] text-subtle">
                {display.connection || "Unknown connection"} ·{" "}
                {display.vendor || display.vendorId || "Unknown vendor"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Status active={Boolean(display.connected)} label="Connected" />
            <Status active={Boolean(display.enabled)} label="Enabled" />
            <Status active={Boolean(display.builtIn)} label="Internal" />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-[1fr_1.2fr]">
          {/* DISPLAY VISUAL */}
          <div className="flex items-center justify-center rounded-md border border-line bg-elevated p-5">
            <div className="w-full max-w-75">
              <div className="relative mx-auto flex aspect-video w-full items-center justify-center rounded-md border border-line-hover bg-panel">
                <div className="absolute inset-1.5 rounded border border-lime/20 bg-lime/5" />

                <div className="relative text-center">
                  <Monitor size={24} className="mx-auto mb-2 text-lime" />

                  <p className="font-mono text-sm font-semibold text-fg">
                    {resolution.width || "—"} × {resolution.height || "—"}
                  </p>

                  <p className="mt-1 font-mono text-[9px] text-subtle">
                    {display.aspectRatio || "—"}
                    {display.refreshRate != null
                      ? ` · ${display.refreshRate} Hz`
                      : ""}
                  </p>
                </div>
              </div>

              <div className="mx-auto mt-1 h-2.5 w-1/3 rounded-b bg-line" />
              <div className="mx-auto h-1 w-1/2 rounded-full bg-line-hover" />

              <p className="mt-3 text-center font-mono text-[9px] text-subtle">
                DISPLAY {String(display.id + 1).padStart(2, "0")}
              </p>
            </div>
          </div>

          {/* MAIN SPECIFICATIONS */}
          <div className="grid grid-cols-2 content-center gap-3">
            <MetricCard
              label="Resolution"
              value={`${resolution.width || "—"} × ${resolution.height || "—"}`}
              description={display.aspectRatio || "Aspect ratio unavailable"}
              icon={Maximize2}
              accent="lime"
              surface="elevated"
            />

            <MetricCard
              label="Refresh Rate"
              value={formatValue(display.refreshRate)}
              unit={display.refreshRate != null ? "Hz" : ""}
              description={
                display.maxRefreshRate != null
                  ? `Max ${display.maxRefreshRate} Hz`
                  : "Current panel rate"
              }
              icon={Gauge}
              accent="cyan"
              surface="elevated"
            />

            <MetricCard
              label="Pixel Density"
              value={formatValue(display.ppi)}
              unit={display.ppi != null ? "PPI" : ""}
              description="Calculated pixels per inch"
              icon={Scan}
              accent="violet"
              surface="elevated"
            />

            <MetricCard
              label="Panel Size"
              value={formatValue(physical.diagonalInches)}
              unit={physical.diagonalInches != null ? "in" : ""}
              description={
                physical.widthCm && physical.heightCm
                  ? `${physical.widthCm} × ${physical.heightCm} cm`
                  : "Physical dimensions"
              }
              icon={Monitor}
              accent="orange"
              surface="elevated"
            />
          </div>
        </div>
      </section>

      {/* DISPLAY METRICS */}
      <section className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="Pixel Depth"
          value={formatValue(display.pixelDepth)}
          unit={display.pixelDepth != null ? "bpp" : ""}
          description="Bits per pixel"
          icon={Layers}
          accent="lime"
        />

        <MetricCard
          label="Color Depth"
          value={formatValue(display.colorDepth)}
          unit={display.colorDepth != null ? "bit" : ""}
          description="Bits per color channel"
          icon={Scan}
          accent="cyan"
        />

        <MetricCard
          label="Maximum Refresh"
          value={formatValue(display.maxRefreshRate)}
          unit={display.maxRefreshRate != null ? "Hz" : ""}
          description="Highest reported rate"
          icon={Gauge}
          accent="violet"
        />

        <MetricCard
          label="Brightness"
          value={formatValue(display.brightness?.percent)}
          unit={display.brightness?.percent != null ? "%" : ""}
          description={
            display.builtIn ? "Internal backlight level" : "Not reported"
          }
          icon={Sun}
          accent="orange"
        />
      </section>

      {/* HARDWARE DETAILS */}
      <section className="grid shrink-0 grid-cols-1 gap-3 lg:grid-cols-2">
        {/* PANEL INFORMATION */}
        <Panel
          title="Panel Information"
          subtitle="Manufacturer and EDID identification"
          icon={PanelTop}
        >
          <DetailRow label="Manufacturer" value={display.vendor} />
          <DetailRow label="Manufacturer ID" value={display.vendorId} mono />
          <DetailRow
            label="Panel Model"
            value={display.model || "Not reported"}
          />
          <DetailRow label="Product Code" value={display.productCode} mono />
          <DetailRow label="Serial Number" value={display.serialNumber} mono />
          <DetailRow
            label="Manufactured"
            value={formatDate(display.manufactured)}
          />
          <DetailRow label="EDID Version" value={display.edidVersion} mono />
          <DetailRow
            label="Digital Panel"
            value={
              display.digital == null
                ? "Unknown"
                : display.digital
                  ? "Yes"
                  : "No"
            }
            valueClass={
              display.digital === true
                ? "text-lime"
                : display.digital === false
                  ? "text-orange"
                  : ""
            }
          />
        </Panel>

        {/* PHYSICAL CONFIGURATION */}
        <Panel
          title="Physical Configuration"
          subtitle="Resolution, orientation and dimensions"
          icon={Maximize2}
        >
          <DetailRow
            label="Native Resolution"
            value={`${nativeRes.width || "—"} × ${nativeRes.height || "—"}`}
            mono
          />
          <DetailRow
            label="Current Resolution"
            value={`${resolution.width || "—"} × ${resolution.height || "—"}`}
            mono
          />
          <DetailRow label="Aspect Ratio" value={display.aspectRatio} mono />
          <DetailRow label="Orientation" value={display.orientation} />
          <DetailRow label="Rotation" value={display.rotation} />
          <DetailRow
            label="Physical Width"
            value={formatValue(physical.widthCm, " cm")}
            mono
          />
          <DetailRow
            label="Physical Height"
            value={formatValue(physical.heightCm, " cm")}
            mono
          />
          <DetailRow
            label="Pixel Density"
            value={formatValue(display.ppi, " PPI")}
            mono
          />
        </Panel>

        {/* CONNECTION & STATUS */}
        <Panel
          title="Connection & Status"
          subtitle="Display connector and runtime state"
          icon={Cable}
        >
          <DetailRow label="Connection" value={display.connection} mono />
          <DetailRow label="Connection Type" value={display.connectionType} />
          <DetailRow
            label="Display Position"
            value={
              display.position
                ? `${display.position.x}, ${display.position.y}`
                : "Unknown"
            }
            mono
          />
          <DetailRow
            label="Primary Display"
            value={display.main ? "Yes" : "No"}
            valueClass={display.main ? "text-lime" : ""}
          />
          <DetailRow
            label="Built-in Panel"
            value={display.builtIn ? "Yes" : "No"}
          />
          <DetailRow
            label="Connection Status"
            value={display.connected ? "Connected" : "Disconnected"}
            valueClass={display.connected ? "text-lime" : "text-orange"}
          />
          <DetailRow
            label="Display Enabled"
            value={
              display.enabled == null
                ? "Unknown"
                : display.enabled
                  ? "Enabled"
                  : "Disabled"
            }
            valueClass={
              display.enabled === true
                ? "text-lime"
                : display.enabled === false
                  ? "text-orange"
                  : ""
            }
          />
          <DetailRow
            label="Brightness"
            value={formatValue(display.brightness?.percent, "%")}
            mono
          />
        </Panel>

        {/* DETECTION SOURCES */}
        <Panel
          title="Detection Sources"
          subtitle="Active telemetry backends used for this display"
          icon={Cpu}
        >
          <div className="space-y-2">
            {[
              {
                name: "System Information",
                description: "General display hardware information",
                id: "systeminformation",
              },
              {
                name: "Linux DRM",
                description: "Kernel display connector and modes",
                id: "linux-drm",
              },
              {
                name: "EDID",
                description: "Monitor identification and panel metadata",
                id: "linux-edid",
              },
              {
                name: "Xrandr",
                description: "Active resolution and refresh information",
                id: "xrandr",
              },
              {
                name: "Windows WMI",
                description: "Monitor identification and brightness",
                id: "windows-wmi",
              },
              {
                name: "Windows Screen",
                description: "Active display configuration",
                id: "windows-screen",
              },
            ].map((source) => {
              const detected = (display.sources ?? []).includes(source.id);
              return (
                <div
                  key={source.id}
                  className="flex items-center justify-between gap-3 rounded-md bg-elevated px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="font-display text-[11px] font-semibold text-fg">
                      {source.name}
                    </p>

                    <p className="mt-0.5 truncate font-body text-[9px] text-subtle">
                      {source.description}
                    </p>
                  </div>

                  <Tag color={detected ? "lime" : "neutral"}>
                    {detected ? "DETECTED" : "N/A"}
                  </Tag>
                </div>
              );
            })}
          </div>
        </Panel>
      </section>

      {/* SUPPORTED DISPLAY MODES */}
      <Panel
        title="Supported Display Modes"
        subtitle="Available resolutions reported by the display driver"
        icon={Smartphone}
        action={<Tag color="cyan">{modes.length} modes</Tag>}
        bodyClassName="p-0"
      >
        {modes.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-line font-body text-[9px] text-subtle">
                  <th className="px-4 py-2.5 font-medium">#</th>
                  <th className="px-4 py-2.5 font-medium">Resolution</th>
                  <th className="px-4 py-2.5 font-medium">Refresh Rates</th>
                  <th className="px-4 py-2.5 font-medium">Aspect Ratio</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                </tr>
              </thead>

              <tbody>
                {modes.map((mode, index) => {
                  const active =
                    mode.width === resolution.width &&
                    mode.height === resolution.height;
                  const rates =
                    Array.isArray(mode.refreshRates) &&
                    mode.refreshRates.length > 0
                      ? mode.refreshRates.map((r) => `${r} Hz`).join(", ")
                      : "—";

                  return (
                    <tr
                      key={`${mode.width}-${mode.height}-${index}`}
                      className="border-b border-line/70 transition-colors last:border-0 hover:bg-white/2"
                    >
                      <td className="px-4 py-2.5 font-mono text-[9px] text-subtle">
                        {String(index + 1).padStart(2, "0")}
                      </td>

                      <td className="px-4 py-2.5 font-mono text-[10px] font-medium text-fg">
                        {mode.width} × {mode.height}
                      </td>

                      <td className="px-4 py-2.5 font-mono text-[9px] text-mute">
                        {rates}
                      </td>

                      <td className="px-4 py-2.5 font-mono text-[9px] text-mute">
                        {getModeRatio(mode.width, mode.height)}
                      </td>

                      <td className="px-4 py-2.5">
                        {active ? (
                          <Tag color="lime">ACTIVE</Tag>
                        ) : (
                          <span className="font-body text-[10px] text-subtle">
                            Available
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-4">
            <EmptyState>No supported display modes reported.</EmptyState>
          </div>
        )}
      </Panel>

      {/* FOOTER */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line py-3">
        <div className="flex items-center gap-2 font-body text-[10px] text-subtle">
          <Info size={12} className="text-lime" />
          Display hardware information provided by the operating system.
        </div>

        <span className="font-mono text-[9px] text-subtle">
          {(displayData.platform ?? "Unknown").toUpperCase()} ·{" "}
          {displayData.timestamp
            ? new Date(displayData.timestamp).toLocaleTimeString()
            : "—"}
        </span>
      </div>
    </div>
  );
}

export default Display;
