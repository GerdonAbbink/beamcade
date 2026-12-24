// Rare power-up sits on the centre structure; normal items stay RARE_EXCL away.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {buildMap, surfaceTop, RARE_EXCL, JUMP, G} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const NAMES = ['Neon', 'Playroom', 'Battlefield', 'Rooftops', 'Orbital Dock', 'Skatepark', 'Pinball', 'Kitchen', 'Factory'];
const MODES = [0, 1, 2, 3, 4, 5, 6];

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function xzDistToBox(b, x, z) {
  const cx = Math.max(b.min[0], Math.min(x, b.max[0]));
  const cz = Math.max(b.min[2], Math.min(z, b.max[2]));
  return Math.hypot(x - cx, z - cz);
}

function overlapsRare(map) {
  const p = map.rareSpot;
  for (const b of map.boxes) {
    if (b.mover) continue;
    if (xzDistToBox(b, p.x, p.z) > 0.6) continue;
    assert(p.y >= b.max[1] - 1e-9, NAMES[map.arena] + ' rareSpot.y ' + p.y + ' < box top ' + b.max[1]);
  }
}

function testHelpers() {
  assert(RARE_EXCL === 4, 'RARE_EXCL must be 4');
  assert(typeof surfaceTop === 'function', 'surfaceTop exported');
  const jumpPeak = JUMP * JUMP / (2 * G);
  assert(jumpPeak < 1.41, 'jump peak ' + jumpPeak);
  assert(/export function surfaceTop\(boxes, ramps, x, z\)/.test(fs.readFileSync(path.join(root, 'sim.js'), 'utf8')), 'sim surfaceTop signature');
  assert(/function surfaceTop\(boxes, ramps, x, z\)/.test(html), 'index.html surfaceTop');
  assert(/const RARE_EXCL = 4/.test(html), 'index.html RARE_EXCL');
  assert(/rareSpotV/.test(html), 'index.html rareSpotV');
  assert(/function rareSpot\(\) \{\s*return rareSpotV/.test(html), 'rareSpot must return fixed rareSpotV');
  assert(!/c\[Math\.floor\(Math\.random\(\) \* c\.length\)\]/.test(html.slice(html.indexOf('function rareSpot('), html.indexOf('function rareSpot(') + 500)), 'rareSpot must not pick a random waypoint');
}

function testSimArenas() {
  for (const arena of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
    for (const mode of MODES) {
      const map = buildMap({seed: 11, arena, mode});
      const p = map.rareSpot;
      assert(p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z), NAMES[arena] + ' mode ' + mode + ' rareSpot');
      assert(p.y > 0, NAMES[arena] + ' mode ' + mode + ' rareSpot.y must be > 0, got ' + p.y);
      overlapsRare(map);
      const top = surfaceTop(map.boxes, map.ramps, p.x, p.z);
      assert(Math.abs(p.y - top) < 1e-9, NAMES[arena] + ' rareSpot.y must equal surfaceTop, ' + p.y + ' vs ' + top);
      for (const it of map.items) {
        const dxz = Math.hypot(it.x - p.x, it.z - p.z);
        assert(dxz >= RARE_EXCL, NAMES[arena] + ' mode ' + mode + ' item at (' + it.x + ',' + it.z + ') within RARE_EXCL of rare');
        const d3 = Math.hypot(it.x - p.x, (it.y || 0) - p.y, it.z - p.z);
        assert(d3 >= 1.6, NAMES[arena] + ' 3D overlap item/rare d=' + d3);
        assert(it.y > 0 || Math.abs(it.y) < 1e-9, 'item y');
      }
      assert(map.items.length === 5, NAMES[arena] + ' mode ' + mode + ' must have 5 items');
      for (const it of map.items) {
        const top = surfaceTop(map.boxes, map.ramps, it.x, it.z);
        assert(Math.abs(it.y - top) < 1e-9, NAMES[arena] + ' item y must equal surfaceTop');
        const wp = map.waypoints.find(w => Math.hypot(w.x - it.x, w.z - it.z) < 0.05);
        assert(wp && Math.abs((wp.y || 0) - it.y) < 1e-9, NAMES[arena] + ' item waypoint must use real y');
      }
      assert(Math.hypot(p.x, p.z) < 9, NAMES[arena] + ' rareSpot must stay inside Last Standing min zone');
      assert(Math.hypot(p.x - map.hill.x, p.z - map.hill.z) < 22, NAMES[arena] + ' rareSpot must stay in KOTH range');
    }
  }
  const war = buildMap({seed: 3, arena: 2, mode: 0});
  assert(Math.abs(war.rareSpot.x - 3) < 1e-9 && Math.abs(war.rareSpot.z + 2) < 1e-9 && Math.abs(war.rareSpot.y - 2.5) < 1e-9, 'Battlefield rareSpot must be hull-top (3, 2.5, -2), got ' + JSON.stringify(war.rareSpot));
  const play = buildMap({seed: 3, arena: 1, mode: 0});
  assert(Math.abs(play.rareSpot.y - 4) < 1e-9, 'Playroom rareSpot on table top y=4, got ' + play.rareSpot.y);
  const neon = buildMap({seed: 3, arena: 0, mode: 4});
  assert(Math.abs(neon.rareSpot.x) < 1e-9 && Math.abs(neon.rareSpot.z) < 1e-9 && Math.abs(neon.rareSpot.y - 2.5) < 1e-9, 'Neon rareSpot centre top');
}

