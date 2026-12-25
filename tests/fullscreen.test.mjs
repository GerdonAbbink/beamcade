// Mobile fullscreen: hide nav UI, show #bcFs on modern landscape phones, wire play gestures.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const device = fs.readFileSync(path.join(root, 'device.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

function sliceFn(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = src.indexOf(endMarker, a + startMarker.length);
  if (a < 0 || b < 0) throw new Error('missing slice: ' + startMarker);
  return src.slice(a, b);
}

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function mqMatch(q, env) {
  const parts = String(q).split(',').map(s => s.trim());
  return parts.some(part => {
    const bits = part.split(/\s+and\s+/);
    return bits.every(bit => {
      const m = bit.match(/^\(([^:]+):\s*([^)]+)\)$/);
      if (!m) return false;
      const key = m[1].trim(), val = m[2].trim();
      if (key === 'pointer') return env.pointer === val;
      if (key === 'max-height') return env.h <= parseInt(val, 10);
      if (key === 'min-width') return env.w >= parseInt(val, 10);
      if (key === 'display-mode') return env.displayMode === val;
      return false;
    });
  });
}

function loadFs(opt) {
  const calls = [];
  const listeners = {pointerdown: []};
  const btn = {
    hidden: true,
    classList: {avail: false, toggle(c, on) { if (c === 'avail') this.avail = !!on; }},
    setAttribute() {},
    addEventListener() {}
  };
  const touch = {
    addEventListener(type, fn) { (listeners[type] || (listeners[type] = [])).push(fn); }
  };
  const rootEl = {
    requestFullscreen(opts) {
      calls.push(opts === undefined ? {bare: true} : opts);
      if (opt.throwOnOpts && opts) throw new TypeError('legacy fullscreen');
      return Promise.resolve();
    }
  };
  const env = {
    w: opt.w, h: opt.h,
    pointer: opt.pointer || 'fine',
    displayMode: opt.displayMode || 'browser',
    ua: opt.ua || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    touches: opt.touches == null ? 0 : opt.touches,
    platform: opt.platform || 'Win32'
  };
  const document = {
    documentElement: rootEl,
    fullscreenElement: null,
    webkitFullscreenElement: null,
    getElementById(id) { return id === 'bcFs' ? btn : id === 'touch' ? touch : null; },
    addEventListener() {}
  };
  const navigator = {
    userAgent: env.ua,
    maxTouchPoints: env.touches,
    platform: env.platform,
    standalone: false,
    keyboard: null
  };
  const matchMedia = q => ({matches: mqMatch(q, env)});
  const window = {};
  const ctx = {
    console, document, navigator, matchMedia, window,
    addEventListener() {},
    state: opt.state || 'menu',
    bcWantAutoFs: null
  };
  vm.createContext(ctx);
  vm.runInContext(sliceFn(device, 'function deviceInfo(', 'root.deviceInfo'), ctx);
  vm.runInContext(sliceFn(html, 'function bcWantAutoFs(', 'function capturePlay('), ctx);
  vm.runInContext(sliceFn(html, '// fullscreen assist:', '</script>'), ctx);
  return {ctx, btn, calls, listeners, document, window};
}

function testNavHideAndFallback() {
  const modern = loadFs({w: 844, h: 390, pointer: 'coarse', ua: 'Mozilla/5.0 (Linux; Android 14; Pixel)', touches: 5, platform: 'Linux armv8l'});
  modern.window.bcEnterFs();
  assert(modern.calls.length === 1, 'phone requests fullscreen');
  assert(modern.calls[0] && modern.calls[0].navigationUI === 'hide', 'navigationUI hide');

  const legacy = loadFs({w: 844, h: 390, pointer: 'coarse', ua: 'Mozilla/5.0 (Linux; Android 14; Pixel)', touches: 5, platform: 'Linux armv8l', throwOnOpts: true});
  legacy.window.bcEnterFs();
  assert(legacy.calls.length === 2, 'legacy retries after options throw');
  assert(legacy.calls[0] && legacy.calls[0].navigationUI === 'hide', 'first try uses hide');
  assert(legacy.calls[1] && legacy.calls[1].bare, 'fallback calls without options');
  assert(/r\.catch/.test(html) || /\.catch\(\(\) => \{\}\)/.test(html) || /r\.catch\(\(\) => \{ fsPending = false; \}\)/.test(html), 'promise catch kept');
}

