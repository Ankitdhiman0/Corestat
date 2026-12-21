const si = require("systeminformation");
const { execFile, spawn } = require("child_process");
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

// ------------------------------------------------------------------
// WINDOWS CORE AUDIO (WASAPI) HELPERS (ONLY USED ON WIN32)
// ------------------------------------------------------------------

let _winAudioWorker = null;
let _winAudioBusy = false;
let _winAudioCache = null;
let _winAudioIdleTimer = null;

function _stopWindowsAudioWorker() {
  if (_winAudioIdleTimer) {
    clearTimeout(_winAudioIdleTimer);
    _winAudioIdleTimer = null;
  }
  if (!_winAudioWorker) return;
  const worker = _winAudioWorker;
  _winAudioWorker = null;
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

function _scheduleWindowsAudioIdleStop() {
  if (_winAudioIdleTimer) clearTimeout(_winAudioIdleTimer);
  _winAudioIdleTimer = setTimeout(() => {
    if (!_winAudioBusy) {
      _stopWindowsAudioWorker();
    }
  }, 60000);
  if (typeof _winAudioIdleTimer.unref === "function") {
    _winAudioIdleTimer.unref();
  }
}

function _ensureWindowsAudioWorker() {
  if (_winAudioWorker && !_winAudioWorker.killed) {
    return _winAudioWorker;
  }

  const psScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'

$csharp = @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public class CorestatWinAudio {
    [StructLayout(LayoutKind.Sequential)]
    struct PROPERTYKEY {
        public Guid fmtid;
        public uint pid;
    }

    [StructLayout(LayoutKind.Explicit)]
    struct PROPVARIANT {
        [FieldOffset(0)] public ushort vt;
        [FieldOffset(8)] public IntPtr ptr;
        [FieldOffset(8)] public uint blobSize;
        [FieldOffset(12)] public IntPtr blobData32;
        [FieldOffset(16)] public IntPtr blobData64;
    }

    [DllImport("ole32.dll")]
    static extern int PropVariantClear(ref PROPVARIANT pvar);

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class MMDeviceEnumeratorCom {}

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator {
        int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IMMDeviceCollection ppDevices);
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
        int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string pwstrId, out IMMDevice ppDevice);
        int RegisterEndpointNotificationCallback(IntPtr pClient);
        int UnregisterEndpointNotificationCallback(IntPtr pClient);
    }

    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceCollection {
        int GetCount(out int pcDevices);
        int Item(int nDevice, out IMMDevice ppDevice);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice {
        int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
        int OpenPropertyStore(int stgmAccess, out IPropertyStore ppProperties);
        int GetId([MarshalAs(UnmanagedType.LPWStr)] out string ppstrId);
        int GetState(out int pdwState);
    }

    [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore {
        int GetCount(out int cProps);
        int GetAt(int iProp, out PROPERTYKEY pkey);
        int GetValue(ref PROPERTYKEY key, out PROPVARIANT pv);
        int SetValue(ref PROPERTYKEY key, ref PROPVARIANT pv);
        int Commit();
    }

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume {
        int RegisterControlChangeNotify(IntPtr pNotify);
        int UnregisterControlChangeNotify(IntPtr pNotify);
        int GetChannelCount(out uint pnChannelCount);
        int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
        int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
        int GetMasterVolumeLevel(out float pfLevelDB);
        int GetMasterVolumeLevelScalar(out float pfLevel);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
        int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
    }

    static readonly PROPERTYKEY PKEY_FriendlyName = new PROPERTYKEY {
        fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 14
    };
    static readonly PROPERTYKEY PKEY_DeviceDesc = new PROPERTYKEY {
        fmtid = new Guid("026e516e-b814-414b-83cd-856d6fef4822"), pid = 2
    };
    static readonly PROPERTYKEY PKEY_AudioFormat = new PROPERTYKEY {
        fmtid = new Guid("f19f064d-082c-4e27-bc73-6882a1bb8e4c"), pid = 0
    };

    static string ReadPropString(IPropertyStore store, PROPERTYKEY key) {
        PROPVARIANT pv = new PROPVARIANT();
        try {
            if (store.GetValue(ref key, out pv) == 0 && pv.vt == 31 && pv.ptr != IntPtr.Zero) {
                return Marshal.PtrToStringUni(pv.ptr);
            }
        } catch {}
        finally { PropVariantClear(ref pv); }
        return null;
    }

    static string ReadSampleSpec(IPropertyStore store) {
        PROPVARIANT pv = new PROPVARIANT();
        try {
            PROPERTYKEY key = PKEY_AudioFormat;
            if (store.GetValue(ref key, out pv) == 0 && pv.vt == 65 && pv.blobSize >= 16) {
                IntPtr data = IntPtr.Size == 8 ? pv.blobData64 : pv.blobData32;
                if (data != IntPtr.Zero) {
                    byte[] buf = new byte[Math.Min((int)pv.blobSize, 40)];
                    Marshal.Copy(data, buf, 0, buf.Length);
                    ushort tag = BitConverter.ToUInt16(buf, 0);
                    ushort channels = BitConverter.ToUInt16(buf, 2);
                    uint sampleRate = BitConverter.ToUInt32(buf, 4);
                    ushort bits = BitConverter.ToUInt16(buf, 14);
                    bool isFloat = (tag == 3);
                    if (tag == 0xFFFE && buf.Length >= 28) {
                        ushort validBits = BitConverter.ToUInt16(buf, 18);
                        if (validBits > 0) bits = validBits;
                        uint subTag = BitConverter.ToUInt32(buf, 24);
                        isFloat = (subTag == 3);
                    }
                    string fmt = (isFloat ? "float" : "s") + bits + "le";
                    return fmt + " " + channels + "ch " + sampleRate + "Hz";
                }
            }
        } catch {}
        finally { PropVariantClear(ref pv); }
        return null;
    }

    static string MapState(int state) {
        if (state == 1) return "ACTIVE";
        if (state == 2) return "DISABLED";
        if (state == 4) return "NOT_PRESENT";
        if (state == 8) return "UNPLUGGED";
        return "UNKNOWN";
    }

    public static object Query() {
        var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
        string defaultOutId = null;
        string defaultInId = null;
        int? volumePercent = null;
        bool? muted = null;

        try {
            IMMDevice defOut;
            if (enumerator.GetDefaultAudioEndpoint(0, 1, out defOut) == 0 && defOut != null) {
                defOut.GetId(out defaultOutId);
                try {
                    Guid iid = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
                    object volObj;
                    if (defOut.Activate(ref iid, 23, IntPtr.Zero, out volObj) == 0 && volObj != null) {
                        var vol = (IAudioEndpointVolume)volObj;
                        float level;
                        if (vol.GetMasterVolumeLevelScalar(out level) == 0) {
                            volumePercent = (int)Math.Round(level * 100.0);
                        }
                        bool isMuted;
                        if (vol.GetMute(out isMuted) == 0) {
                            muted = isMuted;
                        }
                    }
                } catch {}
            }
        } catch {}

        try {
            IMMDevice defIn;
            if (enumerator.GetDefaultAudioEndpoint(1, 1, out defIn) == 0 && defIn != null) {
                defIn.GetId(out defaultInId);
            }
        } catch {}

        var devices = new List<object>();
        int idx = 0;

        for (int flow = 0; flow <= 1; flow++) {
            string type = (flow == 0) ? "OUTPUT" : "INPUT";
            IMMDeviceCollection col;
            if (enumerator.EnumAudioEndpoints(flow, 1, out col) != 0 || col == null) continue;
            int count;
            if (col.GetCount(out count) != 0) continue;
            for (int i = 0; i < count; i++) {
                IMMDevice dev;
                if (col.Item(i, out dev) != 0 || dev == null) continue;
                string id = null;
                dev.GetId(out id);
                int state = 0;
                dev.GetState(out state);

                string friendly = null;
                string driver = null;
                string sampleSpec = null;

                IPropertyStore store;
                if (dev.OpenPropertyStore(0, out store) == 0 && store != null) {
                    friendly = ReadPropString(store, PKEY_FriendlyName);
                    driver = ReadPropString(store, PKEY_DeviceDesc);
                    sampleSpec = ReadSampleSpec(store);
                }

                devices.Add(new {
                    index = idx++,
                    id = id,
                    name = friendly ?? driver ?? id,
                    driver = driver,
                    sampleSpec = sampleSpec,
                    state = MapState(state),
                    type = type,
                    monitor = false
                });
            }
        }

        return new {
            devices = devices,
            defaultOutputId = defaultOutId,
            defaultInputId = defaultInId,
            volume = (volumePercent.HasValue || muted.HasValue) ? new {
                percent = volumePercent,
                muted = muted
            } : null
        };
    }
}
"@

try { Add-Type -TypeDefinition $csharp -Language CSharp } catch {}

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq 'EXIT') { break }

  try {
    $res = [CorestatWinAudio]::Query()
    [Console]::Out.WriteLine(($res | ConvertTo-Json -Depth 4 -Compress))
  } catch {
    [Console]::Out.WriteLine('{"devices":[],"defaultOutputId":null,"defaultInputId":null,"volume":null}')
  }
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
    if (_winAudioWorker === worker) {
      _winAudioWorker = null;
    }
    if (worker._pendingReject) {
      const reject = worker._pendingReject;
      worker._pendingResolve = null;
      worker._pendingReject = null;
      reject(new Error("PowerShell audio worker exited"));
    }
  };

  worker.on("error", handleExit);
  worker.on("exit", handleExit);

  _winAudioWorker = worker;
  return worker;
}

