const { getCpuInfo, getCinebenchInfo, runCinebenchTest } = require('./collectors/cpu');
const { getMemoryInfo } = require('./collectors/memory');
const { getGpuInfo } = require('./collectors/gpu');
const { getDiskReadSpeed } = require('./collectors/disk');
const {
  measureHfDownloadSpeed,
  DEFAULT_HF_REPO,
  DEFAULT_HF_REPO_TYPE,
  DEFAULT_HF_REVISION,
} = require('./collectors/download');

async function collectAll(options = {}) {
  const logSink = typeof options.onLog === 'function' ? options.onLog : null;
  const signal = options.signal;
  const logStep = options.logSteps
    ? (label) => {
        const ts = new Date().toISOString();
        const line = `[step] ${ts} ${label}`;
        if (logSink) {
          logSink(line);
          return;
        }
        console.log(line);
      }
    : () => {};
  const drive = options.drive || 'C';
  const hfRepo = options.hfRepo || DEFAULT_HF_REPO;
  const hfRepoType = options.hfRepoType || DEFAULT_HF_REPO_TYPE;
  const hfRevision = options.hfRevision || DEFAULT_HF_REVISION;

  const result = {
    cpu: null,
    cinebench: null,
    memory: null,
    gpu: null,
    diskRead: null,
    download: null,
    aborted: false,
  };

  const isAborted = () => Boolean(signal && signal.aborted);

  logStep('cpu:start');
  result.cpu = getCpuInfo();
  logStep('cpu:done');
  if (isAborted()) {
    result.aborted = true;
    return result;
  }

  logStep('cinebench:info');
  const cinebenchInfo = getCinebenchInfo();
  if (isAborted()) {
    result.aborted = true;
    return result;
  }

  logStep('memory:start');
  result.memory = getMemoryInfo();
  logStep('memory:done');
  if (isAborted()) {
    result.aborted = true;
    return result;
  }

  logStep('gpu:start');
  result.gpu = await getGpuInfo({ signal });
  logStep('gpu:done');
  if (isAborted()) {
    result.aborted = true;
    return result;
  }

  let diskRead = { skipped: true };
  if (!options.skipDisk) {
    logStep('diskRead:start');
    diskRead = await getDiskReadSpeed(drive, {
      fileSizeGb: options.diskFileSizeGb,
      durationSeconds: options.diskDurationSeconds,
      blockSize: options.diskBlockSize,
      random: options.diskRandom,
      targetDir: options.diskTargetDir,
      signal,
    });
    logStep('diskRead:done');
  }
  result.diskRead = diskRead;
  if (isAborted()) {
    result.aborted = true;
    return result;
  }

  let download = { skipped: true };
  if (!options.skipDownload) {
    logStep('download:start');
    download = await measureHfDownloadSpeed({
      repo: hfRepo,
      repoType: hfRepoType,
      revision: hfRevision,
      endpoint: options.hfEndpoint,
      token: options.hfToken,
      durationMs: options.hfDurationMs,
      concurrency: options.hfConcurrency,
      minFileSizeBytes: options.hfMinFileSizeBytes,
      downloadDir: options.hfDownloadDir,
      logProgress: options.hfLog,
      logIntervalMs: options.hfLogIntervalMs,
      sampleNetwork: options.hfNetworkSample,
      useHfCli: options.hfUseCli,
      hfCliPath: options.hfCliPath,
      hfCliMode: options.hfCliMode,
      logCli: options.hfLogCli,
      logFile: options.hfLogFile,
      cleanup: options.hfCleanup,
      signal,
      logSink,
    });
    logStep('download:done');
  }
  result.download = download;
  if (isAborted()) {
    result.aborted = true;
    return result;
  }

  let cinebench = options.skipCinebench ? { status: 'skipped' } : cinebenchInfo;
  if (!options.skipCinebench) {
    logStep('cinebench:run:start');
    if (cinebenchInfo.status === 'ready') {
      const timeoutMs = options.cinebenchTimeoutMs;
      const runMulti = options.cinebenchMulti !== false;
      const runSingle = options.cinebenchSingle !== false;
      let multi = { skipped: true };
      let single = { skipped: true };
      if (runMulti) {
        multi = await runCinebenchTest({ mode: 'multi', timeoutMs, signal });
        logStep('cinebench:multi:done');
      }
      if (runSingle && !isAborted()) {
        single = await runCinebenchTest({ mode: 'single', timeoutMs, signal });
        logStep('cinebench:single:done');
      }
      cinebench = { ...cinebenchInfo, multi, single };
    } else {
      const error = cinebenchInfo.message || 'Cinebench is not ready.';
      cinebench = {
        ...cinebenchInfo,
        multi: { ok: false, error },
        single: { ok: false, error },
      };
    }
    logStep('cinebench:run:done');
  }

  result.cinebench = cinebench;
  if (isAborted()) {
    result.aborted = true;
  }
  return result;
}

module.exports = {
  collectAll,
};
