import { useCallback, useEffect, useState } from "react";
import {
  CalendarClock,
  Check,
  Clock3,
  Copy,
  Cpu,
  Fingerprint,
  Globe2,
  HardDrive,
  Info,
  Laptop,
  RefreshCw,
  Server,
  Terminal,
  AlertTriangle,
  CircleDot,
} from "lucide-react";

// --------------------------------------------------
// Helpers
// --------------------------------------------------

const isNum = (v) =>
  v !== null && v !== undefined && Number.isFinite(Number(v));

const formatUptime = (seconds) => {
  if (!isNum(seconds)) return "--";

  const total = Math.max(0, Math.floor(Number(seconds)));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours || days) parts.push(`${hours}h`);
  if (minutes || hours || days) parts.push(`${minutes}m`);
  parts.push(`${secs}s`);

  return parts.join(" ");
};

const formatDate = (timestamp) => {
  if (!timestamp) return "--";

  const date = new Date(timestamp * 1000);
  if (Number.isNaN(date.getTime())) return "--";

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(date);
};

const show = (value) =>
  value === null || value === undefined || value === "" ? "--" : String(value);

const panel = "rounded-lg border border-line bg-panel";

// --------------------------------------------------
// Reusable components
// --------------------------------------------------

function Panel({
  title,
  subtitle,
  icon: Icon,
  right,
  children,
  className = "",
}) {
  return (
    <div className={`min-w-0 overflow-hidden ${panel} ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex items-center gap-2.5">
          {Icon && (
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-elevated text-lime">
              <Icon size={14} />
            </div>
          )}
          <div>
            <h2 className="font-display text-sm font-semibold text-fg">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 font-body text-[10px] text-mute">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

function MetricCard({ title, icon: Icon, value, footer, color = "text-lime" }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={color}>
            <Icon size={14} />
          </span>
          <span className="font-body text-[11px] font-medium text-mute">
            {title}
          </span>
        </div>
        <CircleDot size={11} className="text-subtle" />
      </div>

      <div
        className={`truncate font-mono text-xl font-semibold tracking-tight ${color}`}
        title={String(value)}
      >
        {value}
      </div>

      {footer && (
        <div className="mt-2 truncate font-mono text-[9px] text-subtle">
          {footer}
        </div>
      )}
    </div>
  );
}

function DetailRow({ label, value, mono = false }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 border-b border-line/70 px-4 py-2 last:border-0 hover:bg-white/2">
      <span className="shrink-0 font-body text-[10px] text-mute">{label}</span>
      <span
        className={`truncate text-right text-fg ${
          mono ? "font-mono text-[9px]" : "font-body text-[10px] font-medium"
        }`}
        title={value == null ? "" : String(value)}
      >
        {show(value)}
      </span>
    </div>
  );
}

// --------------------------------------------------
// System
// --------------------------------------------------

function System() {
  const [system, setSystem] = useState(null);
  const [fetchedAt, setFetchedAt] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const fetchSystem = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);

      const getSystem = window?.corestat?.system?.getSystem;

      if (typeof getSystem !== "function") {
        throw new Error(
          "System API is unavailable. Check your Electron preload.js bridge.",
        );
      }

      const result = await getSystem();

      if (!result || typeof result !== "object") {
        throw new Error("Invalid system information received.");
      }

      setSystem(result);
      setFetchedAt(Date.now());
      setError("");
    } catch (err) {
      console.error("System fetch error:", err);
      setError(err.message || "Unable to load system information.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchSystem();
  }, [fetchSystem]);

  // Local 1s clock so uptime ticks without calling the backend
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const copyUUID = async () => {
    if (!system?.uuid) return;

    try {
      await navigator.clipboard.writeText(system.uuid);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      console.error("UUID copy failed:", err);
    }
  };

  // ----------------------------------------------
  // States
  // ----------------------------------------------

  if (loading && !system) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-xs text-mute">
        <RefreshCw size={13} className="animate-spin" />
        Reading system information...
      </div>
    );
  }

  if (error && !system) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3">
        <AlertTriangle size={22} className="text-danger" />
        <h2 className="font-display text-sm font-semibold text-fg">
          Unable to load system information
        </h2>
        <p className="max-w-md text-center font-body text-[11px] text-mute">
          {error}
        </p>
        <button
          onClick={() => fetchSystem()}
          className="flex items-center gap-1.5 rounded-md bg-lime px-3 py-1.5 font-body text-[11px] font-semibold text-black transition hover:opacity-90"
        >
          <RefreshCw size={12} />
          Try again
        </button>
      </div>
    );
  }

  // ----------------------------------------------
  // Derived values
  // ----------------------------------------------

  const uptime = isNum(system?.uptime)
    ? system.uptime + (now - fetchedAt) / 1000
    : null;

  const osName = show(system?.operatingSystem);
  const osRelease = system?.release
    ? `${system.operatingSystem} ${system.release}`
    : osName;

  const machineType =
    system?.virtual === true
      ? "Virtual machine"
      : system?.virtual === false
        ? "Physical machine"
        : null;

  // ----------------------------------------------
  // Render
  // ----------------------------------------------

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5">
      {/* HEADER */}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-base font-semibold text-fg">
            System
          </h1>
          <p className="mt-0.5 font-body text-[10px] text-mute">
            Operating system, device identity and system details
          </p>
        </div>

        <button
          onClick={() => fetchSystem(true)}
          disabled={refreshing}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-panel text-mute transition-colors hover:border-line-hover hover:text-lime disabled:opacity-50"
          title="Refresh system information"
        >
          <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />
        </button>
      </div>

      {error && system && (
        <div className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-xs text-danger">
          <AlertTriangle size={14} />
          Refresh failed. Showing the last successfully loaded information.
        </div>
      )}

      {/* BANNER */}

      <section className={`${panel} p-4`}>
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-elevated text-lime">
            <Laptop size={22} strokeWidth={1.5} />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-lime/10 px-2 py-0.5 font-body text-[9px] font-semibold uppercase tracking-wide text-lime">
                {system?.platform || "Unknown platform"}
              </span>
              <span className="rounded-full bg-elevated px-2 py-0.5 font-body text-[9px] font-medium text-mute">
                {machineType || "Machine type unknown"}
              </span>
            </div>

            <h2 className="mt-1.5 truncate font-display text-sm font-semibold text-fg">
              {system?.manufacturer || "Unknown Manufacturer"}{" "}
              {system?.model || "System"}
            </h2>

            <p className="mt-0.5 truncate font-body text-[10px] text-mute">
              {osRelease}
              {system?.architecture && ` · ${system.architecture}`}
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-line pt-3 sm:grid-cols-3">
          <div className="min-w-0">
            <p className="font-body text-[9px] text-subtle">Hostname</p>
            <p className="mt-1 truncate font-mono text-[11px] font-semibold text-fg">
              {show(system?.hostname)}
            </p>
          </div>
          <div className="min-w-0">
            <p className="font-body text-[9px] text-subtle">Kernel</p>
            <p className="mt-1 truncate font-mono text-[11px] text-fg">
              {show(system?.kernel)}
            </p>
          </div>
          <div className="min-w-0">
            <p className="font-body text-[9px] text-subtle">Architecture</p>
            <p className="mt-1 truncate font-mono text-[11px] text-fg">
              {show(system?.architecture)}
            </p>
          </div>
        </div>
      </section>

      {/* METRIC CARDS */}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title="System Uptime"
          icon={Clock3}
          value={formatUptime(uptime)}
          color="text-lime"
          footer="Time since the last boot"
        />
        <MetricCard
          title="Operating System"
          icon={Globe2}
          value={osName}
          color="text-cyan"
          footer={`Release ${show(system?.release)}`}
        />
        <MetricCard
          title="Architecture"
          icon={Cpu}
          value={show(system?.architecture)}
          color="text-violet"
          footer={`Platform: ${show(system?.platform)}`}
        />
        <MetricCard
          title="Hostname"
          icon={Server}
          value={show(system?.hostname)}
          color="text-orange"
          footer="System network identity"
        />
      </section>

      {/* OS + HARDWARE */}

      <section className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Panel
          icon={Terminal}
          title="Operating System"
          subtitle="Software environment and kernel information"
        >
          <DetailRow label="Operating System" value={system?.operatingSystem} />
          <DetailRow label="Release" value={system?.release} />
          <DetailRow label="Codename" value={system?.codename} />
          <DetailRow label="Kernel Version" value={system?.kernel} mono />
          <DetailRow label="Build" value={system?.build} mono />
          <DetailRow label="Platform" value={system?.platform} />
          <DetailRow label="Architecture" value={system?.architecture} />
        </Panel>

        <Panel
          icon={HardDrive}
          title="Hardware Identity"
          subtitle="Manufacturer and device identification"
        >
          <DetailRow label="Manufacturer" value={system?.manufacturer} />
          <DetailRow label="Model" value={system?.model} />
          <DetailRow label="Hardware Version" value={system?.version} />
          <DetailRow label="Machine Type" value={machineType} />
        </Panel>
      </section>

      {/* BOOT + UUID */}

      <section className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Panel
          icon={CalendarClock}
          title="Last Boot Time"
          subtitle="System startup timestamp"
        >
          <div className="p-4">
            <p className="font-mono text-sm font-semibold text-fg">
              {formatDate(system?.bootTime)}
            </p>
            <p className="mt-1.5 font-body text-[10px] text-mute">
              Calculated from the system uptime.
            </p>
          </div>
        </Panel>

        <Panel
          icon={Fingerprint}
          title="System Identifier"
          subtitle="Unique identifier reported by the system"
          right={
            <button
              onClick={copyUUID}
              disabled={!system?.uuid}
              className="flex items-center gap-1.5 rounded-md border border-line bg-bg px-2 py-1 font-body text-[10px] text-mute transition-colors hover:border-line-hover hover:text-lime disabled:cursor-not-allowed disabled:opacity-40"
            >
              {copied ? <Check size={11} /> : <Copy size={11} />}
              {copied ? "Copied" : "Copy"}
            </button>
          }
        >
          <div className="p-4">
            <p className="font-body text-[9px] text-subtle">System UUID</p>
            <p className="mt-1 break-all font-mono text-[11px] text-fg">
              {show(system?.uuid)}
            </p>
            <p className="mt-3 flex items-start gap-1.5 font-body text-[10px] leading-relaxed text-mute">
              <Info size={11} className="mt-0.5 shrink-0 text-subtle" />
              Useful for identification and diagnostics. Avoid sharing it
              publicly.
            </p>
          </div>
        </Panel>
      </section>
    </div>
  );
}

export default System;
