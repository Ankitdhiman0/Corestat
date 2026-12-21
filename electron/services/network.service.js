const si = require("systeminformation");
const dns = require("dns");
const fs = require("fs/promises");
const { execFile, spawn } = require("child_process");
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

const toArray = (value) =>
  Array.isArray(value) ? value : value ? [value] : [];

// ---- Windows persistent worker & Wi-Fi helpers ----------------------------

let _winNetWorker = null;
let _winNetBusy = false;
let _winNetCache = null;
let _winNetIdleTimer = null;

function _stopWindowsNetWorker() {
  if (_winNetIdleTimer) {
    clearTimeout(_winNetIdleTimer);
    _winNetIdleTimer = null;
  }
  if (!_winNetWorker) return;
  const worker = _winNetWorker;
  _winNetWorker = null;
  try {
    if (worker.stdin && !worker.stdin.destroyed) {
      worker.stdin.write("EXIT\n");
      worker.stdin.end();
    }
  } catch {
    // Ignore cleanup errors.
  }
  try {
    worker.kill();
  } catch {
    // Ignore cleanup errors.
  }
}

function _scheduleWindowsNetIdleStop() {
  if (_winNetIdleTimer) clearTimeout(_winNetIdleTimer);
  _winNetIdleTimer = setTimeout(() => {
    if (!_winNetBusy) {
      _stopWindowsNetWorker();
    }
  }, 60000);
  if (typeof _winNetIdleTimer.unref === "function") {
    _winNetIdleTimer.unref();
  }
}

