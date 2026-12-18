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

const POLL_MS = 1000;

const COLORS = {
  green: "text-lime",
  orange: "text-orange-400",
  purple: "text-purple-400",
  blue: "text-sky-400",
};

// Explicit classes so Tailwind can see them (no string replacement)
const BAR_COLORS = {
  green: "bg-lime",
  orange: "bg-orange-400",
};

const cardClass = "rounded-2xl border border-white/[0.07] bg-[#111113]";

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

/* ----------------------------- Small components ---------------------------- */

function SectionHeader({ icon: Icon, title, description, right }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">{title}</h2>
          {description && (
            <p className="mt-0.5 text-xs text-white/35">{description}</p>
          )}
        </div>
      </div>
      {right}
    </div>
  );
}

function MetricCard({
  icon: Icon,
  label,
  value,
  subtitle,
  color = "text-white",
  iconColor = "text-lime",
}) {
  return (
    <div
      className={`${cardClass} p-5 transition-colors hover:border-white/[0.14]`}
    >
      <div className="mb-4 flex items-center justify-between">
        <span className="text-xs font-medium tracking-wide text-white/45">
          {label}
        </span>
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/5">
          <Icon size={18} className={iconColor} />
        </div>
      </div>
      <div
        className={`wrap-break-word text-2xl font-semibold tracking-tight ${color}`}
      >
        {value}
      </div>
      {subtitle && <p className="mt-2 text-xs text-white/35">{subtitle}</p>}
    </div>
  );
}

function InfoItem({ label, value, mono = false }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[11px] uppercase tracking-wider text-white/35">
        {label}
      </span>
      <span
        className={`break-all text-sm text-white/85 ${mono ? "font-mono text-xs" : "font-medium"}`}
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
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
        up ? "bg-lime/10 text-lime" : "bg-white/6 text-white/45"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${up ? "bg-lime" : "bg-white/30"}`}
      />
      {status || "Unknown"}
    </span>
  );
}

function TrafficBar({ label, value, total, icon: Icon, textColor, barColor }) {
  const percentage = total > 0 ? (value / total) * 100 : 0;
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-white/70">
          <Icon size={15} className={textColor} />
          {label}
        </div>
        <span className="font-mono text-xs text-white/70">
          {formatBytes(value)}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-white/6">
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
    green: { text: "text-lime", bg: "bg-lime/10", arrow: "text-lime/40" },
    orange: {
      text: "text-orange-400",
      bg: "bg-orange-400/10",
      arrow: "text-orange-400/40",
    },
  }[tint];

  return (
    <div className={`${cardClass} p-5`}>
      <div className="mb-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-xl ${t.bg}`}
          >
            <Icon size={20} className={t.text} />
          </div>
          <div>
            <p className="text-xs text-white/45">{label}</p>
            <p className={`mt-1 text-2xl font-semibold ${t.text}`}>
              {formatSpeed(speed)}
            </p>
          </div>
        </div>
        <Arrow size={20} className={t.arrow} />
      </div>
      <div className="flex justify-between border-t border-white/6 pt-4">
        <span className="text-xs text-white/40">{totalLabel}</span>
        <span className="font-mono text-sm text-white/80">
          {formatBytes(total)}
        </span>
      </div>
    </div>
  );
}

