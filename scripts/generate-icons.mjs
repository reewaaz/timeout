/* Renders public/icons/icon.svg into the PNG sizes the manifest and iOS need.
 * Run with: node scripts/generate-icons.mjs
 */
import puppeteer from 'puppeteer-core';
import { existsSync, readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'public/icons');
const svg = readFileSync(resolve(OUT, 'icon.svg'), 'utf8');
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

const executablePath = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
if (!executablePath) {
  console.error('No Chrome or Edge binary found. Set CHROME_PATH and try again.');
  process.exit(1);
}

mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath, headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();

const targets = [
  { file: 'icon-192.png', size: 192 },
  { file: 'icon-512.png', size: 512 },
  { file: 'maskable-512.png', size: 512 },
  { file: 'apple-touch-icon.png', size: 180 },
];

for (const target of targets) {
  await page.setViewport({ width: target.size, height: target.size, deviceScaleFactor: 1 });
  await page.setContent(
    `<style>html,body{margin:0;width:100vw;height:100vh;overflow:hidden;background:#1E1C18}svg{display:block;width:100vw;height:100vh}</style>${svg}`,
    { waitUntil: 'load' },
  );
  await page.screenshot({
    path: resolve(OUT, target.file),
    clip: { x: 0, y: 0, width: target.size, height: target.size },
  });
  console.log(`  wrote icons/${target.file}`);
}

await browser.close();
