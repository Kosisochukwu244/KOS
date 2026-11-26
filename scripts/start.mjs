import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const serverEntry = path.join(rootDir, 'dist', 'server.js');
const indexHtml = path.join(rootDir, 'dist', 'index.html');

if (!fs.existsSync(serverEntry) || !fs.existsSync(indexHtml)) {
  console.error(
    'Production build not found in dist/. Run "npm run build" before running "npm run start".',
  );
  process.exit(1);
}

process.env.NODE_ENV = 'production';
process.chdir(rootDir);

await import(pathToFileURL(serverEntry).href);
