const path = require('path');

function isPackagedApp() {
  try {
    const { app } = require('electron');
    if (app && typeof app.isPackaged === 'boolean') {
      return app.isPackaged;
    }
  } catch (err) {
    // ignore if electron isn't available (CLI mode)
  }
  return false;
}

function resolveResourcePath(...segments) {
  if (isPackagedApp()) {
    return path.join(process.resourcesPath, ...segments);
  }
  return path.join(__dirname, '..', '..', ...segments);
}

module.exports = {
  resolveResourcePath,
};
