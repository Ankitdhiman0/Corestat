const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("corestat", {
  getAppVersion: () => ipcRenderer.invoke("app:get-version"),

  system: {
    getCPU: () => ipcRenderer.invoke("system:get-cpu"),
    getMemory: () => ipcRenderer.invoke("system:get-memory"),
    getHardware: () => ipcRenderer.invoke("system:get-hardware"),
    getDisk: () => ipcRenderer.invoke("system:get-disk"),
    getOS: () => ipcRenderer.invoke("system:get-os"),
    getSystem: () => ipcRenderer.invoke("system:get-system"),
    getNetwork: () => ipcRenderer.invoke("system:get-network"),
    getProcesses: () => ipcRenderer.invoke("system:get-processes"),
    getTopProcesses: (limit = 10) =>
      ipcRenderer.invoke("system:get-top-processes", limit),
    getProcessById: (pid) =>
      ipcRenderer.invoke("system:get-process-by-id", pid),
    terminateProcess: (pid) =>
      ipcRenderer.invoke("system:terminate-process", pid),
    getBattery: () => ipcRenderer.invoke("system:get-battery"),
    getGPU: () => ipcRenderer.invoke("system:get-gpu"),
    getDisplay: () => ipcRenderer.invoke("system:get-display"),
    getAudio: () => ipcRenderer.invoke("system:get-audio"),
    getUSB: () => ipcRenderer.invoke("system:get-usb"),
    getSensor: () => ipcRenderer.invoke("system:get-sensor"),
  },

  monitoring: {
    start: (interval) => ipcRenderer.invoke("monitoring:start", interval),

    stop: () => ipcRenderer.invoke("monitoring:stop"),

    getSnapshot: () => ipcRenderer.invoke("monitoring:snapshot"),

    getHistory: (limit = 60) => ipcRenderer.invoke("monitoring:history", limit),

    getStatus: () => ipcRenderer.invoke("monitoring:status"),

    onUpdate: (callback) => {
      const listener = (_, data) => callback(data);

      ipcRenderer.on("monitoring:update", listener);

      return () => {
        ipcRenderer.removeListener("monitoring:update", listener);
      };
    },
  },

  window: {
    minimize: () => ipcRenderer.invoke("window:minimize"),

    toggleMaximize: () => ipcRenderer.invoke("window:toggle-maximize"),

    close: () => ipcRenderer.invoke("window:close"),

    getState: () => ipcRenderer.invoke("window:get-state"),
  },
});
