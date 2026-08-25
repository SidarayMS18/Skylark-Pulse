import { cp, readdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';

const buildRoot = resolve('dist');
const workerOutput = resolve(buildRoot, 'skylark_pulse');
const sitesOutput = resolve(buildRoot, 'server');

await rm(sitesOutput, { recursive: true, force: true });
await cp(workerOutput, sitesOutput, { recursive: true });

async function removeLocalSecrets(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      await removeLocalSecrets(entryPath);
    } else if (entry.name === '.dev.vars') {
      await rm(entryPath, { force: true });
    }
  }
}

await removeLocalSecrets(buildRoot);
console.log('Prepared dist/server for Sites packaging.');
