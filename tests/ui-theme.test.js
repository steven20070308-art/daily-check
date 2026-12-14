import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { DEFAULT_UI_PREFERENCES, normalizeUiPreferences, resolveUiTheme } from '../src/domain/uiPreferences.js';
import { MockRepository } from '../src/data/mockRepository.js';
import { renderApp } from '../src/ui/view.js';
import { LANGUAGE_OPTIONS, translateText } from '../src/domain/localization.js';

function luminance(hex) {
  const value = hex.replace('#', '');
  const channels = value.length === 3
    ? [...value].map((part) => Number.parseInt(part + part, 16) / 255)
    : value.match(/.{2}/g).map((part) => Number.parseInt(part, 16) / 255);
  const linear = channels.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}

function contrast(foreground, background) {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

test('theme preferences default to system, preserve legacy light/dark, and resolve system changes', () => {
  assert.equal(DEFAULT_UI_PREFERENCES.theme, 'system');
  assert.equal(normalizeUiPreferences({ theme: 'dark' }).theme, 'dark');
  assert.equal(normalizeUiPreferences({ theme: 'light' }).theme, 'light');
  assert.equal(normalizeUiPreferences({ theme: 'invalid' }).theme, 'system');
  assert.equal(resolveUiTheme('system', true), 'dark');
  assert.equal(resolveUiTheme('system', false), 'light');
  assert.equal(resolveUiTheme('light', true), 'light');
  assert.equal(resolveUiTheme('dark', false), 'dark');
});

test('light and dark muted colors meet WCAG AA on the requested theme surfaces', async () => {
  const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
  const light = css.match(/:root\s*\{[^}]*--muted:\s*(#[\da-f]{6})/i)?.[1];
  const lightSecondary = css.match(/:root\s*\{[^}]*--muted-2:\s*(#[\da-f]{6})/i)?.[1];
  const dark = css.match(/html\[data-theme="dark"\]\s*\{[^}]*--muted:\s*(#[\da-f]{6})/i)?.[1];
  const darkSecondary = css.match(/html\[data-theme="dark"\]\s*\{[^}]*--muted-2:\s*(#[\da-f]{6})/i)?.[1];
  assert.ok(light && lightSecondary && dark && darkSecondary, 'both muted tokens should exist in both themes');
  for (const color of [light, lightSecondary]) for (const surface of ['#ffffff', '#f4f6f4', '#f7f9f7']) assert.ok(contrast(color, surface) >= 4.5, `${color} on ${surface}`);
  for (const color of [dark, darkSecondary]) for (const surface of ['#202d2d', '#263535']) assert.ok(contrast(color, surface) >= 4.5, `${color} on ${surface}`);
});

test('specified action and XP text colors stay readable in both theme palettes', async () => {
  const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
  const shieldLight = css.match(/--shield-button-ink:\s*(#[\da-f]{6})/i)?.[1];
  const shieldLightBg = css.match(/--shield-button-bg:\s*(#[\da-f]{6})/i)?.[1];
  const shieldDark = css.match(/html\[data-theme="dark"\]\s*\{[^}]*--shield-button-ink:\s*(#[\da-f]{6})/i)?.[1];
  const shieldDarkBg = css.match(/html\[data-theme="dark"\]\s*\{[^}]*--shield-button-bg:\s*(#[\da-f]{6})/i)?.[1];
  assert.ok(contrast(shieldLight, shieldLightBg) >= 4.5);
  assert.ok(contrast(shieldDark, shieldDarkBg) >= 4.5);
  assert.ok(contrast('#a7dfbd', '#202d2d') >= 4.5, 'dark weekly XP text');
  assert.ok(contrast('#c0cecc', '#202d2d') >= 4.5, 'dark edit action text');
  assert.ok(contrast('#ffffff', '#873b34') >= 4.5, 'dark destructive action');
  assert.match(css, /\.eyebrow\s*\{[^}]*color:\s*var\(--muted\)[^}]*font-size:\s*11px/);
  assert.match(css, /\.sidebar-version\s*\{[^}]*color:\s*var\(--muted\)/);
  assert.ok(contrast('#7f581c', '#fbf1df') >= 4.5, 'caution text');
  assert.ok(contrast('#765c25', '#fff8df') >= 4.5, 'account rank text');
  assert.ok(contrast('#5f6f76', '#eff3f1') >= 4.5, 'neutral card labels');
  assert.match(css, /html:not\(\[data-theme=\"dark\"\]\) \.date-chip/);
  assert.match(css, /html:not\(\[data-theme=\"dark\"\]\) \.badge-neutral/);
});

test('accent and status text meet contrast on their tinted surfaces', async () => {
  const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
  const lightTeal = css.match(/--teal-text:\s*(#[\da-f]{6})/i)?.[1];
  const darkTeal = css.match(/html\[data-theme="dark"\]\s*\{[^}]*--teal-text:\s*(#[\da-f]{6})/i)?.[1];
  const lightBlue = css.match(/--blue-text:\s*(#[\da-f]{6})/i)?.[1];
  const darkBlue = css.match(/html\[data-theme="dark"\]\s*\{[^}]*--blue-text:\s*(#[\da-f]{6})/i)?.[1];
  assert.ok(contrast(lightTeal, '#e7f3ee') >= 4.5);
  assert.ok(contrast(darkTeal, '#233c38') >= 4.5);
  assert.ok(contrast(lightBlue, '#eaf1f7') >= 4.5);
  assert.ok(contrast(darkBlue, '#263a49') >= 4.5);
  assert.ok(contrast('#246657', '#e8f4ee') >= 4.5, 'success status text');
  assert.ok(contrast('#963b33', '#f4f6f4') >= 4.5, 'required field marker');
});

test('settings render the translated three-choice theme selector', () => {
  const data = new MockRepository({ getItem: () => null, setItem() {} }, () => new Date('2026-12-14T05:00:00.000Z')).load();
  const html = renderApp({ page: 'settings', data, uiPreferences: { theme: 'system', language: 'en' } });
  assert.match(html, /<select data-ui-theme>/);
  assert.match(html, /<option value="system" selected>Follow system<\/option>/);
  assert.match(html, /<option value="light"[^>]*>Light<\/option>/);
  assert.match(html, /<option value="dark"[^>]*>Dark<\/option>/);
  assert.doesNotMatch(html, /type="checkbox" data-ui-theme/);
});

test('color-theme choices are translated for every supported language', () => {
  for (const [language] of LANGUAGE_OPTIONS.slice(1)) {
    for (const phrase of ['色彩主題', '跟隨系統', '淺色', '深色']) {
      assert.notEqual(translateText(phrase, language), phrase, `${phrase} should be translated into ${language}`);
    }
  }
});

test('theme bootstrap runs before styles and honors first-visit system color scheme', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const bootstrapAt = html.indexOf("localStorage.getItem('analogy-rpg-ui-preferences-v1')");
  const stylesheetAt = html.indexOf('rel="stylesheet"');
  assert.ok(bootstrapAt >= 0 && stylesheetAt > bootstrapAt);
  assert.match(html, /name="color-scheme" content="light dark"/);
  assert.match(html, /matchMedia\('\(prefers-color-scheme: dark\)'\)/);
  assert.match(html, /meta\[name="theme-color"\]/);
  assert.match(html, /name="theme-color" content="#f4f6f4" media="\(prefers-color-scheme: light\)"/);
  assert.match(html, /name="theme-color" content="#172121" media="\(prefers-color-scheme: dark\)"/);
});

test('manifest uses the light theme surface and bootstrap honors a manual light choice on dark system',async()=>{
  const manifest=JSON.parse(await readFile(new URL('../manifest.webmanifest',import.meta.url),'utf8'));
  assert.equal(manifest.theme_color,'#f4f6f4');
  assert.equal(manifest.background_color,'#f4f6f4');
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script,'early theme bootstrap script should exist');
  const themeTags=[{content:'#f4f6f4'},{content:'#f4f6f4'},{content:'#172121'}];
  const document={documentElement:{dataset:{}},querySelectorAll:()=>themeTags};
  const localStorage={getItem:()=>JSON.stringify({theme:'light'})};
  vm.runInNewContext(script,{document,localStorage,matchMedia:()=>({matches:true})});
  assert.equal(document.documentElement.dataset.theme,'light');
  assert.deepEqual(themeTags.map((tag)=>tag.content),['#f4f6f4','#f4f6f4','#f4f6f4']);
});
