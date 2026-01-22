const fs = require('fs');
const path = require('path');
const { execFileAsync } = require('../utils/exec');
const { resolveResourcePath } = require('../utils/resources');

const DEFAULT_FILE_SIZE_GB = 10;
const DEFAULT_DURATION_SECONDS = 30;
const DEFAULT_BLOCK_SIZE = '1M';

function normalizeDrive(drive) {
  if (!drive) {
    return null;
  }
  const trimmed = drive.trim();
  if (!trimmed) {
    return null;
  }
  return trimmed[0].toUpperCase();
}

function resolveDiskspdPath() {
  if (process.env.DISKSPD_PATH) {
    return process.env.DISKSPD_PATH;
  }
  return resolveResourcePath('bin', 'diskspd.exe');
}

function resolveTestFilePath(drive, targetDir) {
  const letter = normalizeDrive(drive);
  if (!letter) {
    return null;
  }
  const baseDir = targetDir || `${letter}:\\CrowdComputed`;
  return path.join(baseDir, 'diskspd_test.dat');
}

function ensureDirExists(filePath) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function removeFileSafe(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (err) {
    return String(err.message || err);
  }
  return null;
}

function parseDiskspdOutput(output) {
  const lines = String(output || '').split(/\r?\n/);
  let mbps = null;
  let iops = null;
  let bytes = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.toLowerCase().startsWith('total:')) {
      continue;
    }
    const match = trimmed.match(/^total:\s*([0-9]+)\s*\|\s*([0-9]+)\s*\|\s*([0-9.]+)\s*\|\s*([0-9.]+)/i);
    if (match) {
      bytes = Number(match[1]);
      mbps = Number(match[3]);
      iops = Number(match[4]);
      break;
    }
  }

  return { mbps, iops, bytes };
}

async function getDiskReadSpeed(drive, options = {}) {
  const letter = normalizeDrive(drive);
  if (!letter) {
    return { ok: false, error: 'drive is required' };
  }

  const diskspdPath = resolveDiskspdPath();
  if (!fs.existsSync(diskspdPath)) {
    return { ok: false, error: `diskspd not found at ${diskspdPath}` };
  }

  const fileSizeGb = Number(options.fileSizeGb || process.env.DISKSPD_FILE_SIZE_GB || DEFAULT_FILE_SIZE_GB);
  const durationSeconds = Number(options.durationSeconds || process.env.DISKSPD_DURATION_SECONDS || DEFAULT_DURATION_SECONDS);
  const blockSize = options.blockSize || process.env.DISKSPD_BLOCK_SIZE || DEFAULT_BLOCK_SIZE;
  const targetDir = options.targetDir || process.env.DISKSPD_TARGET_DIR;
  const random = options.random || process.env.DISKSPD_RANDOM === '1';
  const signal = options.signal;

  const testFilePath = resolveTestFilePath(letter, targetDir);
  if (!testFilePath) {
    return { ok: false, error: 'invalid drive' };
  }

  ensureDirExists(testFilePath);

  const args = [
    `-c${fileSizeGb}G`,
    `-b${blockSize}`,
    `-d${durationSeconds}`,
    '-w0',
    '-Sh',
    '-L',
    '-o1',
    '-t1',
    testFilePath,
  ];
  if (random) {
    args.splice(3, 0, '-r');
  }

  const result = await execFileAsync(diskspdPath, args, {
    timeout: (durationSeconds + 30) * 1000,
    signal,
  });
  const cleanupError = removeFileSafe(testFilePath);
  if (!result.ok) {
    return {
      ok: false,
      error: result.error ? String(result.error.message || result.error) : 'diskspd failed',
      aborted: result.aborted,
      stdout: result.stdout,
      stderr: result.stderr,
      args,
      cleanupError,
    };
  }

  const parsed = parseDiskspdOutput(result.stdout);
  return {
    ok: true,
    drive: letter,
    filePath: testFilePath,
    fileSizeGb,
    durationSeconds,
    blockSize,
    result: parsed,
    raw: result.stdout,
    cleanupError,
  };
}

module.exports = {
  getDiskReadSpeed,
  parseDiskspdOutput,
  resolveDiskspdPath,
};
