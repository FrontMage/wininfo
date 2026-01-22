const { execFileAsync } = require('../utils/exec');

async function getGpuInfo(options = {}) {
  const args = [
    '--query-gpu=name,driver_version,memory.total',
    '--format=csv,noheader,nounits',
  ];
  const result = await execFileAsync('nvidia-smi', args, {
    timeout: 15000,
    signal: options.signal,
  });
  if (!result.ok) {
    return {
      ok: false,
      error: result.error ? String(result.error.message || result.error) : 'nvidia-smi failed',
      aborted: result.aborted,
      stdout: result.stdout,
      stderr: result.stderr,
    };
  }

  const lines = result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const gpus = lines.map((line) => {
    const parts = line.split(',').map((item) => item.trim());
    return {
      name: parts[0] || '',
      driverVersion: parts[1] || '',
      memoryTotalMB: parts[2] ? Number(parts[2]) : null,
    };
  });

  return { ok: true, gpus };
}

module.exports = {
  getGpuInfo,
};