function mime(p) {
  if (p.endsWith('.html')) return 'text/html; charset=utf-8';
  if (p.endsWith('.js')) return 'text/javascript';
  if (p.endsWith('.webmanifest')) return 'application/manifest+json';
  if (p.endsWith('.png')) return 'image/png';
  return 'application/octet-stream';
}

function serve() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent((req.url || '/').split('?')[0]);
      const file = path.join(root, u === '/' ? 'index.html' : u.replace(/^\//, ''));
      if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404); res.end('no'); return;
      }
      res.writeHead(200, {'content-type': mime(file)});
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

function chromePath() {
  for (const p of ['/usr/local/bin/google-chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome/Chromium not found for rareSpot parity');
}

async function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((ok, bad) => { ws.addEventListener('open', ok); ws.addEventListener('error', bad); });
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString());
    if (msg.id && pending.has(msg.id)) {
      const {ok, bad} = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) bad(new Error(msg.error.message || JSON.stringify(msg.error)));
      else ok(msg.result);
    }
  });
  const send = (method, params = {}) => new Promise((ok, bad) => {
    const n = ++id; pending.set(n, {ok, bad});
    ws.send(JSON.stringify({id: n, method, params}));
  });
  return {ws, send};
}

async function waitJson(url, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch (e) {}
    await new Promise(r => setTimeout(r, 150));
  }
  throw new Error('timeout waiting for ' + url);
}

async function testHtmlParity() {
  const srv = await serve();
  const port = srv.address().port;
  const dbg = 9422 + Math.floor(Math.random() * 200);
  const userDir = fs.mkdtempSync('/tmp/beamcade-rare-chrome-');
  const chrome = spawn(chromePath(), [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist',
    `--remote-debugging-port=${dbg}`, `--user-data-dir=${userDir}`,
    '--window-size=1280,800', `http://127.0.0.1:${port}/index.html`
  ], {stdio: ['ignore', 'pipe', 'pipe']});
  let chromeErr = '';
  chrome.stderr.on('data', d => { chromeErr += d; });
  try {
    const pages = await waitJson(`http://127.0.0.1:${dbg}/json/list`);
    const page = pages.find(p => p.type === 'page' && p.webSocketDebuggerUrl) || pages[0];
    assert(page && page.webSocketDebuggerUrl, 'no chrome page: ' + chromeErr.slice(-400));
    const {ws, send} = await cdp(page.webSocketDebuggerUrl);
    await send('Runtime.enable');
    const evalJs = async (expr) => {
      const r = await send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true});
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || ''));
      return r.result.value;
    };
    let ready = false;
    for (let i = 0; i < 80; i++) {
      ready = await evalJs('!!(window.__bc && window.THREE && window.__bc.mapBits)');
      if (ready) break;
      await new Promise(r => setTimeout(r, 150));
    }
    assert(ready, 'game did not boot in headless Chrome');

    for (const arena of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
      for (const mode of [0, 3, 4]) {
        const sim = buildMap({seed: 11, arena, mode});
        const got = await evalJs(`(() => {
          const bc = window.__bc;
          bc.arena = ${arena}; bc.mode = ${mode}; bc.night = false; bc.buildArena();
          const bits = bc.mapBits();
          return {rare: bits.rareSpot, items: bits.itemSpots};
        })()`);
        assert(got.rare, NAMES[arena] + ' html rareSpot missing');
        assert(Math.abs(got.rare.x - sim.rareSpot.x) < 1e-6 && Math.abs(got.rare.y - sim.rareSpot.y) < 1e-6 && Math.abs(got.rare.z - sim.rareSpot.z) < 1e-6,
          NAMES[arena] + ' mode ' + mode + ' rareSpot parity html ' + JSON.stringify(got.rare) + ' sim ' + JSON.stringify(sim.rareSpot));
        assert(got.rare.y > 0, NAMES[arena] + ' html rareSpot.y');
        for (const it of got.items) {
          assert(Math.hypot(it.x - got.rare.x, it.z - got.rare.z) >= RARE_EXCL, NAMES[arena] + ' html item overlaps rare');
        }
      }
    }

    const simMap = await evalJs(`(() => {
      const bc = window.__bc;
      return {hasFromSim: typeof bc.buildArenaFromSim === 'function'};
    })()`);
    assert(simMap.hasFromSim, 'buildArenaFromSim');
    ws.close();
  } finally {
    chrome.kill('SIGKILL');
    srv.close();
  }
}

const tests = [
  ['helpers', testHelpers],
  ['sim-arenas', testSimArenas],
  ['html-parity', testHtmlParity]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
