function getWindow(getMainWindow) {
  const window = getMainWindow();

  if (!window || window.isDestroyed()) {
    return null;
  }

  return window;
}

function minimizeWindow(getMainWindow) {
  const window = getWindow(getMainWindow);
  if (!window) return false;

  window.minimize();
  return true;
}

function toggleMaximizeWindow(getMainWindow) {
  const window = getWindow(getMainWindow);
  if (!window) return false;

  if (window.isMaximized()) {
    window.unmaximize();
  } else {
    window.maximize();
  }

  return window.isMaximized();
}

function closeWindow(getMainWindow) {
  const window = getWindow(getMainWindow);
  if (!window) return false;

  window.close();
  return true;
}

function getWindowState(getMainWindow) {
  const window = getWindow(getMainWindow);

  if (!window) return null;

  return {
    isMaximized: window.isMaximized(),
    isMinimized: window.isMinimized(),
    isFullScreen: window.isFullScreen(),
  };
}

module.exports = {
  minimizeWindow,
  toggleMaximizeWindow,
  closeWindow,
  getWindowState,
};
