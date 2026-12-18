const si = require("systeminformation");
const dns = require("dns");
const fs = require("fs/promises");
const { execFile } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);
const isWindows = process.platform === "win32";
const isMac = process.platform === "darwin";

const MIN_SAMPLE_INTERVAL_MS = 1000;
const DEFAULT_MAX_CONNECTIONS = 500;

// ---- Helpers --------------------------------------------------------------

const safeCall = async (method, fallback = null) => {
  try {
    return await method();
  } catch (error) {
    return fallback;
  }
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const num = (value) => (Number.isFinite(value) ? value : null);

// Sum that returns null when no value is available (instead of a misleading 0)
const sum = (items, key) => {
  const values = items.map((i) => i[key]).filter(Number.isFinite);
  return values.length ? values.reduce((a, b) => a + b, 0) : null;
};

const runPowerShell = async (script) => {
  const { stdout } = await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    { timeout: 8000, windowsHide: true },
  );
  return stdout.trim();
};

const toArray = (value) =>
  Array.isArray(value) ? value : value ? [value] : [];

// ---- Live traffic sampling ------------------------------------------------

// systeminformation computes rx_sec / tx_sec from the difference between two
// calls, so the very first call must be primed and followed by a second one.
let lastStatsAt = 0;

const sampleNetworkStats = async () => {
  if (!lastStatsAt) {
    await safeCall(() => si.networkStats("*")); // prime
    lastStatsAt = Date.now();
    await sleep(MIN_SAMPLE_INTERVAL_MS);
  } else {
    const elapsed = Date.now() - lastStatsAt;
    if (elapsed < MIN_SAMPLE_INTERVAL_MS) {
      await sleep(MIN_SAMPLE_INTERVAL_MS - elapsed);
    }
  }

  const stats = await safeCall(() => si.networkStats("*"));
  lastStatsAt = Date.now();
  return stats || [];
};

// ---- DNS servers ----------------------------------------------------------

const parseResolvConf = (text) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("nameserver"))
    .map((line) => line.split(/\s+/)[1])
    .filter(Boolean);

const getDnsServers = async () => {
  let servers = [];
  let byInterface = [];

  if (isWindows) {
    const out = await safeCall(() =>
      runPowerShell(
        `Get-DnsClientServerAddress |
         Where-Object { $_.ServerAddresses.Count -gt 0 } |
         Select-Object InterfaceAlias, ServerAddresses |
         ConvertTo-Json -Compress`,
      ),
    );
    if (out) {
      try {
        byInterface = toArray(JSON.parse(out)).map((e) => ({
          iface: e.InterfaceAlias,
          servers: toArray(e.ServerAddresses),
        }));
        servers = byInterface.flatMap((e) => e.servers);
      } catch (e) {
        /* fall through to dns.getServers() */
      }
    }
  } else if (isMac) {
    const out = await safeCall(async () => {
      const { stdout } = await execFileAsync("scutil", ["--dns"], {
        timeout: 5000,
      });
      return stdout;
    });
    if (out) {
      servers = [...out.matchAll(/nameserver\[\d+\]\s*:\s*(\S+)/g)].map(
        (m) => m[1],
      );
    }
  } else {
    // Prefer the real upstream servers over the 127.0.0.53 systemd stub
    for (const file of [
      "/run/systemd/resolve/resolv.conf",
      "/etc/resolv.conf",
    ]) {
      const text = await safeCall(() => fs.readFile(file, "utf8"));
      if (text) {
        servers = parseResolvConf(text);
        if (servers.length) break;
      }
    }
  }

  if (!servers.length) servers = dns.getServers();

  return { servers: [...new Set(servers)], byInterface };
};

// ---- Connections ----------------------------------------------------------

const STATE_ORDER = { ESTABLISHED: 0, LISTEN: 1 };

