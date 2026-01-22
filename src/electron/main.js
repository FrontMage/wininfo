const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('path');
const { collectAll } = require('../collect');

let currentRun = null;

const createWindow = () => {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: '#0b1117',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
};

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

ipcMain.handle('run-tests', async (event, options = {}) => {
  if (currentRun && currentRun.running) {
    return { ok: false, error: 'run already in progress' };
  }
  const start = Date.now();
  const sender = event.sender;
  const log = (line) => {
    if (!sender.isDestroyed()) {
      sender.send('run-log', String(line));
    }
  };

  const logSteps = options.logSteps !== false;
  const hfLogFile = options.hfLogFile || path.join(app.getPath('userData'), 'hf-cli.log');
  const abortController = new AbortController();
  currentRun = { running: true, abortController };

  try {
    log('[app] run started');
    const result = await collectAll({
      ...options,
      onLog: log,
      logSteps,
      hfLogFile,
      signal: abortController.signal,
    });
    if (result && result.aborted) {
      log('[app] run stopped');
      return { ok: true, aborted: true, result, durationMs: Date.now() - start };
    }
    log('[app] run finished');
    return { ok: true, result, durationMs: Date.now() - start };
  } catch (err) {
    const message = err ? String(err.message || err) : 'unknown error';
    log(`[app] run failed: ${message}`);
    return { ok: false, error: message, durationMs: Date.now() - start };
  } finally {
    if (currentRun) {
      currentRun.running = false;
      currentRun = null;
    }
  }
});

ipcMain.handle('stop-tests', () => {
  if (currentRun && currentRun.running) {
    currentRun.abortController.abort();
    return { ok: true };
  }
  return { ok: false, error: 'no active run' };
});
