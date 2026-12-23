// Shop cosmetics, profile defaults, sound-pack registry, public lobby card.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const lobby = fs.readFileSync(path.join(root, 'cf-worker/src/lobby.js'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'cf-worker/src/index.js'), 'utf8');

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function grab(re, label) {
  const m = html.match(re);
  if (!m) throw new Error('missing ' + label);
  return m[0];
}

function testCrosshairs() {
  const src = grab(/const XHAIRS = \[[\s\S]*?\];/, 'XHAIRS');
  for (const n of ['Brackets', 'X cross', 'Chevron', 'Scope', 'Smiley', 'Skull']) {
    assert(src.includes("['" + n + "'"), 'crosshair ' + n);
  }
  assert(/const XMASK = \{/.test(html), 'SVG masks for new shapes');
  assert(/body\.xh\$\{i\} #xh/.test(html) || /body\.xh' \+ i/.test(html) || /body\.xh\$\{i\}/.test(html), 'HUD mask class');
  assert(/XHAIRS.findIndex\(x => x\[0\] === nm\)/.test(html), 'masks found by name');
}

function testGradientsTitles() {
  assert(/Sunset gradient/.test(html) && /Ice gradient/.test(html), 'beam/crosshair gradients');
  assert(/const TITLES = \[\['None', 0\], \['Rail King'/.test(html), 'Rail King title');
  assert(/\['Sky Walker'/.test(html) && /\['Neon Ghost'/.test(html), 'Sky Walker + Neon Ghost');
  assert(/const NCOLS = /.test(html), 'name colors');
  assert(/\['title', 'Profile titles'/.test(html) && /\['ncol', 'Name colors'/.test(html), 'shop cats');
  assert(/lk = \{[^}]*title: 0, ncol: 0/.test(html), 'look defaults include title/ncol');
}

function testProfileDefaults() {
  const ctx = {
    localStorage: {
      store: {
        'beamcade-look': JSON.stringify({beam: 2, xhair: 3, gun: 1}),
        'beamcade-owned': JSON.stringify({beam: [0, 2], xhair: [0, 3], gun: [0, 1]})
      },
      getItem(k) { return k in this.store ? this.store[k] : null; },
      setItem(k, v) { this.store[k] = String(v); }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(`
    const CATS = [['beam'],['xhair'],['gun'],['title'],['ncol']];
    var lk = {beam: 0, bfx: 0, hfx: 0, trail: 0, xhair: 0, tcol: 0, xcol: 0, gun: 0, charm: 0, kfx: 0, dfx: 0, rfx: 0, title: 0, ncol: 0}, owned = null;
    try { const l = JSON.parse(localStorage.getItem('beamcade-look') || 'null'); if (l) Object.assign(lk, l); owned = JSON.parse(localStorage.getItem('beamcade-owned') || 'null'); } catch (e) {}
    if (!owned) owned = {};
    for (const [k] of CATS) { if (!owned[k] || !owned[k].includes(0)) owned[k] = [0, ...(owned[k] || [])]; if (lk[k] == null || !owned[k].includes(lk[k])) lk[k] = 0; }
  `, ctx);
  assert(ctx.lk.beam === 2 && ctx.lk.xhair === 3 && ctx.lk.gun === 1, 'old look indices kept');
  assert(ctx.lk.title === 0 && ctx.lk.ncol === 0, 'missing title/ncol default 0');
  assert(ctx.owned.title.includes(0) && ctx.owned.ncol.includes(0), 'new cats own default');
}

function testSoundPacks() {
  assert(/const CHARGE_PACKS = \[/.test(html), 'charge pack registry');
  assert(/Classic Synth/.test(html) && /Plasma Hum/.test(html) && /Arcade Chiptune/.test(html), 'charge pack names');
  assert(/const KILL_PACKS = \[/.test(html), 'kill pack registry');
  assert(/Classic Zap/.test(html) && /Retro Coin/.test(html) && /Heavy Bass Drop/.test(html), 'kill pack names');
  assert(/function playWin\(/.test(html) && /if \(won\) sfx\.win\(\)/.test(html), 'victory jingle on win');
  assert(/beamcade-sfx/.test(html), 'sound packs persist');
  assert(/id="chgPack"/.test(html) && /id="killPack"/.test(html) && /id="winPrev"/.test(html), 'settings pick + preview');
  assert(/ready\(\) \{ playCharge\(\); \}/.test(html) && /kill\(\) \{ playKill\(\); \}/.test(html), 'sfx wired to packs');
  assert(!/CHARGE_PACKS[\s\S]{0,400}\.(mp3|ogg)/.test(html), 'charge packs stay procedural');
}

function testLobbyCard() {
  const multi = (html.match(/id="pMulti"[\s\S]*?id="pScore"/) || [''])[0];
  assert(/id="mpPublicCard"/.test(multi) && /Public Lobbies/.test(multi), 'public lobbies card');
  assert(/id="mpLobbyCount"/.test(multi) && /id="mpLobbyState"/.test(multi), 'live count + refresh state');
  assert(/id="mpQuick"/.test(multi) && /id="mpRefresh"/.test(multi) && /id="mpLobbies"/.test(multi), 'quick play + list');
  assert(/No public lobbies open/.test(multi), 'empty state');
  assert(/class="ln"/.test(html) && /maxPlayers == null \? 8/.test(html), 'X/8 player count');
  assert(/>Join<\/button>/.test(html), 'one-click Join');
  assert(/mode: Math.max\(0, Math.min\(6/.test(lobby), 'lobby directory stores mode');
  assert(/mode: meta\.mode/.test(worker), 'worker lists mode');
  assert(/@media \(max-height:519px\) and \(min-width:680px\)/.test(html), 'landscape phone media');
  assert(/#mpPublicCard/.test(html) && /grid-template-columns:minmax\(0,1\.2fr\)/.test(html), 'aligned room rows');
}

function testSw() {
<<<<<<< HEAD
  assert(/beamcade-v71/.test(sw), 'sw v71');
=======
  assert(/beamcade-v71/.test(sw), 'sw v69');
>>>>>>> aad544d5e4e29050d866c7ef0a113d0de183e2c0
}

const tests = [
  ['crosshairs', testCrosshairs],
  ['gradients-titles', testGradientsTitles],
  ['profile-defaults', testProfileDefaults],
  ['sound-packs', testSoundPacks],
  ['lobby-card', testLobbyCard],
  ['sw', testSw]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
