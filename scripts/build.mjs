import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as viteBuild } from 'vite';
import { build as esbuild } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

async function main() {
  process.chdir(rootDir);

  await viteBuild({
    configFile: path.join(rootDir, 'vite.config.ts'),
  });

  fs.mkdirSync(distDir, { recursive: true });

  await esbuild({
    entryPoints: [path.join(rootDir, 'server.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    packages: 'external',
    outfile: path.join(distDir, 'server.js'),
    sourcemap: false,
    logLevel: 'info',
  });
}

main().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});
