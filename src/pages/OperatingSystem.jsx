import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Cpu,
  Database,
  Fingerprint,
  Laptop,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Workflow,
  Zap,
  Info,
  Globe2,
  CalendarDays,
  Clock3,
  HardDrive,
} from "lucide-react";

// --------------------------------------------------
// Helpers
// --------------------------------------------------

const isNum = (value) =>
  value !== null && value !== undefined && Number.isFinite(Number(value));

const show = (value, fallback = "--") =>
  value !== null && value !== undefined && value !== "" ? value : fallback;

const cleanValue = (value) => {
  if (value === null || value === undefined || value === "") {
    return "--";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  return String(value);
};

const formatDate = (value) => {
  if (!value) return "--";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "--";

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const formatDateTime = (value) => {
  if (!value) return "--";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "--";

  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const formatTimestamp = (value, timezone) => {
  if (!isNum(value)) return "--";

  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZone: timezone || undefined,
    }).format(new Date(Number(value)));
  } catch {
    return new Date(Number(value)).toLocaleString();
  }
};

const TEXT = {
  lime: "text-lime",
  cyan: "text-cyan",
  violet: "text-violet",
  orange: "text-orange",
};

// --------------------------------------------------
// Reusable Components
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

      <div className="min-w-0 p-4">{children}</div>
    </section>
  );
}

function Metric({ icon: Icon, label, value, description, color = "lime" }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="font-body text-[11px] font-medium text-mute">
          {label}
        </span>

        {Icon && <Icon size={14} className={TEXT[color] || "text-mute"} />}
      </div>

      <div className="truncate font-mono text-lg font-semibold tracking-tight text-fg">
        {value}
      </div>

      {description && (
        <p className="mt-2 truncate font-mono text-[9px] text-subtle">
          {description}
        </p>
      )}
    </div>
  );
}

function Detail({ label, value, mono = false, copy = false, valueClass = "" }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!value || value === "--" || value === "—") return;

    try {
      await navigator.clipboard.writeText(String(value));
      setCopied(true);

      setTimeout(() => setCopied(false), 1200);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="flex min-w-0 items-center justify-between gap-3 border-b border-line/70 px-4 py-2 last:border-0 hover:bg-white/2">
      <span className="shrink-0 font-body text-[10px] text-mute">{label}</span>

      <div className="flex min-w-0 items-center gap-1.5">
        <span
          className={`min-w-0 wrap-break-word text-right text-fg ${
            mono ? "font-mono text-[9px]" : "font-body text-[10px] font-medium"
          } ${valueClass}`}
          title={value == null ? "" : String(value)}
        >
          {cleanValue(value)}
        </span>

        {copy && value && value !== "--" && value !== "—" && (
          <button
            onClick={handleCopy}
            className="shrink-0 text-mute transition-colors hover:text-lime"
            title="Copy"
          >
            {copied ? (
              <Check size={11} className="text-lime" />
            ) : (
              <Copy size={11} />
            )}
          </button>
        )}
      </div>
    </div>
  );
}

