const { ipcMain } = require("electron");

const {
  minimizeWindow,
  closeWindow,
  toggleMaximizeWindow,
  getWindowState,
} = require("../services/window.service");

function registerWindowHandlers(getMainWindow) {
  ipcMain.handle("window:minimize", () => {
    return minimizeWindow(getMainWindow);
  });

  ipcMain.handle("window:toggle-maximize", () => {
    return toggleMaximizeWindow(getMainWindow);
  });

  ipcMain.handle("window:close", () => {
    return closeWindow(getMainWindow);
  });

  ipcMain.handle("window:get-state", () => {
    return getWindowState(getMainWindow);
  });
}

module.exports = { registerWindowHandlers };