async function getWindowsAudio() {
  if (_winAudioBusy && _winAudioCache) {
    return _winAudioCache;
  }

  _winAudioBusy = true;
  try {
    const worker = _ensureWindowsAudioWorker();
    const timeoutMs = worker._isWarm ? 4000 : 12000;

    const rawJson = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        worker._pendingResolve = null;
        worker._pendingReject = null;
        _stopWindowsAudioWorker();
        reject(new Error("PowerShell audio worker timeout"));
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

    const parsed = JSON.parse(rawJson || "{}");
    const rawDevices = Array.isArray(parsed.devices)
      ? parsed.devices
      : parsed.devices
        ? [parsed.devices]
        : [];

    const devices = rawDevices.map((d, idx) => ({
      index: d.index ?? idx,
      name: d.name || "Unknown Audio Device",
      driver: d.driver || null,
      sampleSpec: d.sampleSpec || null,
      state: d.state || null,
      type: d.type,
      monitor: Boolean(d.monitor),
      _id: d.id || null,
    }));

    const defaultOutput =
      devices.find(
        (d) => d.type === "OUTPUT" && d._id && d._id === parsed.defaultOutputId,
      ) ||
      devices.find((d) => d.type === "OUTPUT") ||
      null;

    const defaultInput =
      devices.find(
        (d) => d.type === "INPUT" && d._id && d._id === parsed.defaultInputId,
      ) ||
      devices.find((d) => d.type === "INPUT") ||
      null;

    const stripId = (d) => {
      if (!d) return null;
      const { _id, ...clean } = d;
      return clean;
    };

    const result = {
      devices: devices.map(stripId),
      defaultOutput: stripId(defaultOutput),
      defaultInput: stripId(defaultInput),
      volume: parsed.volume || null,
    };

    _winAudioCache = result;
    _scheduleWindowsAudioIdleStop();
    return result;
  } catch {
    return (
      _winAudioCache || {
        devices: [],
        defaultOutput: null,
        defaultInput: null,
        volume: null,
      }
    );
  } finally {
    _winAudioBusy = false;
  }
}

