const { app, BrowserWindow, ipcMain, shell } = require("electron");
const { registerSystemHandlers } = require("./ipc/system.ipc");
const { registerWindowHandlers } = require("./ipc/window.ipc");

const path = require("path");
const { pathToFileURL } = require("url");

let mainWindow = null;

if (process.platform === "win32") {
  app.setAppUserModelId("com.corestat.app");
}

function openSafeExternal(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.protocol === "https:" ||
      parsed.protocol === "http:" ||
      parsed.protocol === "mailto:"
    ) {
      shell.openExternal(rawUrl);
    }
  } catch {
    // Ignore malformed URLs
  }
}

function createWindow() {
  const isPackaged = app.isPackaged;
  const distIndexPath = path.join(__dirname, "../dist/index.html");
  const distIndexUrl = pathToFileURL(distIndexPath).href;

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

  // Handle target="_blank" and window.open() links
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openSafeExternal(url);
    return { action: "deny" };
  });

  // Prevent in-app navigation to external URLs and open them in the browser instead
  mainWindow.webContents.on("will-navigate", (event, url) => {
    const isAllowedLocal = !isPackaged
      ? url.startsWith("http://127.0.0.1:5173")
      : url.startsWith(distIndexUrl);

    if (!isAllowedLocal) {
      event.preventDefault();
      openSafeExternal(url);
    }
  });

  if (!isPackaged) {
    mainWindow.loadURL("http://127.0.0.1:5173");
  } else {
    mainWindow.loadFile(distIndexPath);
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