const getConnections = async (maxConnections) => {
  const raw = await safeCall(() => si.networkConnections(), []);
  const all = (raw || []).filter((c) => /^(tcp|udp)/i.test(c.protocol || ""));

  // Fill in missing process names from the process list (only when needed)
  let pidToName = null;
  if (all.some((c) => c.pid > 0 && !c.process)) {
    const procs = await safeCall(() => si.processes());
    pidToName = new Map((procs?.list || []).map((p) => [p.pid, p.name]));
  }

  const items = all.map((c) => ({
    protocol: (c.protocol || "").toLowerCase(),
    state: c.state || "",
    localAddress: c.localAddress,
    localPort: c.localPort,
    peerAddress: c.peerAddress,
    peerPort: c.peerPort,
    pid: c.pid > 0 ? c.pid : null,
    process: c.process || (pidToName && pidToName.get(c.pid)) || null,
  }));

  // Summary is computed on the full list, before truncation
  const byState = {};
  let tcp = 0;
  let udp = 0;
  for (const c of items) {
    if (c.protocol.startsWith("tcp")) tcp++;
    else udp++;
    const state = (c.state || "NONE").toUpperCase();
    byState[state] = (byState[state] || 0) + 1;
  }

  items.sort(
    (a, b) =>
      (STATE_ORDER[(a.state || "").toUpperCase()] ?? 2) -
      (STATE_ORDER[(b.state || "").toUpperCase()] ?? 2),
  );

  return {
    summary: { total: items.length, tcp, udp, byState },
    items: items.slice(0, maxConnections),
    truncated: items.length > maxConnections,
  };
};

// ---- Main -----------------------------------------------------------------

const getNetworkInfo = async ({
  maxConnections = DEFAULT_MAX_CONNECTIONS,
} = {}) => {
  const [interfaces, stats, connections, defaultGateway, dnsInfo, wifiRaw] =
    await Promise.all([
      safeCall(() => si.networkInterfaces(), []),
      sampleNetworkStats(),
      getConnections(maxConnections),
      safeCall(() => si.networkGatewayDefault()),
      safeCall(getDnsServers, { servers: dns.getServers(), byInterface: [] }),
      safeCall(() => si.wifiConnections(), []),
    ]);

  const interfaceList = toArray(interfaces).map((item) => ({
    iface: item.iface,
    ifaceName: item.ifaceName,
    type: item.type,
    default: item.default,
    operstate: item.operstate,

    ip4: item.ip4,
    ip4subnet: item.ip4subnet,
    ip6: item.ip6,
    ip6subnet: item.ip6subnet,

    mac: item.mac,
    mtu: num(item.mtu),
    speed: num(item.speed), // link speed in Mbit/s
    duplex: item.duplex || null,
    dhcp: item.dhcp ?? null,
    virtual: item.virtual,
    internal: item.internal,
  }));

  // Windows may report stats under ifaceName instead of iface, so match both
  const metaByName = new Map();
  for (const i of interfaceList) {
    if (i.iface) metaByName.set(i.iface.toLowerCase(), i);
    if (i.ifaceName) metaByName.set(i.ifaceName.toLowerCase(), i);
  }

  const perInterface = toArray(stats).map((s) => {
    const meta = metaByName.get(String(s.iface).toLowerCase());
    return {
      iface: s.iface,
      operstate: s.operstate,
      internal: meta ? meta.internal : s.iface === "lo",
      virtual: meta ? meta.virtual : false,

      // Totals (OS counters, accumulated since boot)
      rxBytes: num(s.rx_bytes),
      txBytes: num(s.tx_bytes),

      // Live speed in bytes per second
      rxBytesPerSec: num(s.rx_sec),
      txBytesPerSec: num(s.tx_sec),

      // Error counters
      rxErrors: num(s.rx_errors),
      txErrors: num(s.tx_errors),
      rxDropped: num(s.rx_dropped),
      txDropped: num(s.tx_dropped),

      sampleMs: num(s.ms),
    };
  });

  // Total across physical interfaces only (avoids double counting docker/VPN)
  const physical = perInterface.filter((t) => !t.internal && !t.virtual);
  const total = {
    rxBytes: sum(physical, "rxBytes"),
    txBytes: sum(physical, "txBytes"),
    rxBytesPerSec: sum(physical, "rxBytesPerSec"),
    txBytesPerSec: sum(physical, "txBytesPerSec"),
    rxErrors: sum(physical, "rxErrors"),
    txErrors: sum(physical, "txErrors"),
    rxDropped: sum(physical, "rxDropped"),
    txDropped: sum(physical, "txDropped"),
  };

  const wifi = toArray(wifiRaw).map((w) => ({
    iface: w.iface,
    ssid: w.ssid,
    bssid: w.bssid,
    security: w.security,
    channel: num(w.channel),
    frequency: num(w.frequency), // MHz
    signalLevel: num(w.signalLevel), // dBm
    quality: num(w.quality), // percent
    txRate: num(w.txRate), // Mbit/s
  }));

  return {
    timestamp: Date.now(),
    platform: process.platform,
    defaultGateway: defaultGateway || null,
    dns: dnsInfo,
    interfaces: interfaceList,
    traffic: { total, interfaces: perInterface },
    connections,
    wifi,
  };
};

module.exports = { getNetworkInfo };
