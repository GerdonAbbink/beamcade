import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {
  encodeHello, encodeInput, encodePing, decode, toArrayBuffer,
  S_WELCOME, S_SNAPSHOT, S_PONG, BTN_FIRE, FL_ALIVE, EV_KILL
} from '../protocol.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'server/package.json'));
const {WebSocket} = require('ws');

function assert(cond, msg) { if (!cond) throw new Error(msg); }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function waitMsg(ws, pred, ms = 4000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout waiting for ws message')), ms);
    const on = data => {
      try {
        const msg = decode(toArrayBuffer(data));
        if (pred(msg)) { clearTimeout(t); ws.off('message', on); resolve(msg); }
      } catch (e) {}
    };
    ws.on('message', on);
  });
}

function openWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
}

async function hello(ws, extra) {
  ws.send(encodeHello({name: extra.name, playerId: extra.playerId || '', token: '', room: extra.room || '', mode: extra.mode ?? 0}));
  return waitMsg(ws, m => m.type === S_WELCOME, 5000);
}

async function latestSnap(ws, ms = 3000) {
  return waitMsg(ws, m => m.type === S_SNAPSHOT, ms);
}

function aimAt(from, to) {
  const dx = to.x - from.x, dy = (to.y + 1.1) - (from.y + 1.6), dz = to.z - from.z;
  const hd = Math.hypot(dx, dz) || 1e-6;
  return {yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, hd)};
}

async function main() {
  const port = 18000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, ['index.js'], {
    cwd: path.join(root, 'server'),
    env: {...process.env, PORT: String(port), HOST: '127.0.0.1', ALLOWED_ORIGINS: '*'},
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let boot = '';
  child.stdout.on('data', d => { boot += d; });
  child.stderr.on('data', d => { boot += d; });
  const base = 'http://127.0.0.1:' + port;
  try {
    let health = null;
    for (let i = 0; i < 40; i++) {
      try { health = await fetch(base + '/health').then(r => r.json()); if (health && health.ok) break; } catch (e) {}
      await sleep(100);
    }
    assert(health && health.ok, 'health failed: ' + boot);
    assert(health.tickHz === 60 && health.snapHz === 30, 'health rates tick=' + health.tickHz + ' snap=' + health.snapHz);

    const mm = await fetch(base + '/matchmake', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({mode: 0})}).then(r => r.json());
    assert(mm.ok && mm.ws, 'matchmake');

    const priv = await fetch(base + '/rooms', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({mode: 0})}).then(r => r.json());
    assert(priv.ok && /^BEAM-[A-Z0-9]{3}$/.test(priv.code), 'private room code ' + priv.code);

    // Quick Play: two clients
    const a = await openWs('ws://127.0.0.1:' + port + '/ws');
    const wa = await hello(a, {name: 'Alpha', playerId: 'alpha-1', mode: 0});
    const b = await openWs('ws://127.0.0.1:' + port + '/ws');
    const wb = await hello(b, {name: 'Bravo', playerId: 'bravo-1', mode: 0});
    assert(wa.slot !== wb.slot, 'two humans get different slots');
    assert(wa.room === wb.room, 'quick play joins the same open room');

    a.send(encodePing(Date.now() >>> 0));
    const pong = await waitMsg(a, m => m.type === S_PONG, 2000);
    assert(pong.type === S_PONG, 'pong');

    await sleep(1000); // nobody moves in the first 0.8 s after a spawn
    let snapA = await latestSnap(a);
    const me0 = snapA.ents.find(e => e.id === wa.slot);
    assert(me0, 'snapshot has local player');
    const x0 = me0.x, z0 = me0.z;
    for (let i = 1; i <= 40; i++) {
      a.send(encodeInput({seq: i, tick: i, fwd: 1, side: 0, buttons: 0, yaw: me0.yaw, pitch: 0, ping: 20}));
      await sleep(16);
    }
    snapA = await latestSnap(a);
    const me1 = snapA.ents.find(e => e.id === wa.slot);
    const moved = Math.hypot(me1.x - x0, me1.z - z0);
    assert(moved > 0.4, 'movement sync, moved ' + moved);

    // wait out spawn protection (3s) + lock
    await sleep(3400);
    snapA = await latestSnap(a);
    const shooter = snapA.ents.find(e => e.id === wa.slot);
    const target = snapA.ents.find(e => e.id === wb.slot);
    assert(shooter && target, 'both humans in snapshot');
    const aim = aimAt(shooter, target);
    let killed = false, score = shooter.score;
    for (let i = 41; i <= 90; i++) {
      a.send(encodeInput({seq: i, tick: i, fwd: 0, side: 0, buttons: BTN_FIRE, yaw: aim.yaw, pitch: aim.pitch, ping: 20}));
      const snap = await latestSnap(a, 1500);
      const s = snap.ents.find(e => e.id === wa.slot);
      const t = snap.ents.find(e => e.id === wb.slot);
      if ((snap.events || []).some(ev => ev.kind === EV_KILL) || (s && s.score > score) || (t && !(t.flags & FL_ALIVE))) {
        killed = true; score = s ? s.score : score; break;
      }
      await sleep(40);
    }
    assert(killed, 'railgun shot should kill or score');

    // private room join by code
    const c = await openWs('ws://127.0.0.1:' + port + '/ws');
    const wc = await hello(c, {name: 'Cody', playerId: 'cody-1', room: priv.code, mode: 0});
    assert(wc.code === priv.code, 'joined private code');
    const d = await openWs('ws://127.0.0.1:' + port + '/ws');
    const wd = await hello(d, {name: 'Dana', playerId: 'dana-1', room: priv.code, mode: 0});
    assert(wd.room === wc.room, 'second client joins private room');

    // disconnect + bot backfill: drop Bravo, remaining room still snapshots with bots
    const botsBefore = snapA.ents.filter(e => e.flags & 4).length;
    b.close();
    await sleep(400);
    a.send(encodeInput({seq: 200, tick: 200, fwd: 0, side: 0, buttons: 0, yaw: 0, pitch: 0, ping: 10}));
    const after = await latestSnap(a);
    const botsAfter = after.ents.filter(e => e.flags & 4).length;
    assert(botsAfter >= 1, 'bot backfill after disconnect, bots=' + botsAfter + ' before=' + botsBefore);
    assert(after.ents.some(e => e.id === wa.slot), 'remaining human still in snapshot');

    a.close(); c.close(); d.close();
    console.log('ok  e2e');
  } finally {
    child.kill('SIGTERM');
    await sleep(200);
    try { child.kill('SIGKILL'); } catch (e) {}
  }
}

main().then(() => { console.log('1 passed'); }).catch(e => { console.error('fail  e2e: ' + e.stack); process.exit(1); });
