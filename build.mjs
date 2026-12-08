// Builds the React app into one HTML file and inlines it, plus icons, into dist/worker.js
import { execSync } from 'child_process';
import fs from 'fs';
execSync('npm ci --prefix web && npm run build --prefix web', { stdio: 'inherit' });
const html = fs.readFileSync('web/dist/index.html', 'utf8');
for (const marker of ['<title>Traffic.Chat</title>', '<div id="root"></div>', '<meta name="description" content="Traffic.Chat">']) if (!html.includes(marker)) throw new Error('SEO marker missing in built HTML: ' + marker);
const icons = fs.readFileSync('icons.json', 'utf8');
const src = fs.readFileSync('worker.src.js', 'utf8')
  .replace('const ICONS = __ICONS__;', 'const ICONS = ' + icons + ';')
  .replace('const LEGAL = __LEGAL__;', 'const LEGAL = ' + JSON.stringify(fs.readFileSync('legal.html', 'utf8')) + ';')
  .replace('const HTML = __HTML__;', 'const HTML = ' + JSON.stringify(html) + ';');
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/worker.js', src);
console.log('dist/worker.js', src.length, 'bytes');
