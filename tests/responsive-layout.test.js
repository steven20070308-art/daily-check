import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { renderApp, renderModal } from '../src/ui/view.js';
import { MockRepository } from '../src/data/mockRepository.js';

const cssPromise=readFile(new URL('../styles.css',import.meta.url),'utf8');
const data=new MockRepository({getItem:()=>null,setItem:()=>{},removeItem:()=>{}},()=>new Date('2026-12-04T05:00:00.000Z')).load();

test('small-screen buttons have 44px touch targets and shield actions stay on one line',async()=>{
  const css=await cssPromise;
  assert.match(css,/@media\s*\(max-width:\s*640px\)[\s\S]*?\.button\s*\{[^}]*min-height:\s*44px/);
  assert.match(css,/\.icon-button\s*\{[^}]*width:\s*44px;\s*height:\s*44px;\s*min-width:\s*44px;\s*min-height:\s*44px/);
  assert.match(css,/\.boss-card-row>\.button\s*\{[^}]*grid-column:\s*2\s*\/\s*-1;[^}]*justify-self:\s*start;[^}]*white-space:\s*nowrap;[^}]*min-width:\s*max-content/);
  assert.match(css,/@media\s*\(max-width:\s*640px\)[\s\S]*?\.boss-card-row\.is-shield>\.button\s*\{[^}]*grid-column:\s*2;[^}]*min-height:\s*44px/);
  assert.match(css,/html\[data-theme="dark"\] \.boss-card-row\.is-shield\{[^}]*color:/);
  const bosses=renderApp({page:'bosses',data,now:new Date('2026-12-04T05:00:00.000Z')});
  assert.match(bosses,/class="boss-card-row [^"]*is-shield/);
  assert.match(bosses,/data-action="edit-analogy"[^>]*>檢查草稿/);
  assert.match(css,/\.attribute-actions \.icon-button,\.skill-card-menu \.icon-button\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px/);
  assert.match(css,/\.analogy-title-button\s*\{[^}]*min-height:\s*44px/);
  assert.match(css,/\.boss-shield-count\s*\{[^}]*min-height:\s*44px/);
});

test('review comparison panel uses consistent desktop and mobile padding',async()=>{
  const css=await cssPromise;
  assert.match(css,/\.review-comparison\s*\{[^}]*padding:\s*18px/);
  assert.match(css,/@media\s*\(max-width:\s*640px\)[\s\S]*?\.review-comparison\s*\{\s*padding:\s*13px/);
  const history=renderApp({page:'history',data,now:new Date('2026-12-04T05:00:00.000Z')});
  assert.match(history,/<section class="panel review-comparison">/);
});

test('skill icon controls retain accessible labels',()=>{
  const html=renderApp({page:'skills',data,now:new Date('2026-12-04T05:00:00.000Z')});
  for(const action of ['move-attribute','edit-attribute','toggle-attribute','edit-skill','toggle-skill']) {
    const element=html.match(new RegExp(`<button[^>]*data-action="${action}"[^>]*>`));
    assert.ok(element,`${action} is rendered`);
    assert.match(element[0],/aria-label="[^"]+"/);
  }
});

test('direction finder questionnaire and result use scrollable mobile layouts and 44px controls',async()=>{
  const css=await cssPromise;
  assert.match(css,/@media\(max-width:640px\)[\s\S]*?\.modal-card:has\(\.direction-form\)[\s\S]*?max-height:calc\(100dvh - 20px\)/);
  assert.match(css,/\.direction-form-scroll,\.direction-tree-scroll\s*\{[^}]*overflow:auto/);
  assert.match(css,/@media\(max-width:640px\)[\s\S]*?\.direction-result \.modal-actions \.button,\.direction-form \.modal-actions \.button \{ min-height:44px;/);
  assert.match(css,/@media\(max-width:640px\)[\s\S]*?\.direction-personal-info \.modal-actions \.button \{ min-height:44px;/);
  assert.match(css,/@media\(max-width:640px\)[\s\S]*?\.direction-answer-field \.check-field,\.direction-routine \.check-field \{ min-height:44px;/);
  const questionnaire=renderModal({type:'direction-finder',learnerProfile:null,aiAvailable:true,aiDailyLimit:15,aiUsageCount:0},data);
  assert.match(questionnaire,/class="direction-form-scroll"/);
  assert.match(questionnaire,/class="direction-answer-field"/);
  const result=renderModal({type:'direction-result',suggestion:{content:{summary:'Start small.',areas:[{name:'Math',reason:'Interest fit.',skills:[{name:'Algebra',description:'Practice.',reason:'Build basics.',tasks:[{title:'Solve five problems',description:'Start simply.',estimatedDurationMin:15,difficulty:'easy',cadence:'weekly'}]}]}],routineTips:['Review before bed.']},usedFields:[]}},data);
  assert.match(result,/class="direction-tree-scroll"/);
  assert.match(result,/data-direction-create-submit/);
});

test('Playwright measures all rendered form controls at iPhone and desktop text sizes',async(t)=>{
  const css=await cssPromise;
  const surfaces=['analogies','history','tasks','skills','bosses','settings','lectures'].map((page)=>renderApp({page,data,now:new Date('2026-12-04T05:00:00.000Z')}));
  const modalTypes=['quest','analogy','skill','attribute','boss-create','direction-finder','lecture-concepts','quiz-settings','activity'];
  const modals=modalTypes.map((type)=>renderModal({type,aiAvailable:true,aiDailyLimit:15,aiUsageCount:0,concepts:[],questions:[],lectureGroups:[]},data));
  const content=`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"/><style>${css}</style></head><body>${[...surfaces,...modals].map((html)=>`<section>${html}</section>`).join('')}<div contenteditable="true">Editable text</div></body></html>`;
  const configuredPath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const systemChrome=process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined;
  const executablePath=configuredPath||(systemChrome&&existsSync(systemChrome)?systemChrome:undefined);
  let browser;
  try { browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})}); }
  catch(error) { t.skip(`No Playwright Chromium executable is installed: ${error.message.split('\n')[0]}`); return; }
  try {
    const page=await browser.newPage({viewport:{width:375,height:664},isMobile:true,deviceScaleFactor:3,hasTouch:true});
    await page.setContent(content);
    const controls=await page.locator('input,select,textarea,[contenteditable]:not([contenteditable="false"])').evaluateAll((elements)=>elements.filter((element)=>{
      const type=(element.getAttribute('type')||'').toLowerCase();
      return !['checkbox','radio','range','file','color','hidden'].includes(type)&&element.getClientRects().length>0;
    }).map((element)=>({tag:element.tagName,type:element.getAttribute('type')||'',fontSize:Number.parseFloat(getComputedStyle(element).fontSize)})));
    assert.ok(controls.length>=100,`expected broad coverage across rendered forms, saw ${controls.length} controls`);
    assert.ok(controls.every((control)=>control.fontSize>=16),JSON.stringify(controls.filter((control)=>control.fontSize<16)));
    const labels=await page.locator('.field').evaluateAll((elements)=>elements.filter((element)=>element.getClientRects().length>0).map((element)=>Number.parseFloat(getComputedStyle(element).fontSize)));
    assert.ok(labels.every((size)=>size>=12),`field label sizes: ${labels.filter((size)=>size<12)}`);

    await page.setViewportSize({width:1280,height:800});
    const desktopControls=await page.locator('input,select,textarea,[contenteditable]:not([contenteditable="false"])').evaluateAll((elements)=>elements.filter((element)=>{
      const type=(element.getAttribute('type')||'').toLowerCase();
      return !['checkbox','radio','range','file','color','hidden'].includes(type)&&element.getClientRects().length>0;
    }).map((element)=>Number.parseFloat(getComputedStyle(element).fontSize)));
    assert.ok(desktopControls.every((size)=>size>=13),`desktop input sizes: ${desktopControls.filter((size)=>size<13)}`);
  } finally { await browser.close(); }
});

