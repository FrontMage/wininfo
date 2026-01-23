const { collectAll } = require('./collect');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      continue;
    }
    const trimmed = arg.slice(2);
    const eq = trimmed.indexOf('=');
    if (eq !== -1) {
      out[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
      continue;
    }
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      out[trimmed] = next;
      i += 1;
      continue;
    }
    out[trimmed] = true;
  }
  return out;
}

function parseBoolean(value) {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value === 'boolean') {
    return value;
  }
  const normalized = String(value).toLowerCase();
  if (['false', '0', 'no', 'off'].includes(normalized)) {
    return false;
  }
  return true;
}

function printHelp() {
  console.log('Usage: node src/cli.js [options]');
  console.log('  --drive C                 Disk drive letter');
  console.log('  --diskFileSizeGb <n>      Disk test size (GB)');
  console.log('  --diskDurationSeconds <n> Disk test duration (seconds)');
  console.log('  --diskBlockSize <size>    Disk block size (default 1M)');
  console.log('  --diskRandom              Use random reads');
  console.log('  --diskTargetDir <path>    Disk test directory (default <drive>:\\\\CrowdComputed)');
  console.log('  --logSteps                 Log progress for each step');
  console.log('  --skipDisk                 Skip disk read test');
  console.log('  --skipCinebench            Skip Cinebench tests');
  console.log('  --cinebenchMulti <bool>    Run Cinebench multi-core (default true)');
  console.log('  --cinebenchSingle <bool>   Run Cinebench single-core (default true)');
  console.log('  --cinebenchTimeoutMs <ms>  Cinebench timeout per test');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const options = {
    drive: args.drive,
    diskFileSizeGb: args.diskFileSizeGb ? Number(args.diskFileSizeGb) : undefined,
    diskDurationSeconds: args.diskDurationSeconds ? Number(args.diskDurationSeconds) : undefined,
    diskBlockSize: args.diskBlockSize,
    diskRandom: parseBoolean(args.diskRandom),
    diskTargetDir: args.diskTargetDir,
    logSteps: parseBoolean(args.logSteps),
    skipDisk: parseBoolean(args.skipDisk),
    skipCinebench: parseBoolean(args.skipCinebench),
    cinebenchMulti: parseBoolean(args.cinebenchMulti),
    cinebenchSingle: parseBoolean(args.cinebenchSingle),
    cinebenchTimeoutMs: args.cinebenchTimeoutMs
      ? Number(args.cinebenchTimeoutMs)
      : undefined,
  };

  const result = await collectAll(options);
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error('collect failed:', err ? err.message || err : err);
  process.exit(1);
});
