const path = require('path');

function resolveResourcePath(...segments) {
  if (process.resourcesPath) {
    return path.join(process.resourcesPath, ...segments);
  }
  return path.join(__dirname, '..', '..', ...segments);
}

module.exports = {
  resolveResourcePath,
};
