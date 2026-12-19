const { ipcMain } = require("electron");

const { getCPUInfo } = require("../services/cpu.service");
const { getMemoryInfo } = require("../services/memory.service");
const { getDiskInfo } = require("../services/disk.service");
const { getHardwareInfo } = require("../services/hardware.service");
const { getOSInfo } = require("../services/os.service");
const { getSystemInfo } = require("../services/system.service");
const { getNetworkInfo } = require("../services/network.service");
const {
  getProcessById,
  getTopProcesses,
  getProcesses,
  terminateProcess,
} = require("../services/process.service");
const monitoringService = require("../services/monitoring.service");
const { getBatteryInfo } = require("../services/battery.service");
const { getGPUInfo } = require("../services/gpu.service");
const { getDisplayInfo } = require("../services/display.service");
const { getAudioInfo } = require("../services/audio.service");
const { getUSBInfo } = require("../services/usb.service");
const { getSensorInfo } = require("../services/sensor.service");

function registerSystemHandlers(getMainWindow) {
  ipcMain.handle("system:get-cpu", async () => {
    return await getCPUInfo();
  });

  ipcMain.handle("system:get-memory", async () => {
    return await getMemoryInfo();
  });

  ipcMain.handle("system:get-hardware", async () => {
    return await getHardwareInfo();
  });

  ipcMain.handle("system:get-disk", async () => {
    return await getDiskInfo();
  });

  ipcMain.handle("system:get-os", async () => {
    return await getOSInfo();
  });

  ipcMain.handle("system:get-system", async () => {
    return await getSystemInfo();
  });

  // Network
  ipcMain.handle("system:get-network", async () => {
    return await getNetworkInfo();
  });

  // Processes
  ipcMain.handle("system:get-processes", async () => {
    return await getProcesses();
  });

  ipcMain.handle("system:get-top-processes", async (_, limit) => {
    return await getTopProcesses(limit);
  });

  ipcMain.handle("system:get-process-by-id", async (_, pid) => {
    return await getProcessById(pid);
  });

  ipcMain.handle("system:terminate-process", async (_, pid) => {
    return await terminateProcess(pid);
  });

  // Start monitoring
  ipcMain.handle("monitoring:start", async (_, interval) => {
    return await monitoringService.start(interval);
  });

  // Stop monitoring
  ipcMain.handle("monitoring:stop", () => {
    return monitoringService.stop();
  });

  // Get current snapshot
  ipcMain.handle("monitoring:snapshot", () => {
    return monitoringService.getSnapshot();
  });

  // Get historical metrics
  ipcMain.handle("monitoring:history", (_, limit) => {
    return monitoringService.getHistory(limit);
  });

  // Get monitoring status
  ipcMain.handle("monitoring:status", () => {
    return monitoringService.getStatus();
  });

  // Forward live updates to React
  monitoringService.on("update", (data) => {
    const mainWindow = getMainWindow();

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("monitoring:update", data);
    }
  });

  // Forward monitoring errors
  monitoringService.on("error-monitoring", (error) => {
    console.error("[Corestat Monitoring]", error.message);
  });

  //battery
  ipcMain.handle("system:get-battery", async () => {
    return await getBatteryInfo();
  });

  //gpu
  ipcMain.handle("system:get-gpu", async () => {
    return await getGPUInfo();
  });

  //display
  ipcMain.handle("system:get-display", async () => {
    return await getDisplayInfo();
  });

  //audio
  ipcMain.handle("system:get-audio", async () => {
    return await getAudioInfo();
  });

  //usb
  ipcMain.handle("system:get-usb", async () => {
    return await getUSBInfo();
  });

  //sensors
  ipcMain.handle("system:get-sensor", async () => {
    return await getSensorInfo();
  });
}

module.exports = { registerSystemHandlers };
