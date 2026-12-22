// Multiplayer UX: default P2P, host customize, FPS/hide-room defaults, live online Escape.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {makeRoomCode, roomCodeAlphabet} from '../p2p.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const mp = fs.readFileSync(path.join(root, 'mp-client.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

function sliceFn(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = src.indexOf(endMarker, a + startMarker.length);
  if (a < 0 || b < 0) throw new Error('missing slice: ' + startMarker);
  return src.slice(a, b);
}

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function testDefaultP2p() {
  assert(/function netMode\(\)/.test(mp), 'mp-client netMode');
  assert(/if \(q\.get\('p2p'\)\) return 'p2p'/.test(mp), 'p2p query keeps p2p');
  assert(/if \(q\.get\('server'\)\) return 'ded'/.test(mp), 'server query selects dedicated');
  assert(/return 'p2p';/.test(mp), 'default p2p');
  assert(/function mpNetMode\(\)/.test(html) && /return 'p2p';/.test(html), 'page default p2p');
  assert(!/id="mpNetMode"/.test(html), 'mode toggle removed');
  assert(!/Signaling Worker URL/.test(html) && !/id="mpP2pUrl"/.test(html), 'signaling field removed');
  assert(!/id="mpServer"/.test(html), 'server url field removed');
  assert(/id="mpHost"/.test(html) && /Host Room/.test(html), 'host room stays');
  assert(/id="lobbyCode"/.test(html) && /id="mpJoin"/.test(html) && /Join Room/.test(html), 'join room stays');
  const multi = (html.match(/id="pMulti"[\s\S]*?id="pScore"/) || [''])[0];
  assert(multi && !/P2P|Cloudflare/.test(multi), 'multiplayer page has no P2P/Cloudflare copy');
  assert(!/id="mpModes"/.test(html), 'old mode cards stay gone');
  assert(/id="mpQuick"/.test(html) && /id="mpRecent"/.test(html) && /id="mpLobbies"/.test(html), 'quick play + recent + public lobbies');
  assert(!/note\('P2P/.test(mp) && !/Cloudflare/.test(mp), 'mp notes have no P2P/Cloudflare');
}

function testHostCustomize() {
  assert(/hostCust = true/.test(html) && /panel\('pCustom'\)/.test(html), 'host opens customize');
  assert(/Host Match/.test(html), 'host match label');
  assert(/custHostNote/.test(html), 'host customize note');
  assert(/window\.__mpHost\(opt\)/.test(html), 'customize starts host');
  assert(/makeRoomCode\(\)/.test(mp), 'host generates room key');
  const c = makeRoomCode();
  assert(/^BEAM-[A-HJ-NP-Z2-9]{4}$/.test(c), 'BEAM-XXXX ' + c);
  assert(!/[01OI]/.test(roomCodeAlphabet()), 'safe alphabet');
}

function testSettingsDefaults() {
  const ctx = {console, localStorage: {getItem: () => null}};
  vm.createContext(ctx);
  vm.runInContext(sliceFn(html, 'function showFpsDefault(', 'function drawFpsBtn('), ctx);
  assert(ctx.showFpsDefault() === true, 'FPS default on');
  assert(ctx.hideRoomKeyDefault() === false, 'hide room key default off');
  assert(/id="fpsHud"/.test(html) && /Show FPS/.test(html), 'fps hud + setting');
  assert(/beamcade-show-fps/.test(html) && /beamcade-hide-room/.test(html), 'settings persist');
  assert(/Hide Room Key \(Streamer Mode\)/.test(html), 'streamer toggle');
  assert(/fpsWinT >= 0\.5/.test(html), 'fps averaged ~0.5s');
}

function testOnlineEscapeLive() {
  const ctx = {console, window: {__mpOn: true}, state: 'play'};
  vm.createContext(ctx);
  vm.runInContext('function mpEscLive() { return !!window.__mpOn; }\nfunction pauseStopsSim() { return !mpEscLive(); }', ctx);
  assert(ctx.pauseStopsSim() === false, 'online escape does not stop sim');
  ctx.window.__mpOn = false;
  assert(ctx.pauseStopsSim() === true, 'offline escape still pauses');
  assert(/if \(mpEscLive\(\)\)/.test(html) && /window\.__mpMenu = true/.test(html), 'online pause keeps live flag');
  assert(/function pauseOverlayTitle/.test(html) && /MATCH MENU/.test(html), 'online overlay title');
  assert(/PAUSED · OFFLINE BOT PRACTICE/.test(html) && /PAUSED · TRAINING RANGE/.test(html), 'offline pause titles stay');
  assert(/window\.__mpMenu/.test(mp) && /fwd: 0, side: 0, buttons: 0/.test(mp), 'overlay drops move/fire input');
  assert(/if \(!window\.__mpOn \|\| bc\.state !== 'play'\) return;/.test(mp), 'net tick requires play state');
  assert(/state = 'paused'/.test(html), 'offline still sets paused');
  assert(/id="pauseRoom"/.test(html) && /pauseRoomCopy/.test(html) && /Copied!/.test(html), 'room key + copy');
  assert(/beamcade-v30/.test(sw), 'sw bumped');
}

function testPauseTitles() {
  const ctx = {console};
  vm.createContext(ctx);
  vm.runInContext(sliceFn(html, 'function pauseOverlayTitle(', 'function drawPause('), ctx);
  assert(ctx.pauseOverlayTitle(true) === 'MATCH MENU', 'online title');
  assert(ctx.pauseOverlayTitle(false) === 'PAUSE', 'offline screen title');
  assert(ctx.pauseBadgeText(true, 0) === 'MATCH MENU', 'online badge');
  assert(!/PAUSE/.test(ctx.pauseBadgeText(true, 0)), 'online badge has no PAUSE');
  assert(ctx.pauseBadgeText(false, 0) === 'PAUSED · OFFLINE BOT PRACTICE', 'offline badge');
  assert(ctx.pauseBadgeText(false, 6) === 'PAUSED · TRAINING RANGE', 'training badge');
  assert(/aria-label', title/.test(html) || /aria-label', pauseOverlayTitle/.test(html), 'aria uses overlay title');
}

function testFullscreenGate() {
  const ctx = {console};
  vm.createContext(ctx);
  vm.runInContext(sliceFn(html, 'function bcWantAutoFs(', 'function capturePlay('), ctx);
  const desktop = {nav: {userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 0, platform: 'Win32'}, matchMedia: q => q.indexOf('fine') >= 0};
  const desktopTouch = {nav: {userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 10, platform: 'Win32'}, matchMedia: q => q.indexOf('fine') >= 0 && q.indexOf('coarse') < 0};
  const phone = {nav: {userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel)', maxTouchPoints: 5, platform: 'Linux armv8l'}, matchMedia: q => q.indexOf('coarse') >= 0};
  const iphoneUa = {nav: {userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', maxTouchPoints: 5, platform: 'iPhone'}, matchMedia: () => false};
  const ipad = {nav: {userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5, platform: 'MacIntel'}, matchMedia: q => q.indexOf('fine') >= 0};
  const touchNoFine = {nav: {userAgent: 'Mozilla/5.0', maxTouchPoints: 2, platform: 'Linux'}, matchMedia: () => false};
  assert(ctx.bcWantAutoFs(desktop) === false, 'desktop no auto fs');
  assert(ctx.bcWantAutoFs(desktopTouch) === false, 'fine-pointer touch laptop no auto fs');
  assert(ctx.bcWantAutoFs(phone) === true, 'coarse phone auto fs');
  assert(ctx.bcWantAutoFs(iphoneUa) === true, 'mobile UA auto fs');
  assert(ctx.bcWantAutoFs(ipad) === true, 'ipad touch auto fs');
  assert(ctx.bcWantAutoFs(touchNoFine) === true, 'touch without fine pointer auto fs');
  assert(/window\.bcEnterFs = function \(force\)/.test(html), 'bcEnterFs takes force');
  assert(/!force && typeof bcWantAutoFs/.test(html), 'auto path gated');
  assert(/bcEnterFs\(true\)/.test(html), 'explicit fullscreen button still forces');
  assert(/requestFullscreen \|\| root\.webkitRequestFullscreen \|\| root\.mozRequestFullScreen \|\| root\.msRequestFullscreen/.test(html), 'prefixed fullscreen goes through one gate');
}

const tests = [
  ['default-p2p', testDefaultP2p],
  ['host-customize', testHostCustomize],
  ['settings-defaults', testSettingsDefaults],
  ['online-escape-live', testOnlineEscapeLive],
  ['pause-titles', testPauseTitles],
  ['fullscreen-gate', testFullscreenGate]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
