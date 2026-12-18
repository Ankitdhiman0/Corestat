const si = require("systeminformation");

async function getDisplayInfo() {
  try {
    const graphics = await si.graphics();

    const displays = (graphics.displays || []).map((display, index) => ({
      id: index,

      vendor: display.vendor || null,
      model: display.model || null,

      displayName: display.display || null,

      resolution: {
        width: display.resolutionX ?? null,
        height: display.resolutionY ?? null,
      },

      currentResolution: {
        width: display.currentResX ?? null,
        height: display.currentResY ?? null,
      },

      pixelDepth: display.pixelDepth ?? null,
      refreshRate: display.refreshRate ?? null,

      connection: display.connection ?? null,

      main: display.main ?? false,

      builtIn: /^(eDP|LVDS|DSI)/i.test(display.connection || ""),
    }));

    return {
      available: displays.length > 0,
      count: displays.length,

      primaryDisplay: displays.find((display) => display.main) || null,

      displays,
    };
  } catch (error) {
    console.error("[Corestat Display Service]", error);

    return {
      available: false,
      error: error.message,
      count: 0,
      primaryDisplay: null,
      displays: [],
    };
  }
}

module.exports = { getDisplayInfo };
