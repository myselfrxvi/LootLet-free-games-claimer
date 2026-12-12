import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const rootDir = process.cwd();
const distDir = resolve(rootDir, 'dist');
const releaseDir = resolve(rootDir, 'release');
const manifestPath = resolve(distDir, 'manifest.json');

if (!existsSync(manifestPath)) {
  console.error('dist/manifest.json not found. Run "npm run build" first.');
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const version = manifest.version ?? '1.0.0';
const zipName = `lootlet-v${version}.zip`;
const zipPath = resolve(releaseDir, zipName);

mkdirSync(releaseDir, { recursive: true });
if (existsSync(zipPath)) {
  rmSync(zipPath, { force: true });
}

if (process.platform === 'win32') {
  execFileSync('tar.exe', ['-a', '-c', '-f', zipPath, '-C', distDir, '.'], {
    stdio: 'inherit',
  });
} else {
  execFileSync('zip', ['-r', zipPath, '.'], {
    cwd: distDir,
    stdio: 'inherit',
  });
}

console.log(`Created Chrome Web Store package: ${zipPath}`);
