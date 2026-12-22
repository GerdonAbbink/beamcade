// Mock tests for Bug #14: mobile sign-in must pull cloud scores even if the write fails.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
import {worldWeek} from '../server/firebase.js';
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function extractScripts(src) {
  const out = [];
  const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(src))) out.push(m[1]);
  return out;
}

function sliceFn(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = src.indexOf(endMarker, a + startMarker.length);
  if (a < 0 || b < 0) throw new Error('missing slice: ' + startMarker);
  return src.slice(a, b);
}

function makeStorage(init = {}) {
  const data = {...init};
  return {
    get length() { return Object.keys(data).length; },
    key(i) { return Object.keys(data)[i] ?? null; },
    getItem(k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem(k, v) { data[k] = String(v); },
    removeItem(k) { delete data[k]; },
    _data: data
  };
}

function makeDocStore(seed = {}) {
  const docs = new Map(Object.entries(seed).map(([k, v]) => [k, structuredClone(v)]));
  const writes = [];
  const fsApi = {
    doc(_db, ...parts) { return {path: parts.join('/')}; },
    async getDoc(ref) {
      const d = docs.get(ref.path);
      return {exists: () => d != null, data: () => structuredClone(d)};
    },
    async setDoc(ref, data) {
      writes.push({path: ref.path, data: structuredClone(data)});
      if (ref.path.startsWith('players/') && fsApi._denyWrite) {
        const err = new Error('permission-denied');
        err.code = 'permission-denied';
        throw err;
      }
      docs.set(ref.path, structuredClone(data));
    },
    serverTimestamp() { return {__ts: true}; },
    _denyWrite: false,
    _writes: writes,
    _docs: docs
  };
  return fsApi;
}

function loadHarness({storage, firestore, user} = {}) {
  const scoresEl = {innerHTML: ''};
  const profEl = {innerHTML: ''};
  const acctEl = {innerHTML: ''};
  const capEl = {textContent: ''};
  const rankEl = {innerHTML: ''};
  const hidden = {pProfile: false, pShop: true, pWeek: true};
  const localStorage = storage || makeStorage();
  const els = {
    scores: scoresEl, prof: profEl, acctCard: acctEl, hsCap: capEl, rank: rankEl,
    secAccount: {classList: {remove() {}, add() {}}},
    pProfile: {get hidden() { return hidden.pProfile; }},
    pShop: {get hidden() { return hidden.pShop; }},
    pWeek: {get hidden() { return hidden.pWeek; }}
  };
  const ctx = {
    console,
    Date,
    Math,
    JSON,
    Set,
    Object,
    Array,
    String,
    Number,
    Promise,
    Error,
    localStorage,
    Storage: {prototype: {setItem: localStorage.setItem.bind(localStorage)}},
    state: 'menu',
    hs: [], hsTab: 'all', hsScope: 'mine',
    rk: {lvl: 1, xp: 0, v: 2},
    bank: 0,
    lk: {beam: 0, bfx: 0, hfx: 0, trail: 0, xhair: 0, tcol: 0, xcol: 0, gun: 0, charm: 0, kfx: 0, dfx: 0, rfx: 0},
    owned: {beam: [0]},
    bd: {stats: {}, got: {}},
    wk: {w: 0, p: 0, got: [], v: 2},
    adapt: 1, xs: 1, diff: 1, qdiff: 1, trainDiff: 0, sens: 1, mode: 0, arena: 0, theme: 'neon',
    dashRing: false, nightPick: 'day', wxPick: 'clear', tcount: 2, tsize: 1, botCount: 3, vol: 1,
    CATS: [['beam']],
    THEMES: {neon: 1},
    FB_MAX: 100000,
    MODES: [['Free-for-all']],
    ANAMES: ['Neon', 'Playroom', 'Battlefield', 'Rooftops'],
    BADGES: [],
    fb: {
      ok: true,
      user: user || {uid: 'u1', isAnonymous: false, displayName: 'Desk Top'},
      mods: {fs: firestore, D: {}},
      err: ''
    },
    $(id) { return els[id] || {hidden: true, innerHTML: '', textContent: '', classList: {toggle() {}, remove() {}, add() {}}}; },
    document: {
      querySelector() { return null; },
    querySelectorAll() { return []; },
      body: {classList: []},
      documentElement: {style: {setProperty() {}, removeProperty() {}}}
    },
    esc: s => String(s ?? ''),
    loadBd() {
      try { return JSON.parse(localStorage.getItem('beamcade-badges') || 'null') || {stats: {}, got: {}}; }
      catch (e) { return {stats: {}, got: {}}; }
    },
    applyLook() {},
    applyXs() {},
    drawRank() { rankEl.innerHTML = 'LV ' + ctx.rk.lvl; },
    drawChrome() {},
    drawBadges() {},
    wkCheck() {},
    drawShop() {},
    drawWeek() {},
    drawLooks() {},
    drawAccount() { acctEl.innerHTML = (ctx.syncNote || ''); },
    drawScores() {
      const list = (ctx.hs || []).slice().sort((a, b) => b.s - a.s);
      scoresEl.innerHTML = list.map(x => x.s).join(',');
    },
    drawProfile() { ctx.drawScores(); profEl.innerHTML = String(ctx.bank) + '|' + (localStorage.getItem('beamcade-best') || '0'); },
    location: {reload() { ctx._reloaded = true; }}
  };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);

  const rankSrc = sliceFn(html, 'const RANKS = ', 'function drawRank()');
  const worldWeekSrc = html.match(/const AMS = [\s\S]*?\nfunction worldWeek[\s\S]*?\n}\n/)[0];
  const weekOfSrc = 'const weekOf = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.getTime(); };\n';
  const weekSrc = sliceFn(html, 'const WK_TIERS = 15', 'function wkRewards');
  const syncSrc = sliceFn(html, 'const SYNC_FIX = ', 'fbInit();');
  vm.runInContext(rankSrc + '\n' + worldWeekSrc + weekOfSrc + weekSrc + '\n' + syncSrc.replace(/setInterval\([\s\S]*$/, ''), ctx);
  ctx.fbSignedIn = () => !!(ctx.fb.user && !ctx.fb.user.isAnonymous);
  return {ctx, localStorage, scoresEl, profEl, acctEl, firestore};
}

