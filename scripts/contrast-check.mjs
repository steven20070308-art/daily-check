import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEMO_SESSION_KEY } from '../src/data/mockRepository.js';
import { UI_PREFERENCES_KEY } from '../src/domain/uiPreferences.js';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const routes = ['today', 'analogies', 'bosses', 'history', 'settings'];
const screenshots = resolve(root, 'artifacts', 'contrast-check');
const mimeTypes = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

function ratio(foreground, background) {
  const luminance = (color) => {
    const channels = color.match(/[\d.]+/g).slice(0, 3).map(Number).map((channel) => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const [high, low] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}

async function startServer() {
  const server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      const file = resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
      if (file !== root && !file.startsWith(`${root}${sep}`)) { response.writeHead(403); response.end(); return; }
      const contents = await readFile(file);
      response.writeHead(200, { 'content-type': mimeTypes[extname(file)] || 'application/octet-stream' });
      response.end(contents);
    } catch (error) {
      if (!response.headersSent) { response.writeHead(404); response.end('Not found'); }
      else response.destroy(error);
    }
  });
  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  return server;
}

async function scanPage(page, route, theme) {
  await page.goto(`${page.url().split('#')[0]}#/${route}`);
  await page.waitForSelector('.app-shell', { timeout: 20000 });
  const violations = await page.evaluate(() => {
    const parseColor = (value) => {
      const numbers = value.match(/[\d.]+/g);
      return numbers?.length >= 3 ? `rgb(${numbers.slice(0, 3).map((number) => Math.round(Number(number))).join(', ')})` : null;
    };
    const opaqueBackground = (element) => {
      for (let current = element; current; current = current.parentElement) {
        const color = getComputedStyle(current).backgroundColor;
        const channels = color.match(/[\d.]+/g) || [];
        const alpha = color.startsWith('rgba') || color.includes('/') ? Number(channels[3] ?? 1) : 1;
        if (channels.length >= 3 && alpha >= 0.999) return parseColor(color);
      }
      return parseColor(getComputedStyle(document.body).backgroundColor) || 'rgb(255, 255, 255)';
    };
    const scopes = [...document.querySelectorAll('main, [role="dialog"]')];
    const items = [];
    for (const scope of scopes) {
      for (const element of [scope, ...scope.querySelectorAll('*')]) {
        if (!element.getClientRects().length) continue;
        const text = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent.trim()).filter(Boolean).join(' ');
        if (!text) continue;
        if (text === '·') continue; // Decorative separators are not readable text.
        const style = getComputedStyle(element);
        const foreground = parseColor(style.color);
        const background = opaqueBackground(element);
        if (!foreground || !background) continue;
        items.push({ text: text.slice(0, 80), foreground, background, fontSize: parseFloat(style.fontSize), fontWeight: Number.parseInt(style.fontWeight, 10) || 400 });
      }
    }
    const luminance = (color) => {
      const channels = color.match(/[\d.]+/g).slice(0, 3).map(Number).map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    };
    return items.map((item) => {
      const [high, low] = [luminance(item.foreground), luminance(item.background)].sort((a, b) => b - a);
      const contrast = (high + 0.05) / (low + 0.05);
      const large = item.fontSize >= 24 || (item.fontSize >= 18.66 && item.fontWeight >= 700);
      return { ...item, contrast: Number(contrast.toFixed(2)), minimum: large ? 3 : 4.5 };
    }).filter((item) => item.contrast < item.minimum);
  });
  if (route === 'today' || route === 'bosses') {
    await mkdir(screenshots, { recursive: true });
    await page.screenshot({ path: resolve(screenshots, `${route}-${theme}.png`), fullPage: true });
  }
  return violations;
}

let playwright;
try { ({ chromium: playwright } = await import('playwright')); }
catch (error) {
  if (error?.code === 'ERR_MODULE_NOT_FOUND') {
    console.error('Playwright is not installed. Install Playwright and its Chromium browser, then rerun this script.');
    process.exitCode = 1;
  } else throw error;
}

if (playwright) {
  const server = await startServer();
  const origin = `http://127.0.0.1:${server.address().port}/`;
  const browser = await playwright.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}) });
  try {
    const failures = [];
    for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: theme });
      await context.addInitScript(({ sessionKey, preferencesKey, theme }) => {
        localStorage.setItem(sessionKey, 'true');
        localStorage.setItem(preferencesKey, JSON.stringify({ theme, language: 'zh-TW' }));
      }, { sessionKey: DEMO_SESSION_KEY, preferencesKey: UI_PREFERENCES_KEY, theme });
      const page = await context.newPage();
      await page.goto(origin);
      await page.waitForSelector('.app-shell', { timeout: 20000 });
      for (const route of routes) {
        const violations = await scanPage(page, route, theme);
        console.log(`${theme} / ${route}: ${violations.length} contrast issue(s)`);
        for (const violation of violations) {
          const message = `${theme} / ${route}: ${JSON.stringify(violation)}`;
          failures.push(message);
          console.log(`  ${message}`);
        }
      }
      await context.close();
    }

    // Confirm first visit follows the system and an explicit preference overrides it.
    for (const colorScheme of ['dark', 'light']) {
      const context = await browser.newContext({ colorScheme });
      const page = await context.newPage();
      await page.goto(origin);
      const observed = await page.locator('html').getAttribute('data-theme');
      if (observed !== colorScheme) failures.push(`first visit with ${colorScheme} system scheme resolved to ${observed}`);
      const changedScheme = colorScheme === 'dark' ? 'light' : 'dark';
      await page.emulateMedia({ colorScheme: changedScheme });
      const changedTheme = await page.locator('html').getAttribute('data-theme');
      if (changedTheme !== changedScheme) failures.push(`system theme change to ${changedScheme} resolved to ${changedTheme}`);
      await context.addInitScript(({ key }) => localStorage.setItem(key, JSON.stringify({ theme: 'light', language: 'zh-TW' })), { key: UI_PREFERENCES_KEY });
      await page.reload();
      if (await page.locator('html').getAttribute('data-theme') !== 'light') failures.push(`explicit light preference did not override ${colorScheme} system scheme`);
      await context.close();
    }
    console.log(`Screenshots: ${screenshots}`);
    if (failures.length) process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
}
