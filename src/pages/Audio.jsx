import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  AudioLines,
  Check,
  CircleDot,
  Cpu,
  Headphones,
  Mic,
  MonitorSpeaker,
  RefreshCw,
  Radio,
  ShieldCheck,
  Volume2,
  VolumeX,
  Waves,
  Zap,
  Info,
  HardDrive,
  CircuitBoard,
} from "lucide-react";

// --------------------------------------------------
// Helpers
// --------------------------------------------------

const show = (value, fallback = "--") =>
  value !== null && value !== undefined && value !== "" ? value : fallback;

const formatDeviceName = (name) => {
  if (!name) return "Unknown Device";

  return name
    .replace(/^alsa_(input|output)\./, "")
    .replace(/\.analog-stereo$/, "")
    .replace(/\.monitor$/, " Monitor")
    .replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const parseSampleSpec = (spec) => {
  if (!spec) return {};

  const bitDepth = spec.match(/(\d+)le/i);
  const channels = spec.match(/(\d+)ch/i);
  const sampleRate = spec.match(/(\d+)Hz/i);

  return {
    bitDepth: bitDepth ? `${bitDepth[1]}-bit` : null,
    channels: channels ? Number(channels[1]) : null,
    sampleRate: sampleRate
      ? `${(Number(sampleRate[1]) / 1000).toFixed(
          Number(sampleRate[1]) % 1000 === 0 ? 0 : 1,
        )} kHz`
      : null,
  };
};

const getStateColor = (state) => {
  switch (state?.toUpperCase()) {
    case "RUNNING":
      return "lime";
    case "IDLE":
      return "cyan";
    case "SUSPENDED":
      return "orange";
    default:
      return "mute";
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

function Detail({ label, value, mono = false, valueClass = "" }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 border-b border-line/70 px-4 py-2 last:border-0 hover:bg-white/2">
      <span className="shrink-0 font-body text-[10px] text-mute">{label}</span>

      <span
        className={`min-w-0 wrap-break-word text-right text-fg ${
          mono ? "font-mono text-[9px]" : "font-body text-[10px] font-medium"
        } ${valueClass}`}
      >
        {show(value)}
      </span>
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

// --------------------------------------------------
// Device Card
// --------------------------------------------------

function DeviceCard({ device, isDefault = false }) {
  const isInput = device.type === "INPUT";
  const isMonitor = device.monitor;
  const Icon = isInput ? Mic : Headphones;
  const color = isInput ? "cyan" : "lime";
  const stateColor = getStateColor(device.state);

  const specs = parseSampleSpec(device.sampleSpec);

  return (
    <div className="min-w-0 rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-elevated ${TEXT[color]}`}
          >
            <Icon size={17} />
          </div>

          <div className="min-w-0">
            <h4 className="truncate font-display text-[11px] font-semibold text-fg">
              {formatDeviceName(device.name)}
            </h4>

            <p className="mt-0.5 truncate font-mono text-[9px] text-subtle">
              {device.name}
            </p>
          </div>
        </div>

        {isDefault && <Tag color="lime">DEFAULT</Tag>}
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Tag color={isInput ? "cyan" : "violet"}>{device.type}</Tag>

        {isMonitor && <Tag color="orange">MONITOR</Tag>}

        <Tag color={stateColor}>{show(device.state, "UNKNOWN")}</Tag>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3">
        <div>
          <p className="font-body text-[9px] text-subtle">Driver</p>
          <p className="mt-1 truncate font-mono text-[9px] text-fg">
            {show(device.driver)}
          </p>
        </div>

        <div>
          <p className="font-body text-[9px] text-subtle">Sample Rate</p>
          <p className="mt-1 font-mono text-[9px] text-fg">
            {show(specs.sampleRate)}
          </p>
        </div>

        <div>
          <p className="font-body text-[9px] text-subtle">Channels</p>
          <p className="mt-1 font-mono text-[9px] text-fg">
            {specs.channels ? `${specs.channels} Channels` : "--"}
          </p>
        </div>

        <div>
          <p className="font-body text-[9px] text-subtle">Bit Depth</p>
          <p className="mt-1 font-mono text-[9px] text-fg">
            {show(specs.bitDepth)}
          </p>
        </div>
      </div>

      <div className="mt-3 border-t border-line pt-2">
        <p className="font-body text-[9px] text-subtle">Device Index</p>

        <p className="mt-1 font-mono text-[9px] text-mute">
          #{show(device.index)}
        </p>
      </div>
    </div>
  );
}

// --------------------------------------------------
// Audio Controller Card
// --------------------------------------------------

function ControllerCard({ controller }) {
  return (
    <div className="rounded-lg border border-line bg-panel p-3 transition-colors hover:border-line-hover">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-elevated text-violet">
          <CircuitBoard size={17} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-[11px] font-semibold text-fg">
              {show(controller.name)}
            </h4>

            <Status
              active={controller.status === "online"}
              label={show(controller.status, "Unknown")}
            />
          </div>

          <p className="mt-1 font-body text-[10px] text-mute">
            {show(controller.manufacturer)}
          </p>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 border-t border-line pt-3">
        <div>
          <p className="font-body text-[9px] text-subtle">PCI ID</p>
          <p className="mt-1 font-mono text-[9px] text-fg">
            {show(controller.id)}
          </p>
        </div>

        <div>
          <p className="font-body text-[9px] text-subtle">Driver</p>
          <p className="mt-1 font-mono text-[9px] text-fg">
            {show(controller.driver)}
          </p>
        </div>

        <div>
          <p className="font-body text-[9px] text-subtle">Revision</p>
          <p className="mt-1 font-mono text-[9px] text-fg">
            {show(controller.revision)}
          </p>
        </div>

        <div>
          <p className="font-body text-[9px] text-subtle">Connection</p>
          <p className="mt-1 font-mono text-[9px] text-fg">
            {show(controller.channel)}
          </p>
        </div>
      </div>
    </div>
  );
}

// --------------------------------------------------
// Main Audio Component
// --------------------------------------------------

function Audio() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // ------------------------------------------------
  // Fetch Audio Information
  // ------------------------------------------------

  const fetchAudio = useCallback(async (initial = false) => {
    try {
      if (initial) setLoading(true);

      setError("");

      const getAudio = window?.corestat?.system?.getAudio;

      if (typeof getAudio !== "function") {
        throw new Error("Audio API is not available in preload.");
      }

      const response = await getAudio();

      if (!response || typeof response !== "object") {
        throw new Error("Audio service returned an invalid response.");
      }

      setData(response);
    } catch (err) {
      console.error("Audio fetch error:", err);
      setError(err?.message || "Unable to load audio information.");
    } finally {
      if (initial) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAudio(true);

    const interval = setInterval(() => {
      fetchAudio(false);
    }, 1000);

    return () => clearInterval(interval);
  }, [fetchAudio]);

  // ------------------------------------------------
  // Data
  // ------------------------------------------------

  const summary = data?.summary || {};
  const defaults = data?.defaultDevices || {};
  const volume = data?.volume;
  const devices = data?.devices || [];
  const controllers = Array.isArray(data?.system) ? data.system : [];

  const defaultInput = defaults.input;
  const defaultOutput = defaults.output;

  const inputs = useMemo(
    () => devices.filter((device) => device.type === "INPUT"),
    [devices],
  );

  const outputs = useMemo(
    () => devices.filter((device) => device.type === "OUTPUT"),
    [devices],
  );

  const activeControllers = controllers.filter(
    (controller) => controller.status === "online",
  ).length;

  // ------------------------------------------------
  // Loading State
  // ------------------------------------------------

  if (loading && !data) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center">
        <div className="flex items-center gap-2 font-body text-xs text-mute">
          <RefreshCw size={13} className="animate-spin text-lime" />
          Loading audio information...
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
            Audio information unavailable
          </h2>

          <p className="mt-2 font-body text-[11px] text-mute">{error}</p>

          <button
            onClick={fetchAudio}
            className="mt-5 inline-flex items-center gap-2 rounded-md bg-lime px-4 py-2 font-body text-[11px] font-semibold text-bg transition-opacity hover:opacity-90"
          >
            <RefreshCw size={12} />
            Try again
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
              Audio
            </h1>

            <Status
              active={Boolean(data?.available)}
              label={data?.available ? "Available" : "Unavailable"}
            />
          </div>

          <p className="mt-0.5 font-body text-[10px] text-mute">
            Audio devices, output volume, controllers and sound configuration.
          </p>
        </div>

        <button
          onClick={fetchAudio}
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

      {/* Audio Backend Overview */}

      <section className="relative overflow-hidden rounded-lg border border-line bg-panel p-4">
        <div className="pointer-events-none absolute -right-12 -top-16 size-56 rounded-full bg-cyan/5 blur-3xl" />

        <div className="relative flex flex-wrap items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-cyan/20 bg-cyan/5 text-cyan">
            <AudioLines size={27} strokeWidth={1.5} />
          </div>

          <div className="min-w-0 flex-1">
            <p className="font-body text-[9px] uppercase tracking-[0.18em] text-subtle">
              Audio System
            </p>

            <h2 className="mt-1 font-display text-xl font-semibold text-fg">
              {data?.source === "pactl"
                ? "PulseAudio / PipeWire"
                : "System Audio"}
            </h2>

            <p className="mt-1 font-body text-[10px] text-mute">
              Audio devices and sound subsystem information
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
              <Tag color="cyan">
                {show(data?.source, "Unknown").toUpperCase()}
              </Tag>

              <Tag color={data?.available ? "lime" : "orange"}>
                {data?.available ? "AUDIO DETECTED" : "NO DEVICES"}
              </Tag>
            </div>
          </div>

          <div className="min-w-32.5 border-l border-line pl-4">
            <p className="font-body text-[9px] text-subtle">Audio Devices</p>

            <p className="mt-1 font-mono text-2xl font-semibold text-cyan">
              {show(summary.total, 0)}
            </p>

            <p className="mt-1 font-body text-[9px] text-mute">
              Detected devices
            </p>
          </div>
        </div>
      </section>

      {/* Metrics */}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          icon={Mic}
          label="Input Devices"
          value={show(summary.inputs, 0)}
          description="Microphones and sources"
          color="cyan"
        />

        <Metric
          icon={Headphones}
          label="Output Devices"
          value={show(summary.outputs, 0)}
          description="Speakers and outputs"
          color="lime"
        />

        <Metric
          icon={CircuitBoard}
          label="Audio Controllers"
          value={controllers.length}
          description={`${activeControllers} online`}
          color="violet"
        />

        <Metric
          icon={Volume2}
          label="Output Volume"
          value={
            volume?.percent !== null && volume?.percent !== undefined
              ? `${volume.percent}%`
              : "--"
          }
          description={
            volume?.muted ? "Audio is muted" : "Default output volume"
          }
          color="orange"
        />
      </section>

      {/* Default Devices */}

      <section className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {/* Default Output */}

        <Panel
          title="Default Output"
          subtitle="Primary audio playback device"
          icon={Headphones}
          right={<Tag color="lime">OUTPUT</Tag>}
        >
          {defaultOutput ? (
            <>
              <div className="flex items-center gap-3 rounded-md bg-elevated p-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-lime/5 text-lime">
                  <MonitorSpeaker size={19} />
                </div>

                <div className="min-w-0">
                  <p className="font-display text-[11px] font-semibold text-fg">
                    {formatDeviceName(defaultOutput.name)}
                  </p>

                  <p className="mt-1 truncate font-mono text-[9px] text-subtle">
                    {defaultOutput.name}
                  </p>
                </div>
              </div>

              <div className="mt-3">
                <Detail
                  label="Device Index"
                  value={`#${defaultOutput.index}`}
                  mono
                />

                <Detail label="Driver" value={defaultOutput.driver} />

                <Detail
                  label="Sample Specification"
                  value={defaultOutput.sampleSpec}
                  mono
                />

                <Detail
                  label="Device State"
                  value={defaultOutput.state}
                  valueClass={`${TEXT[getStateColor(defaultOutput.state)]}`}
                />
              </div>
            </>
          ) : (
            <div className="py-5 text-center">
              <Headphones size={22} className="mx-auto text-subtle" />
              <p className="mt-2 font-body text-[10px] text-mute">
                No default output device detected.
              </p>
            </div>
          )}
        </Panel>

        {/* Default Input */}

        <Panel
          title="Default Input"
          subtitle="Primary audio recording device"
          icon={Mic}
          right={<Tag color="cyan">INPUT</Tag>}
        >
          {defaultInput ? (
            <>
              <div className="flex items-center gap-3 rounded-md bg-elevated p-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-cyan/5 text-cyan">
                  <Mic size={19} />
                </div>

                <div className="min-w-0">
                  <p className="font-display text-[11px] font-semibold text-fg">
                    {formatDeviceName(defaultInput.name)}
                  </p>

                  <p className="mt-1 truncate font-mono text-[9px] text-subtle">
                    {defaultInput.name}
                  </p>
                </div>
              </div>

              <div className="mt-3">
                <Detail
                  label="Device Index"
                  value={`#${defaultInput.index}`}
                  mono
                />

                <Detail label="Driver" value={defaultInput.driver} />

                <Detail
                  label="Sample Specification"
                  value={defaultInput.sampleSpec}
                  mono
                />

                <Detail
                  label="Device State"
                  value={defaultInput.state}
                  valueClass={`${TEXT[getStateColor(defaultInput.state)]}`}
                />
              </div>
            </>
          ) : (
            <div className="py-5 text-center">
              <Mic size={22} className="mx-auto text-subtle" />
              <p className="mt-2 font-body text-[10px] text-mute">
                No default input device detected.
              </p>
            </div>
          )}
        </Panel>
      </section>

      {/* Volume */}

      <Panel
        title="Output Volume"
        subtitle="Default playback volume and mute status"
        icon={volume?.muted ? VolumeX : Volume2}
        right={
          <Status
            active={!volume?.muted}
            label={volume?.muted ? "Muted" : "Unmuted"}
          />
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-elevated text-lime">
              {volume?.muted ? <VolumeX size={21} /> : <Volume2 size={21} />}
            </div>

            <div>
              <p className="font-body text-[10px] text-mute">Current Volume</p>

              <p className="mt-0.5 font-mono text-2xl font-semibold text-fg">
                {volume?.percent !== null && volume?.percent !== undefined
                  ? `${volume.percent}%`
                  : "--"}
              </p>
            </div>
          </div>

          <div className="text-right">
            <p className="font-body text-[9px] text-subtle">Mute Status</p>

            <p
              className={`mt-1 font-body text-[11px] font-semibold ${
                volume?.muted ? "text-orange" : "text-lime"
              }`}
            >
              {volume?.muted ? "Muted" : "Not Muted"}
            </p>
          </div>
        </div>

        {volume?.percent !== null && volume?.percent !== undefined && (
          <div className="mt-4">
            <div className="h-2 overflow-hidden rounded-full bg-elevated">
              <div
                className={`h-full rounded-full transition-all ${
                  volume.muted ? "bg-orange" : "bg-lime"
                }`}
                style={{
                  width: `${Math.max(0, Math.min(100, volume.percent))}%`,
                }}
              />
            </div>

            <div className="mt-2 flex justify-between font-mono text-[9px] text-subtle">
              <span>0%</span>
              <span>50%</span>
              <span>100%</span>
            </div>
          </div>
        )}

        <div className="mt-3 rounded-md border border-line bg-elevated p-3">
          <div className="flex items-start gap-2">
            <Info size={13} className="mt-0.5 shrink-0 text-cyan" />

            <p className="font-body text-[10px] leading-relaxed text-mute">
              Volume information is read from the default audio output. Changes
              made in your system sound settings will appear after refreshing
              this page.
            </p>
          </div>
        </div>
      </Panel>

      {/* All Audio Devices */}

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-fg">
              Audio Devices
            </h2>

            <p className="mt-0.5 font-body text-[10px] text-mute">
              All detected playback and recording devices.
            </p>
          </div>

          <span className="rounded-md border border-line bg-panel px-2.5 py-1.5 font-mono text-[9px] text-cyan">
            {devices.length} devices
          </span>
        </div>

        {/* Output Devices */}

        <div className="mb-4">
          <div className="mb-2 flex items-center gap-2">
            <Headphones size={13} className="text-lime" />

            <h3 className="font-display text-[11px] font-semibold text-fg">
              Output Devices
            </h3>

            <span className="font-mono text-[9px] text-subtle">
              ({outputs.length})
            </span>
          </div>

          {outputs.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {outputs.map((device, index) => (
                <DeviceCard
                  key={`${device.name}-${index}`}
                  device={device}
                  isDefault={defaultOutput?.name === device.name}
                />
              ))}
            </div>
          ) : (
            <EmptyState>No output devices detected.</EmptyState>
          )}
        </div>

        {/* Input Devices */}

        <div>
          <div className="mb-2 flex items-center gap-2">
            <Mic size={13} className="text-cyan" />

            <h3 className="font-display text-[11px] font-semibold text-fg">
              Input Devices
            </h3>

            <span className="font-mono text-[9px] text-subtle">
              ({inputs.length})
            </span>
          </div>

          {inputs.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {inputs.map((device, index) => (
                <DeviceCard
                  key={`${device.name}-${index}`}
                  device={device}
                  isDefault={defaultInput?.name === device.name}
                />
              ))}
            </div>
          ) : (
            <EmptyState>No input devices detected.</EmptyState>
          )}
        </div>
      </section>

      {/* Audio Hardware */}

      <section>
        <div className="mb-3">
          <h2 className="font-display text-sm font-semibold text-fg">
            Audio Hardware Controllers
          </h2>

          <p className="mt-0.5 font-body text-[10px] text-mute">
            Physical audio controllers detected by the operating system.
          </p>
        </div>

        {controllers.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {controllers.map((controller, index) => (
              <ControllerCard
                key={`${controller.id}-${index}`}
                controller={controller}
              />
            ))}
          </div>
        ) : (
          <EmptyState>No audio controllers detected.</EmptyState>
        )}
      </section>

      {/* Footer */}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-3">
        <div className="flex items-center gap-2 font-body text-[10px] text-subtle">
          <Activity size={12} className="text-lime" />
          Audio information provided by Corestat.
        </div>

        <span className="font-mono text-[9px] text-subtle">
          Source: {show(data?.source)}
        </span>
      </div>
    </div>
  );
}

function EmptyState({ children }) {
  return (
    <div className="rounded-md border border-dashed border-line p-4 text-center font-body text-[10px] text-subtle">
      {children}
    </div>
  );
}

export default Audio;