function assert(cond, msg) { if (!cond) throw new Error(msg); }

async function testFreshMobilePull() {
  const now = Date.now();
  const scores = [{s: 4200, m: 0, a: 0, t: now - 1000}];
  const rank = {lvl: 4, xp: 120, v: 2};
  const store = makeDocStore({
    'players/u1': {
      d: {
        'beamcade-scores': JSON.stringify(scores),
        'beamcade-best': '4200',
        'beamcade-rank': JSON.stringify(rank),
        'beamcade-bank': '15000'
      },
      tt: {}, bank: 15000, xp: 2520, t: {seconds: 1}
    }
  });
  const {ctx, localStorage, scoresEl, profEl} = loadHarness({
    storage: makeStorage(),
    firestore: store
  });
  await ctx.plSync();
  assert(localStorage.getItem('beamcade-scores') === JSON.stringify(scores), 'fresh mobile must pull beamcade-scores');
  assert(localStorage.getItem('beamcade-best') === '4200', 'fresh mobile must pull beamcade-best');
  assert(localStorage.getItem('beamcade-bank') === '15000', 'fresh mobile must pull bank');
  assert(JSON.parse(localStorage.getItem('beamcade-rank')).lvl === 4, 'fresh mobile must pull rank');
  assert(ctx.hs[0] && ctx.hs[0].s === 4200, 'in-memory hs must hydrate without reload');
  assert(ctx.bank === 15000, 'in-memory bank must hydrate');
  assert(String(scoresEl.innerHTML).includes('4200'), 'Your best DOM must show pulled score');
  assert(String(profEl.innerHTML).includes('15000'), 'profile DOM must show pulled bank');
  assert(!ctx._reloaded, 'must not depend on location.reload');
}

async function testWriteDeniedStillApplies() {
  const now = Date.now();
  const scores = [{s: 3333, m: 1, a: 2, t: now}];
  const store = makeDocStore({
    'players/u1': {
      d: {'beamcade-scores': JSON.stringify(scores), 'beamcade-best': '3333', 'beamcade-bank': '800', 'beamcade-rank': JSON.stringify({lvl: 2, xp: 10, v: 2})},
      tt: {}, bank: 800, xp: 810, t: {seconds: 1}
    }
  });
  store._denyWrite = true;
  const {ctx, localStorage, scoresEl, acctEl} = loadHarness({storage: makeStorage(), firestore: store});
  await ctx.plSync();
  assert(localStorage.getItem('beamcade-best') === '3333', 'permission-denied write must still apply cloud best');
  assert(ctx.hs[0] && ctx.hs[0].s === 3333, 'permission-denied write must still hydrate hs');
  assert(String(scoresEl.innerHTML).includes('3333'), 'permission-denied write must still redraw scores');
  const syncErr = vm.runInContext('syncErr', ctx);
  const syncNote = vm.runInContext('syncNote', ctx);
  assert(syncErr === true, 'write failure must set sync error');
  assert(/Cloud save failed|Could not sync/.test(syncNote + acctEl.innerHTML), 'write failure must be visible');
}

async function testBoardBackfill() {
  const now = Date.now();
  const store = makeDocStore({
    'players/u1': {d: {'beamcade-bank': '10'}, tt: {}, bank: 10, xp: 0, t: {seconds: 1}},
    'alltime/u1': {s: 5100, name: 'Desk', m: 0, a: 1, t: now - 5000},
    ['weeks/' + worldWeek(now) + '/scores/u1']: {s: 4800, name: 'Desk', m: 2, a: 0, t: now - 2000}
  });
  const {ctx, localStorage} = loadHarness({storage: makeStorage(), firestore: store});
  await ctx.plSync();
  const list = JSON.parse(localStorage.getItem('beamcade-scores') || '[]');
  assert(list.some(x => x.s === 5100), 'alltime score must backfill Your best');
  assert(list.some(x => x.s === 4800), 'week score must backfill Your best');
  assert(localStorage.getItem('beamcade-best') === '5100', 'beamcade-best must take board high score');
  assert(ctx.hs.some(x => x.s === 5100), 'hydrated hs must include backfilled alltime');
}

