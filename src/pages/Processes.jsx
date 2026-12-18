import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  Activity,
  Clock3,
  Cpu,
  MemoryStick,
  RefreshCw,
  Search,
  ArrowDownUp,
  X,
  Terminal,
  AlertTriangle,
  Layers,
  Zap,
  ChevronRight,
  HardDrive,
  Copy,
  Check,
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";

// --------------------------------------------------
// Constants
// --------------------------------------------------

const PAGE_SIZE = 50;

// --------------------------------------------------
// Helpers
// --------------------------------------------------

const formatMemory = (bytes) => {
  const value = Number(bytes) || 0;

  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(2)} GB`;
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(1)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`;

  return `${value.toFixed(1)} B`;
};

const formatPercent = (value) => `${(Number(value) || 0).toFixed(2)}%`;

const formatDate = (value) => {
  if (!value) return "--";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "--";

  return date.toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
};

const formatDuration = (value) => {
  if (!value) return "--";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "--";

  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));

  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes}m`;
  if (minutes) return `${minutes}m`;

  return `${seconds}s`;
};

const getState = (state = "") => String(state).trim().toLowerCase();

const stateLabel = (state) => {
  if (!state) return "Unknown";

  return state.charAt(0).toUpperCase() + state.slice(1);
};

const stateStyle = (state) => {
  switch (getState(state)) {
    case "running":
      return "border-lime/20 bg-lime/5 text-lime";

    case "sleeping":
      return "border-cyan/20 bg-cyan/5 text-cyan";

    case "blocked":
      return "border-orange/20 bg-orange/5 text-orange";

    case "zombie":
      return "border-violet/20 bg-violet/5 text-violet";

    case "stopped":
      return "border-orange/20 bg-orange/5 text-orange";

    default:
      return "border-line bg-elevated text-mute";
  }
};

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
              <p className="mt-0.5 truncate font-body text-[11px] text-subtle">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {right && <div className="shrink-0">{right}</div>}
      </div>

      {children}
    </section>
  );
}

function MetricCard({ icon: Icon, label, value, detail, color = "lime" }) {
  const colors = {
    lime: "text-lime",
    cyan: "text-cyan",
    violet: "text-violet",
    orange: "text-orange",
  };

  return (
    <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="font-body text-[11px] font-medium text-mute">
          {label}
        </span>

        {Icon && <Icon size={14} className={colors[color] || "text-mute"} />}
      </div>

      <div className="truncate font-mono text-lg font-semibold tracking-tight text-fg">
        {Number(value || 0).toLocaleString()}
      </div>

      {detail && (
        <p className="mt-2 truncate font-mono text-[9px] text-subtle">
          {detail}
        </p>
      )}
    </div>
  );
}

function DetailItem({ label, value, mono = false }) {
  return (
    <div className="min-w-0 rounded-md bg-elevated p-3">
      <p className="font-body text-[9px] text-subtle">{label}</p>

      <p
        className={`mt-1 wrap-break-word text-fg ${
          mono ? "font-mono text-[10px]" : "font-body text-[10px] font-medium"
        }`}
      >
        {value ?? "--"}
      </p>
    </div>
  );
}

function UsageBar({ value, color = "bg-lime" }) {
  const percentage = Math.min(100, Math.max(0, Number(value) || 0));

  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/6">
      <div
        className={`h-full rounded-full transition-all duration-500 ${color}`}
        style={{ width: `${percentage}%` }}
      />
    </div>
  );
}

// --------------------------------------------------
// Main page
// --------------------------------------------------

function Processes() {
  const [data, setData] = useState({
    total: 0,
    running: 0,
    sleeping: 0,
    blocked: 0,
    zombie: 0,
    stopped: 0,
    unknown: 0,
    processes: [],
    platform: "",
    source: "",
    cpuCores: 0,
    totalMemoryBytes: 0,
    usedMemoryBytes: 0,
  });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  const [sortBy, setSortBy] = useState("cpu");
  const [sortDirection, setSortDirection] = useState("desc");

  const [selectedProcess, setSelectedProcess] = useState(null);

  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [copied, setCopied] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);

  const requestInProgress = useRef(false);
  const mounted = useRef(true);
  const copyTimeout = useRef(null);

  // --------------------------------------------------
  // Fetch processes
  // --------------------------------------------------

  const fetchProcesses = useCallback(async (mode = "auto") => {
    if (requestInProgress.current) return;

    requestInProgress.current = true;

    try {
      if (mode === "initial" && mounted.current) {
        setLoading(true);
      }

      if (mode === "manual" && mounted.current) {
        setRefreshing(true);
      }

      const response = await window.corestat?.system?.getProcesses();

      if (!response) {
        throw new Error("Unable to retrieve process information.");
      }

      if (!mounted.current) return;

      setData({
        total: response.total ?? 0,
        running: response.running ?? 0,
        sleeping: response.sleeping ?? 0,
        blocked: response.blocked ?? 0,
        zombie: response.zombie ?? 0,
        stopped: response.stopped ?? 0,
        unknown: response.unknown ?? 0,
        processes: Array.isArray(response.processes) ? response.processes : [],
        platform: response.platform ?? "",
        source: response.source ?? "",
        cpuCores: response.cpuCores ?? 0,
        totalMemoryBytes: response.totalMemoryBytes ?? 0,
        usedMemoryBytes: response.usedMemoryBytes ?? 0,
      });

      setLastUpdated(new Date());
      setError("");
    } catch (err) {
      if (mounted.current) {
        setError(err?.message || "Failed to load processes.");
      }
    } finally {
      requestInProgress.current = false;

      if (mounted.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  // --------------------------------------------------
  // Automatic refresh every second
  // --------------------------------------------------

  useEffect(() => {
    mounted.current = true;

    fetchProcesses("initial");

    const interval = setInterval(() => {
      fetchProcesses("auto");
    }, 1000);

    return () => {
      mounted.current = false;

      clearInterval(interval);

      if (copyTimeout.current) {
        clearTimeout(copyTimeout.current);
      }
    };
  }, [fetchProcesses]);

  // --------------------------------------------------
  // Filtering and sorting
  // --------------------------------------------------

  const filteredProcesses = useMemo(() => {
    let result = [...data.processes];

    if (filter !== "all") {
      result = result.filter((item) => getState(item.state) === filter);
    }

    if (search.trim()) {
      const query = search.trim().toLowerCase();

      result = result.filter((item) =>
        [
          item.name,
          item.pid,
          item.parentPid,
          item.user,
          item.command,
          item.path,
          item.state,
        ].some((value) =>
          String(value ?? "")
            .toLowerCase()
            .includes(query),
        ),
      );
    }

    result.sort((a, b) => {
      const first = Number(a[sortBy]) || 0;
      const second = Number(b[sortBy]) || 0;

      const comparison = ["name", "user", "state"].includes(sortBy)
        ? String(a[sortBy] ?? "").localeCompare(String(b[sortBy] ?? ""))
        : first - second;

      return sortDirection === "desc" ? -comparison : comparison;
    });

    return result;
  }, [data.processes, filter, search, sortBy, sortDirection]);

  // --------------------------------------------------
  // Pagination
  // --------------------------------------------------

  const totalPages = Math.max(
    1,
    Math.ceil(filteredProcesses.length / PAGE_SIZE),
  );

  const safePage = Math.min(currentPage, totalPages);

  const paginatedProcesses = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;

    return filteredProcesses.slice(start, start + PAGE_SIZE);
  }, [filteredProcesses, safePage]);

  const startIndex = filteredProcesses.length
    ? (safePage - 1) * PAGE_SIZE + 1
    : 0;

  const endIndex = Math.min(safePage * PAGE_SIZE, filteredProcesses.length);

  const goToPage = (page) => {
    setCurrentPage(Math.max(1, Math.min(page, totalPages)));
  };

  // --------------------------------------------------
  // Sorting
  // --------------------------------------------------

  const changeSort = (key) => {
    if (sortBy === key) {
      setSortDirection((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(key);
      setSortDirection("desc");
    }

    setCurrentPage(1);
  };

  const sortOptions = [
    { value: "cpu", label: "CPU usage" },
    { value: "memoryBytes", label: "Memory usage" },
    { value: "pid", label: "PID" },
    { value: "name", label: "Name" },
    { value: "threads", label: "Threads" },
    { value: "priority", label: "Priority" },
  ];

  // --------------------------------------------------
  // Process statistics
  // --------------------------------------------------

  const otherProcesses =
    data.blocked + data.zombie + data.stopped + data.unknown;

  const selected = selectedProcess
    ? data.processes.find((item) => item.pid === selectedProcess.pid) ||
      selectedProcess
    : null;

  // --------------------------------------------------
  // Copy command
  // --------------------------------------------------

  const copyCommand = async (command) => {
    try {
      await navigator.clipboard.writeText(command);

      setCopied(true);

      if (copyTimeout.current) {
        clearTimeout(copyTimeout.current);
      }

      copyTimeout.current = setTimeout(() => {
        if (mounted.current) {
          setCopied(false);
        }
      }, 1500);
    } catch {
      setError("Unable to copy command.");
    }
  };

  // --------------------------------------------------
  // UI
  // --------------------------------------------------

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5">
      {/* Header */}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-base font-semibold text-fg">
            Processes
          </h1>

          <p className="mt-0.5 font-body text-[10px] text-mute">
            Monitor and manage running system processes.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {lastUpdated && (
            <span className="hidden font-body text-[10px] text-subtle sm:block">
              Updated {lastUpdated.toLocaleTimeString()}
            </span>
          )}

          <button
            onClick={() => fetchProcesses("manual")}
            disabled={refreshing}
            className="flex h-7 items-center gap-2 rounded-md border border-line bg-panel px-3 font-body text-[10px] font-medium text-mute transition-colors hover:border-line-hover hover:text-lime disabled:opacity-50"
          >
            <RefreshCw size={12} className={refreshing ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>
      </div>

      {/* Overview metrics */}

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MetricCard
          icon={Layers}
          label="Total processes"
          value={data.total}
          detail="Processes detected"
          color="lime"
        />

        <MetricCard
          icon={Zap}
          label="Running"
          value={data.running}
          detail="Currently executing"
          color="lime"
        />

        <MetricCard
          icon={Clock3}
          label="Sleeping"
          value={data.sleeping}
          detail="Waiting for resources"
          color="cyan"
        />

        <MetricCard
          icon={AlertTriangle}
          label="Other states"
          value={otherProcesses}
          detail="Blocked, zombie or stopped"
          color="orange"
        />
      </section>

      {/* System information */}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
          <div className="flex items-center gap-2">
            <Cpu size={14} className="text-lime" />

            <span className="font-body text-[11px] font-medium text-mute">
              Logical CPU cores
            </span>
          </div>

          <p className="mt-2 font-mono text-lg font-semibold text-fg">
            {data.cpuCores || "--"}
          </p>
        </div>

        <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
          <div className="flex items-center gap-2">
            <MemoryStick size={14} className="text-cyan" />

            <span className="font-body text-[11px] font-medium text-mute">
              System memory
            </span>
          </div>

          <p className="mt-2 font-mono text-lg font-semibold text-fg">
            {formatMemory(data.totalMemoryBytes)}
          </p>

          <p className="mt-2 font-mono text-[9px] text-subtle">
            {formatMemory(data.usedMemoryBytes)} used
          </p>
        </div>

        <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
          <div className="flex items-center gap-2">
            <Activity size={14} className="text-violet" />

            <span className="font-body text-[11px] font-medium text-mute">
              Data source
            </span>
          </div>

          <p className="mt-2 truncate font-mono text-lg font-semibold text-fg">
            {data.source || "--"}
          </p>

          <p className="mt-2 font-mono text-[9px] text-subtle">
            {data.platform || "System"} · Live monitoring
          </p>
        </div>
      </section>

      {/* Error */}

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-orange/30 bg-orange/5 px-4 py-3 font-body text-[11px] text-orange">
          <AlertTriangle size={13} />

          <span className="min-w-0 flex-1 wrap-break-word">{error}</span>

          <button
            onClick={() => fetchProcesses("manual")}
            className="shrink-0 font-body text-[10px] font-medium underline hover:opacity-80"
          >
            Retry
          </button>
        </div>
      )}

      {/* Process table */}

      <Panel
        title="All Processes"
        subtitle={`${filteredProcesses.length.toLocaleString()} matching processes`}
        icon={Activity}
        right={
          <span className="hidden rounded-md bg-lime/5 px-2 py-1 font-body text-[10px] font-medium text-lime sm:block">
            Auto refresh · 1s
          </span>
        }
      >
        {/* Toolbar */}

        <div className="flex flex-col gap-3 border-b border-line p-3">
          <div className="relative min-w-0">
            <Search
              size={13}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-mute"
            />

            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search name, PID, user, command, path..."
              className="h-8 w-full rounded-md border border-line bg-elevated pl-9 pr-9 font-body text-[10px] text-fg outline-none placeholder:text-subtle transition-colors focus:border-line-hover focus:ring-1 focus:ring-lime/20"
            />

            {search && (
              <button
                onClick={() => {
                  setSearch("");
                  setCurrentPage(1);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-mute transition-colors hover:text-lime"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* State filters */}

            <div className="flex flex-wrap items-center gap-1 rounded-md border border-line bg-elevated p-1">
              {[
                "all",
                "running",
                "sleeping",
                "blocked",
                "zombie",
                "stopped",
              ].map((item) => (
                <button
                  key={item}
                  onClick={() => {
                    setFilter(item);
                    setCurrentPage(1);
                  }}
                  className={`rounded px-2.5 py-1.5 font-body text-[9px] capitalize transition-colors ${
                    filter === item
                      ? "bg-panel font-medium text-lime"
                      : "text-mute hover:text-fg"
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>

            {/* Sorting */}

            <div className="flex h-8 items-center gap-2 rounded-md border border-line bg-panel px-2.5">
              <ArrowDownUp size={12} className="text-mute" />

              <select
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value);
                  setSortDirection("desc");
                  setCurrentPage(1);
                }}
                className="max-w-32.5 bg-transparent font-body text-[10px] text-fg outline-none"
              >
                {sortOptions.map((option) => (
                  <option
                    key={option.value}
                    value={option.value}
                    className="bg-panel text-fg"
                  >
                    {option.label}
                  </option>
                ))}
              </select>

              <button
                onClick={() => {
                  setSortDirection((prev) =>
                    prev === "desc" ? "asc" : "desc",
                  );

                  setCurrentPage(1);
                }}
                className="text-mute transition-colors hover:text-lime"
                title="Change sort direction"
              >
                <ArrowDownUp
                  size={12}
                  className={sortDirection === "asc" ? "rotate-180" : ""}
                />
              </button>
            </div>
          </div>
        </div>

        {/* Table */}

        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-250 border-collapse text-left">
            <thead>
              <tr className="border-b border-line bg-elevated/40 font-body text-[9px] uppercase tracking-wider text-subtle">
                <th className="px-4 py-3 font-medium">Process</th>
                <th className="px-3 py-3 font-medium">PID</th>
                <th className="px-3 py-3 font-medium">User</th>
                <th className="px-3 py-3 font-medium">State</th>

                <th
                  onClick={() => changeSort("cpu")}
                  className="cursor-pointer px-3 py-3 font-medium transition-colors hover:text-lime"
                >
                  CPU % {sortBy === "cpu" && "↕"}
                </th>

                <th
                  onClick={() => changeSort("memoryBytes")}
                  className="cursor-pointer px-3 py-3 font-medium transition-colors hover:text-lime"
                >
                  Memory {sortBy === "memoryBytes" && "↕"}
                </th>

                <th className="px-3 py-3 font-medium">RAM %</th>
                <th className="px-3 py-3 font-medium">Threads</th>
                <th className="px-4 py-3 font-medium">Started</th>
                <th className="px-3 py-3"></th>
              </tr>
            </thead>

            <tbody className="divide-y divide-line/70">
              {loading ? (
                <tr>
                  <td colSpan="10" className="py-16 text-center">
                    <RefreshCw
                      size={18}
                      className="mx-auto animate-spin text-lime"
                    />

                    <p className="mt-3 font-body text-[10px] text-subtle">
                      Loading processes...
                    </p>
                  </td>
                </tr>
              ) : filteredProcesses.length === 0 ? (
                <tr>
                  <td colSpan="10" className="py-16 text-center">
                    <Search size={20} className="mx-auto text-subtle" />

                    <p className="mt-3 font-body text-[11px] font-medium text-fg">
                      No processes found
                    </p>

                    <p className="mt-1 font-body text-[10px] text-subtle">
                      Try changing your search or filters.
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedProcesses.map((item) => (
                  <tr
                    key={item.pid}
                    onClick={() => setSelectedProcess(item)}
                    className={`group cursor-pointer transition-colors hover:bg-white/2.5 ${
                      selected?.pid === item.pid ? "bg-lime/[0.035]" : ""
                    }`}
                  >
                    <td className="max-w-60 px-4 py-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-elevated text-mute">
                          <Terminal size={14} />
                        </div>

                        <div className="min-w-0">
                          <p className="truncate font-body text-[10px] font-semibold text-fg">
                            {item.name || "Unknown"}
                          </p>

                          <p className="mt-0.5 truncate font-mono text-[9px] text-subtle">
                            {item.path || item.command || "System process"}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-3 font-mono text-[10px] tabular-nums text-mute">
                      {item.pid}
                    </td>

                    <td className="px-3 py-3 font-body text-[10px] text-mute">
                      {item.user || "--"}
                    </td>

                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded border px-2 py-1 font-body text-[9px] font-medium ${stateStyle(item.state)}`}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-current" />
                        {stateLabel(item.state)}
                      </span>
                    </td>

                    <td className="px-3 py-3 font-mono text-[10px] tabular-nums text-fg">
                      {formatPercent(item.cpu)}
                    </td>

                    <td className="whitespace-nowrap px-3 py-3 font-mono text-[10px] tabular-nums text-fg">
                      {formatMemory(item.memoryBytes)}
                    </td>

                    <td className="px-3 py-3 font-mono text-[10px] tabular-nums text-mute">
                      {formatPercent(item.memory)}
                    </td>

                    <td className="px-3 py-3 font-mono text-[10px] tabular-nums text-mute">
                      {item.threads ?? "--"}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3 font-body text-[9px] text-subtle">
                      {item.started
                        ? new Date(item.started).toLocaleTimeString()
                        : "--"}
                    </td>

                    <td className="px-3 py-3">
                      <ChevronRight
                        size={13}
                        className="text-subtle transition-all group-hover:translate-x-0.5 group-hover:text-lime"
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination footer */}

        <div className="flex flex-col gap-3 border-t border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2 font-body text-[10px] text-subtle">
            <span>
              Showing{" "}
              <span className="font-mono font-medium text-fg">
                {startIndex}–{endIndex}
              </span>{" "}
              of{" "}
              <span className="font-mono font-medium text-fg">
                {filteredProcesses.length.toLocaleString()}
              </span>{" "}
              processes
            </span>

            <span className="hidden text-line sm:inline">·</span>

            <span className="font-mono text-[9px]">{PAGE_SIZE} per page</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
            {/* Page navigation */}

            <div className="flex items-center gap-1">
              <button
                onClick={() => goToPage(1)}
                disabled={safePage === 1}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-mute transition-colors hover:border-line-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-30"
                title="First page"
              >
                <ChevronsLeft size={13} />
              </button>

              <button
                onClick={() => goToPage(safePage - 1)}
                disabled={safePage === 1}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-mute transition-colors hover:border-line-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-30"
                title="Previous page"
              >
                <ChevronLeft size={13} />
              </button>

              <span className="min-w-18.75 px-2 text-center font-mono text-[9px] tabular-nums text-fg">
                Page {safePage} / {totalPages}
              </span>

              <button
                onClick={() => goToPage(safePage + 1)}
                disabled={safePage >= totalPages}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-mute transition-colors hover:border-line-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-30"
                title="Next page"
              >
                <ChevronRight size={13} />
              </button>

              <button
                onClick={() => goToPage(totalPages)}
                disabled={safePage >= totalPages}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-mute transition-colors hover:border-line-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-30"
                title="Last page"
              >
                <ChevronsRight size={13} />
              </button>
            </div>

            <span className="flex items-center gap-1.5 font-body text-[9px] text-subtle">
              <span className="h-1.5 w-1.5 rounded-full bg-lime" />
              System monitoring active
            </span>
          </div>
        </div>
      </Panel>

      {/* Process details */}

      {selected && (
        <Panel
          title="Process Details"
          subtitle={`${selected.name} · PID ${selected.pid}`}
          icon={Terminal}
          right={
            <button
              onClick={() => setSelectedProcess(null)}
              className="rounded-md p-1.5 text-mute transition-colors hover:bg-elevated hover:text-fg"
              title="Close details"
            >
              <X size={14} />
            </button>
          }
        >
          <div className="space-y-4 p-4">
            {/* Identity */}

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-elevated text-lime">
                <Terminal size={18} />
              </div>

              <div className="min-w-0 flex-1">
                <h3 className="truncate font-display text-sm font-semibold text-fg">
                  {selected.name}
                </h3>

                <p className="mt-1 font-body text-[10px] text-mute">
                  Process ID {selected.pid} · Parent{" "}
                  {selected.parentPid ?? "--"}
                </p>
              </div>

              <span
                className={`rounded border px-2.5 py-1 font-body text-[9px] font-medium ${stateStyle(selected.state)}`}
              >
                {stateLabel(selected.state)}
              </span>
            </div>

            {/* Usage */}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-line bg-panel p-3">
                <div className="mb-3 flex items-center justify-between">
                  <span className="flex items-center gap-2 font-body text-[10px] text-mute">
                    <Cpu size={13} className="text-lime" />
                    CPU usage
                  </span>

                  <span className="font-mono text-[11px] font-medium text-fg">
                    {formatPercent(selected.cpu)}
                  </span>
                </div>

                <UsageBar value={selected.cpu} />
              </div>

              <div className="rounded-lg border border-line bg-panel p-3">
                <div className="mb-3 flex items-center justify-between">
                  <span className="flex items-center gap-2 font-body text-[10px] text-mute">
                    <MemoryStick size={13} className="text-cyan" />
                    RAM usage
                  </span>

                  <span className="font-mono text-[11px] font-medium text-fg">
                    {formatPercent(selected.memory)}
                  </span>
                </div>

                <UsageBar value={selected.memory} color="bg-cyan" />
              </div>
            </div>

            {/* Information */}

            <div>
              <h3 className="mb-3 font-display text-xs font-semibold text-fg">
                Process information
              </h3>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <DetailItem label="PID" value={selected.pid} mono />

                <DetailItem
                  label="Parent PID"
                  value={selected.parentPid}
                  mono
                />

                <DetailItem label="User" value={selected.user} />

                <DetailItem label="Threads" value={selected.threads ?? "--"} />

                <DetailItem
                  label="Priority"
                  value={selected.priority ?? "--"}
                />

                <DetailItem label="Nice value" value={selected.nice ?? "--"} />

                <DetailItem
                  label="Memory RSS"
                  value={formatMemory(
                    selected.memoryRssBytes ?? selected.memoryBytes,
                  )}
                />

                <DetailItem
                  label="Virtual memory"
                  value={formatMemory(selected.memoryVirtualBytes)}
                />

                <DetailItem
                  label="CPU raw"
                  value={formatPercent(selected.cpuRaw)}
                />

                <DetailItem
                  label="Started"
                  value={formatDate(selected.started)}
                />

                <DetailItem
                  label="Running for"
                  value={formatDuration(selected.started)}
                />

                <DetailItem
                  label="Executable"
                  value={selected.path || "--"}
                  mono
                />
              </div>
            </div>

            {/* Command */}

            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <h3 className="font-display text-xs font-semibold text-fg">
                  Command line
                </h3>

                <button
                  onClick={() => copyCommand(selected.command || "")}
                  className="flex items-center gap-1.5 font-body text-[9px] font-medium text-mute transition-colors hover:text-lime"
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}

                  {copied ? "Copied" : "Copy command"}
                </button>
              </div>

              <div className="max-h-32 overflow-auto rounded-md border border-line bg-elevated p-3">
                <code className="wrap-break-word font-mono text-[9px] leading-relaxed text-mute">
                  {selected.command || "Command unavailable"}
                </code>
              </div>
            </div>

            {/* Path */}

            <div>
              <h3 className="mb-2 font-display text-xs font-semibold text-fg">
                Executable path
              </h3>

              <div className="flex min-w-0 items-start gap-2 rounded-md bg-elevated p-3">
                <HardDrive size={13} className="mt-0.5 shrink-0 text-mute" />

                <span className="min-w-0 wrap-break-word font-mono text-[9px] text-mute">
                  {selected.path || "Executable path unavailable"}
                </span>
              </div>
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}

export default Processes;