test('short desktop and mobile navigation sidebars can scroll to sign out',async(t)=>{
  const css=await cssPromise;
  const html=renderApp({page:'today',data,now:new Date('2026-12-04T05:00:00.000Z'),mobileNavOpen:true});
  const configuredPath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const systemChrome=process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined;
  const executablePath=configuredPath||(systemChrome&&existsSync(systemChrome)?systemChrome:undefined);
  let browser;
  try { browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})}); }
  catch(error) { t.skip(`No Playwright Chromium executable is installed: ${error.message.split('\n')[0]}`); return; }
  try {
    const page=await browser.newPage({viewport:{width:1280,height:600}});
    await page.setContent(`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"/><style>${css}</style></head><body>${html}<script>document.querySelector('.sidebar-logout')?.addEventListener('click',()=>document.body.dataset.logoutClicked='yes')</script></body></html>`);
    const sidebar=page.locator('.sidebar');
    const initial=await sidebar.evaluate((element)=>({height:element.clientHeight,scrollHeight:element.scrollHeight}));
    assert.ok(initial.scrollHeight>initial.height,`sidebar should overflow at 600px: ${JSON.stringify(initial)}`);
    await sidebar.evaluate((element)=>{element.scrollTop=element.scrollHeight;});
    const logout=page.locator('.sidebar-logout');
    const bounds=await logout.boundingBox();
    assert.ok(bounds&&bounds.y>=0&&bounds.y+bounds.height<=600,`logout target outside viewport: ${JSON.stringify(bounds)}`);
    await logout.click();
    assert.equal(await page.locator('body').getAttribute('data-logout-clicked'),'yes');

    await page.setViewportSize({width:375,height:600});
    const mobileSidebar=page.locator('.sidebar');
    await mobileSidebar.evaluate((element)=>{element.scrollTop=element.scrollHeight;});
    const mobileBounds=await page.locator('.sidebar-logout').boundingBox();
    assert.ok(mobileBounds&&mobileBounds.y>=0&&mobileBounds.y+mobileBounds.height<=600,`mobile drawer logout target outside viewport: ${JSON.stringify(mobileBounds)}`);
  } finally { await browser.close(); }
});
