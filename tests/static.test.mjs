import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../app.css', import.meta.url), 'utf8');
const serviceWorker = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const manifest = JSON.parse(readFileSync(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));

test('every inline application script parses', () => {
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length >= 2);
  scripts.forEach((match, index) => assert.doesNotThrow(
    () => new vm.Script(match[1], { filename: `inline-${index + 1}.js` })
  ));
});

test('global function declarations are unique', () => {
  const names = [...html.matchAll(/^\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm)].map(match => match[1]);
  const duplicates = [...new Set(names.filter((name, index) => names.indexOf(name) !== index))];
  assert.deepEqual(duplicates, []);
});

test('one Spotify SDK loader owns the script', () => {
  const sdkSources = html.match(/https:\/\/sdk\.scdn\.co\/spotify-player\.js/g) || [];
  assert.equal(sdkSources.length, 1, 'only the connected-session loader can request the SDK');
  assert.doesNotMatch(html, /<script[^>]*src="https:\/\/sdk\.scdn\.co/);
  assert.equal((html.match(/script\.id='cleanplay-spotify-sdk'/g) || []).length, 1);
  assert.doesNotMatch(html, /querySelector\(['"]script\[data-cleanplay-sdk\]/);
});

test('polling cannot issue synthetic queue advancement', () => {
  assert.doesNotMatch(html, /forceNextIfStuck|auto_next|auto_play|auto_queue/);
});

test('no album or artist artwork can render', () => {
  assert.doesNotMatch(html, /<img\b/i);
  assert.doesNotMatch(html, /\bartwork\s*:/i);
  assert.doesNotMatch(html, /\.images\b/);
});

test('PWA remains standalone and the service worker ignores Spotify traffic', () => {
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.ok(manifest.icons.some(icon => icon.sizes === '180x180'));
  assert.ok(manifest.icons.some(icon => icon.sizes === '512x512'));
  assert.match(serviceWorker, /url\.origin !== self\.location\.origin/);
  assert.doesNotMatch(serviceWorker, /skipWaiting\(\).*install/s);
});

test('PWA guidance is opt-in under Settings, never an automatic player banner', () => {
  assert.doesNotMatch(html, /ios-guidance|showSafariHelp|A better home-screen shortcut/);
  assert.doesNotMatch(css, /\.ios-guidance/);
  const settingsHelp = html.match(/<details\b[^>]*\bid="safari-help"[^>]*>/);
  assert.ok(settingsHelp, 'optional help remains available');
  assert.doesNotMatch(settingsHelp[0], /\sopen(?:\s|=|>)/, 'help is collapsed by default');
});

test('release version agrees between diagnostics, About, and package metadata', () => {
  const metadata = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.ok(html.includes(`const APP_VERSION = '${metadata.version}';`));
  assert.ok(html.includes(`CleanPlay - v${metadata.version} - no album art`));
});

test('the document owns page scrolling without a body scroll-chain trap', () => {
  assert.match(css, /html\{overflow-x:hidden;overflow-y:auto;overscroll-behavior-y:none;/);
  for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (rule[1].split(',').some(selector => selector.trim() === 'body')) {
      assert.doesNotMatch(rule[2], /(?:overflow|overscroll-behavior)(?:-[xy])?\s*:/);
    }
  }
  assert.match(css, /\.ctrl,\.tab,\.device-bar button,\.detail-back,\.up-next-link\{touch-action:manipulation\}/);
  assert.match(css, /env\(safe-area-inset-bottom,0px\)/);
  assert.doesNotMatch(html, /addEventListener\(['"](?:wheel|mousewheel|touchmove)['"]/);
});

test('redesign assets are included in the offline shell', () => {
  const metadata = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  for (const asset of ['app.css?v=' + metadata.version, 'likes.js?v=' + metadata.version, 'visuals.js?v=' + metadata.version, 'library-backup.js', 'fonts/manrope-latin.woff2']) {
    assert.ok(html.includes('./' + asset));
    assert.ok(serviceWorker.includes("new URL('" + asset + "', SCOPE_URL)"));
  }
});

test('player uses local type, the theme and unique HTML controls', () => {
  const shell = html.split('<script')[0];
  const ids = Array.from(shell.matchAll(/\bid="([^"]+)"/g), m => m[1]);
  assert.ok(ids.includes('search-input') && ids.includes('np-track'));
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(html.includes(`<meta name="theme-color" content="${manifest.theme_color}">`));
  assert.ok(css.includes('--bg:' + manifest.background_color));
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.doesNotMatch(css, /@import|url\(["']?https?:/);
  assert.ok(css.includes('./fonts/manrope-latin.woff2'));
  assert.equal(readFileSync(new URL('../fonts/manrope-latin.woff2', import.meta.url)).toString('ascii', 0, 4), 'wOF2');
});

test('there is no web player, outbound Spotify link or external browser shortcut in CleanPlay', () => {
  assert.doesNotMatch(html, /https?:\/\/open\.spotify\.com|firefox:|[?]web\b|showOnWeb|web-hub|web-open|data-view="web"|external-only|web-row-link|window\.open\s*\(/i);
  assert.doesNotMatch(html, /<a\b[^>]*href\s*=\s*["'][^"']*spotify/i);
  assert.match(html, /<button class="tab" data-view="spotify"[^>]*\)">/);
  assert.match(html, /<section [^>]*id="view-spotify"[^>]*>(?:(?!<\/section>)[\s\S])*id="library-list"/);
});

test('visuals are available both before sign-in and on Listen, without audio, account or network access', () => {
  assert.equal((html.match(/class="visuals-open"/g)||[]).length,2);
  assert.match(html, /<dialog id="visuals-dialog"/);
  for(const scene of ['aurora','orbit','pulse'])assert.match(html,new RegExp('data-scene="'+scene+'"'));
  const code=readFileSync(new URL('../visuals.js',import.meta.url),'utf8');
  assert.doesNotThrow(()=>new vm.Script(code));
  assert.doesNotMatch(code,/\b(?:state|Spotify|fetch|AudioContext|Audio|MediaRecorder|XMLHttpRequest|getUserMedia|MediaStream|api|togglePlay|nextTrack|currentTrack|localProgress|accessToken|postMessage)\b/);
  assert.match(code,/prefers-reduced-motion/);
  assert.match(code,/visibilitychange/);
});
