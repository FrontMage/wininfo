const DEFAULT_HF_REPO = 'crowd-computed/models-z-image-qwen-combined-prod2';
const DEFAULT_HF_REPO_TYPE = 'dataset';
const DEFAULT_HF_REVISION = 'main';
const DEFAULT_DOWNLOAD_DURATION_MS = 30000;
const DEFAULT_DOWNLOAD_CONCURRENCY = 8;
const DEFAULT_LOG_INTERVAL_MS = 1000;
const DEFAULT_MIN_FILE_SIZE_BYTES = 1024 * 1024;
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile, spawn } = require('child_process');
const { resolveResourcePath } = require('../utils/resources');

function createLogger(options = {}) {
  const enabled = options.logProgress === true || process.env.HF_LOG === '1';
  if (!enabled) {
    return null;
  }
  const sink = typeof options.logSink === 'function' ? options.logSink : null;
  return (...args) => {
    const filtered = args
      .map((item) => (item === undefined || item === null ? '' : String(item).trim()))
      .filter((item) => item.length > 0);
    if (filtered.length === 0) {
      return;
    }
    if (sink) {
      sink(`[hf] ${filtered.join(' ')}`);
      return;
    }
    console.log('[hf]', ...filtered);
  };
}

function collectNetworkStats(durationMs, log) {
  return new Promise((resolve, reject) => {
    const seconds = Math.max(1, Math.round(durationMs / 1000));
    const script = [
      `$seconds=${seconds}`,
      '$interval=1',
      '$prev=@{}',
      '$stats=@{}',
      'for ($i=0; $i -lt $seconds; $i++) {',
      '  $rows=Get-NetAdapterStatistics',
      '  foreach ($row in $rows) {',
      '    $name=$row.Name',
      '    $bytes=[int64]$row.ReceivedBytes',
      '    if ($prev.ContainsKey($name)) {',
      '      $delta=$bytes-$prev[$name]',
      '      if ($delta -lt 0) { $delta=0 }',
      '      if (-not $stats.ContainsKey($name)) { $stats[$name]=@() }',
      '      $stats[$name]+=$delta',
      '    }',
      '    $prev[$name]=$bytes',
      '  }',
      '  Start-Sleep -Seconds $interval',
      '}',
      '$results=foreach ($name in $stats.Keys) {',
      '  $vals=$stats[$name]',
      '  $avg=($vals | Measure-Object -Average).Average',
      '  $peak=($vals | Measure-Object -Maximum).Maximum',
      '  [pscustomobject]@{',
      '    name=$name',
      '    avgMbps=[math]::Round($avg * 8 / 1MB, 2)',
      '    peakMbps=[math]::Round($peak * 8 / 1MB, 2)',
      '  }',
      '}',
      '$results | ConvertTo-Json -Compress',
    ].join('\n');

    if (log) {
      log('network', `sampling ${seconds}s`);
    }

    execFile(
      'powershell',
      ['-NoProfile', '-Command', script],
      { windowsHide: true, maxBuffer: 5 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          const detail = stderr ? ` (${stderr.trim()})` : '';
          reject(new Error(`network sample failed: ${err.message}${detail}`));
          return;
        }
        const trimmed = stdout.trim();
        if (!trimmed) {
          resolve({ sampleSeconds: seconds, interfaces: [] });
          return;
        }
        try {
          let parsed = JSON.parse(trimmed);
          if (!Array.isArray(parsed)) {
            parsed = [parsed];
          }
          resolve({ sampleSeconds: seconds, interfaces: parsed });
        } catch (parseErr) {
          reject(new Error(`network sample parse failed: ${parseErr.message}`));
        }
      },
    );
  });
}

