/* Visual + multiplayer smoke test.
 *
 * Needs both dev servers running:
 *   bun run dev:party        (http://localhost:1999)
 *   bun run dev              (http://127.0.0.1:5173)
 * Then:
 *   node scripts/e2e.mjs [baseUrl]
 *
 * Drives four isolated phones through a full Mixed Bag game, captures
 * screenshots in .tmp/shots, and fails on any browser console error.
 */
import puppeteer from 'puppeteer-core';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = resolve(ROOT, '.tmp/shots');
const BASE = process.argv[2] ?? 'http://127.0.0.1:5173/';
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
  console.error('No Chrome/Edge binary found. Set CHROME_PATH.');
  process.exit(1);
}

rmSync(SHOTS, { recursive: true, force: true });
mkdirSync(SHOTS, { recursive: true });

const errors = [];
const browser = await puppeteer.launch({
  executablePath,
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-color-profile=srgb'],
});

const views = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

async function newPhone(context, label) {
  const page = await context.newPage();
  await page.setViewport(views);
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`[${label}] console: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`[${label}] pageerror: ${error.message}`));
  page.on('requestfailed', (request) => {
    const message = request.failure()?.errorText ?? '';
    if (!message.includes('ERR_ABORTED')) errors.push(`[${label}] requestfailed: ${request.url()} ${message}`);
  });
  return page;
}

async function clickText(page, selector, text) {
  const handles = await page.$$(selector);
  for (const handle of handles) {
    const match = await handle.evaluate(
      (element, wanted) => {
        if (element.disabled) return false;
        return (element.textContent ?? '').replace(/\s+/g, ' ').trim().includes(wanted);
      },
      text,
    );
    if (match) {
      await handle.click();
      return;
    }
  }
  throw new Error(`No enabled ${selector} containing "${text}"`);
}

async function shot(page, name, fullPage = false) {
  await new Promise((resolveDelay) => setTimeout(resolveDelay, 450));
  await page.screenshot({ path: resolve(SHOTS, `${name}.png`), fullPage });
  console.log(`  shot  ${name}.png`);
}

async function waitForInput(page) {
  await page.waitForSelector('.answer-form .answer-input', { timeout: 20000 });
}

function code(name) {
  return name
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 5)
    .padEnd(5, 'X');
}

try {
  /* ------------------------------ desktop home ----------------------------- */
  const desktopCtx = await browser.createBrowserContext();
  const desktop = await newPhone(desktopCtx, 'desktop');
  await desktop.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
  await desktop.goto(BASE, { waitUntil: 'networkidle0' });
  await desktop.waitForSelector('.hero-title');
  await shot(desktop, '00-landing-desktop', true);

  /* ------------------------------ host phone ------------------------------- */
  const hostCtx = await browser.createBrowserContext();
  const host = await newPhone(hostCtx, 'host');
  // Optional desktop pass: E2E_DESKTOP=1 captures the host's screens at 1280x900.
  if (process.env.E2E_DESKTOP === '1') {
    await host.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
  }
  await host.goto(BASE, { waitUntil: 'networkidle0' });
  await host.waitForSelector('.hero-title');
  await shot(host, '01-landing-mobile', true);

  await clickText(host, 'button', 'Start a room');
  await host.waitForSelector('#player-name');
  await host.type('#player-name', 'Sam');
  await shot(host, '01b-profile');
  await clickText(host, 'button', 'Create my room');
  await host.waitForSelector('.invite-ticket', { timeout: 20000 });
  const roomCode = await host.$$eval('.code-letter', (nodes) => nodes.map((n) => n.textContent).join(''));
  console.log(`  room  ${roomCode}`);

  /* ------------------------------ join phones ------------------------------ */
  const guests = [
    { name: 'Alex', avatarIndex: 2 },
    { name: 'Jo', avatarIndex: 4 },
    { name: 'Kai', avatarIndex: 7 },
  ];
  const phones = [host];
  for (const guest of guests) {
    const context = await browser.createBrowserContext();
    const page = await newPhone(context, guest.name.toLowerCase());
    await page.goto(`${BASE}#/room/${roomCode}`, { waitUntil: 'networkidle0' });
    await page.waitForSelector('#player-name');
    await page.type('#player-name', guest.name);
    await page.click(`.avatar-choice:nth-child(${guest.avatarIndex})`);
    await shot(page, `01c-join-${guest.name.toLowerCase()}`);
    await clickText(page, 'button', 'Join room');
    await page.waitForSelector('.invite-ticket', { timeout: 20000 });
    phones.push(page);
  }
  await new Promise((resolveDelay) => setTimeout(resolveDelay, 600));
  await shot(host, '02-lobby', true);

  /* -------------------------------- the game ------------------------------- */
  await host.click('.start-panel .btn--primary');

  for (let round = 0; round < 5; round += 1) {
    for (const phone of phones) await waitForInput(phone);
    if (round === 0) await shot(host, '03-writing-bluff');
    if (round === 1) await shot(host, '07-writing-wit');

    for (let i = 0; i < phones.length; i += 1) {
      const phone = phones[i];
      const answer =
        round % 2 === 0
          ? `a suspiciously confident fib ${i + 1} from round ${round + 1}`
          : `a tiny dinosaur with ${i + 1} opinions in round ${round + 1}`;
      await phone.click('.answer-input');
      await phone.type('.answer-input', answer);
      await phone.click('.answer-form button[type="submit"]');
    }

    for (const phone of phones) {
      await phone.waitForSelector('.vote-options .vote-option', { timeout: 20000 });
    }
    if (round === 0) await shot(host, '04-voting-bluff');
    if (round === 1) await shot(host, '08-voting-wit');

    // Round 2: the host refreshes during voting. They must come back as host with
    // the room intact; in static mode this exercises the localStorage checkpoint.
    if (round === 1) {
      await host.reload({ waitUntil: 'networkidle0' });
      await host.waitForSelector('.vote-options .vote-option', { timeout: 25000 });
      console.log('  host refresh mid-game resumed as host');
    }

    // Round 2: a guest refreshes their phone mid-vote and should land back in their seat.
    if (round === 1) {
      await phones[1].reload({ waitUntil: 'networkidle0' });
      await phones[1].waitForSelector('.vote-options .vote-option', { timeout: 20000 });
      console.log('  guest refresh mid-game resumed on the same seat');
    }

    for (const phone of phones) {
      const enabled = await phone.$$('.vote-option:not([disabled])');
      if (!enabled.length) throw new Error(`No enabled vote option on round ${round + 1}`);
      await enabled[0].click();
      await phone.waitForSelector('.vote-confirm:not([disabled])', { timeout: 4000 });
      await phone.click('.vote-confirm');
    }

    for (const phone of phones) {
      await phone.waitForSelector('.reveal-actions', { timeout: 20000 });
    }
    if (round === 0) await shot(host, '05-reveal-bluff', true);
    if (round === 1) await shot(host, '06-reveal-wit', true);

    await host.click('.reveal-actions .btn--primary');
    if (round < 4) {
      for (const phone of phones) await waitForInput(phone);
    } else {
      for (const phone of phones) await phone.waitForSelector('.podium-main', { timeout: 20000 });
    }
  }

  await new Promise((resolveDelay) => setTimeout(resolveDelay, 500));
  await shot(host, '09-podium', true);
  const podiumTitle = await host.$eval('.podium-title', (node) => node.textContent?.trim());
  console.log(`  podium "${podiumTitle}"`);
  const awards = await host.$$eval('.award-card h3', (nodes) => nodes.map((n) => n.textContent));
  console.log(`  awards ${awards.join(', ') || '(none)'}`);

  // Rematch should bring the same table back to the lobby.
  await host.click('.podium-actions .btn--primary');
  await host.waitForSelector('.invite-ticket', { timeout: 10000 });
  const lobbyNames = await host.$$eval('.roster-name', (nodes) => nodes.map((n) => n.textContent?.trim()));
  console.log(`  rematch lobby: ${lobbyNames.join(' | ')}`);

  for (const phone of phones) {
    const hasAnswerInput = await phone.$('.answer-form .answer-input');
    if (hasAnswerInput) throw new Error('A phone was still stuck in a round after rematch');
  }
} catch (error) {
  errors.push(`flow: ${error.message}`);
  console.error(error);
} finally {
  // Kill the whole Chrome process tree. browser.close() can hang on Windows CI.
  const pid = browser.process()?.pid;
  if (pid && process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    browser.process()?.kill('SIGKILL');
  }
}

if (errors.length) {
  console.error(`\n${errors.length} problem(s):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}
console.log('\nE2E flow passed.');
process.exit(0);
