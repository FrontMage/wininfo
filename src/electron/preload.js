const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('wininfo', {
  runAll: (options) => ipcRenderer.invoke('run-tests', options),
  stopRun: () => ipcRenderer.invoke('stop-tests'),
  onLog: (handler) => {
    if (typeof handler !== 'function') {
      return () => {};
    }
    const listener = (_event, message) => handler(message);
    ipcRenderer.on('run-log', listener);
    return () => ipcRenderer.removeListener('run-log', listener);
  },
});
