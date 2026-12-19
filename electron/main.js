const { app, BrowserWindow, ipcMain } = require("electron");
const { registerSystemHandlers } = require("./ipc/system.ipc");
const { registerWindowHandlers } = require("./ipc/window.ipc");

const path = require("path");

let mainWindow = null;

if (process.platform === "win32") {
  app.setAppUserModelId("com.corestat.app");
}

function createWindow() {
  const isPackaged = app.isPackaged;

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 650,

    title: "Corestat",
    backgroundColor: "#0c0c0d",

    // Native frame in development, custom frame in production
    frame: !isPackaged,
    titleBarStyle: isPackaged ? "hidden" : "default",

    icon: path.join(__dirname, "assets/icons/icon.png"),

    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (!isPackaged) {
    mainWindow.loadURL("http://127.0.0.1:5173");
  } else {
    mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  ipcMain.handle("app:get-version", () => {
    return app.getVersion();
  });

  registerSystemHandlers(() => mainWindow);
  registerWindowHandlers(() => mainWindow);

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