/* --------------------------------- Page ----------------------------------- */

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

  if (loading && !data) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center text-sm text-gray-500">
        Loading Network information...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4">
        <AlertTriangle size={32} className="text-orange-400" />
        <p className="text-sm text-white/60">{error}</p>
        <button
          onClick={() => fetchNetwork()}
          className="rounded-xl bg-lime px-5 py-2.5 text-sm font-semibold text-black transition hover:opacity-90"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8 p-5 text-white">
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-orange-400/20 bg-orange-400/5 p-3 text-xs text-orange-300">
          <AlertTriangle size={15} />
          {error} Showing the last successfully retrieved data.
        </div>
      )}

      {/* OVERVIEW */}
      <section>
        <SectionHeader
          title="Network Overview"
          description="Current network connection and system connectivity"
          right={
            <div className="flex items-center gap-3">
              <div className="hidden text-right sm:block">
                <p className="text-[10px] uppercase tracking-wider text-white/35">
                  Last Updated
                </p>
                <p className="mt-1 font-mono text-xs text-white/65">
                  {formatTime(lastUpdated)}
                </p>
              </div>
              <button
                onClick={() => fetchNetwork()}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/4 text-white/60 transition hover:border-lime/30 hover:text-lime"
                title="Refresh network data"
              >
                <RefreshCw size={16} />
              </button>
            </div>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            icon={Wifi}
            label="Active Interfaces"
            value={activeInterfaces.length}
            subtitle={`${interfaces.length} total interfaces detected`}
            color={COLORS.green}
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
          right={
            <span className="flex items-center gap-1.5 text-[10px] text-lime">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-lime" />
              LIVE
            </span>
          }
        />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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

        <div className={`${cardClass} mt-4 p-5`}>
          <h3 className="mb-5 text-sm font-medium text-white/80">
            Data Transfer Distribution
          </h3>

          <div className="space-y-5">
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
              textColor="text-orange-400"
              barColor={BAR_COLORS.orange}
            />
          </div>

          <div className="mt-6 grid grid-cols-2 gap-4 border-t border-white/6 pt-5 sm:grid-cols-4">
            <InfoItem label="RX Errors" value={totalTraffic.rxErrors} />
            <InfoItem label="TX Errors" value={totalTraffic.txErrors} />
            <InfoItem label="RX Dropped" value={totalTraffic.rxDropped} />
            <InfoItem label="TX Dropped" value={totalTraffic.txDropped} />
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

        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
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

        <div className={`${cardClass} mt-4 p-5`}>
          <h3 className="mb-4 text-sm font-medium text-white/80">
            Connections by State
          </h3>

          {stateOptions.length === 0 ? (
            <p className="text-xs text-white/35">No connection state data.</p>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {Object.entries(connectionSummary.byState).map(
                ([state, count]) => (
                  <div
                    key={state}
                    className="rounded-xl border border-white/6 bg-white/2 p-4"
                  >
                    <p className="truncate text-[10px] uppercase tracking-wider text-white/40">
                      {state.replaceAll("_", " ")}
                    </p>
                    <p className="mt-2 text-2xl font-semibold text-white">
                      {count}
                    </p>
                  </div>
                ),
              )}
            </div>
          )}
        </div>
      </section>

      {/* INTERFACES */}
      <section>
        <SectionHeader
          icon={EthernetPort}
          title="Network Interfaces"
          description={`${interfaces.length} interfaces detected on this system`}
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
              <div
                key={key}
                className={`${cardClass} overflow-hidden transition-colors hover:border-white/12`}
              >
                <button
                  onClick={() => setExpandedInterface(isExpanded ? null : key)}
                  className="flex w-full flex-wrap items-center justify-between gap-4 p-5 text-left"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/5">
                      {iface.type === "wireless" ? (
                        <Wifi size={20} className="text-lime" />
                      ) : iface.type === "wired" ? (
                        <Cable size={20} className="text-sky-400" />
                      ) : (
                        <Monitor size={20} className="text-purple-400" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate font-semibold text-white">
                          {iface.ifaceName || iface.iface}
                        </h3>
                        {iface.default && (
                          <span className="rounded-full bg-lime/10 px-2 py-0.5 text-[9px] font-semibold text-lime">
                            DEFAULT
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-white/35">
                        {formatInterfaceType(iface.type)} ·{" "}
                        {iface.mac || "No MAC address"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <StatusBadge status={iface.operstate} />
                    {isExpanded ? (
                      <ChevronUp size={17} className="text-white/40" />
                    ) : (
                      <ChevronDown size={17} className="text-white/40" />
                    )}
                  </div>
                </button>

                <div className="grid grid-cols-1 gap-4 border-t border-white/6 px-5 py-4 sm:grid-cols-2 lg:grid-cols-4">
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
                  />
                </div>

                {isExpanded && (
                  <div className="border-t border-white/6 bg-white/1.5 p-5">
                    <h4 className="mb-4 text-xs font-semibold uppercase tracking-wider text-white/50">
                      Interface Details
                    </h4>

                    <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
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
                        <h4 className="mb-4 mt-7 text-xs font-semibold uppercase tracking-wider text-white/50">
                          Interface Traffic
                        </h4>

                        <div className="grid grid-cols-2 gap-5 sm:grid-cols-4">
                          <InfoItem
                            label="Received"
                            value={formatBytes(interfaceTraffic.rxBytes)}
                          />
                          <InfoItem
                            label="Transmitted"
                            value={formatBytes(interfaceTraffic.txBytes)}
                          />
                          <InfoItem
                            label="Download Speed"
                            value={formatSpeed(interfaceTraffic.rxBytesPerSec)}
                          />
                          <InfoItem
                            label="Upload Speed"
                            value={formatSpeed(interfaceTraffic.txBytesPerSec)}
                          />
                          <InfoItem
                            label="RX Errors"
                            value={interfaceTraffic.rxErrors}
                          />
                          <InfoItem
                            label="TX Errors"
                            value={interfaceTraffic.txErrors}
                          />
                          <InfoItem
                            label="RX Dropped"
                            value={interfaceTraffic.rxDropped}
                          />
                          <InfoItem
                            label="TX Dropped"
                            value={interfaceTraffic.txDropped}
                          />
                          <InfoItem
                            label="Sample Duration"
                            value={`${interfaceTraffic.sampleMs ?? 0} ms`}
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
          <div className={`${cardClass} p-8 text-center`}>
            <Wifi size={28} className="mx-auto mb-3 text-white/25" />
            <p className="text-sm text-white/60">
              No Wi-Fi information available
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {wifi.map((network, index) => {
              const quality = Math.max(0, Math.min(100, network.quality || 0));
              return (
                <div
                  key={`${network.ssid}-${index}`}
                  className={`${cardClass} p-5`}
                >
                  <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-lime/10">
                        <Wifi size={23} className="text-lime" />
                      </div>
                      <div>
                        <h3 className="text-lg font-semibold text-white">
                          {network.ssid || "Unknown Network"}
                        </h3>
                        <p className="mt-1 text-xs text-white/40">
                          {network.security || "Unknown security"}
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <p className="text-2xl font-semibold text-lime">
                        {quality}%
                      </p>
                      <p className="text-[10px] uppercase tracking-wider text-white/35">
                        Signal Quality
                      </p>
                    </div>
                  </div>

                  <div className="mb-6">
                    <div className="mb-2 flex justify-between text-xs">
                      <span className="text-white/40">Signal Strength</span>
                      <span className="font-mono text-white/70">
                        {formatValue(network.signalLevel, " dBm")}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-white/6">
                      <div
                        className="h-full rounded-full bg-lime transition-all duration-500"
                        style={{ width: `${quality}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-5 border-t border-white/6 pt-5 sm:grid-cols-3 lg:grid-cols-6">
                    <InfoItem label="SSID" value={network.ssid} />
                    <InfoItem label="BSSID" value={network.bssid} mono />
                    <InfoItem label="Security" value={network.security} />
                    <InfoItem label="Channel" value={network.channel} />
                    <InfoItem
                      label="Frequency"
                      value={formatFrequency(network.frequency)}
                    />
                    <InfoItem
                      label="TX Rate"
                      value={formatValue(network.txRate, " Mbps")}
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

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className={`${cardClass} p-5`}>
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-400/10">
                <Router size={19} className="text-sky-400" />
              </div>
              <div>
                <h3 className="text-sm font-medium text-white">
                  Default Gateway
                </h3>
                <p className="text-xs text-white/35">Primary network route</p>
              </div>
            </div>
            <p className="break-all font-mono text-lg text-white/85">
              {data?.defaultGateway || "Unavailable"}
            </p>
          </div>

          <div className={`${cardClass} p-5`}>
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-400/10">
                <Server size={19} className="text-purple-400" />
              </div>
              <div>
                <h3 className="text-sm font-medium text-white">DNS Servers</h3>
                <p className="text-xs text-white/35">Configured name servers</p>
              </div>
            </div>

            <div className="space-y-3">
              {(dns.servers || []).length > 0 ? (
                dns.servers.map((server, index) => (
                  <div
                    key={`${server}-${index}`}
                    className="flex items-center justify-between gap-3 rounded-lg bg-white/3 px-3 py-2.5"
                  >
                    <span className="break-all font-mono text-xs text-white/75">
                      {server}
                    </span>
                    <span className="shrink-0 text-[10px] text-white/30">
                      DNS {index + 1}
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-xs text-white/35">No DNS servers detected</p>
              )}
            </div>
          </div>
        </div>

        {(dns.byInterface || []).length > 0 && (
          <div className={`${cardClass} mt-4 p-5`}>
            <h3 className="mb-4 text-sm font-medium text-white/80">
              DNS by Interface
            </h3>
            <div className="space-y-3">
              {dns.byInterface.map((item, index) => (
                <div
                  key={index}
                  className="rounded-xl border border-white/6 p-4"
                >
                  <p className="mb-2 text-xs font-semibold text-white/70">
                    {item.iface || `Interface ${index + 1}`}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(item.servers || []).map((server) => (
                      <span
                        key={server}
                        className="rounded-lg bg-white/5 px-3 py-2 font-mono text-xs text-white/65"
                      >
                        {server}
                      </span>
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
            <span className="rounded-lg border border-white/[0.07] bg-white/3 px-3 py-1.5 text-[10px] text-white/50">
              {connections.truncated ? "Results truncated" : "Complete results"}
            </span>
          }
        />

        <div className={`${cardClass} overflow-hidden`}>
          <div className="flex flex-col gap-3 border-b border-white/6 p-4 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search IP, port, process, PID..."
                className="w-full rounded-xl border border-white/8 bg-white/3 py-2.5 pl-10 pr-4 text-xs text-white outline-none transition placeholder:text-white/25 focus:border-lime/30"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <select
                value={protocolFilter}
                onChange={(e) => setProtocolFilter(e.target.value)}
                className="rounded-xl border border-white/8 bg-[#171719] px-3 py-2.5 text-xs text-white/70 outline-none"
              >
                <option value="all">All Protocols</option>
                <option value="tcp">TCP</option>
                <option value="udp">UDP</option>
              </select>

              <select
                value={stateFilter}
                onChange={(e) => setStateFilter(e.target.value)}
                className="rounded-xl border border-white/8 bg-[#171719] px-3 py-2.5 text-xs text-white/70 outline-none"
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
              <thead className="bg-white/2.5">
                <tr className="text-[10px] uppercase tracking-wider text-white/35">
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
                    <th key={h} className="px-4 py-4 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-white/5">
                {displayedConnections.map((c, index) => {
                  const proto = protoOf(c.protocol);
                  return (
                    <tr
                      key={`${c.protocol}-${c.localAddress}-${c.localPort}-${c.peerAddress}-${c.peerPort}-${index}`}
                      className="transition hover:bg-white/2.5"
                    >
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-md px-2 py-1 text-[9px] font-semibold uppercase ${
                            proto === "tcp"
                              ? "bg-sky-400/10 text-sky-400"
                              : "bg-purple-400/10 text-purple-400"
                          }`}
                        >
                          {c.protocol}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[10px] text-white/65">
                        {c.state || "—"}
                      </td>
                      <td
                        className="max-w-45 truncate px-4 py-3 font-mono text-[10px] text-white/65"
                        title={c.localAddress}
                      >
                        {c.localAddress || "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-white/70">
                        {c.localPort || "—"}
                      </td>
                      <td
                        className="max-w-45 truncate px-4 py-3 font-mono text-[10px] text-white/65"
                        title={c.peerAddress}
                      >
                        {c.peerAddress || "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-white/70">
                        {c.peerPort || "—"}
                      </td>
                      <td
                        className="max-w-37.5 truncate px-4 py-3 text-xs text-white/70"
                        title={c.process}
                      >
                        {c.process || "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-white/50">
                        {c.pid ?? "—"}
                      </td>
                    </tr>
                  );
                })}

                {displayedConnections.length === 0 && (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-12 text-center text-xs text-white/35"
                    >
                      No matching connections found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/6 p-4">
            <p className="text-xs text-white/35">
              Showing {displayedConnections.length} of{" "}
              {filteredConnections.length} filtered connections
            </p>

            {filteredConnections.length > 15 && (
              <button
                onClick={() => setShowAllConnections((v) => !v)}
                className="flex items-center gap-2 rounded-lg border border-white/8 px-3 py-2 text-xs text-white/65 transition hover:border-lime/30 hover:text-lime"
              >
                {showAllConnections ? "Show Less" : "Show All"}
                {showAllConnections ? (
                  <ChevronUp size={14} />
                ) : (
                  <ChevronDown size={14} />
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

        <div className={`${cardClass} p-5`}>
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
            <InfoItem label="Platform" value={data?.platform} />
            <InfoItem label="Last Sample" value={formatTime(data?.timestamp)} />
            <InfoItem label="Detected Interfaces" value={interfaces.length} />
            <InfoItem label="Wi-Fi Networks" value={wifi.length} />
            <InfoItem label="TCP Connections" value={connectionSummary.tcp} />
            <InfoItem label="UDP Connections" value={connectionSummary.udp} />
            <InfoItem
              label="Connection Results"
              value={connectionItems.length}
            />
            <InfoItem
              label="Truncated Results"
              value={connections.truncated ? "Yes" : "No"}
            />
          </div>
        </div>
      </section>
    </div>
  );
}

export default Network;
