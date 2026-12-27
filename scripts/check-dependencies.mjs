import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '..');
const read = path => JSON.parse(readFileSync(resolve(root, path), 'utf8'));
const manifest = read('package.json');
const lock = read('package-lock.json');
const errors = [];
for (const field of ['dependencies', 'devDependencies', 'engines']) {
  const expected = manifest[field] ?? {};
  const actual = lock.packages[''][field] ?? {};
  for (const key of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
    if (expected[key] !== actual[key]) errors.push(`Lockfile mismatch: ${field}.${key}`);
  }
}
for (const [path, entry] of Object.entries(lock.packages)) {
  if (!path) continue;
  const manifestPath = `${path}/package.json`;
  if (!existsSync(resolve(root, manifestPath))) {
    if (!entry.optional) errors.push(`Missing installed package: ${path}`);
  } else if (read(manifestPath).version !== entry.version) {
    errors.push(`Installed version differs from lockfile: ${path}`);
  }
}
// npm also checks peer compatibility and unexpected/missing dependencies locally.
const tree = spawnSync('npm', ['ls', '--all', '--json'], { cwd: root, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
if (tree.error || tree.status !== 0) errors.push('Dependency tree is invalid. Run npm ls --all for details.');
if (errors.length) {
  console.error(errors.join('\n'));
  console.error('Restore a consistent lockfile and run npm ci before checking or deploying.');
  process.exitCode = 1;
} else {
  console.log('Manifest, lockfile and installed dependency versions agree.');
}
