const startBtn = document.getElementById('startBtn');
const statusEl = document.getElementById('status');
const runDurationEl = document.getElementById('runDuration');
const resultsEl = document.getElementById('results');
const logOutput = document.getElementById('logOutput');
const logCount = document.getElementById('logCount');
const autoScroll = document.getElementById('autoScroll');
const clearLog = document.getElementById('clearLog');

const driveInput = document.getElementById('drive');
const diskSizeInput = document.getElementById('diskSize');
const diskDurationInput = document.getElementById('diskDuration');
const diskBlockInput = document.getElementById('diskBlock');
const diskRandomInput = document.getElementById('diskRandom');
const diskEnabledInput = document.getElementById('diskEnabled');

const hfEndpointInput = document.getElementById('hfEndpoint');
const hfRepoInput = document.getElementById('hfRepo');
const hfDurationInput = document.getElementById('hfDuration');
const hfConcurrencyInput = document.getElementById('hfConcurrency');

const cinebenchTimeoutInput = document.getElementById('cinebenchTimeout');
const cinebenchMultiInput = document.getElementById('cinebenchMulti');
const cinebenchSingleInput = document.getElementById('cinebenchSingle');

const logLines = [];
const MAX_LOG_LINES = 2000;
let isRunning = false;

const appendLog = (line) => {
  logLines.push(line);
  if (logLines.length > MAX_LOG_LINES) {
    logLines.splice(0, logLines.length - MAX_LOG_LINES);
  }
  logOutput.textContent = logLines.join('\n');
  logCount.textContent = `${logLines.length} lines`;
  if (autoScroll.checked) {
    logOutput.scrollTop = logOutput.scrollHeight;
  }
};

if (window.wininfo) {
  window.wininfo.onLog((line) => appendLog(line));
}

clearLog.addEventListener('click', () => {
  logLines.length = 0;
  logOutput.textContent = '';
  logCount.textContent = '0 lines';
});

const toNumber = (input, fallback) => {
  const value = Number(input.value);
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return value;
};

const formatNumber = (value, unit) => {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  if (unit) {
    return `${value} ${unit}`;
  }
  return String(value);
};

