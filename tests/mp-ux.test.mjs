// Multiplayer UX: default P2P, host customize, FPS/hide-room defaults, live online Escape.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {makeRoomCode, roomCodeAlphabet} from '../p2p.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const device = fs.readFileSync(path.join(root, 'device.js'), 'utf8');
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
  assert(/id="mpQuick"/.test(html) && /id="mpLobbies"/.test(html), 'quick play + public lobbies');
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
  assert(/window\.__mpMenu/.test(mp) && /fwd: 0, side: 0, buttons: 0/.test(mp), 'overlay drops move/fire input');
  assert(/if \(!window\.__mpOn \|\| bc\.state !== 'play'\) return;/.test(mp), 'net tick requires play state');
  assert(/state = 'paused'/.test(html), 'offline still sets paused');
  assert(/id="pauseRoom"/.test(html) && /pauseRoomCopy/.test(html) && /Copied!/.test(html), 'room key + copy');
  assert(/beamcade-v122/.test(sw), 'sw bumped');
}

function testPauseTitles() {
  const ctx = {console};
  vm.createContext(ctx);
  vm.runInContext(sliceFn(html, 'function pauseBadgeText(', 'function drawPause('), ctx);
  assert(/id="pauseTitle">Match menu</.test(html) && /pPause:'MATCH MENU'/.test(html), 'one title, offline and online');
  assert(ctx.pauseBadgeText(false, false) === 'Game is paused', 'offline says the game is paused');
  assert(ctx.pauseBadgeText(true, false) === 'The match keeps running', 'online does not');
  assert(ctx.pauseBadgeText(false, true) === 'Match over', 'match ended with the menu open');
  assert(/#menu\.pause #bcChrome\{display:none\}/.test(html), 'no top bar');
}

// The online match ends: scoreboard, and an open match menu stays on top of it
function testOnlineEnd() {
  const run = (o = {}) => {
    const cls = new Set(), els = {}, log = [];
    const $ = id => els[id] || (els[id] = {hidden: false, addEventListener() {}, innerHTML: '', textContent: '', classList: {add: c => cls.add(c), remove: c => cls.delete(c)}});
    const me = {name: 'You', score: 3, deaths: 1, inMatch: true, team: 0}, bot = {name: 'Hex', score: 5, deaths: 0, inMatch: true, team: 0};
    const ctx = {console, $, log, player: me, ents: [me, bot], document: {}, window: {__mpMenu: !!o.menu, __mpWait: '', __mpEnd: () => { log.push('end'); ctx.window.__mpMenu = false; ctx.window.__mpWait = o.room || ''; }},
      state: o.state || 'play', LS: () => false, TM: () => false, scoreCmp: (a, b) => b.score - a.score, placeText: n => n + '. place',
      roundSnap: () => { log.push('snap'); return {rank: [], teams: []}; }, podiumHTML: () => '', scoreTable: () => 'TABLE', resultHTML: t => t,
      say: () => {}, sfx: {win: () => log.push('win')}, cdClear: () => {}, musicStop: () => {}, applyMut: () => {}, clearMatch: () => log.push('clear'),
      showMenu: m => { log.push('menu:' + m); $('pPause').hidden = true; }, drawPause: () => {}, playEndXp: () => log.push('xp'),
      lastRound: null, lastRankGain: null, lastWkGain: null, lastEndPre: null, endT: 0, weather: ''};
    $('pPause').hidden = !o.menu || !!o.settings;
    vm.createContext(ctx);
    vm.runInContext(sliceFn(html, 'let overHeld = false', '// leave the match without results').replace(/^let /, 'var '), ctx);
    ctx.endOnline(!!o.won, false);
    return {ctx, cls, els, log: log.join()};
  };
  let t = run();
  assert(t.log === 'snap,end,clear,menu:over,xp' && t.els.result.innerHTML === '2. placeTABLE', 'scoreboard: ' + t.log);
  assert(!t.ctx.overHeld && t.els.pPause.hidden && t.ctx.state === 'menu', 'no menu was open');
  assert(t.els.play.textContent === 'Play online' && !t.els.play.disabled && t.els.roomNote.hidden, 'no room: play online');
  t = run({room: 'host'});
  assert(t.els.play.textContent === 'One more round' && !t.els.play.disabled && t.els.roomNote.hidden, 'the host can start another round');
  t = run({room: 'guest'});
  assert(t.els.play.textContent === 'Waiting for host' && t.els.play.disabled && !t.els.roomNote.hidden, 'the others wait');
  t.ctx.window.__mpWait = ''; t.ctx.drawOver(true);
  assert(t.els.play.textContent === 'Play online' && !t.els.play.disabled && /host left/.test(t.els.roomNote.textContent), 'the host left: no endless wait');
  t = run({menu: true});
  assert(t.log === 'snap,end,clear,menu:over,xp' && t.ctx.overHeld && t.cls.has('held') && !t.els.pPause.hidden, 'the open menu stays, scoreboard behind it');
  t.ctx.dropHeld();
  assert(!t.ctx.overHeld && !t.cls.has('held') && t.els.pPause.hidden && t.els.result.innerHTML, 'closing it leaves the scoreboard');
  t = run({menu: true, settings: true});
  assert(t.log === 'snap,end,clear' && t.ctx.overLater, 'in Quick settings: wait until you go back');
  t.ctx.overLater(true);
  assert(t.ctx.overHeld && t.els.result.innerHTML === '2. placeTABLE', 'then the scoreboard is there');
  t = run({state: 'photo'});
  assert(t.log === '' && t.ctx.photoOver, 'photo mode: wait until it closes');
  assert(/run === mpRun && window\.__mpOn\) bc\.netFx\.over\(won, draw\)/.test(mp), 'client asks for the scoreboard');
  assert(/if \(!mpRun\.ended\) dropGuestToLobby/.test(mp), 'host leaving after the end does not take the scoreboard away');
}

function testFullscreenGate() {
  const ctx = {console};
  vm.createContext(ctx);
  vm.runInContext(sliceFn(device, 'function deviceInfo(', 'root.deviceInfo'), ctx);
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
  assert(/!force && !wantAuto\(\)/.test(html) && /typeof bcWantAutoFs === 'function' && bcWantAutoFs/.test(html), 'auto path gated');
  assert(/bcEnterFs\(true\)/.test(html), 'explicit fullscreen button still forces');
  assert(/requestFullscreen \|\| root\.webkitRequestFullscreen \|\| root\.mozRequestFullScreen \|\| root\.msRequestFullscreen/.test(html), 'prefixed fullscreen goes through one gate');
  assert(/navigationUI:\s*'hide'/.test(html), 'requestFullscreen hides nav UI');
}

const tests = [
  ['default-p2p', testDefaultP2p],
  ['host-customize', testHostCustomize],
  ['settings-defaults', testSettingsDefaults],
  ['online-escape-live', testOnlineEscapeLive],
  ['pause-titles', testPauseTitles],
  ['online-end', testOnlineEnd],
  ['fullscreen-gate', testFullscreenGate]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
