// All 8 BeamCade maps: registration, indoor/outdoor class, and a clean Three.js build.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {spawn, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const NAMES = ['Neon', 'Playroom', 'Battlefield', 'Rooftops', 'Orbital Dock', 'Skatepark', 'Pinball', 'Kitchen', 'Factory'];
const INDOOR = [true, true, false, false, true, false, true, true, true];

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function extractScripts(src) {
  const out = [];
  const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(src))) out.push(m[1]);
  return out;
}

function buttons(id) {
  const block = html.match(new RegExp(`id="${id}"[^>]*>([\\s\\S]*?)</div>`));
  assert(block, 'missing #' + id);
  return [...block[1].matchAll(/data-a="(\d+)"[^>]*>([^<]+)</g)].map(m => ({i: +m[1], name: m[2]}));
}

function testRegister() {
  const mapsLit = html.match(/const MAPS = \[([\s\S]*?)\];/);
  assert(mapsLit, 'MAPS missing');
  const maps = [...mapsLit[1].matchAll(/\{name: '([^']+)', indoor: (true|false)\}/g)].map(m => ({name: m[1], indoor: m[2] === 'true'}));
  assert(maps.length === 9, 'MAPS must list all 9 maps, got ' + maps.length);
  maps.forEach((m, i) => {
    assert(m.name === NAMES[i], 'MAPS name ' + NAMES[i]);
    assert(m.indoor === INDOOR[i], NAMES[i] + ' indoor flag must be ' + INDOOR[i]);
  });
  assert(/const ANAMES = MAPS\.map\(m => m\.name\)/.test(html), 'ANAMES must come from MAPS');
  assert(/function mapIndoor\(/.test(html), 'mapIndoor missing');

  for (const id of ['arena']) {
    const btns = buttons(id);
    assert(btns.length === 9, '#' + id + ' must have 9 arena buttons');
    btns.forEach((b, i) => {
      assert(b.i === i, '#' + id + ' button index ' + i);
      assert(b.name === NAMES[i], '#' + id + ' label ' + NAMES[i]);
    });
  }

  assert(/if \(arena === 4\) arenaDock\(\)/.test(html), 'buildArena must dispatch Orbital Dock');
  assert(/arena === 5\) arenaPark\(\)/.test(html), 'buildArena must dispatch Skatepark');
  assert(/arena === 6\) arenaPin\(\)/.test(html), 'buildArena must dispatch Pinball');
  assert(/Math\.random\(\) \* MAPS\.length/.test(html), 'Random map selection must use MAPS.length');
  assert(/function arenaDock\(/.test(html) && /function arenaPark\(/.test(html) && /function arenaPin\(/.test(html), 'new arena builders missing');
  for (const fn of ['arenaDock', 'arenaPark', 'arenaPin']) {
    const a = html.indexOf('function ' + fn);
    const b = html.indexOf('\nfunction ', a + 10);
    const src = html.slice(a, b < 0 ? a + 8000 : b);
    assert(/layout\(/.test(src), fn + ' must call layout() for shared towers/ramps/pads/portals');
    assert(/addMover\(/.test(src), fn + ' must add a moving platform');
    assert(/addFloat\(|floaters\.push\(\{x, z, top: 6\}\)/.test(src), fn + ' must add floating platforms');
    assert(/hill = \{/.test(src), fn + ' must set a KOTH centre');
    assert(/spawns\.push/.test(src), fn + ' must add spawn points');
  }
  assert(/id="wxNote"[^>]*>INDOOR</.test(html), 'Customize must show INDOOR badge when weather is locked');
}

function testSyntax() {
  extractScripts(html).forEach((code, i) => {
    const tmp = path.join('/tmp', `beamcade-maps-script-${i}.js`);
    fs.writeFileSync(tmp, code);
    const r = spawnSync(process.execPath, ['--check', tmp], {encoding: 'utf8'});
    if (r.status !== 0) throw new Error('node --check failed for script ' + i + ': ' + r.stderr);
  });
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
  throw new Error('Chrome/Chromium not found for map build tests');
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

async function testBuild() {
  const srv = await serve();
  const port = srv.address().port;
  const dbg = 9222 + Math.floor(Math.random() * 200);
  const userDir = fs.mkdtempSync('/tmp/beamcade-maps-chrome-');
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
    await send('Page.enable');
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

    const meta = await evalJs('({names: window.__bc.ANAMES, maps: window.__bc.MAPS})');
    assert(meta.names.join('|') === NAMES.join('|'), 'runtime ANAMES mismatch');
    assert(meta.maps.length === 9, 'runtime MAPS length');
    meta.maps.forEach((m, i) => {
      assert(m.name === NAMES[i] && m.indoor === INDOOR[i], 'runtime MAPS ' + NAMES[i]);
    });

    for (let a = 0; a < 9; a++) {
      const indoor = INDOOR[a];
      const built = await evalJs(`(() => {
        const bc = window.__bc;
        bc.arena = ${a};
        bc.night = false;
        bc.mode = 0;
        bc.buildArena();
        bc.wxPick = 'rain';
        bc.setWeather(true);
        const bits = bc.mapBits();
        return {arena: bc.arena, weather: bc.weather, bits, indoor: bc.mapIndoor()};
      })()`);
      assert(built.arena === a, NAMES[a] + ' arena index');
      assert(built.bits.towers >= 2 && built.bits.towers <= (NAMES[a] === 'Battlefield' ? 6 : 4), NAMES[a] + ' towers ' + built.bits.towers);
      assert(built.bits.towerHs.every(h => h >= 3 && h <= 7), NAMES[a] + ' tower heights ' + built.bits.towerHs);
      assert(built.bits.ramps >= (NAMES[a] === 'Playroom' ? 3 : 4), NAMES[a] + ' ramps');
      assert(built.bits.pads >= (NAMES[a] === 'Playroom' || NAMES[a] === 'Kitchen' ? 4 : 6), NAMES[a] + ' jump pads');
      assert(built.bits.portals === (NAMES[a] === 'Pinball' ? 4 : 2), NAMES[a] + ' portal pairs');
      assert(built.bits.floaters >= 4, NAMES[a] + ' floating platforms');
      assert(built.bits.movers === (NAMES[a] === 'Factory' ? 10 : NAMES[a] === 'Kitchen' ? 5 : NAMES[a] === 'Rooftops' ? 4 : 1), NAMES[a] + ' moving platform');
      assert(built.bits.items >= 3, NAMES[a] + ' item spots');
      assert(built.bits.spawns >= 12, NAMES[a] + ' spawns');
      assert(built.bits.waypoints >= 20, NAMES[a] + ' bot waypoints');
      assert(built.bits.boxes > 10, NAMES[a] + ' collision boxes');
      assert(built.bits.hill && built.bits.hills >= 1, NAMES[a] + ' KOTH centre');
      assert(built.bits.diag && built.bits.diag.length === 2, NAMES[a] + ' CTF diagonal');
      assert(built.bits.flags.every(f => f[1] >= 3), NAMES[a] + ' CTF bases on towers');
      if (indoor) assert(built.weather === 'clear', NAMES[a] + ' indoor must stay Clear, got ' + built.weather);
      else assert(built.weather === 'rain', NAMES[a] + ' outdoor must take weather, got ' + built.weather);

      const night = await evalJs(`(() => {
        const bc = window.__bc;
        bc.arena = ${a}; bc.night = true; bc.mode = 0; bc.buildArena(); bc.setWeather(true);
        return {ok: true, bits: bc.mapBits(), weather: bc.weather};
      })()`);
      assert(night.bits.towers >= 2 && night.bits.movers === built.bits.movers, NAMES[a] + ' night build');

      const race = await evalJs(`(() => {
        const bc = window.__bc;
        bc.arena = ${a}; bc.night = false; bc.mode = 5; bc.buildArena(); bc.buildRace();
        const bits = bc.mapBits();
        return {cps: bits, race: true, hs: bits.towerHs};
      })()`);
      assert(race.hs.every(h => h >= 4 && h <= 6), NAMES[a] + ' rail race tower heights ' + race.hs);

      const train = await evalJs(`(() => {
        const bc = window.__bc;
        bc.arena = ${a}; bc.mode = 6; bc.buildArena();
        return bc.mapBits();
      })()`);
      assert(train.waypoints >= 20 && train.spawns >= 12, NAMES[a] + ' training layout');
    }

    const ui = await evalJs(`({
      custom: [...document.querySelectorAll('#arena button:not(.phonly)')].map(b => b.textContent)
    })`);
    assert(ui.custom.join('|') === NAMES.join('|'), 'Customize arena buttons');

    const live = await evalJs(`(() => {
      const bc = window.__bc;
      bc.arena = 2; bc.night = false; bc.mode = 0;
      bc.startMatch();
      return {state: bc.state, t: bc.timeLeft, towers: bc.mapBits().towers, cd: bc.cdLeft};
    })()`);
    assert(live.state === 'play' && live.towers === 6, 'Battlefield match must start on the front lines');
    await new Promise(r => setTimeout(r, 2500));
    const later = await evalJs(`({state: window.__bc.state, cd: window.__bc.cdLeft, on: window.__bc.cdOn})`);
    assert(later.state === 'play' && later.on && later.cd < live.cd, 'Battlefield countdown must run (mover must return its pose)');
    ws.close();
  } finally {
    chrome.kill('SIGKILL');
    srv.close();
  }
}

const tests = [
  ['register', async () => testRegister()],
  ['syntax', async () => testSyntax()],
  ['build', testBuild]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