const formatBytes = (bytes) => {
  if (!Number.isFinite(bytes)) {
    return '—';
  }
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) {
    return `${gb.toFixed(2)} GB`;
  }
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(2)} MB`;
};

const createCard = (title, rows) => {
  const card = document.createElement('div');
  card.className = 'result-card';
  const heading = document.createElement('h3');
  heading.textContent = title;
  card.appendChild(heading);

  rows.forEach(({ label, value }) => {
    const row = document.createElement('div');
    row.className = 'result-row';
    const labelEl = document.createElement('span');
    labelEl.textContent = label;
    const valueEl = document.createElement('span');
    valueEl.textContent = value;
    row.appendChild(labelEl);
    row.appendChild(valueEl);
    card.appendChild(row);
  });
  return card;
};

const renderResults = (data) => {
  resultsEl.innerHTML = '';
  if (!data) {
    resultsEl.innerHTML = '<div class="empty">No results to show.</div>';
    return;
  }

  const grid = document.createElement('div');
  grid.className = 'result-grid';

  const cpu = data.cpu || {};
  grid.appendChild(
    createCard('CPU', [
      { label: 'Model', value: cpu.model || 'Unknown' },
      { label: 'Cores', value: formatNumber(cpu.cores) },
      { label: 'Speed', value: cpu.speedMhz ? `${cpu.speedMhz} MHz` : '—' },
    ]),
  );

  const memory = data.memory || {};
  grid.appendChild(
    createCard('Memory', [
      { label: 'Total', value: memory.totalGB ? `${memory.totalGB} GB` : '—' },
      { label: 'Bytes', value: formatBytes(memory.totalBytes) },
    ]),
  );

  const gpu = data.gpu || {};
  if (gpu.ok) {
    const names = (gpu.gpus || []).map((item) => item.name).filter(Boolean).join(', ');
    const driver = (gpu.gpus || [])[0]?.driverVersion || '—';
    const mem = (gpu.gpus || [])[0]?.memoryTotalMB;
    grid.appendChild(
      createCard('GPU', [
        { label: 'Name', value: names || 'Unknown' },
        { label: 'Driver', value: driver },
        { label: 'VRAM', value: mem ? `${mem} MB` : '—' },
      ]),
    );
  } else {
    grid.appendChild(
      createCard('GPU', [
        { label: 'Status', value: gpu.error || 'nvidia-smi failed' },
      ]),
    );
  }

  const disk = data.diskRead || {};
  if (disk.skipped) {
    grid.appendChild(createCard('Disk Read', [{ label: 'Status', value: 'Skipped' }]));
  } else if (disk.ok) {
    grid.appendChild(
      createCard('Disk Read', [
        { label: 'Drive', value: disk.drive || '—' },
        { label: 'MB/s', value: formatNumber(disk.result?.mbps?.toFixed?.(2)) },
        { label: 'IOPS', value: formatNumber(disk.result?.iops?.toFixed?.(0)) },
        { label: 'Duration', value: `${disk.durationSeconds || '—'} s` },
      ]),
    );
  } else {
    grid.appendChild(
      createCard('Disk Read', [
        { label: 'Status', value: disk.error || 'diskspd failed' },
      ]),
    );
  }

  const download = data.download || {};
  if (download.skipped) {
    grid.appendChild(createCard('Download', [{ label: 'Status', value: 'Skipped' }]));
  } else {
    const network = download.networkStats?.interfaces || [];
    const top = network.slice().sort((a, b) => (b.avgMbps || 0) - (a.avgMbps || 0))[0];
    grid.appendChild(
      createCard('Download', [
        { label: 'MB/s', value: download.mbps ? download.mbps.toFixed(2) : '—' },
        { label: 'Bytes', value: formatBytes(download.bytes) },
        { label: 'Duration', value: download.durationMs ? `${Math.round(download.durationMs / 1000)} s` : '—' },
        { label: 'Net avg', value: top ? `${top.avgMbps} Mbps` : '—' },
        { label: 'Net peak', value: top ? `${top.peakMbps} Mbps` : '—' },
      ]),
    );
  }

  const cinebench = data.cinebench || {};
  if (cinebench.status === 'missing') {
    grid.appendChild(createCard('Cinebench', [{ label: 'Status', value: 'Missing' }]));
  } else if (cinebench.multi || cinebench.single) {
    grid.appendChild(
      createCard('Cinebench', [
        {
          label: 'Multi',
          value: cinebench.multi?.skipped
            ? 'Skipped'
            : cinebench.multi?.score
              ? `${cinebench.multi.score} pts`
              : cinebench.multi?.error || '—',
        },
        {
          label: 'Single',
          value: cinebench.single?.skipped
            ? 'Skipped'
            : cinebench.single?.score
              ? `${cinebench.single.score} pts`
              : cinebench.single?.error || '—',
        },
      ]),
    );
  } else {
    grid.appendChild(createCard('Cinebench', [{ label: 'Status', value: 'Skipped' }]));
  }

  resultsEl.appendChild(grid);
};

const setRunning = (running) => {
  startBtn.disabled = false;
  startBtn.textContent = running ? 'Stop' : 'Start Run';
  startBtn.classList.toggle('stop', running);
  isRunning = running;
};

startBtn.addEventListener('click', async () => {
  if (!window.wininfo) {
    appendLog('[ui] wininfo bridge is not available');
    return;
  }

  if (isRunning) {
    statusEl.textContent = 'Stopping…';
    appendLog('[ui] stop requested');
    await window.wininfo.stopRun();
    return;
  }

  setRunning(true);
  statusEl.textContent = 'Running…';
  resultsEl.innerHTML = '';
  runDurationEl.textContent = 'Running…';

  const options = {
    drive: driveInput.value.trim() || undefined,
    diskFileSizeGb: toNumber(diskSizeInput, 10),
    diskDurationSeconds: toNumber(diskDurationInput, 30),
    diskBlockSize: diskBlockInput.value.trim() || undefined,
    diskRandom: diskRandomInput.checked,
    skipDisk: !diskEnabledInput.checked,
    hfEndpoint: hfEndpointInput.value.trim() || undefined,
    hfRepo: hfRepoInput.value.trim() || undefined,
    hfRepoType: 'dataset',
    hfRevision: 'main',
    hfDurationMs: toNumber(hfDurationInput, 120) * 1000,
    hfConcurrency: toNumber(hfConcurrencyInput, 16),
    hfUseCli: true,
    hfCliMode: 'python',
    hfCleanup: true,
    hfNetworkSample: true,
    hfLog: true,
    skipDownload: false,
    skipCinebench: !cinebenchMultiInput.checked && !cinebenchSingleInput.checked,
    cinebenchMulti: cinebenchMultiInput.checked,
    cinebenchSingle: cinebenchSingleInput.checked,
    cinebenchTimeoutMs: toNumber(cinebenchTimeoutInput, 30) * 60 * 1000,
  };

  appendLog('[ui] run requested');

  try {
    const response = await window.wininfo.runAll(options);
    if (response.ok) {
      renderResults(response.result);
      if (response.aborted) {
        runDurationEl.textContent = `Stopped at ${Math.round(response.durationMs / 1000)}s`;
        statusEl.textContent = 'Stopped';
      } else {
        runDurationEl.textContent = `Completed in ${Math.round(response.durationMs / 1000)}s`;
        statusEl.textContent = 'Completed';
      }
    } else {
      runDurationEl.textContent = 'Run failed';
      statusEl.textContent = 'Failed';
      appendLog(`[ui] error: ${response.error || 'unknown error'}`);
    }
  } catch (err) {
    runDurationEl.textContent = 'Run failed';
    statusEl.textContent = 'Failed';
    appendLog(`[ui] error: ${err ? String(err.message || err) : 'unknown error'}`);
  } finally {
    setRunning(false);
  }
});
