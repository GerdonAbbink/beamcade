// Auto-refresh gating: reload on SW update only when not in a live match.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

function sliceFn(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = src.indexOf(endMarker, a + startMarker.length);
  if (a < 0 || b < 0) throw new Error('missing slice: ' + startMarker);
  return src.slice(a, b);
}

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function loadGate() {
  const ctx = {console};
  vm.createContext(ctx);
  vm.runInContext(sliceFn(html, 'function swBusy(', 'let swPending'), ctx);
  return ctx;
}

function testBusyStates() {
  const {swBusy} = loadGate();
  assert(swBusy('play', false), 'single-player play is busy');
  assert(swBusy('paused', false), 'paused match is busy');
  assert(swBusy('photo', false), 'photo mode during a match is busy');
  assert(swBusy('menu', true), 'live multiplayer flag is busy even on menu state');
  assert(swBusy('play', true), 'multiplayer play is busy');
  assert(!swBusy('menu', false), 'title/menu is idle');
  assert(!swBusy('over', false), 'post-match is idle');
  assert(!swBusy('menu', false), 'lobby/menu without mp flag is idle');
}

function testCanReload() {
  const {swCanReload, swReloadBlocked} = loadGate();
  const now = 1_000_000;
  assert(!swCanReload('menu', false, false, false, 0, now), 'no pending update must not reload');
  assert(!swCanReload('play', false, true, false, 0, now), 'pending update must not reload mid single-player match');
  assert(!swCanReload('paused', false, true, false, 0, now), 'pending update must not reload while paused in a match');
  assert(!swCanReload('photo', false, true, false, 0, now), 'pending update must not reload in photo mode');
  assert(!swCanReload('play', true, true, false, 0, now), 'pending update must not reload mid multiplayer match');
  assert(!swCanReload('menu', true, true, false, 0, now), 'pending update must not reload during a live mp session');
  assert(swCanReload('menu', false, true, false, 0, now), 'pending update reloads on the title/menu');
  assert(swCanReload('over', false, true, false, 0, now), 'pending update reloads on post-match');
  assert(!swCanReload('menu', false, true, true, 0, now), 'already reloading must not reload again');
  assert(swReloadBlocked(now - 1000, now), 'recent reload is blocked');
  assert(!swReloadBlocked(now - 20000, now), 'old reload stamp is not blocked');
  assert(!swCanReload('menu', false, true, false, now - 500, now), 'loop guard blocks a second reload');
  assert(swCanReload('menu', false, true, false, now - 20000, now), 'loop guard expires so a later update can reload');
}

function testLeaveMatchApplies() {
  const {swCanReload} = loadGate();
  const now = Date.now();
  assert(!swCanReload('play', false, true, false, 0, now), 'update stays pending during the match');
  assert(swCanReload('menu', false, true, false, 0, now), 'leaving to the menu applies the pending update');
}

function testHooksPresent() {
  assert(/function swBusy\(/.test(html), 'swBusy helper missing');
  assert(/function swCanReload\(/.test(html), 'swCanReload helper missing');
  assert(/updatefound/.test(html), 'must listen for updatefound');
  assert(/controllerchange/.test(html), 'must listen for controllerchange');
  assert(/swReg\.update\(/.test(html) || /\.update\(\)/.test(html), 'must call registration.update');
  assert(/visibilitychange/.test(html) && /swCheck/.test(html), 'must check for updates when visible');
  assert(/addEventListener\('focus'/.test(html), 'must check for updates on focus');
  assert(/setInterval\(\(\) => \{ if \(!document\.hidden\) swCheck\(\); \}, 60000\)/.test(html), 'must poll for SW updates while visible');
  assert(/SKIP_WAITING/.test(html), 'page must activate a waiting worker');
  assert(/beamcade-sw-reload/.test(html), 'reload loop guard key missing');
  assert(/location\.protocol === 'https:' && !framed/.test(html), 'SW stays off on http/dev and framed views');
  assert(/'serviceWorker' in navigator/.test(html), 'must no-op when SW is unsupported');
  assert(/modeName === 'menu' \|\| modeName === 'over'/.test(html) && /swCheck/.test(html), 'returning to menu/post-match must re-check updates');
  assert(/SKIP_WAITING/.test(sw), 'sw.js must honor SKIP_WAITING');
  assert(/skipWaiting\(\)/.test(sw), 'sw.js still skipWaiting on install so existing clients update');
  assert(/clients\.claim\(\)/.test(sw), 'sw.js still claims clients on activate');
  const chk = spawnSync(process.execPath, ['--check', path.join(root, 'sw.js')], {encoding: 'utf8'});
  assert(chk.status === 0, 'sw.js syntax: ' + chk.stderr);
}

const tests = [
  ['busy-states', testBusyStates],
  ['can-reload', testCanReload],
  ['leave-match-applies', testLeaveMatchApplies],
  ['hooks', testHooksPresent]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