function _ensureWindowsNetWorker() {
  if (_winNetWorker && !_winNetWorker.killed) {
    return _winNetWorker;
  }

  // Uses direct CIM classes (no slow CDXML wrapper modules)
  const psScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq 'EXIT') { break }

  $dnsEntries = @()
  $adapters = @()
  $ipIfaces = @()
  $profiles = @()
  $gateway = $null
  $perfFmt = @()
  $perfRaw = @()
  $ndisRssi = $null
  $ndisFreq = $null
  $ndisSsid = $null

  try {
    $dnsEntries = @(Get-CimInstance -Namespace root\\StandardCimv2 -ClassName MSFT_DNSClientServerAddress |
      Where-Object { $_.ServerAddresses.Count -gt 0 } |
      Select-Object InterfaceAlias, InterfaceIndex, AddressFamily, ServerAddresses)
  } catch {}

  try {
    $adapters = @(Get-CimInstance -Namespace root\\StandardCimv2 -ClassName MSFT_NetAdapter |
      Select-Object Name, InterfaceDescription, InterfaceIndex, State, FullDuplex, TransmitLinkSpeed, NdisPhysicalMedium, Virtual)
  } catch {}

  try {
    $ipIfaces = @(Get-CimInstance -Namespace root\\StandardCimv2 -ClassName MSFT_NetIPInterface -Filter "AddressFamily=2" |
      Select-Object InterfaceIndex, InterfaceAlias, NlMtu, Dhcp)
  } catch {}

  try {
    $profiles = @(Get-CimInstance -Namespace root\\StandardCimv2 -ClassName MSFT_NetConnectionProfile |
      Select-Object InterfaceIndex, InterfaceAlias, Name)
  } catch {}

  try {
    $route = Get-CimInstance -Namespace root\\StandardCimv2 -ClassName MSFT_NetRoute -Filter "AddressFamily=2 AND DestinationPrefix='0.0.0.0/0'" |
      Sort-Object RouteMetric | Select-Object -First 1 NextHop
    if ($route) { $gateway = $route.NextHop }
  } catch {}

  try {
    $perfFmt = @(Get-CimInstance -ClassName Win32_PerfFormattedData_Tcpip_NetworkInterface |
      Select-Object Name, BytesReceivedPersec, BytesSentPersec, PacketsReceivedErrors, PacketsOutboundErrors, PacketsReceivedDiscarded, PacketsOutboundDiscarded)
  } catch {}

  try {
    $perfRaw = @(Get-CimInstance -ClassName Win32_PerfRawData_Tcpip_NetworkInterface |
      Select-Object Name, BytesReceivedPersec, BytesSentPersec, PacketsReceivedErrors, PacketsOutboundErrors, PacketsReceivedDiscarded, PacketsOutboundDiscarded)
  } catch {}

  try {
    $r = Get-CimInstance -Namespace root\\wmi -ClassName MSNdis_80211_ReceivedSignalStrength | Select-Object -First 1 InstanceName, Ndis80211ReceivedSignalStrength
    if ($r) { $ndisRssi = $r }
  } catch {}

  try {
    $c = Get-CimInstance -Namespace root\\wmi -ClassName MSNdis_80211_Configuration | Select-Object -First 1 InstanceName, Ndis80211Config
    if ($c -and $c.Ndis80211Config) {
      $ndisFreq = [PSCustomObject]@{ InstanceName = $c.InstanceName; DSConfig = $c.Ndis80211Config.DSConfig }
    }
  } catch {}

  try {
    $s = Get-CimInstance -Namespace root\\wmi -ClassName MSNdis_80211_ServiceSetIdentifier | Select-Object -First 1 InstanceName, Ndis80211SsId
    if ($s -and $s.Ndis80211SsId) {
      $len = [int]$s.Ndis80211SsId.NdisSsidLength
      if ($len -gt 0 -and $len -le 32) {
        $ssidText = [System.Text.Encoding]::UTF8.GetString($s.Ndis80211SsId.NdisSsid, 0, $len)
        $ndisSsid = [PSCustomObject]@{ InstanceName = $s.InstanceName; Ssid = $ssidText }
      }
    }
  } catch {}

  $out = @{
    dns = @($dnsEntries)
    adapters = @($adapters)
    ipIfaces = @($ipIfaces)
    profiles = @($profiles)
    gateway = $gateway
    perfFmt = @($perfFmt)
    perfRaw = @($perfRaw)
    ndisRssi = $ndisRssi
    ndisFreq = $ndisFreq
    ndisSsid = $ndisSsid
  } | ConvertTo-Json -Compress -Depth 4

  [Console]::Out.WriteLine($out)
  [Console]::Out.Flush()
}
`;

  const encoded = Buffer.from(psScript, "utf16le").toString("base64");
  const worker = spawn(
    "powershell.exe",
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-EncodedCommand",
      encoded,
    ],
    {
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    },
  );

  if (typeof worker.unref === "function") {
    worker.unref();
  }

  worker._stdoutBuf = "";
  worker._isWarm = false;
  worker._pendingResolve = null;
  worker._pendingReject = null;

  worker.stdout.on("data", (chunk) => {
    worker._stdoutBuf += chunk.toString("utf8");
    let newlineIdx;
    while ((newlineIdx = worker._stdoutBuf.indexOf("\n")) !== -1) {
      const line = worker._stdoutBuf.slice(0, newlineIdx).trim();
      worker._stdoutBuf = worker._stdoutBuf.slice(newlineIdx + 1);
      if (line.startsWith("{") && worker._pendingResolve) {
        worker._isWarm = true;
        const resolve = worker._pendingResolve;
        worker._pendingResolve = null;
        worker._pendingReject = null;
        resolve(line);
      }
    }
  });

  const handleExit = () => {
    if (_winNetWorker === worker) {
      _winNetWorker = null;
    }
    if (worker._pendingReject) {
      const reject = worker._pendingReject;
      worker._pendingResolve = null;
      worker._pendingReject = null;
      reject(new Error("PowerShell network worker exited"));
    }
  };

  worker.on("error", handleExit);
  worker.on("exit", handleExit);

  _winNetWorker = worker;
  return worker;
}

async function queryWindowsNetworkData() {
  if (_winNetBusy) return _winNetCache;

  _winNetBusy = true;
  try {
    const worker = _ensureWindowsNetWorker();
    const timeoutMs = worker._isWarm ? 5000 : 15000;

    const rawJson = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        worker._pendingResolve = null;
        worker._pendingReject = null;
        _stopWindowsNetWorker();
        reject(new Error("PowerShell network worker timeout"));
      }, timeoutMs);

      worker._pendingResolve = (line) => {
        clearTimeout(timer);
        resolve(line);
      };
      worker._pendingReject = (err) => {
        clearTimeout(timer);
        reject(err);
      };

      worker.stdin.write("1\n");
    });

    const parsed = JSON.parse(rawJson);
    _winNetCache = parsed;
    _scheduleWindowsNetIdleStop();
    return parsed;
  } catch {
    return _winNetCache;
  } finally {
    _winNetBusy = false;
  }
}

function channelToFrequencyMHz(channel, band = "") {
  if (!Number.isFinite(channel) || channel <= 0) return null;
  if (/6\s*ghz/i.test(band)) {
    return 5950 + channel * 5;
  }
  if (/5\s*ghz/i.test(band) || channel > 14) {
    return 5000 + channel * 5;
  }
  if (channel === 14) return 2484;
  return 2407 + channel * 5;
}

function frequencyMHzToChannel(freqMHz) {
  if (!Number.isFinite(freqMHz) || freqMHz <= 0) return null;
  if (freqMHz === 2484) return 14;
  if (freqMHz >= 2412 && freqMHz <= 2472) {
    return Math.round((freqMHz - 2407) / 5);
  }
  if (freqMHz >= 5000 && freqMHz < 5950) {
    return Math.round((freqMHz - 5000) / 5);
  }
  if (freqMHz >= 5955) {
    return Math.round((freqMHz - 5950) / 5);
  }
  return null;
}

function parseNetshWlanInterfaces(output) {
  if (!output) return [];

  const blocks = [];
  let current = null;

  for (const rawLine of output.split(/\r?\n/)) {
    const idx = rawLine.indexOf(":");
    if (idx === -1) continue;

    const key = rawLine.slice(0, idx).trim().toLowerCase();
    const val = rawLine.slice(idx + 1).trim();

    if (key === "name") {
      if (current) blocks.push(current);
      current = { name: val };
    } else if (current && key) {
      current[key] = val;
    }
  }
  if (current) blocks.push(current);

  const results = [];
  for (const fields of blocks) {
    const state = (fields["state"] || "").toLowerCase();
    if (!fields["name"] || (state && state !== "connected")) continue;

    const ssid = fields["ssid"] || null;
    const bssid = fields["ap bssid"] || fields["bssid"] || null;

    const signalMatch = (fields["signal"] || "").match(/(\d+)/);
    const quality = signalMatch ? Number(signalMatch[1]) : null;
    const signalLevel = quality != null ? Math.round(quality / 2 - 100) : null;

    const chNum = Number(fields["channel"]);
    const channel = Number.isFinite(chNum) && chNum > 0 ? chNum : null;
    const frequency = channelToFrequencyMHz(channel, fields["band"] || "");

    const txRaw =
      fields["transmit rate (mbps)"] || fields["receive rate (mbps)"] || "";
    const txMatch = txRaw.match(/([\d.]+)/);
    const txRate = txMatch ? Number(txMatch[1]) : null;

    results.push({
      iface: fields["name"],
      ssid,
      bssid,
      security: fields["authentication"] || null,
      channel,
      frequency,
      signalLevel,
      quality,
      txRate,
    });
  }

  return results;
}

async function getWindowsWifiSecurityFromProfile(ssid) {
  if (!ssid) return null;
  try {
    const { stdout } = await execFileAsync(
      "netsh",
      ["wlan", "show", "profiles", `name=${ssid}`],
      { timeout: 2500, windowsHide: true },
    );
    const authMatch = stdout.match(/^\s*Authentication\s*:\s*(.+)$/im);
    return authMatch ? authMatch[1].trim() : null;
  } catch {
    return null;
  }
}

async function getWindowsWifiConnections(winData, interfaceList) {
  let netshItems = [];
  try {
    const { stdout } = await execFileAsync(
      "netsh",
      ["wlan", "show", "interfaces"],
      { timeout: 3000, windowsHide: true },
    );
    netshItems = parseNetshWlanInterfaces(stdout);
  } catch {
    // Windows 11 Location Privacy or WLAN service unavailable
  }

  const adapters = toArray(winData?.adapters);
  const profiles = toArray(winData?.profiles);

  // NDIS fallback values (available on some drivers even when netsh blocks Location)
  const ndisSignalDbm = num(winData?.ndisRssi?.Ndis80211ReceivedSignalStrength);
  const ndisQuality =
    ndisSignalDbm != null
      ? Math.max(0, Math.min(100, Math.round((ndisSignalDbm + 100) * 2)))
      : null;
  const dsConfigKhz = num(winData?.ndisFreq?.DSConfig);
  const ndisFreqMHz =
    dsConfigKhz != null && dsConfigKhz > 100000
      ? Math.round(dsConfigKhz / 1000)
      : null;
  const ndisChannel = frequencyMHzToChannel(ndisFreqMHz);
  const ndisSsid = winData?.ndisSsid?.Ssid || null;

  // Build active Wi-Fi adapter list from Win32/CIM or si.networkInterfaces() fallback
  let wifiAdapters = adapters
    .filter(
      (a) =>
        (Number(a?.State) === 2 ||
          Number(a?.NdisPhysicalMedium) === 9 ||
          /wi-?fi|wlan|wireless|802\.11/i.test(
            `${a?.Name || ""} ${a?.InterfaceDescription || ""}`,
          )) &&
        !a?.Virtual,
    )
    .map((a) => ({
      iface: a.Name,
      ifaceName: a.InterfaceDescription,
      interfaceIndex: a.InterfaceIndex,
      speedMbps:
        Number(a.TransmitLinkSpeed) > 0
          ? Number((Number(a.TransmitLinkSpeed) / 1e6).toFixed(1))
          : null,
    }));

  if (wifiAdapters.length === 0) {
    wifiAdapters = interfaceList
      .filter(
        (i) => i.type === "wireless" && i.operstate === "up" && !i.virtual,
      )
      .map((i) => ({
        iface: i.iface,
        ifaceName: i.ifaceName,
        interfaceIndex: null,
        speedMbps: i.speed,
      }));
  } else {
    const upNames = new Set(
      interfaceList
        .filter((i) => i.operstate === "up")
        .map((i) => String(i.iface || "").toLowerCase()),
    );
    if (upNames.size > 0) {
      wifiAdapters = wifiAdapters.filter((a) =>
        upNames.has(String(a.iface || "").toLowerCase()),
      );
    }
  }

  if (netshItems.length > 0) {
    return Promise.all(
      netshItems.map(async (item) => {
        const ifaceLower = String(item.iface || "").toLowerCase();
        const adapter = wifiAdapters.find(
          (a) => String(a.iface || "").toLowerCase() === ifaceLower,
        );
        const ifaceMeta = interfaceList.find(
          (i) => String(i.iface || "").toLowerCase() === ifaceLower,
        );
        const profile = profiles.find(
          (p) =>
            (adapter?.interfaceIndex != null &&
              p?.InterfaceIndex === adapter.interfaceIndex) ||
            String(p?.InterfaceAlias || "").toLowerCase() === ifaceLower,
        );
        const ssid = item.ssid || profile?.Name || ndisSsid || null;
        const security =
          item.security || (await getWindowsWifiSecurityFromProfile(ssid));

        return {
          ...item,
          ssid,
          security,
          channel: item.channel ?? ndisChannel,
          frequency: item.frequency ?? ndisFreqMHz,
          signalLevel: item.signalLevel ?? ndisSignalDbm,
          quality: item.quality ?? ndisQuality,
          txRate: item.txRate ?? adapter?.speedMbps ?? ifaceMeta?.speed ?? null,
        };
      }),
    );
  }

  // Fallback when netsh is blocked by Windows 11 Location Services
  return Promise.all(
    wifiAdapters.map(async (adapter) => {
      const ifaceLower = String(adapter.iface || "").toLowerCase();
      const profile = profiles.find(
        (p) =>
          (adapter.interfaceIndex != null &&
            p?.InterfaceIndex === adapter.interfaceIndex) ||
          String(p?.InterfaceAlias || "").toLowerCase() === ifaceLower,
      );
      const ssid = profile?.Name || ndisSsid || null;
      const security = await getWindowsWifiSecurityFromProfile(ssid);

      return {
        iface: adapter.iface,
        ssid,
        bssid: null,
        security,
        channel: ndisChannel,
        frequency: ndisFreqMHz,
        signalLevel: ndisSignalDbm,
        quality: ndisQuality,
        txRate: adapter.speedMbps ?? null,
      };
    }),
  );
}

const normPerfIface = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[()[\]/\\#]/g, "_");

function getWindowsPerfRatesMap(winData) {
  const map = new Map();
  for (const f of toArray(winData?.perfFmt)) {
    if (f?.Name) map.set(normPerfIface(f.Name), f);
  }
  return map;
}

function buildWindowsTrafficFallback(winData, interfaceList) {
  const fmtByNorm = getWindowsPerfRatesMap(winData);
  const rawList = toArray(winData?.perfRaw);
  if (fmtByNorm.size === 0 && rawList.length === 0) return [];

  const rawByNorm = new Map();
  for (const r of rawList) {
    if (r?.Name) rawByNorm.set(normPerfIface(r.Name), r);
  }

  const results = [];
  for (const meta of interfaceList) {
    if (meta.internal) continue;
    const key = normPerfIface(meta.ifaceName);
    const fmt = fmtByNorm.get(key);
    const raw = rawByNorm.get(key);
    if (!fmt && !raw) continue;

    results.push({
      iface: meta.iface,
      operstate: meta.operstate,
      rx_bytes: num(raw?.BytesReceivedPersec),
      tx_bytes: num(raw?.BytesSentPersec),
      rx_sec: num(fmt?.BytesReceivedPersec),
      tx_sec: num(fmt?.BytesSentPersec),
      rx_errors: num(raw?.PacketsReceivedErrors ?? fmt?.PacketsReceivedErrors),
      tx_errors: num(raw?.PacketsOutboundErrors ?? fmt?.PacketsOutboundErrors),
      rx_dropped: num(
        raw?.PacketsReceivedDiscarded ?? fmt?.PacketsReceivedDiscarded,
      ),
      tx_dropped: num(
        raw?.PacketsOutboundDiscarded ?? fmt?.PacketsOutboundDiscarded,
      ),
      ms: 1000,
    });
  }

  return results;
}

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

  let stats = await safeCall(() => si.networkStats("*"));
  if (isWindows && (!Array.isArray(stats) || stats.length === 0)) {
    stats = await safeCall(() => si.networkStats());
  }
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

const getDnsServers = async (winData = null) => {
  let servers = [];
  let byInterface = [];

  if (isWindows) {
    const entries = toArray(winData?.dns);
    if (entries.length) {
      const grouped = new Map();
      for (const e of entries) {
        if (!e?.InterfaceAlias) continue;
        const addrs = toArray(e.ServerAddresses).filter(
          (addr) => addr && !/^fec0:0:0:ffff::/i.test(String(addr)),
        );
        if (!addrs.length) continue;
        const existing = grouped.get(e.InterfaceAlias) || [];
        grouped.set(e.InterfaceAlias, [...new Set([...existing, ...addrs])]);
      }

      byInterface = Array.from(grouped.entries()).map(([iface, list]) => ({
        iface,
        servers: list,
      }));
      servers = byInterface.flatMap((e) => e.servers);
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
  const [
    interfaces,
    rawStats,
    connections,
    defaultGateway,
    winData,
    wifiSiRaw,
  ] = await Promise.all([
    safeCall(() => si.networkInterfaces(), []),
    sampleNetworkStats(),
    getConnections(maxConnections),
    safeCall(() => si.networkGatewayDefault()),
    isWindows ? safeCall(queryWindowsNetworkData) : Promise.resolve(null),
    isWindows ? Promise.resolve([]) : safeCall(() => si.wifiConnections(), []),
  ]);

  const dnsInfo = await safeCall(() => getDnsServers(winData), {
    servers: dns.getServers(),
    byInterface: [],
  });

  const winAdapters = isWindows ? toArray(winData?.adapters) : [];
  const winIpIfaces = isWindows ? toArray(winData?.ipIfaces) : [];

  const interfaceList = toArray(interfaces).map((item) => {
    let mtu = num(item.mtu);
    let speed = num(item.speed);
    let duplex = item.duplex || null;
    let dhcp = item.dhcp ?? null;
    let virtual = item.virtual;

    if (isWindows && winAdapters.length) {
      const ifaceLower = String(item.iface || "").toLowerCase();
      const nameLower = String(item.ifaceName || "").toLowerCase();

      const adapter = winAdapters.find(
        (a) =>
          (ifaceLower && String(a?.Name || "").toLowerCase() === ifaceLower) ||
          (nameLower &&
            String(a?.InterfaceDescription || "").toLowerCase() === nameLower),
      );
      const ipIf = winIpIfaces.find(
        (ip) =>
          (adapter && ip?.InterfaceIndex === adapter.InterfaceIndex) ||
          (ifaceLower &&
            String(ip?.InterfaceAlias || "").toLowerCase() === ifaceLower),
      );

      const nlMtu = num(ipIf?.NlMtu);
      if ((!mtu || mtu <= 0) && nlMtu > 0 && nlMtu < 65536) {
        mtu = nlMtu;
      }
      if (
        (!speed || speed <= 0) &&
        item.operstate === "up" &&
        num(adapter?.TransmitLinkSpeed) > 0
      ) {
        speed = Number((Number(adapter.TransmitLinkSpeed) / 1e6).toFixed(1));
      }
      if (
        !duplex &&
        adapter &&
        adapter.FullDuplex !== null &&
        adapter.FullDuplex !== undefined
      ) {
        duplex = adapter.FullDuplex ? "full" : "half";
      }
      if (dhcp == null && ipIf && ipIf.Dhcp != null) {
        dhcp =
          Number(ipIf.Dhcp) === 1 ||
          String(ipIf.Dhcp).toLowerCase() === "enabled";
      }
      if (virtual == null && adapter?.Virtual != null) {
        virtual = Boolean(adapter.Virtual);
      } else if (
        !virtual &&
        /hyper-v|vethernet|virtual|vmware|vbox|wsl|loopback|tap-|tun|wireguard|tailscale|zerotier|cloudflare/i.test(
          `${item.iface || ""} ${item.ifaceName || ""}`,
        )
      ) {
        virtual = true;
      }
    }

    return {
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
      mtu,
      speed, // link speed in Mbit/s
      duplex,
      dhcp,
      virtual,
      internal: item.internal,
    };
  });

  let stats = toArray(rawStats);
  if (isWindows && stats.length === 0) {
    stats = buildWindowsTrafficFallback(winData, interfaceList);
  }

  // Windows may report stats under ifaceName instead of iface, so match both
  const metaByName = new Map();
  for (const i of interfaceList) {
    if (i.iface) metaByName.set(i.iface.toLowerCase(), i);
    if (i.ifaceName) metaByName.set(i.ifaceName.toLowerCase(), i);
  }

  const winPerfRates = isWindows ? getWindowsPerfRatesMap(winData) : null;

  const perInterface = stats.map((s) => {
    const meta = metaByName.get(String(s.iface).toLowerCase());
    let rxSec = num(s.rx_sec);
    let txSec = num(s.tx_sec);

    if (isWindows && winPerfRates && (rxSec == null || txSec == null)) {
      const perf =
        winPerfRates.get(normPerfIface(meta?.ifaceName)) ||
        winPerfRates.get(normPerfIface(s.iface));
      if (perf) {
        if (rxSec == null) rxSec = num(perf.BytesReceivedPersec);
        if (txSec == null) txSec = num(perf.BytesSentPersec);
      }
    }

    return {
      iface: s.iface,
      operstate: s.operstate,
      internal: meta ? meta.internal : s.iface === "lo",
      virtual: meta ? meta.virtual : false,

      // Totals (OS counters, accumulated since boot)
      rxBytes: num(s.rx_bytes),
      txBytes: num(s.tx_bytes),

      // Live speed in bytes per second
      rxBytesPerSec: rxSec,
      txBytesPerSec: txSec,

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

  const wifiRaw = isWindows
    ? await safeCall(
        () => getWindowsWifiConnections(winData, interfaceList),
        [],
      )
    : wifiSiRaw;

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
    defaultGateway: defaultGateway || winData?.gateway || null,
    dns: dnsInfo,
    interfaces: interfaceList,
    traffic: { total, interfaces: perInterface },
    connections,
    wifi,
  };
};

module.exports = { getNetworkInfo };
