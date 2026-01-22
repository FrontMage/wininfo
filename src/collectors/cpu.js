const os = require('os');
const fs = require('fs');
const path = require('path');
const { execFileAsync } = require('../utils/exec');
const { resolveResourcePath } = require('../utils/resources');

function getCpuInfo() {
  const cpus = os.cpus();
  const primary = cpus[0] || {};
  return {
    model: (primary.model || '').trim(),
    cores: cpus.length,
    speedMhz: primary.speed || null,
  };
}

function resolveBundledCinebenchPath() {
  if (process.platform !== 'win32') {
    return null;
  }
  const candidates = [
    resolveResourcePath('bin', 'cinebench', 'R15', 'cinebench.exe'),
    resolveResourcePath('bin', 'cinebench', 'R15', 'CINEBENCH Windows 64 Bit.exe'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function resolveCinebenchPath(explicit) {
  if (explicit) {
    return explicit;
  }
  if (process.env.CINEBENCH_PATH) {
    return process.env.CINEBENCH_PATH;
  }
  return resolveBundledCinebenchPath();
}

function parseCinebenchOutput(output) {
  const text = String(output || '');
  const matches = [...text.matchAll(/([0-9]+(?:\.[0-9]+)?)\s*(?:cb|pts)\b/gi)];
  if (matches.length === 0) {
    return { score: null, matches: [] };
  }
  const last = matches[matches.length - 1];
  return {
    score: Number(last[1]),
    matches: matches.map((m) => m[0]),
  };
}

async function runCinebenchTest(options = {}) {
  const executablePath = resolveCinebenchPath(options.executablePath);
  if (!executablePath) {
    return {
      ok: false,
      error: 'Cinebench path is required (set CINEBENCH_PATH or pass executablePath).',
    };
  }
  if (!fs.existsSync(executablePath)) {
    return {
      ok: false,
      error: `Cinebench not found at ${executablePath}`,
    };
  }

  const mode = options.mode === 'single' ? 'single' : 'multi';
  const args = mode === 'single' ? ['-cb_cpu1'] : ['-cb_cpux'];
  const timeoutMs = options.timeoutMs || 30 * 60 * 1000;
  const cwd = path.dirname(executablePath);

  const result = await execFileAsync(executablePath, args, {
    timeout: timeoutMs,
    cwd,
    signal: options.signal,
  });
  const combined = `${result.stdout || ''}\n${result.stderr || ''}`;
  const parsed = parseCinebenchOutput(combined);
  const unsupported = combined.toLowerCase().includes('unknown arguments');

  if (!result.ok) {
    return {
      ok: false,
      error: result.error ? String(result.error.message || result.error) : 'cinebench failed',
      aborted: result.aborted,
      stdout: result.stdout,
      stderr: result.stderr,
      unsupportedCli: unsupported,
    };
  }

  return {
    ok: true,
    mode,
    score: parsed.score,
    matches: parsed.matches,
    stdout: result.stdout,
    stderr: result.stderr,
    unsupportedCli: unsupported,
  };
}

function getCinebenchInfo() {
  const executablePath = resolveCinebenchPath();
  return {
    status: executablePath ? 'ready' : 'missing',
    executablePath,
    message: executablePath
      ? 'Cinebench R15 is bundled. Call runCinebenchTest to execute.'
      : 'Cinebench not found. Set CINEBENCH_PATH or add the bundle.',
  };
}

module.exports = {
  getCpuInfo,
  getCinebenchInfo,
  runCinebenchTest,
  parseCinebenchOutput,
};