// ------------------------------------------------------------------
// MAIN AUDIO SERVICE
// ------------------------------------------------------------------

async function getAudioInfo() {
  try {
    const [systemAudio, winAudio] = await Promise.all([
      si.audio(),
      process.platform === "win32" ? getWindowsAudio() : Promise.resolve(null),
    ]);

    let devices = [];
    let defaultInput = null;
    let defaultOutput = null;
    let volume = null;
    let source = "systeminformation";

    if (process.platform === "linux") {
      source = "pactl";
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
    } else if (process.platform === "win32" && winAudio) {
      source = "wasapi";
      devices = winAudio.devices;
      defaultOutput = winAudio.defaultOutput;
      defaultInput = winAudio.defaultInput;
      volume = winAudio.volume;
    }

    // Fall back to systeminformation if pactl/wasapi is unavailable.
    if (!devices.length && systemAudio) {
      if (Array.isArray(systemAudio)) {
        const mapped = systemAudio.map((item, idx) => ({
          index: idx,
          name: item.name || "Unknown Audio Device",
          driver: item.manufacturer || item.driver || null,
          sampleSpec: null,
          state: item.status || null,
          type: item.out ? "OUTPUT" : "INPUT",
          monitor: false,
        }));

        const outDevices = systemAudio
          .map((item, idx) => ({ item, mapped: mapped[idx] }))
          .filter((x) => x.item.out);
        const inDevices = systemAudio
          .map((item, idx) => ({ item, mapped: mapped[idx] }))
          .filter((x) => x.item.in);

        return {
          available: mapped.length > 0,
          source: "systeminformation",
          summary: {
            inputs: inDevices.length,
            outputs: outDevices.length,
            total: mapped.length,
          },
          defaultDevices: {
            input:
              (inDevices.find((x) => x.item.default) || inDevices[0])?.mapped ||
              null,
            output:
              (outDevices.find((x) => x.item.default) || outDevices[0])
                ?.mapped || null,
          },
          devices: mapped,
          volume: null,
          system: systemAudio,
        };
      }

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

      source,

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