function testButtonVisibility() {
  for (const [w, h] of [[844, 390], [932, 430], [915, 412]]) {
    const phone = loadFs({w, h, pointer: 'coarse', ua: 'Mozilla/5.0 (Linux; Android 14; Pixel)', touches: 5, platform: 'Linux armv8l'});
    assert(!phone.btn.hidden && phone.btn.classList.avail, `#bcFs stays in DOM at ${w}x${h}`);
  }
  const desktop = loadFs({w: 1280, h: 800, pointer: 'fine'});
  assert(desktop.btn.hidden && !desktop.btn.classList.avail, '#bcFs hidden on desktop 1280x800');
  desktop.window.bcEnterFs();
  assert(desktop.calls.length === 0, 'desktop never auto-requests fullscreen');
  assert(/#menu > #bcChrome\{display:none\}/.test(html), 'phone landscape hides #bcChrome');
  assert(/id="setFsRow"/.test(html) && /id="setFs"/.test(html), 'settings fullscreen row exists');
  assert(/setRow\.hidden = !\(canFs && !standalone\(\) && landPhone\(\)\)/.test(html), 'settings FS shown when canFs && !standalone on phone');
  assert(/if \(setBtn\) setBtn\.addEventListener\('click'[^\n]*!== isFs\(\)\) toggleFs\(\)/.test(html), 'settings FS toggles fullscreen');
}

function testGestureWiring() {
  assert(/\$\('trainStart'\)\.addEventListener\('click'[\s\S]{0,180}window\.bcEnterFs\(\)/.test(html), 'trainStart enters fs');
  assert(/\$\('roundStart'\)\.addEventListener\('click'[\s\S]{0,220}window\.bcEnterFs\(\)/.test(html), 'roundStart enters fs');
  assert(/\$\('mpJoin'\)[\s\S]{0,160}window\.bcEnterFs\(\)/.test(html), 'mpJoin enters fs');
  assert(/data-joinlobby[\s\S]{0,220}window\.bcEnterFs\(\)/.test(html), 'lobby join enters fs');
  assert(/scoreRematch[\s\S]{0,260}window\.bcEnterFs\(\)/.test(html), 'scoreRematch enters fs');
  assert(/pauseResume[\s\S]{0,180}window\.bcEnterFs\(\)/.test(html), 'pauseResume enters fs');
  assert(/\$\('custPlay'\)\.addEventListener\('click'[\s\S]{0,120}window\.bcEnterFs\(\)/.test(html), 'host start enters fs');
  assert(/touchEl\.addEventListener\('pointerdown', recoverFs/.test(html), 'touch pointerdown recovers fs');
  assert(/t\.id === 'bPause'/.test(html) && /closest\('#bPause'\)/.test(html), 'bPause excluded from recover');
  assert(/state !== 'play'/.test(html), 'recover only during play');
}

function testTouchRecover() {
  const phone = loadFs({w: 844, h: 390, pointer: 'coarse', ua: 'Mozilla/5.0 (Linux; Android 14; Pixel)', touches: 5, platform: 'Linux armv8l', state: 'play'});
  const down = phone.listeners.pointerdown[0];
  assert(typeof down === 'function', 'recover hook bound');
  down({target: {id: 'bPause', closest: () => ({id: 'bPause'})}});
  assert(phone.calls.length === 0, 'pause tap does not enter fs');
  down({target: {id: '', closest: () => null}});
  assert(phone.calls.length === 1 && phone.calls[0].navigationUI === 'hide', 'play tap recovers fs');
}

function testDesktopGateAndCache() {
  const ctx = {console};
  vm.createContext(ctx);
  vm.runInContext(sliceFn(device, 'function deviceInfo(', 'root.deviceInfo'), ctx);
  vm.runInContext(sliceFn(html, 'function bcWantAutoFs(', 'function capturePlay('), ctx);
  const desktop = {nav: {userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 0, platform: 'Win32'}, matchMedia: q => q.indexOf('fine') >= 0};
  assert(ctx.bcWantAutoFs(desktop) === false, 'desktop no auto fs');
  assert(/fullscreenchange', resize\)/.test(html) && /webkitfullscreenchange', resize\)/.test(html), 'fullscreenchange still resizes');
  assert(/beamcade-v117/.test(sw), 'sw v117');
}

const tests = [
  ['nav-hide-fallback', testNavHideAndFallback],
  ['button-visibility', testButtonVisibility],
  ['gesture-wiring', testGestureWiring],
  ['touch-recover', testTouchRecover],
  ['desktop-cache', testDesktopGateAndCache]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