function formatMiB(bytes) {
  if (!Number.isFinite(bytes)) {
    return '0.00 MiB';
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function formatMbps(bytes, durationMs) {
  if (!durationMs || !Number.isFinite(durationMs) || durationMs <= 0) {
    return '0.00 MB/s';
  }
  const mbps = bytes / (1024 * 1024) / (durationMs / 1000);
  return `${mbps.toFixed(2)} MB/s`;
}

function createAbortableFetch(signal) {
  return (url, init = {}) => {
    const next = { ...init };
    if (!next.signal) {
      next.signal = signal;
    }
    return fetch(url, next);
  };
}

async function getDirectorySize(root) {
  let total = 0;
  let entries;
  try {
    entries = await fs.promises.readdir(root, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return 0;
    }
    throw err;
  }
  for (const entry of entries) {
    const fullPath = path.join(root, entry.name);
    if (entry.isDirectory()) {
      total += await getDirectorySize(fullPath);
      continue;
    }
    if (entry.isFile()) {
      const stats = await fs.promises.stat(fullPath);
      total += stats.size;
    }
  }
  return total;
}

function ensureSafeDownloadDir(targetDir) {
  const resolved = path.resolve(targetDir);
  const root = path.parse(resolved).root;
  if (resolved === root) {
    throw new Error(`refusing to use root as downloadDir: ${resolved}`);
  }
  return resolved;
}

function resolveHfCliCommand(options = {}) {
  const overridePath = options.hfCliPath ? path.resolve(String(options.hfCliPath)) : null;
  const envPath = process.env.HF_CLI_PATH ? path.resolve(process.env.HF_CLI_PATH) : null;
  const bundledHf = process.platform === 'win32'
    ? resolveResourcePath('bin', 'cc-hf-env', 'Scripts', 'hf.exe')
    : null;
  const bundledPython = process.platform === 'win32'
    ? resolveResourcePath('bin', 'cc-hf-env', 'Scripts', 'python.exe')
    : null;
  const ensurePortableVenv = (pythonPath) => {
    if (!pythonPath || process.platform !== 'win32') {
      return false;
    }
    const scriptsDir = path.dirname(pythonPath);
    const venvRoot = path.dirname(scriptsDir);
    const cfgPath = path.join(venvRoot, 'pyvenv.cfg');
    if (!fs.existsSync(cfgPath)) {
      return false;
    }
    let content;
    try {
      content = fs.readFileSync(cfgPath, 'utf8');
    } catch (err) {
      return false;
    }
    const lines = content.split(/\r?\n/);
  const map = {};
  for (const line of lines) {
      const idx = line.indexOf('=');
      if (idx === -1) {
        continue;
      }
      const key = line.slice(0, idx).trim().toLowerCase();
      const value = line.slice(idx + 1).trim();
      if (key) {
        map[key] = value;
      }
    }
    const home = map.home;
    if (home && fs.existsSync(home)) {
      return false;
    }
    const newHome = scriptsDir;
    const newExe = path.join(scriptsDir, 'python.exe');
    const newCommand = `${newExe} -m venv ${venvRoot}`;
    const updated = lines.map((line) => {
      const idx = line.indexOf('=');
      if (idx === -1) {
        return line;
      }
      const key = line.slice(0, idx).trim().toLowerCase();
      if (key === 'home') {
        return `home = ${newHome}`;
      }
      if (key === 'executable') {
        return `executable = ${newExe}`;
      }
      if (key === 'command') {
        return `command = ${newCommand}`;
      }
      return line;
    });
    try {
      fs.writeFileSync(cfgPath, updated.join(os.EOL), 'utf8');
    } catch (err) {
      // ignore
    }
    return true;
  };

  if (options.hfCliMode === 'python' && bundledPython && fs.existsSync(bundledPython)) {
    const patchedVenv = ensurePortableVenv(bundledPython);
    return {
      command: bundledPython,
      argsPrefix: ['-m', 'huggingface_hub.cli.hf'],
      source: 'bundled-python',
      patchedVenv,
    };
  }

  const candidate = overridePath || envPath || bundledHf;
  if (candidate && fs.existsSync(candidate)) {
    const patchedVenv = candidate.endsWith('python.exe')
      ? ensurePortableVenv(candidate)
      : false;
    return {
      command: candidate,
      argsPrefix: [],
      source: overridePath ? 'override' : envPath ? 'env' : 'bundled-hf',
      patchedVenv,
    };
  }

  if (bundledPython && fs.existsSync(bundledPython)) {
    const patchedVenv = ensurePortableVenv(bundledPython);
    return {
      command: bundledPython,
      argsPrefix: ['-m', 'huggingface_hub.cli.hf'],
      source: 'bundled-python-fallback',
      patchedVenv,
    };
  }

  return null;
}

function terminateProcessTree(pid) {
  return new Promise((resolve) => {
    if (!pid) {
      resolve();
      return;
    }
    if (process.platform === 'win32') {
      execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => {
        resolve();
      });
      return;
    }
    try {
      process.kill(pid, 'SIGKILL');
    } catch (err) {
      // ignore
    }
    resolve();
  });
}

function createCliLogger(options, log) {
  const logSink = typeof options.logSink === 'function' ? options.logSink : null;
  const logFilePath = options.logFile || process.env.HF_LOG_FILE;
  let fileStream = null;
  if (logFilePath) {
    fileStream = fs.createWriteStream(logFilePath, { flags: 'a' });
  }
  const consoleEnabled = options.logCli !== false;
  const consoleSink = logSink || (consoleEnabled ? console.log : null);
  const emit = (label, value) => {
    const parts = [label, value]
      .map((item) => (item === undefined || item === null ? '' : String(item).trim()))
      .filter((item) => item.length > 0);
    if (parts.length === 0) {
      return;
    }
    if (log) {
      log(...parts);
    } else if (consoleSink) {
      consoleSink(`[hf] ${parts.join(' ')}`);
    }
    if (fileStream) {
      fileStream.write(`[hf] ${parts.join(' ')}${os.EOL}`);
    }
  };

  return {
    emit,
    close: () => {
      if (fileStream) {
        fileStream.end();
      }
    },
    logFilePath: logFilePath || null,
    needsPipe: Boolean(log || consoleSink || fileStream),
  };
}

async function measureHfDownloadSpeedWithCli(options, log) {
  const repo = options.repo || DEFAULT_HF_REPO;
  const repoType = options.repoType || DEFAULT_HF_REPO_TYPE;
  const revision = options.revision || DEFAULT_HF_REVISION;
  const durationMs = Number(options.durationMs) || DEFAULT_DOWNLOAD_DURATION_MS;
  const concurrency = Math.max(1, Number(options.concurrency) || DEFAULT_DOWNLOAD_CONCURRENCY);
  const downloadDir = options.downloadDir
    ? String(options.downloadDir)
    : path.join(os.tmpdir(), `cc-hf-${Date.now()}`);
  const safeDownloadDir = ensureSafeDownloadDir(downloadDir);
  const cliCommand = resolveHfCliCommand(options);
  const signal = options.signal;

  if (!cliCommand) {
    throw new Error('HF CLI not found.');
  }
  const cliLogger = createCliLogger(options, log);
  if (signal && signal.aborted) {
    cliLogger.close();
    return {
      ok: false,
      aborted: true,
      bytes: 0,
      durationMs: 0,
      mbps: null,
      endpoint: options.endpoint || process.env.HF_ENDPOINT,
      repo,
      repoType,
      revision,
      diskBytes: 0,
      filesSeen: null,
      filesStarted: null,
      filesFinished: null,
      filesSkipped: null,
      filesFailed: null,
      errors: ['aborted'],
    };
  }

  cliLogger.emit('hf-cwd', process.cwd());
  cliLogger.emit('hf-download-dir', safeDownloadDir);
  cliLogger.emit('hf-cleanup', options.cleanup !== false ? 'true' : 'false');
  try {
    await fs.promises.mkdir(safeDownloadDir, { recursive: true });
  } catch (err) {
    cliLogger.emit('hf-mkdir-error', err && err.message ? err.message : String(err));
    cliLogger.close();
    throw err;
  }

  const args = [
    'download',
    repo,
    '--repo-type',
    repoType,
    '--local-dir',
    safeDownloadDir,
    '--max-workers',
    String(concurrency),
  ];
  if (revision) {
    args.push('--revision', revision);
  }

  const env = { ...process.env };
  if (options.endpoint || process.env.HF_ENDPOINT) {
    env.HF_ENDPOINT = options.endpoint || process.env.HF_ENDPOINT;
  }
  if (options.enableHfTransfer !== false) {
    env.HF_HUB_ENABLE_HF_TRANSFER = '1';
  }

  const commandArgs = [...cliCommand.argsPrefix, ...args];
  cliLogger.emit('hf-cli', cliCommand.command);
  cliLogger.emit('hf-cli-source', cliCommand.source);
  if (cliCommand.patchedVenv) {
    cliLogger.emit('hf-venv-patched', 'true');
  }
  cliLogger.emit('hf-cli-args', commandArgs.join(' '));
  if (cliLogger.logFilePath) {
    cliLogger.emit('hf-log-file', cliLogger.logFilePath);
  }
  if (env.HF_ENDPOINT) {
    cliLogger.emit('hf-endpoint', env.HF_ENDPOINT);
  }
  if (env.HF_HUB_ENABLE_HF_TRANSFER) {
    cliLogger.emit('hf-transfer', env.HF_HUB_ENABLE_HF_TRANSFER);
  }

  const startNs = process.hrtime.bigint();
  let timedOut = false;
  let spawnError = null;
  const child = spawn(cliCommand.command, commandArgs, {
    env,
    windowsHide: true,
    stdio: cliLogger.needsPipe ? 'pipe' : 'ignore',
  });
  if (cliLogger.needsPipe) {
    child.stdout.on('data', (chunk) => {
      const text = chunk.toString().trim();
      if (text) {
        cliLogger.emit('hf-cli-out', text);
      }
    });
    child.stderr.on('data', (chunk) => {
      const text = chunk.toString().trim();
      if (text) {
        cliLogger.emit('hf-cli-err', text);
      }
    });
  }

  const exitPromise = new Promise((resolve) => {
    child.on('exit', (code, signal) => {
      resolve({ code, signal });
    });
    child.on('error', (err) => {
      spawnError = err;
      cliLogger.emit('hf-spawn-error', err && err.message ? err.message : String(err));
      resolve({ code: null, signal: null });
    });
  });

  const onAbort = signal
    ? () => {
        timedOut = true;
        terminateProcessTree(child.pid);
      }
    : null;
  if (signal && onAbort) {
    signal.addEventListener('abort', onAbort, { once: true });
  }

  const timer = setTimeout(async () => {
    timedOut = true;
    await terminateProcessTree(child.pid);
  }, durationMs);

  const exitResult = await exitPromise;
  clearTimeout(timer);
  if (signal && onAbort) {
    signal.removeEventListener('abort', onAbort);
  }
  cliLogger.emit(
    'hf-exit',
    `code=${exitResult.code ?? 'null'} signal=${exitResult.signal ?? 'null'} timedOut=${timedOut}`,
  );

  const durationNs = process.hrtime.bigint() - startNs;
  const actualMs = Number(durationNs) / 1e6;
  let bytes = 0;
  try {
    bytes = await getDirectorySize(safeDownloadDir);
  } catch (err) {
    // ignore size errors
  }

  if (options.cleanup !== false) {
    try {
      await fs.promises.rm(safeDownloadDir, { recursive: true, force: true });
    } catch (err) {
      // ignore cleanup errors
    }
  }

  const mbps = actualMs > 0 ? bytes / (1024 * 1024) / (actualMs / 1000) : null;

  cliLogger.close();

  const errors =
    exitResult.code && !timedOut ? [`hf cli exited with code ${exitResult.code}`] : [];
  if (spawnError) {
    errors.push(`hf spawn failed: ${spawnError.message || spawnError}`);
  }

  return {
    ok: exitResult.code === 0 || timedOut,
    aborted: timedOut,
    bytes,
    durationMs: actualMs,
    mbps,
    endpoint: env.HF_ENDPOINT,
    repo,
    repoType,
    revision,
    diskBytes: bytes,
    filesSeen: null,
    filesStarted: null,
    filesFinished: null,
    filesSkipped: null,
    filesFailed: null,
    errors,
  };
}

async function measureHfDownloadSpeed(options = {}) {
  const log = createLogger(options);
  const sampleNetwork =
    options.sampleNetwork !== false && process.platform === 'win32';
  const networkErrors = [];
  let networkStats = null;
  const outerSignal = options.signal;

  const networkPromise = sampleNetwork
    ? collectNetworkStats(Number(options.durationMs) || DEFAULT_DOWNLOAD_DURATION_MS, log)
        .then((stats) => {
          networkStats = stats;
        })
        .catch((err) => {
          networkErrors.push(err ? String(err.message || err) : 'network sample failed');
        })
    : null;

  const cliCommand = resolveHfCliCommand(options);
  if (options.useHfCli !== false) {
    if (!cliCommand) {
      if (networkPromise) {
        await networkPromise;
      }
      return {
        ok: false,
        aborted: false,
        bytes: 0,
        durationMs: 0,
        mbps: null,
        endpoint: options.endpoint || process.env.HF_ENDPOINT,
        repo: options.repo || DEFAULT_HF_REPO,
        repoType: options.repoType || DEFAULT_HF_REPO_TYPE,
        revision: options.revision || DEFAULT_HF_REVISION,
        diskBytes: 0,
        networkStats,
        networkErrors,
        filesSeen: null,
        filesStarted: null,
        filesFinished: null,
        filesSkipped: null,
        filesFailed: null,
        errors: ['HF CLI not found'],
      };
    }
    const result = await measureHfDownloadSpeedWithCli(options, log);
    if (networkPromise) {
      await networkPromise;
    }
    return { ...result, networkStats, networkErrors };
  }

  const hub = await import('@huggingface/hub');

  const repo = options.repo || DEFAULT_HF_REPO;
  const repoType = options.repoType || DEFAULT_HF_REPO_TYPE;
  const revision = options.revision || DEFAULT_HF_REVISION;
  const durationMs = Number(options.durationMs) || DEFAULT_DOWNLOAD_DURATION_MS;
  const concurrency = Math.max(1, Number(options.concurrency) || DEFAULT_DOWNLOAD_CONCURRENCY);
  const minFileSizeBytes =
    options.minFileSizeBytes !== undefined
      ? Number(options.minFileSizeBytes)
      : DEFAULT_MIN_FILE_SIZE_BYTES;
  const downloadDir = options.downloadDir ? String(options.downloadDir) : null;
  const accessToken = options.token || process.env.HF_TOKEN || undefined;
  const hubUrl = options.endpoint || process.env.HF_ENDPOINT || undefined;

  const repoDesignation = { type: repoType, name: repo };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), durationMs);
  const fetchWithSignal = createAbortableFetch(controller.signal);
  const logIntervalMs = Number(options.logIntervalMs) || DEFAULT_LOG_INTERVAL_MS;
  const abortHandler = outerSignal
    ? () => controller.abort()
    : null;
  if (outerSignal) {
    if (outerSignal.aborted) {
      controller.abort();
    } else if (abortHandler) {
      outerSignal.addEventListener('abort', abortHandler, { once: true });
    }
  }

  let bytes = 0;
  let filesSeen = 0;
  let filesStarted = 0;
  let filesFinished = 0;
  let filesSkipped = 0;
  let filesFailed = 0;
  let diskBytes = null;
  const errors = [];
  const startNs = process.hrtime.bigint();
  const safeDownloadDir = downloadDir ? ensureSafeDownloadDir(downloadDir) : null;

  let progressTimer = null;
  if (log) {
    log('start', repoDesignation.name, `type=${repoType}`, `revision=${revision}`);
    progressTimer = setInterval(() => {
      const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      log('progress', formatMiB(bytes), formatMbps(bytes, elapsedMs));
    }, logIntervalMs);
  }

  const inflight = new Set();
  const shouldIgnoreError = (err) => {
    const message = err ? String(err.message || err) : '';
    if (!message) {
      return false;
    }
    return (
      message.includes('Expected size information') ||
      message.includes('No hash received in X-Xet-Hash header') ||
      message.includes('Api error with status 416')
    );
  };

  const schedule = async (entryPath) => {
    filesStarted += 1;
    const task = (async () => {
      if (log) {
        log('file', entryPath);
      }
      if (safeDownloadDir) {
        const cachedPath = await hub.downloadFileToCacheDir({
          repo: repoDesignation,
          path: entryPath,
          revision,
          hubUrl,
          cacheDir: safeDownloadDir,
          accessToken,
          fetch: fetchWithSignal,
        });
        if (cachedPath) {
          const stats = await fs.promises.stat(cachedPath);
          if (stats.size) {
            bytes += stats.size;
          }
        }
      } else {
        const blob = await hub.downloadFile({
          repo: repoDesignation,
          path: entryPath,
          revision,
          hubUrl,
          accessToken,
          fetch: fetchWithSignal,
        });
        if (blob && blob.size) {
          bytes += blob.size;
        }
      }
      filesFinished += 1;
    })()
      .catch((err) => {
        if (controller.signal.aborted) {
          return;
        }
        if (shouldIgnoreError(err)) {
          filesSkipped += 1;
          if (log) {
            log('skip', entryPath, String(err.message || err));
          }
          return;
        }
        filesFailed += 1;
        errors.push(err ? String(err.message || err) : 'download failed');
      })
      .finally(() => {
        inflight.delete(task);
      });

    inflight.add(task);
  };

  try {
    for await (const entry of hub.listFiles({
      repo: repoDesignation,
      revision,
      recursive: true,
      accessToken,
      hubUrl,
      fetch: fetchWithSignal,
    })) {
      if (controller.signal.aborted) {
        break;
      }
      if (!entry || entry.type !== 'file') {
        continue;
      }
      const size = Number(entry.lfs?.size ?? entry.size);
      if (log) {
        log('seen', entry.path, Number.isFinite(size) ? `${size} bytes` : 'size=unknown');
      }
      if (Number.isFinite(minFileSizeBytes) && minFileSizeBytes > 0) {
        if (!Number.isFinite(size) || size < minFileSizeBytes) {
          filesSkipped += 1;
          if (log) {
            log('skip', entry.path, Number.isFinite(size) ? `${size} bytes` : 'size=unknown');
          }
          continue;
        }
      }
      filesSeen += 1;
      while (inflight.size >= concurrency) {
        await Promise.race(inflight);
        if (controller.signal.aborted) {
          break;
        }
      }
      if (controller.signal.aborted) {
        break;
      }
      await schedule(entry.path);
    }
  } catch (err) {
    if (!controller.signal.aborted) {
      errors.push(err ? String(err.message || err) : 'list files failed');
    }
  }

  await Promise.allSettled(Array.from(inflight));
  if (networkPromise) {
    await networkPromise;
  }

  clearTimeout(timer);
  if (progressTimer) {
    clearInterval(progressTimer);
  }
  if (outerSignal && abortHandler) {
    outerSignal.removeEventListener('abort', abortHandler);
  }

  const durationNs = process.hrtime.bigint() - startNs;
  const actualMs = Number(durationNs) / 1e6;
  if (safeDownloadDir) {
    try {
      diskBytes = await getDirectorySize(safeDownloadDir);
      bytes = diskBytes;
    } catch (err) {
      errors.push(err ? String(err.message || err) : 'failed to measure download size');
    }
  }
  const mbps = actualMs > 0 ? bytes / (1024 * 1024) / (actualMs / 1000) : null;

  return {
    ok: errors.length === 0,
    aborted: controller.signal.aborted,
    bytes,
    durationMs: actualMs,
    mbps,
    endpoint: hubUrl,
    repo,
    repoType,
    revision,
    diskBytes,
    networkStats,
    networkErrors,
    filesSeen,
    filesStarted,
    filesFinished,
    filesSkipped,
    filesFailed,
    errors,
  };
}

module.exports = {
  DEFAULT_HF_REPO,
  DEFAULT_HF_REPO_TYPE,
  DEFAULT_HF_REVISION,
  DEFAULT_DOWNLOAD_DURATION_MS,
  DEFAULT_DOWNLOAD_CONCURRENCY,
  DEFAULT_MIN_FILE_SIZE_BYTES,
  measureHfDownloadSpeed,
};
