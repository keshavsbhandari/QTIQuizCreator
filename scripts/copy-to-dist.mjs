// Puts the build in dist/ too, ready for "Load unpacked": the same files as .output/chrome-mv3, which the
// tests use. Runs after the build's check, so dist/ only ever gets a build that passed it.
import { cp, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';

const OUTPUT = path.resolve('.output/chrome-mv3');
const DIST = path.resolve('dist');
const manifest = async dir => JSON.parse(await readFile(path.join(dir, 'manifest.json'), 'utf8'));

const built = await manifest(OUTPUT);
await mkdir(DIST, { recursive: true });
const old = await readdir(DIST);
// What is in dist/ is replaced, so files of an older build do not stay: only if it is this extension.
if (old.some(name => name !== '.DS_Store')) {
  const there = await manifest(DIST).catch(() => null);
  if (there?.name !== built.name) {
    console.error(`dist/ holds something other than a build of ${built.name}: move it away, then build again.`);
    process.exit(1);
  }
}
// The folder itself stays, so Chrome keeps the extension loaded from it.
await Promise.all(old.map(name => rm(path.join(DIST, name), { recursive: true, force: true })));
await cp(OUTPUT, DIST, { recursive: true });
console.log(`Copied ${built.name} ${built.version} to dist/.`);
