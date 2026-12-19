import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  Globe,
  Wifi,
  EthernetPort,
  Network as NetworkIcon,
  Server,
  Radio,
  RefreshCw,
  ArrowDown,
  ArrowUp,
  Cable,
  Monitor,
  AlertTriangle,
  Router,
  Search,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import MainWireframe from "../components/wireframes/MainWireframe";

// Constants & Helpers

const POLL_MS = 1000;

const COLORS = {
  green: "text-lime",
  orange: "text-orange",
  purple: "text-violet",
  blue: "text-cyan",
};

// Explicit classes so Tailwind can see them (no string replacement)
const BAR_COLORS = {
  green: "bg-lime",
  orange: "bg-orange",
};

const cardClass =
  "min-w-0 rounded-lg border border-line bg-panel transition-colors hover:border-line-hover";

const isNum = (v) =>
  v !== null && v !== undefined && Number.isFinite(Number(v));

const formatBytes = (bytes) => {
  if (!isNum(bytes)) return "—";
  const value = Number(bytes);
  if (value === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(
    Math.floor(Math.log(value) / Math.log(1024)),
    units.length - 1,
  );
  return `${(value / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 2)} ${units[index]}`;
};

const formatSpeed = (bytes) =>
  isNum(bytes) ? `${formatBytes(bytes)}/s` : "Waiting...";

const formatTime = (timestamp) => {
  if (!timestamp) return "—";
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
};

const formatValue = (value, suffix = "") => {
  if (value === null || value === undefined || value === "" || value === -1) {
    return "Unavailable";
  }
  return `${value}${suffix}`;
};

const formatFrequency = (frequency) => {
  if (!frequency) return "—";
  return frequency >= 1000
    ? `${(frequency / 1000).toFixed(3)} GHz`
    : `${frequency} MHz`;
};

const formatInterfaceType = (type) =>
  ({
    wireless: "Wireless",
    wired: "Ethernet",
    virtual: "Virtual",
    unknown: "Unknown",
  })[type] ||
  type ||
  "Unknown";

// "tcp4" / "tcp6" -> "tcp", "udp4" / "udp6" -> "udp"
const protoOf = (protocol = "") => {
  const p = String(protocol).toLowerCase();
  if (p.startsWith("tcp")) return "tcp";
  if (p.startsWith("udp")) return "udp";
  return p;
};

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

function SectionHeader({ icon: Icon, title, description, right }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2.5">
        {Icon && (
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-elevated text-mute">
            <Icon size={14} />
          </div>
        )}
        <div className="min-w-0">
          <h2 className="truncate font-display text-sm font-semibold text-fg">
            {title}
          </h2>
          {description && (
            <p className="mt-0.5 truncate font-body text-[10px] text-mute">
              {description}
            </p>
          )}
        </div>
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

function MetricCard({
  icon: Icon,
  label,
  value,
  subtitle,
  color = "text-fg",
  iconColor = "text-lime",
}) {
  return (
    <div className={`${cardClass} p-3`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="font-body text-[11px] font-medium text-mute">
          {label}
        </span>
        {Icon && <Icon size={14} className={iconColor} />}
      </div>
      <div
        className={`truncate font-mono text-lg font-semibold tracking-tight ${color}`}
      >
        {value}
      </div>
      {subtitle && (
        <p className="mt-2 truncate font-mono text-[9px] text-subtle">
          {subtitle}
        </p>
      )}
    </div>
  );
}

function InfoItem({ label, value, mono = false }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="font-body text-[9px] text-subtle">{label}</span>
      <span
        className={`wrap-break-word text-fg ${
          mono ? "font-mono text-[9px]" : "font-body text-[10px] font-medium"
        }`}
      >
        {value === null || value === undefined || value === ""
          ? "Unavailable"
          : String(value)}
      </span>
    </div>
  );
}

function StatusBadge({ status }) {
  const up = status?.toLowerCase() === "up";
  return (
    <Tag color={up ? "lime" : "neutral"}>
      <span
        className={`mr-1.5 size-1.5 rounded-full ${
          up ? "bg-lime" : "bg-subtle"
        }`}
      />
      {status || "Unknown"}
    </Tag>
  );
}

function TrafficBar({ label, value, total, icon: Icon, textColor, barColor }) {
  const percentage = total > 0 ? (value / total) * 100 : 0;
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 font-body text-[10px] text-mute">
          <Icon size={13} className={textColor} />
          {label}
        </div>
        <span className="font-mono text-[9px] text-fg">
          {formatBytes(value)}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-elevated">
        <div
          className={`h-full rounded-full transition-all duration-500 ${barColor}`}
          style={{ width: `${Math.min(percentage, 100)}%` }}
        />
      </div>
    </div>
  );
}

function SpeedCard({
  icon: Icon,
  arrow: Arrow,
  label,
  speed,
  totalLabel,
  total,
  tint,
}) {
  const t = {
    green: { text: "text-lime", bg: "bg-lime/5", arrow: "text-lime" },
    orange: {
      text: "text-orange",
      bg: "bg-orange/5",
      arrow: "text-orange",
    },
  }[tint];

  return (
    <div className={`${cardClass} p-4`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md ${t.bg}`}
          >
            <Icon size={19} className={t.text} />
          </div>
          <div className="min-w-0">
            <p className="font-body text-[10px] text-mute">{label}</p>
            <p
              className={`mt-0.5 truncate font-mono text-xl font-semibold tracking-tight ${t.text}`}
            >
              {formatSpeed(speed)}
            </p>
          </div>
        </div>
        <Arrow size={17} className={`shrink-0 opacity-60 ${t.arrow}`} />
      </div>
      <div className="flex items-center justify-between border-t border-line pt-3">
        <span className="font-body text-[10px] text-mute">{totalLabel}</span>
        <span className="font-mono text-[10px] font-medium text-fg">
          {formatBytes(total)}
        </span>
      </div>
    </div>
  );
}

function Network() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [search, setSearch] = useState("");
  const [protocolFilter, setProtocolFilter] = useState("all");
  const [stateFilter, setStateFilter] = useState("all");
  const [showAllConnections, setShowAllConnections] = useState(false);
  const [expandedInterface, setExpandedInterface] = useState(null);

  const fetchNetwork = useCallback(async () => {
    try {
      const result = await window.corestat.system.getNetwork();
      if (!result) throw new Error("No network data received.");
      setData(result);
      setLastUpdated(Date.now());
      setError("");
    } catch (err) {
      console.error("Network fetch error:", err);
      setError(err.message || "Unable to retrieve network information.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Chained timeout: next request starts only after the previous one finished
  useEffect(() => {
    let cancelled = false;
    let timer;

    const loop = async () => {
      await fetchNetwork();
      if (!cancelled) timer = setTimeout(loop, POLL_MS);
    };
    loop();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [fetchNetwork]);

  const interfaces = data?.interfaces || [];
  const traffic = data?.traffic || {};
  const totalTraffic = traffic.total || {};
  const trafficInterfaces = traffic.interfaces || [];
  const connections = data?.connections || {};
  const connectionSummary = connections.summary || {};
  const connectionItems = connections.items || [];
  const wifi = data?.wifi || [];
  const dns = data?.dns || {};

  const activeInterfaces = interfaces.filter(
    (item) => item.operstate === "up" && !item.internal,
  );

  const stateOptions = Object.keys(connectionSummary.byState || {});

  const filteredConnections = useMemo(() => {
    const query = search.trim().toLowerCase();
    return connectionItems.filter((c) => {
      if (protocolFilter !== "all" && protoOf(c.protocol) !== protocolFilter)
        return false;
      if (
        stateFilter !== "all" &&
        String(c.state || "").toUpperCase() !== stateFilter
      )
        return false;
      if (!query) return true;
      return [
        c.protocol,
        c.state,
        c.localAddress,
        c.localPort,
        c.peerAddress,
        c.peerPort,
        c.process,
        c.pid,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
  }, [connectionItems, protocolFilter, stateFilter, search]);

  const displayedConnections = showAllConnections
    ? filteredConnections
    : filteredConnections.slice(0, 15);

  const totalBytes = (totalTraffic.rxBytes || 0) + (totalTraffic.txBytes || 0);

  // Loading State

  if (loading && !data) {
    return <MainWireframe />;
  }

  // Error State

  if (error && !data) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-lg border border-line bg-panel p-6 text-center">
          <AlertTriangle size={22} className="mx-auto text-orange" />

          <h2 className="mt-3 font-display text-sm font-semibold text-fg">
            Network information unavailable
          </h2>

          <p className="mt-2 font-body text-[11px] text-mute">{error}</p>

          <button
            onClick={() => fetchNetwork()}
            className="mt-5 inline-flex items-center gap-2 rounded-md bg-lime px-4 py-2 font-body text-[11px] font-semibold text-bg transition-opacity hover:opacity-90"
          >
            <RefreshCw size={12} />
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-base font-semibold text-fg">
              Network
            </h1>

            <Status active={!error} label={error ? "Issue" : "LIVE"} />
          </div>

          <p className="mt-0.5 font-body text-[10px] text-mute">
            Current network connection, interfaces, traffic and connectivity.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="font-body text-[9px] text-subtle">Last Updated</p>
            <p className="mt-0.5 font-mono text-[9px] text-mute">
              {formatTime(lastUpdated)}
            </p>
          </div>
          <button
            onClick={() => fetchNetwork()}
            disabled={loading}
            className="flex h-7 items-center gap-2 rounded-md border border-line bg-panel px-3 font-body text-[10px] font-medium text-mute transition-colors hover:border-line-hover hover:text-lime disabled:opacity-50"
            title="Refresh network data"
          >
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-orange/30 bg-orange/5 px-4 py-3 font-body text-[11px] text-orange">
          <AlertTriangle size={13} />
          {error} Showing the last successfully retrieved data.
        </div>
      )}

      {/* OVERVIEW */}
      <section>
        <SectionHeader
          title="Network Overview"
          description="Current network connection and system connectivity"
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            icon={Wifi}
            label="Active Interfaces"
            value={activeInterfaces.length}
            subtitle={`${interfaces.length} total interfaces detected`}
            color={COLORS.green}
            iconColor={COLORS.green}
          />
          <MetricCard
            icon={NetworkIcon}
            label="Total Connections"
            value={connectionSummary.total ?? 0}
            subtitle={`${connectionSummary.tcp ?? 0} TCP · ${connectionSummary.udp ?? 0} UDP`}
            iconColor={COLORS.blue}
          />
          <MetricCard
            icon={ArrowDownToLine}
            label="Total Downloaded"
            value={formatBytes(totalTraffic.rxBytes)}
            subtitle="Received since boot"
            iconColor={COLORS.green}
          />
          <MetricCard
            icon={ArrowUpFromLine}
            label="Total Uploaded"
            value={formatBytes(totalTraffic.txBytes)}
            subtitle="Transmitted since boot"
            iconColor={COLORS.orange}
          />
        </div>
      </section>

      {/* LIVE TRAFFIC */}
      <section>
        <SectionHeader
          icon={Activity}
          title="Live Network Traffic"
          description="Current download and upload activity"
          right={<Status active label="LIVE" />}
        />

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <SpeedCard
            icon={ArrowDownToLine}
            arrow={ArrowDown}
            label="Download Speed"
            speed={totalTraffic.rxBytesPerSec}
            totalLabel="Total Received"
            total={totalTraffic.rxBytes}
            tint="green"
          />
          <SpeedCard
            icon={ArrowUpFromLine}
            arrow={ArrowUp}
            label="Upload Speed"
            speed={totalTraffic.txBytesPerSec}
            totalLabel="Total Transmitted"
            total={totalTraffic.txBytes}
            tint="orange"
          />
        </div>

        <div className={`${cardClass} mt-3 overflow-hidden`}>
          <div className="border-b border-line px-4 py-3">
            <h3 className="font-display text-sm font-semibold text-fg">
              Data Transfer Distribution
            </h3>
          </div>

          <div className="p-4">
            <div className="space-y-4">
              <TrafficBar
                label="Downloaded"
                value={totalTraffic.rxBytes || 0}
                total={totalBytes}
                icon={ArrowDownToLine}
                textColor="text-lime"
                barColor={BAR_COLORS.green}
              />
              <TrafficBar
                label="Uploaded"
                value={totalTraffic.txBytes || 0}
                total={totalBytes}
                icon={ArrowUpFromLine}
                textColor="text-orange"
                barColor={BAR_COLORS.orange}
              />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 sm:grid-cols-4">
              <InfoItem label="RX Errors" value={totalTraffic.rxErrors} mono />
              <InfoItem label="TX Errors" value={totalTraffic.txErrors} mono />
              <InfoItem
                label="RX Dropped"
                value={totalTraffic.rxDropped}
                mono
              />
              <InfoItem
                label="TX Dropped"
                value={totalTraffic.txDropped}
                mono
              />
            </div>
          </div>
        </div>
      </section>

      {/* CONNECTION STATS */}
      <section>
        <SectionHeader
          icon={Cable}
          title="Connection Statistics"
          description="Breakdown of current TCP and UDP connections"
        />

        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <MetricCard
            icon={Globe}
            label="Total"
            value={connectionSummary.total ?? 0}
            subtitle="All connections"
          />
          <MetricCard
            icon={Cable}
            label="TCP"
            value={connectionSummary.tcp ?? 0}
            subtitle="Transmission Control Protocol"
            iconColor={COLORS.blue}
          />
          <MetricCard
            icon={Radio}
            label="UDP"
            value={connectionSummary.udp ?? 0}
            subtitle="User Datagram Protocol"
            iconColor={COLORS.purple}
          />
          <MetricCard
            icon={Activity}
            label="Connection States"
            value={stateOptions.length}
            subtitle="Distinct active states"
          />
        </div>

        <div className={`${cardClass} mt-3 overflow-hidden`}>
          <div className="border-b border-line px-4 py-3">
            <h3 className="font-display text-sm font-semibold text-fg">
              Connections by State
            </h3>
          </div>

          <div className="p-4">
            {stateOptions.length === 0 ? (
              <EmptyState>No connection state data.</EmptyState>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {Object.entries(connectionSummary.byState).map(
                  ([state, count]) => (
                    <div
                      key={state}
                      className="rounded-md border border-line bg-elevated p-3"
                    >
                      <p className="truncate font-body text-[9px] uppercase tracking-wider text-subtle">
                        {state.replaceAll("_", " ")}
                      </p>
                      <p className="mt-1.5 font-mono text-lg font-semibold text-fg">
                        {count}
                      </p>
                    </div>
                  ),
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* INTERFACES */}
      <section>
        <SectionHeader
          icon={EthernetPort}
          title="Network Interfaces"
          description={`${interfaces.length} interfaces detected on this system`}
          right={<Tag color="cyan">{interfaces.length} interfaces</Tag>}
        />

        <div className="space-y-3">
          {interfaces.map((iface) => {
            const key = iface.iface || iface.ifaceName;
            const isExpanded = expandedInterface === key;

            const interfaceTraffic = trafficInterfaces.find(
              (t) =>
                String(t.iface).toLowerCase() ===
                  String(iface.iface).toLowerCase() ||
                (iface.ifaceName &&
                  String(t.iface).toLowerCase() ===
                    String(iface.ifaceName).toLowerCase()),
            );

            return (
              <div key={key} className={`${cardClass} overflow-hidden`}>
                <button
                  onClick={() => setExpandedInterface(isExpanded ? null : key)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-white/2"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-elevated">
                      {iface.type === "wireless" ? (
                        <Wifi size={17} className="text-lime" />
                      ) : iface.type === "wired" ? (
                        <Cable size={17} className="text-cyan" />
                      ) : (
                        <Monitor size={17} className="text-violet" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate font-display text-[11px] font-semibold text-fg">
                          {iface.ifaceName || iface.iface}
                        </h3>
                        {iface.default && <Tag color="lime">DEFAULT</Tag>}
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[9px] text-subtle">
                        {formatInterfaceType(iface.type)} ·{" "}
                        {iface.mac || "No MAC address"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <StatusBadge status={iface.operstate} />
                    {isExpanded ? (
                      <ChevronUp size={15} className="text-mute" />
                    ) : (
                      <ChevronDown size={15} className="text-mute" />
                    )}
                  </div>
                </button>

                <div className="grid grid-cols-1 gap-3 border-t border-line px-4 py-3 sm:grid-cols-2 lg:grid-cols-4">
                  <InfoItem
                    label="IPv4 Address"
                    value={iface.ip4 || "—"}
                    mono
                  />
                  <InfoItem
                    label="IPv6 Address"
                    value={iface.ip6 || "—"}
                    mono
                  />
                  <InfoItem label="MAC Address" value={iface.mac} mono />
                  <InfoItem
                    label="MTU"
                    value={formatValue(iface.mtu, " bytes")}
                    mono
                  />
                </div>

                {isExpanded && (
                  <div className="border-t border-line bg-elevated p-4">
                    <h4 className="mb-3 font-display text-[11px] font-semibold text-fg">
                      Interface Details
                    </h4>

                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                      <InfoItem
                        label="Interface Name"
                        value={iface.ifaceName}
                      />
                      <InfoItem label="Interface Type" value={iface.type} />
                      <InfoItem
                        label="Operational State"
                        value={iface.operstate}
                      />
                      <InfoItem
                        label="Default Interface"
                        value={iface.default ? "Yes" : "No"}
                      />
                      <InfoItem
                        label="IPv4 Subnet"
                        value={iface.ip4subnet}
                        mono
                      />
                      <InfoItem
                        label="IPv6 Subnet"
                        value={iface.ip6subnet}
                        mono
                      />
                      <InfoItem
                        label="Link Speed"
                        value={
                          iface.speed > 0
                            ? `${iface.speed} Mbps`
                            : "Unavailable"
                        }
                        mono
                      />
                      <InfoItem label="Duplex" value={iface.duplex} />
                      <InfoItem
                        label="DHCP"
                        value={
                          iface.dhcp === null || iface.dhcp === undefined
                            ? null
                            : iface.dhcp
                              ? "Enabled"
                              : "Disabled"
                        }
                      />
                      <InfoItem
                        label="Virtual"
                        value={iface.virtual ? "Yes" : "No"}
                      />
                      <InfoItem
                        label="Internal"
                        value={iface.internal ? "Yes" : "No"}
                      />
                    </div>

                    {interfaceTraffic && (
                      <>
                        <h4 className="mb-3 mt-5 border-t border-line pt-4 font-display text-[11px] font-semibold text-fg">
                          Interface Traffic
                        </h4>

                        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                          <InfoItem
                            label="Received"
                            value={formatBytes(interfaceTraffic.rxBytes)}
                            mono
                          />
                          <InfoItem
                            label="Transmitted"
                            value={formatBytes(interfaceTraffic.txBytes)}
                            mono
                          />
                          <InfoItem
                            label="Download Speed"
                            value={formatSpeed(interfaceTraffic.rxBytesPerSec)}
                            mono
                          />
                          <InfoItem
                            label="Upload Speed"
                            value={formatSpeed(interfaceTraffic.txBytesPerSec)}
                            mono
                          />
                          <InfoItem
                            label="RX Errors"
                            value={interfaceTraffic.rxErrors}
                            mono
                          />
                          <InfoItem
                            label="TX Errors"
                            value={interfaceTraffic.txErrors}
                            mono
                          />
                          <InfoItem
                            label="RX Dropped"
                            value={interfaceTraffic.rxDropped}
                            mono
                          />
                          <InfoItem
                            label="TX Dropped"
                            value={interfaceTraffic.txDropped}
                            mono
                          />
                          <InfoItem
                            label="Sample Duration"
                            value={`${interfaceTraffic.sampleMs ?? 0} ms`}
                            mono
                          />
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* WIFI */}
      <section>
        <SectionHeader
          icon={Wifi}
          title="Wi-Fi Information"
          description="Wireless connection and signal information"
        />

        {wifi.length === 0 ? (
          <EmptyState>
            <Wifi size={20} className="mx-auto mb-2 text-subtle" />
            No Wi-Fi information available
          </EmptyState>
        ) : (
          <div className="space-y-3">
            {wifi.map((network, index) => {
              const quality = Math.max(0, Math.min(100, network.quality || 0));
              return (
                <div
                  key={`${network.ssid}-${index}`}
                  className={`${cardClass} p-4`}
                >
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-lime/5">
                        <Wifi size={19} className="text-lime" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate font-display text-sm font-semibold text-fg">
                          {network.ssid || "Unknown Network"}
                        </h3>
                        <p className="mt-0.5 truncate font-body text-[10px] text-mute">
                          {network.security || "Unknown security"}
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <p className="font-mono text-2xl font-semibold text-lime">
                        {quality}%
                      </p>
                      <p className="font-body text-[9px] text-subtle">
                        Signal Quality
                      </p>
                    </div>
                  </div>

                  <div className="mb-4">
                    <div className="mb-1.5 flex justify-between">
                      <span className="font-body text-[10px] text-mute">
                        Signal Strength
                      </span>
                      <span className="font-mono text-[9px] text-fg">
                        {formatValue(network.signalLevel, " dBm")}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-elevated">
                      <div
                        className="h-full rounded-full bg-lime transition-all duration-500"
                        style={{ width: `${quality}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-3 lg:grid-cols-6">
                    <InfoItem label="SSID" value={network.ssid} />
                    <InfoItem label="BSSID" value={network.bssid} mono />
                    <InfoItem label="Security" value={network.security} />
                    <InfoItem label="Channel" value={network.channel} mono />
                    <InfoItem
                      label="Frequency"
                      value={formatFrequency(network.frequency)}
                      mono
                    />
                    <InfoItem
                      label="TX Rate"
                      value={formatValue(network.txRate, " Mbps")}
                      mono
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* GATEWAY + DNS */}
      <section>
        <SectionHeader
          icon={Router}
          title="Network Configuration"
          description="Gateway and DNS configuration"
        />

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div className={`${cardClass} p-4`}>
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-elevated">
                <Router size={17} className="text-cyan" />
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold text-fg">
                  Default Gateway
                </h3>
                <p className="mt-0.5 font-body text-[10px] text-subtle">
                  Primary network route
                </p>
              </div>
            </div>
            <p className="wrap-break-word font-mono text-lg font-semibold text-fg">
              {data?.defaultGateway || "Unavailable"}
            </p>
          </div>

          <div className={`${cardClass} p-4`}>
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-elevated">
                <Server size={17} className="text-violet" />
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold text-fg">
                  DNS Servers
                </h3>
                <p className="mt-0.5 font-body text-[10px] text-subtle">
                  Configured name servers
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {(dns.servers || []).length > 0 ? (
                dns.servers.map((server, index) => (
                  <div
                    key={`${server}-${index}`}
                    className="flex items-center justify-between gap-3 rounded-md bg-elevated px-3 py-2"
                  >
                    <span className="wrap-break-word font-mono text-[9px] text-fg">
                      {server}
                    </span>
                    <span className="shrink-0 font-mono text-[9px] text-subtle">
                      DNS {index + 1}
                    </span>
                  </div>
                ))
              ) : (
                <p className="font-body text-[10px] text-subtle">
                  No DNS servers detected
                </p>
              )}
            </div>
          </div>
        </div>

        {(dns.byInterface || []).length > 0 && (
          <div className={`${cardClass} mt-3 overflow-hidden`}>
            <div className="border-b border-line px-4 py-3">
              <h3 className="font-display text-sm font-semibold text-fg">
                DNS by Interface
              </h3>
            </div>
            <div className="space-y-3 p-4">
              {dns.byInterface.map((item, index) => (
                <div
                  key={index}
                  className="rounded-md border border-line bg-elevated p-3"
                >
                  <p className="mb-2 font-display text-[11px] font-semibold text-fg">
                    {item.iface || `Interface ${index + 1}`}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(item.servers || []).map((server) => (
                      <Tag key={server} color="neutral">
                        {server}
                      </Tag>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* CONNECTIONS TABLE */}
      <section>
        <SectionHeader
          icon={Activity}
          title="Active Connections"
          description={`${connectionItems.length} connections returned by the system`}
          right={
            <Tag color={connections.truncated ? "orange" : "cyan"}>
              {connections.truncated ? "Results truncated" : "Complete results"}
            </Tag>
          }
        />

        <div className={`${cardClass} overflow-hidden`}>
          <div className="flex flex-col gap-2.5 border-b border-line p-4 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search IP, port, process, PID..."
                className="w-full rounded-md border border-line bg-elevated py-2 pl-9 pr-3 font-body text-[10px] text-fg outline-none transition-colors placeholder:text-subtle focus:border-lime/40"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <select
                value={protocolFilter}
                onChange={(e) => setProtocolFilter(e.target.value)}
                className="rounded-md border border-line bg-elevated px-3 py-2 font-body text-[10px] text-fg outline-none focus:border-lime/40"
              >
                <option value="all">All Protocols</option>
                <option value="tcp">TCP</option>
                <option value="udp">UDP</option>
              </select>

              <select
                value={stateFilter}
                onChange={(e) => setStateFilter(e.target.value)}
                className="rounded-md border border-line bg-elevated px-3 py-2 font-body text-[10px] text-fg outline-none focus:border-lime/40"
              >
                <option value="all">All States</option>
                {stateOptions.map((state) => (
                  <option key={state} value={state}>
                    {state}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-237.5 text-left">
              <thead>
                <tr className="border-b border-line font-body text-[9px] text-subtle">
                  {[
                    "Protocol",
                    "State",
                    "Local Address",
                    "Local Port",
                    "Remote Address",
                    "Remote Port",
                    "Process",
                    "PID",
                  ].map((h) => (
                    <th key={h} className="px-4 py-2.5 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {displayedConnections.map((c, index) => {
                  const proto = protoOf(c.protocol);
                  return (
                    <tr
                      key={`${c.protocol}-${c.localAddress}-${c.localPort}-${c.peerAddress}-${c.peerPort}-${index}`}
                      className="border-b border-line/70 transition-colors last:border-0 hover:bg-white/2"
                    >
                      <td className="px-4 py-2.5">
                        <Tag color={proto === "tcp" ? "cyan" : "violet"}>
                          {String(c.protocol || "").toUpperCase()}
                        </Tag>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[9px] text-mute">
                        {c.state || "—"}
                      </td>
                      <td
                        className="max-w-45 truncate px-4 py-2.5 font-mono text-[9px] text-fg"
                        title={c.localAddress}
                      >
                        {c.localAddress || "—"}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[9px] text-fg">
                        {c.localPort || "—"}
                      </td>
                      <td
                        className="max-w-45 truncate px-4 py-2.5 font-mono text-[9px] text-fg"
                        title={c.peerAddress}
                      >
                        {c.peerAddress || "—"}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[9px] text-fg">
                        {c.peerPort || "—"}
                      </td>
                      <td
                        className="max-w-37.5 truncate px-4 py-2.5 font-body text-[10px] font-medium text-fg"
                        title={c.process}
                      >
                        {c.process || "—"}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[9px] text-mute">
                        {c.pid ?? "—"}
                      </td>
                    </tr>
                  );
                })}

                {displayedConnections.length === 0 && (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-10 text-center font-body text-[10px] text-subtle"
                    >
                      No matching connections found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
            <p className="font-mono text-[9px] text-subtle">
              Showing {displayedConnections.length} of{" "}
              {filteredConnections.length} filtered connections
            </p>

            {filteredConnections.length > 15 && (
              <button
                onClick={() => setShowAllConnections((v) => !v)}
                className="flex h-7 items-center gap-1.5 rounded-md border border-line bg-elevated px-3 font-body text-[10px] font-medium text-mute transition-colors hover:border-line-hover hover:text-lime"
              >
                {showAllConnections ? "Show Less" : "Show All"}
                {showAllConnections ? (
                  <ChevronUp size={13} />
                ) : (
                  <ChevronDown size={13} />
                )}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* SYSTEM INFO */}
      <section>
        <SectionHeader
          icon={Monitor}
          title="System Network Information"
          description="Network monitoring metadata"
        />

        <div className={`${cardClass} p-4`}>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            <InfoItem label="Platform" value={data?.platform} />
            <InfoItem
              label="Last Sample"
              value={formatTime(data?.timestamp)}
              mono
            />
            <InfoItem
              label="Detected Interfaces"
              value={interfaces.length}
              mono
            />
            <InfoItem label="Wi-Fi Networks" value={wifi.length} mono />
            <InfoItem
              label="TCP Connections"
              value={connectionSummary.tcp}
              mono
            />
            <InfoItem
              label="UDP Connections"
              value={connectionSummary.udp}
              mono
            />
            <InfoItem
              label="Connection Results"
              value={connectionItems.length}
              mono
            />
            <InfoItem
              label="Truncated Results"
              value={connections.truncated ? "Yes" : "No"}
            />
          </div>
        </div>
      </section>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-3">
        <div className="flex items-center gap-2 font-body text-[10px] text-subtle">
          <Activity size={12} className="text-lime" />
          Network information provided by Corestat.
        </div>

        <span className="font-mono text-[9px] text-subtle">Interval: 1s</span>
      </div>
    </div>
  );
}

export default Network;
