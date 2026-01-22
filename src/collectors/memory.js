const os = require('os');

function getMemoryInfo() {
  const totalBytes = os.totalmem();
  return {
    totalBytes,
    totalGB: Number((totalBytes / (1024 ** 3)).toFixed(2)),
  };
}

module.exports = {
  getMemoryInfo,
};
