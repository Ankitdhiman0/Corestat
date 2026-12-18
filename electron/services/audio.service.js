const si = require("systeminformation");
const { execFile } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);

async function runPactl(args) {
  try {
    const { stdout } = await execFileAsync("pactl", args, {
      timeout: 3000,
    });

    return stdout.trim();
  } catch {
    return null;
  }
}

function parseDevices(output, type) {
  if (!output) return [];

  return output
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [index, name, driver, sampleSpec, state] = line.split("\t");

      return {
        index: Number(index),
        name,
        driver: driver || null,
        sampleSpec: sampleSpec || null,
        state: state || null,
        type,
        monitor: type === "INPUT" && name.endsWith(".monitor"),
      };
    });
}

async function getAudioInfo() {
  try {
    const systemAudio = await si.audio();

    let devices = [];
    let defaultInput = null;
    let defaultOutput = null;
    let volume = null;

    if (process.platform === "linux") {
      const [sinks, sources, defaultSink, defaultSource, sinkVolume, sinkMute] =
        await Promise.all([
          runPactl(["list", "short", "sinks"]),
          runPactl(["list", "short", "sources"]),
          runPactl(["get-default-sink"]),
          runPactl(["get-default-source"]),
          runPactl(["get-sink-volume", "@DEFAULT_SINK@"]),
          runPactl(["get-sink-mute", "@DEFAULT_SINK@"]),
        ]);

      const outputs = parseDevices(sinks, "OUTPUT");
      const inputs = parseDevices(sources, "INPUT");

      devices = [...outputs, ...inputs];

      defaultOutput =
        outputs.find((device) => device.name === defaultSink) || null;

      defaultInput =
        inputs.find((device) => device.name === defaultSource) || null;

      const volumeMatch = sinkVolume?.match(/(\d+)%/);

      volume = {
        percent: volumeMatch ? Number(volumeMatch[1]) : null,
        muted: sinkMute === "yes",
      };
    }

    // Fall back to systeminformation if pactl is unavailable.
    if (!devices.length && systemAudio) {
      return {
        available: Boolean(
          systemAudio.inputDevices?.length || systemAudio.outputDevices?.length,
        ),

        source: "systeminformation",

        summary: {
          inputs: systemAudio.inputDevices?.length || 0,
          outputs: systemAudio.outputDevices?.length || 0,
          total:
            (systemAudio.inputDevices?.length || 0) +
            (systemAudio.outputDevices?.length || 0),
        },

        defaultDevices: {
          input: systemAudio.defaultInput ?? null,
          output: systemAudio.defaultOutput ?? null,
        },

        devices: [],

        volume: null,
        system: systemAudio,
      };
    }

    return {
      available: devices.length > 0,

      source: process.platform === "linux" ? "pactl" : "systeminformation",

      summary: {
        inputs: devices.filter((d) => d.type === "INPUT").length,
        outputs: devices.filter((d) => d.type === "OUTPUT").length,
        total: devices.length,
      },

      defaultDevices: {
        input: defaultInput,
        output: defaultOutput,
      },

      devices,
      volume,
      system: systemAudio,
    };
  } catch (error) {
    console.error("[Corestat Audio Service]", error);

    return {
      available: false,
      error: error.message,
      summary: { inputs: 0, outputs: 0, total: 0 },
      defaultDevices: { input: null, output: null },
      devices: [],
      volume: null,
    };
  }
}

module.exports = { getAudioInfo };
