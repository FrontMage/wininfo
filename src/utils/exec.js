const { execFile } = require('child_process');

function execFileAsync(command, args = [], options = {}) {
  return new Promise((resolve) => {
    execFile(command, args, options, (error, stdout, stderr) => {
      if (error) {
        resolve({
          ok: false,
          error,
          aborted: error.name === 'AbortError',
          stdout: stdout ? String(stdout) : '',
          stderr: stderr ? String(stderr) : '',
        });
        return;
      }
      resolve({
        ok: true,
        stdout: stdout ? String(stdout) : '',
        stderr: stderr ? String(stderr) : '',
      });
    });
  });
}

module.exports = {
  execFileAsync,
};