async function testXpBankRules() {
  const {ctx} = loadHarness({storage: makeStorage(), firestore: makeDocStore()});
  const xpWrite = vm.runInContext('syncXpWrite', ctx);
  const bankWrite = vm.runInContext('syncBankWrite', ctx);
  assert(xpWrite(900, 100) === 900, 'xp write must not go below cloud xp');
  assert(xpWrite(100, 900) === 900, 'xp write keeps higher merged xp');
  assert(bankWrite(1000, 50, true) === 50, 'bank may fall when spending');
  assert(bankWrite(1000, 1000 + 10000000, true) === 1000 + 10000000, 'bank may grow by 10M');
  assert(bankWrite(1000, 1000 + 10000000 + 1, true) === 1000 + 10000000, 'bank write must clamp to cloud+10M');
  assert(bankWrite(0, 200000000, false) === 100000000, 'bank create must clamp to 100M');
  assert(Number.isInteger(bankWrite(3.2, 9.8, true)), 'bank write must be int');

  const store = makeDocStore({
    'players/u1': {d: {'beamcade-bank': '1000', 'beamcade-rank': JSON.stringify({lvl: 1, xp: 50, v: 2})}, tt: {}, bank: 1000, xp: 50, t: {seconds: 1}}
  });
  const h = loadHarness({
    storage: makeStorage({'beamcade-bank': '50000000', 'beamcade-rank': JSON.stringify({lvl: 1, xp: 10, v: 2})}),
    firestore: store
  });
  await h.ctx.plSync();
  const w = store._writes.find(x => x.path === 'players/u1');
  assert(w, 'sync must attempt a players write after pull');
  assert(w.data.xp >= 50, 'written xp must be >= cloud xp');
  assert(w.data.bank <= 1000 + 10000000, 'written bank must respect cloud+10M');
  assert(w.data.bank >= 0 && w.data.bank <= 100000000, 'written bank must stay in 0..100M');
  assert(Number.isInteger(w.data.bank) && Number.isInteger(w.data.xp), 'bank/xp writes must be ints');
}

async function testPullNotBlockedByWriteThrottle() {
  const scores = [{s: 2222, m: 0, a: 0, t: Date.now()}];
  const store = makeDocStore({
    'players/u1': {d: {'beamcade-scores': JSON.stringify(scores), 'beamcade-best': '2222'}, tt: {}, bank: 0, xp: 0, t: {seconds: 1}}
  });
  const {ctx, localStorage} = loadHarness({storage: makeStorage(), firestore: store});
  vm.runInContext('syncLastWrite = Date.now()', ctx);
  await ctx.plSync();
  assert(localStorage.getItem('beamcade-best') === '2222', '2s write throttle must not skip the pull');
  assert(ctx.hs[0] && ctx.hs[0].s === 2222, 'throttled write must still hydrate hs');
}

async function testSignInHooksPresent() {
  assert(/onAuthStateChanged[\s\S]{0,400}syncKick\(/.test(html), 'onAuthStateChanged must call syncKick/plSync immediately');
  assert(/fbSignInGis[\s\S]{0,900}syncKick\(/.test(html), 'fbSignInGis success must call syncKick');
  assert(/signInWithPopup[\s\S]{0,400}syncKick\(/.test(html), 'fbSignIn popup success must call syncKick');
  assert(!/if \(seq !== syncLocalSeq\) \{ syncBusy = false; syncWant = true; return; \}/.test(html), 'must not drop cloud pull on local seq change');
  assert(!/runTransaction/.test(sliceFn(html, 'async function plSync', 'setInterval')), 'plSync pull must not be write-coupled in a transaction');
}

function checkSyntax() {
  const scripts = extractScripts(html);
  assert(scripts.length >= 2, 'expected inline scripts');
  scripts.forEach((code, i) => {
    const tmp = path.join('/tmp', `beamcade-script-${i}.js`);
    fs.writeFileSync(tmp, code);
    const r = spawnSync(process.execPath, ['--check', tmp], {encoding: 'utf8'});
    if (r.status !== 0) throw new Error('node --check failed for script ' + i + ': ' + r.stderr);
  });
  const sw = spawnSync(process.execPath, ['--check', path.join(root, 'sw.js')], {encoding: 'utf8'});
  if (sw.status !== 0) throw new Error('node --check sw.js failed: ' + sw.stderr);
}

const tests = [
  ['syntax', async () => checkSyntax()],
  ['hooks', testSignInHooksPresent],
  ['fresh-mobile-pull', testFreshMobilePull],
  ['write-denied-still-applies', testWriteDeniedStillApplies],
  ['board-backfill', testBoardBackfill],
  ['xp-bank-rules', testXpBankRules],
  ['pull-not-blocked-by-throttle', testPullNotBlockedByWriteThrottle]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
