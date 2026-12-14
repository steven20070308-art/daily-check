import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MockRepository } from '../src/data/mockRepository.js';
import { renderApp } from '../src/ui/view.js';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const baseData = new MockRepository({ getItem: () => null, setItem() {}, removeItem() {} }, () => new Date('2026-12-14T05:00:00.000Z')).load();
const analogies = Array.from({ length: 1000 }, (_, index) => ({ ...baseData.analogies[index % baseData.analogies.length], id: `perf-card-${index}`, concept: `Performance card ${index}`, summary: `Generated data row ${index}` }));
const activityLogs = Array.from({ length: 2000 }, (_, index) => ({ ...baseData.activityLogs[index % baseData.activityLogs.length], id: `perf-log-${index}`, createdAt: new Date(Date.UTC(2026, 11, 14, 5) - index * 60_000).toISOString(), localDate: '2026-12-14' }));
const quests = Array.from({ length: 100 }, (_, index) => ({ ...baseData.quests[index % baseData.quests.length], id: `perf-task-${index}`, title: `Performance task ${index}` }));
const data = { ...baseData, analogies, activityLogs, quests };
const routes = ['analogies', 'history', 'skills', 'achievements', 'bosses', 'tasks'];
const now = new Date('2026-12-14T05:00:00.000Z');

function summarize(name, values) {
  const sorted = [...values].sort((a, b) => a - b);
  return `${name}: first ${sorted[0].toFixed(1)} ms, median ${sorted[Math.floor(sorted.length / 2)].toFixed(1)} ms`;
}

async function runNodeMeasurements() {
  console.log('Playwright is not installed; these are Node render-string timings, not browser navigation timings.');
  for (const page of routes) {
    const uncapped=[];const first=[];const repeated=[];
    for(let sample=0;sample<5;sample+=1){
      let start=performance.now();
      renderApp({page,data,now,filters:{analogyLimit:5000,historyLimit:5000,taskLimit:5000}});
      uncapped.push(performance.now()-start);
      const options={page,data,now,revision:sample,cacheNamespace:`perf-${page}-${sample}`};
      start=performance.now();renderApp(options);first.push(performance.now()-start);
      start=performance.now();renderApp(options);repeated.push(performance.now()-start);
    }
    const median=(values)=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
    console.log(`${page}: uncapped median ${median(uncapped).toFixed(1)} ms; paged first median ${median(first).toFixed(1)} ms; repeated median ${median(repeated).toFixed(1)} ms`);
  }
  const slowest = new Map();
  for (const entry of performance.getEntriesByType('measure')) if (entry.name.startsWith('yujian:')) slowest.set(entry.name, Math.max(slowest.get(entry.name) || 0, entry.duration));
  console.log('Slowest measured render functions (maximum sample):');
  console.log([...slowest].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, ms]) => `${name}: ${ms.toFixed(1)} ms`).join('\n'));
}

async function runPlaywrightMeasurements(playwright) {
  const mime = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
  const server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      if (pathname === '/') { response.writeHead(200, { 'content-type': 'text/html' }); response.end('<!doctype html><meta charset="utf-8"><div id="app"></div>'); return; }
      const file = resolve(root, `.${pathname}`);
      if (file !== root && !file.startsWith(`${root}${sep}`)) { response.writeHead(403); response.end(); return; }
      response.writeHead(200, { 'content-type': mime[extname(file)] || 'application/octet-stream' }); response.end(await readFile(file));
    } catch { response.writeHead(404); response.end('Not found'); }
  });
  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const browser = await playwright.chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.evaluate(async () => { window.yujianView = await import('/src/ui/view.js'); });
    for (const route of routes) {
      const timings = [];
      const repeated=[];
      for (let iteration = 0; iteration < 5; iteration += 1) {
        timings.push(await page.evaluate(({ route, data, now, revision }) => {
          const start = performance.now();
          document.querySelector('#app').innerHTML = window.yujianView.renderApp({ page: route, data, now: new Date(now), revision, cacheNamespace: `perf-check-${route}-${revision}` });
          return performance.now() - start;
        }, { route, data, now: now.toISOString(), revision: iteration }));
        repeated.push(await page.evaluate(({route,data,now,revision})=>{
          const start=performance.now();
          document.querySelector('#app').innerHTML=window.yujianView.renderApp({page:route,data,now:new Date(now),revision,cacheNamespace:`perf-check-${route}-${revision}`});
          return performance.now()-start;
        },{route,data,now:now.toISOString(),revision:iteration}));
      }
      console.log(`${summarize(route,timings)}; ${summarize(`${route} repeated`,repeated)}`);
    }
    const top = await page.evaluate(() => performance.getEntriesByType('measure').filter((entry) => entry.name.startsWith('yujian:')).sort((a, b) => b.duration - a.duration).slice(0, 5).map(({ name, duration }) => `${name}: ${duration.toFixed(1)} ms`));
    console.log(`Slowest measured render functions (top 5):\n${top.join('\n')}`);
  } finally { await browser.close(); server.close(); }
}

try {
  const { chromium } = await import('playwright');
  await runPlaywrightMeasurements({ chromium });
} catch (error) {
  if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  await runNodeMeasurements();
}