function InfoItem({ label, value, icon: Icon, color = "lime" }) {
  return (
    <div className="flex min-w-0 items-start gap-2.5 rounded-md bg-elevated p-3">
      {Icon && (
        <Icon
          size={14}
          className={`mt-0.5 shrink-0 ${TEXT[color] || "text-mute"}`}
        />
      )}

      <div className="min-w-0">
        <p className="font-body text-[9px] text-subtle">{label}</p>

        <p className="mt-1 wrap-break-word font-body text-[10px] font-medium text-fg">
          {show(value)}
        </p>
      </div>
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

function VersionItem({ name, version }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 border-b border-line/70 py-2 last:border-0 hover:bg-white/2">
      <span className="font-body text-[10px] text-mute">{name}</span>

      <span className="min-w-0 wrap-break-word text-right font-mono text-[9px] text-fg">
        {version}
      </span>
    </div>
  );
}

function EmptyState({ children = "Information not available" }) {
  return (
    <div className="rounded-md border border-dashed border-line p-4 text-center font-body text-[10px] text-subtle">
      {children}
    </div>
  );
}

// --------------------------------------------------
// Main Component
// --------------------------------------------------

function OperatingSystem() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [clock, setClock] = useState(Date.now());

  // ------------------------------------------------
  // Fetch OS Information
  // ------------------------------------------------

  const fetchOS = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const getOS = window?.corestat?.system?.getOS;

      if (typeof getOS !== "function") {
        throw new Error("Operating system API is not available in preload.");
      }

      const response = await getOS();

      if (!response || typeof response !== "object") {
        throw new Error("OS service returned an invalid response.");
      }

      setData(response);
    } catch (err) {
      console.error("OS fetch error:", err);

      setError(err?.message || "Unable to load operating system information.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOS();

    const timer = setInterval(() => {
      setClock(Date.now());
    }, 1000);

    return () => clearInterval(timer);
  }, [fetchOS]);

  // ------------------------------------------------
  // API Data
  // ------------------------------------------------

  const os = data?.operatingSystem || {};
  const versions = data?.versions || {};
  const time = data?.time || {};
  const security = os.security || {};

  // ------------------------------------------------
  // Software Groups
  // ------------------------------------------------

  const softwareGroups = useMemo(() => {
    const groups = [
      {
        title: "Development",
        icon: Code2,
        color: "lime",
        items: {
          Nodejs: versions.node,
          npm: versions.npm,
          Git: versions.git,
          GCC: versions.gcc,
          Python: versions.python3,
          Go: versions.go,
          Java: versions.java,
          Rust: versions.rust,
          Bun: versions.bun,
          Deno: versions.deno,
          Composer: versions.composer,
          TypeScript: versions.tsc,
        },
      },
      {
        title: "System & Security",
        icon: ShieldCheck,
        color: "violet",
        items: {
          Kernel: versions.kernel,
          OpenSSL: versions.systemOpenssl,
          Bash: versions.bash,
          cURL: versions.curl,
          Perl: versions.perl,
          Vim: versions.vi,
          PowerShell: versions.powershell,
        },
      },
      {
        title: "Databases",
        icon: Database,
        color: "cyan",
        items: {
          MongoDB: versions.mongodb,
          MySQL: versions.mysql,
          PostgreSQL: versions.postgresql,
          Redis: versions.redis,
          SQLite: versions.sqlite3,
        },
      },
      {
        title: "Web & Infrastructure",
        icon: Workflow,
        color: "orange",
        items: {
          Apache: versions.apache,
          Nginx: versions.nginx,
          Docker: versions.docker,
          "Docker Compose": versions.dockerCompose,
          PM2: versions.pm2,
          PHP: versions.php,
          Ruby: versions.ruby,
          Rails: versions.rails,
          Laravel: versions.laravel,
          Gradle: versions.gradle,
          Maven: versions.maven,
        },
      },
    ];

    return groups
      .map((group) => ({
        ...group,
        items: Object.entries(group.items).filter(
          ([, version]) =>
            version !== null && version !== undefined && version !== "",
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [versions]);

  const totalTools = softwareGroups.reduce(
    (total, group) => total + group.items.length,
    0,
  );

  // ------------------------------------------------
  // Clock
  // ------------------------------------------------

  const currentTime = useMemo(() => {
    try {
      return new Intl.DateTimeFormat("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
        timeZone: time.timezoneName || undefined,
      }).format(clock);
    } catch {
      return new Date(clock).toLocaleTimeString();
    }
  }, [clock, time.timezoneName]);

  // ------------------------------------------------
  // Loading State
  // ------------------------------------------------

  if (loading && !data) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center">
        <div className="flex items-center gap-2 font-body text-xs text-mute">
          <RefreshCw size={13} className="animate-spin text-lime" />
          Loading operating system information...
        </div>
      </div>
    );
  }

  // ------------------------------------------------
  // Error State
  // ------------------------------------------------

  if (error && !data) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-lg border border-line bg-panel p-6 text-center">
          <AlertTriangle size={22} className="mx-auto text-orange" />

          <h2 className="mt-3 font-display text-sm font-semibold text-fg">
            Operating system information unavailable
          </h2>

          <p className="mt-2 wrap-break-word font-body text-[11px] text-mute">
            {error}
          </p>

          <button
            onClick={fetchOS}
            className="mt-5 inline-flex items-center gap-2 rounded-md bg-lime px-4 py-2 font-body text-[11px] font-semibold text-bg transition-opacity hover:opacity-90"
          >
            <RefreshCw size={12} />
            Try again
          </button>
        </div>
      </div>
    );
  }

  // ------------------------------------------------
  // Main UI
  // ------------------------------------------------

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5">
      {/* Header */}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-base font-semibold text-fg">
              Operating System
            </h1>

            <Status active={true} label="Running" />
          </div>

          <p className="mt-0.5 font-body text-[10px] text-mute">
            Operating system, environment, security and installed software.
          </p>
        </div>

        <button
          onClick={fetchOS}
          disabled={loading}
          className="flex h-7 items-center gap-2 rounded-md border border-line bg-panel px-3 font-body text-[10px] font-medium text-mute transition-colors hover:border-line-hover hover:text-lime disabled:opacity-50"
        >
          <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {/* Error Banner */}

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-orange/30 bg-orange/5 px-4 py-3 font-body text-[11px] text-orange">
          <AlertTriangle size={13} />
          {error}
        </div>
      )}

      {/* Overview Metrics */}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          icon={Cpu}
          label="Architecture"
          value={os.arch || "--"}
          description="System architecture"
          color="lime"
        />

        <Metric
          icon={Monitor}
          label="Display Server"
          value={os.displayServer?.toUpperCase() || "--"}
          description="Graphics session"
          color="cyan"
        />

        <Metric
          icon={ShieldCheck}
          label="Security"
          value={security.enabled ? "Protected" : "Disabled"}
          description={security.module || "Security module"}
          color="violet"
        />

        <Metric
          icon={Code2}
          label="Installed Tools"
          value={totalTools}
          description="Detected software packages"
          color="orange"
        />
      </section>

      {/* System Identity + Environment */}

      <section className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Panel
          title="System Identity"
          subtitle="Machine identification and installation details"
          icon={Fingerprint}
        >
          <div>
            <Detail label="Hostname" value={os.hostname} mono copy />
            <Detail label="FQDN" value={os.fqdn} mono copy />
            <Detail label="Serial Number" value={os.serial} mono copy />
            <Detail label="Distribution" value={os.distro} />
            <Detail label="Release" value={os.release} />
            <Detail label="Codename" value={os.codename} />
            <Detail label="Kernel" value={os.kernel} mono />
            <Detail label="Architecture" value={os.arch} />
            <Detail label="Codepage" value={os.codepage} />
            <Detail
              label="Installation Date"
              value={formatDate(os.installDate)}
            />
            <Detail label="Last Update" value={formatDateTime(os.lastUpdate)} />
          </div>
        </Panel>

        <Panel
          title="System Environment"
          subtitle="Boot, session and hardware acceleration"
          icon={Workflow}
        >
          <div>
            <Detail label="Platform" value={os.platform} />
            <Detail label="Display Server" value={os.displayServer} />
            <Detail
              label="Boot Mode"
              value={os.uefi ? "UEFI" : "Legacy BIOS"}
            />
            <Detail
              label="System Awake"
              value={os.awake ? "Yes" : "No"}
              valueClass={os.awake ? "text-lime" : "text-orange"}
            />
            <Detail label="Timezone" value={time.timezoneName} />
            <Detail label="Timezone Offset" value={time.timezone} />
            <Detail label="Current Time" value={currentTime} mono />
            <Detail
              label="Hardware Acceleration"
              value={
                os.hwAcceleration?.length
                  ? os.hwAcceleration.join(", ").toUpperCase()
                  : "Not detected"
              }
            />
          </div>

          {/* Acceleration */}

          <div className="mt-4 rounded-md border border-line bg-elevated p-3">
            <div className="flex items-center gap-2">
              <Zap size={13} className="text-lime" />

              <span className="font-body text-[10px] font-semibold text-fg">
                Hardware Acceleration
              </span>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {(os.hwAcceleration || []).map((item) => (
                <span
                  key={item}
                  className="rounded-md border border-lime/20 bg-lime/5 px-2 py-1 font-mono text-[9px] text-lime"
                >
                  {item.toUpperCase()}
                </span>
              ))}

              {!os.hwAcceleration?.length && (
                <span className="font-body text-[10px] text-subtle">
                  No acceleration APIs detected
                </span>
              )}
            </div>
          </div>
        </Panel>
      </section>

      {/* Security */}

      <Panel
        title="System Security"
        subtitle="Security module and enforcement configuration"
        icon={ShieldCheck}
        right={
          <Status
            active={Boolean(security.enabled)}
            label={security.enabled ? "Enabled" : "Disabled"}
          />
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <InfoItem
            label="Security Module"
            value={security.module}
            icon={ShieldCheck}
            color="violet"
          />

          <InfoItem
            label="Protection Status"
            value={security.enabled ? "Active" : "Inactive"}
            icon={Check}
            color={security.enabled ? "lime" : "orange"}
          />

          <InfoItem
            label="Enforcement Mode"
            value={security.mode}
            icon={Fingerprint}
            color="cyan"
          />
        </div>

        {security.policy && (
          <div className="mt-3">
            <Detail label="Security Policy" value={security.policy} />
          </div>
        )}
      </Panel>

      {/* Installed Software */}

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-fg">
              Installed Software & Versions
            </h2>

            <p className="mt-0.5 font-body text-[10px] text-mute">
              Detected development tools, runtimes and system packages.
            </p>
          </div>

          <span className="rounded-md border border-line bg-panel px-2.5 py-1.5 font-mono text-[9px] text-lime">
            {totalTools} detected
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {softwareGroups.map((group) => {
            const Icon = group.icon;

            return (
              <Panel
                key={group.title}
                title={group.title}
                subtitle={`${group.items.length} detected tools`}
                icon={Icon}
              >
                <div>
                  {group.items.map(([name, version]) => (
                    <VersionItem key={name} name={name} version={version} />
                  ))}
                </div>
              </Panel>
            );
          })}
        </div>

        {softwareGroups.length === 0 && (
          <EmptyState>No installed software versions detected.</EmptyState>
        )}
      </section>

      {/* Runtime Information */}

      <Panel
        title="Runtime Information"
        subtitle="JavaScript engine and system cryptography versions"
        icon={Terminal}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <InfoItem
            label="Node.js"
            value={versions.node}
            icon={Code2}
            color="lime"
          />

          <InfoItem
            label="V8 Engine"
            value={versions.v8}
            icon={Zap}
            color="violet"
          />

          <InfoItem
            label="System OpenSSL"
            value={versions.systemOpenssl}
            icon={ShieldCheck}
            color="cyan"
          />
        </div>

        <div className="mt-3">
          <Detail label="OpenSSL Library" value={versions.systemOpensslLib} />
          <Detail label="Electron OpenSSL" value={versions.openssl} />
        </div>
      </Panel>

      {/* Time & Locale */}

      <Panel
        title="Time & Locale"
        subtitle="System clock and regional configuration"
        icon={Clock3}
        right={
          <span className="font-mono text-[10px] text-lime">{currentTime}</span>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <InfoItem
            label="Timezone"
            value={time.timezoneName}
            icon={Globe2}
            color="cyan"
          />

          <InfoItem
            label="Timezone Offset"
            value={time.timezone}
            icon={Clock3}
            color="violet"
          />
        </div>

        <div className="mt-3">
          <Detail
            label="System Timestamp"
            value={formatTimestamp(time.current, time.timezoneName)}
            mono
          />
        </div>
      </Panel>

      {/* Footer */}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-3">
        <div className="flex items-center gap-2 font-body text-[10px] text-subtle">
          <Activity size={12} className="text-lime" />
          System information provided by Corestat.
        </div>

        <span className="font-body text-[10px] text-subtle">
          Last refreshed: {new Date().toLocaleTimeString()}
        </span>
      </div>
    </div>
  );
}

export default OperatingSystem;
