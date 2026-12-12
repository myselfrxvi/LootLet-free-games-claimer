import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const rootDir = process.cwd();
const distDir = resolve(rootDir, 'dist');
const firefoxDir = resolve(rootDir, 'dist-firefox');
const manifestPath = resolve(distDir, 'manifest.json');

if (!existsSync(manifestPath)) {
  console.error('dist/manifest.json not found. Run "npm run build" first.');
  process.exit(1);
}

if (existsSync(firefoxDir)) {
  rmSync(firefoxDir, { recursive: true, force: true });
}
mkdirSync(firefoxDir, { recursive: true });
cpSync(distDir, firefoxDir, { recursive: true });

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
// Firefox MV3 uses background.scripts alongside service_worker compatibility and gecko ID
manifest.background = {
  scripts: ['background.js'],
  type: 'module',
};
manifest.browser_specific_settings = {
  gecko: {
    id: 'lootlet@lootlet.dev',
    strict_min_version: '121.0',
  },
};
delete manifest.minimum_chrome_version;

writeFileSync(resolve(firefoxDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log('Created Firefox MV3 bundle in', firefoxDir);
