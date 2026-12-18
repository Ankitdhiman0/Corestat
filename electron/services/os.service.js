const si = require("systeminformation");

const safeCall = async (method) => {
  try {
    return await method();
  } catch (error) {
    return null;
  }
};

const getOSInfo = async () => {
  const [os, versions, time] = await Promise.all([
    safeCall(() => si.osInfo()),
    safeCall(() => si.versions()),
    safeCall(() => si.time()),
  ]);

  return {
    operatingSystem: os,
    versions: versions || {},
    time: time
      ? {
          timezone: time.timezone,
          timezoneName: time.timezoneName,
          current: time.current,
        }
      : null,
  };
};

module.exports = {
  getOSInfo,
};
