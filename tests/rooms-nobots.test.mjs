// Custom rooms / local matches can run with 0 bots: no spawn, no backfill.
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {RoomManager} from '../server/rooms.js';
import {createMatch, MATCH} from '../sim.js';
import {
  encodeHello, decode, toArrayBuffer, S_WELCOME, S_SNAPSHOT, FL_BOT
} from '../protocol.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const require = createRequire(path.join(root, 'server/package.json'));
const {WebSocket} = require('ws');

function assert(cond, msg) { if (!cond) throw new Error(msg); }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function fakeWs() {
  return {readyState: 1, close() {}, send() {}};
}

function botSeats(room) {
  return room.seats.filter(s => s && s.bot).length;
}
function humanSeats(room) {
  return room.seats.filter(s => s && s.human).length;
}
function botEnts(room) {
  return room.match.ents.filter(e => e.bot).length;
}

function testParseUi() {
  assert(/id="bots"[^>]*min="0"/.test(html), 'local bot slider must allow 0');
  assert(/id="bots"[^>]*min="0"/.test(html) && /id="custPlay"/.test(html), 'host customize bot count missing');
  assert(/s\.botCount != null/.test(html), 'botCount 0 must persist from localStorage');
  assert(/botCount === 0 \? 'None'/.test(html), '0 bots should label as None');
}

function testRoomNoBots() {
  const rooms = new RoomManager();
  try {
    const room = rooms.createRoom({mode: 0, privateRoom: true, bots: false});
    assert(room.bots === false, 'room stores bots:false');
    assert(rooms.publicInfo(room).bots === false, 'publicInfo exposes bots:false');

    const a = {ws: fakeWs(), name: 'Solo', playerId: 'solo-1'};
    const seatA = rooms.join(room, a);
    assert(seatA && seatA.human, 'solo human joins');
    assert(humanSeats(room) === 1, 'one human');
    assert(botSeats(room) === 0 && botEnts(room) === 0, 'no bots spawned for 1 human, bots=' + botSeats(room));

    const b = {ws: fakeWs(), name: 'Duo', playerId: 'duo-1'};
    const seatB = rooms.join(room, b);
    assert(seatB && seatB.human && seatB.id !== seatA.id, 'second human joins empty seat');
    assert(humanSeats(room) === 2, 'two humans');
    assert(botSeats(room) === 0 && botEnts(room) === 0, 'pure PvP stays at 0 bots');

    rooms.leave(b, true);
    assert(humanSeats(room) === 1, 'one human remains');
    assert(botSeats(room) === 0 && botEnts(room) === 0, 'leave must not backfill bots');

    for (let i = 0; i < 30; i++) room.match.step();
    const snap = room.match.snapshotFor(seatA.id);
    assert(snap.ents.length === 1 && snap.ents[0].id === seatA.id, 'snapshot is the remaining human');
    assert(!(snap.ents[0].flags & FL_BOT), 'remaining ent is human');
    assert(snap.timeLeft > 0 && snap.timeLeft <= MATCH, 'match timer still running');
  } finally {
    rooms.stop();
  }
}

function testRoomDefaultBots() {
  const rooms = new RoomManager();
  try {
    const room = rooms.createRoom({mode: 0, privateRoom: true});
    assert(room.bots !== false, 'default private room keeps bots');
    const a = {ws: fakeWs(), name: 'Fill', playerId: 'fill-1'};
    rooms.join(room, a);
    assert(botSeats(room) >= 1, 'default room backfills bots, bots=' + botSeats(room));
    assert(humanSeats(room) === 1, 'one human in default room');
  } finally {
    rooms.stop();
  }
}

function testSimZeroBots() {
  const match = createMatch({seed: 9, arena: 0, mode: 0});
  const p = match.addPlayer({id: 0, name: 'Solo', bot: false});
  assert(match.ents.length === 1 && !p.bot, 'solo human, 0 bots');
  p.alive = false; p.respT = 0.05;
  for (let i = 0; i < 10; i++) match.step();
  assert(p.alive, 'solo human respawns with 0 bots');
  const limit = Math.ceil(MATCH * 60) + 4;
  for (let i = 0; i < limit && !match.ended; i++) match.step();
  assert(match.ended, 'timer ends a 0-bot match');
  const snap = match.snapshotFor(0);
  assert(snap.ents.length === 1 && snap.timeLeft <= 0, 'end snapshot still has the human');

  const ls = createMatch({seed: 3, arena: 1, mode: 3});
  ls.addPlayer({id: 0, name: 'Solo', bot: false});
  for (let i = 0; i < 20; i++) ls.step();
  assert(!ls.ended && ls.ents.length === 1, 'last standing with 1 human / 0 bots does not crash or instantly end');
}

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
  ws.send(encodeHello({
    name: extra.name, playerId: extra.playerId || '', token: '',
    room: extra.room || '', mode: extra.mode ?? 0,
    bots: extra.bots, privateRoom: extra.privateRoom
  }));
  return waitMsg(ws, m => m.type === S_WELCOME, 5000);
}

async function latestSnap(ws, ms = 3000) {
  return waitMsg(ws, m => m.type === S_SNAPSHOT, ms);
}

async function testHttpWsNoBots() {
  const port = 19000 + Math.floor(Math.random() * 1000);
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

    const off = await fetch(base + '/rooms', {
      method: 'POST', headers: {'content-type': 'application/json'},
      body: JSON.stringify({mode: 0, bots: false})
    }).then(r => r.json());
    assert(off.ok && off.bots === false && /^BEAM-[A-Z0-9]{3}$/.test(off.code), 'HTTP create bots:false');

    const listed = await fetch(base + '/rooms/' + off.code).then(r => r.json());
    assert(listed.ok && listed.bots === false, 'GET room reports bots:false');

    const a = await openWs('ws://127.0.0.1:' + port + '/ws');
    const wa = await hello(a, {name: 'Solo', playerId: 'nb-solo', room: off.code, mode: 0});
    assert(wa.code === off.code, 'joined no-bots private room');
    let snap = await latestSnap(a);
    assert(snap.ents.filter(e => e.flags & FL_BOT).length === 0, '1 human snapshot has 0 bots');
    assert(snap.ents.some(e => e.id === wa.slot), 'human present');
    assert(snap.timeLeft > 0, 'timer present');

    const b = await openWs('ws://127.0.0.1:' + port + '/ws');
    const wb = await hello(b, {name: 'Pvp', playerId: 'nb-pvp', room: off.code, mode: 0});
    assert(wb.room === wa.room && wb.slot !== wa.slot, 'second human joins no-bots room');
    snap = await latestSnap(a);
    assert(snap.ents.filter(e => e.flags & FL_BOT).length === 0, '2 humans still 0 bots');
    assert(snap.ents.filter(e => !(e.flags & FL_BOT)).length === 2, 'two humans in snapshot');

    b.close();
    await sleep(400);
    snap = await latestSnap(a);
    assert(snap.ents.filter(e => e.flags & FL_BOT).length === 0, 'disconnect does not backfill bots');

    const max0 = await fetch(base + '/rooms', {
      method: 'POST', headers: {'content-type': 'application/json'},
      body: JSON.stringify({mode: 0, maxBots: 0})
    }).then(r => r.json());
    assert(max0.ok && max0.bots === false, 'maxBots:0 disables bots');

    const fillOff = await fetch(base + '/rooms', {
      method: 'POST', headers: {'content-type': 'application/json'},
      body: JSON.stringify({mode: 0, botFill: false})
    }).then(r => r.json());
    assert(fillOff.ok && fillOff.bots === false, 'botFill:false disables bots');

    const on = await fetch(base + '/rooms', {
      method: 'POST', headers: {'content-type': 'application/json'},
      body: JSON.stringify({mode: 0})
    }).then(r => r.json());
    assert(on.ok && on.bots !== false, 'default create keeps bots');
    const c = await openWs('ws://127.0.0.1:' + port + '/ws');
    await hello(c, {name: 'Fill', playerId: 'nb-fill', room: on.code, mode: 0});
    const snapOn = await latestSnap(c);
    assert(snapOn.ents.filter(e => e.flags & FL_BOT).length >= 1, 'default private room still backfills');

    const d = await openWs('ws://127.0.0.1:' + port + '/ws');
    const wd = await hello(d, {name: 'WsCreate', playerId: 'nb-ws', mode: 0, bots: false, privateRoom: true});
    assert(wd.code && /^BEAM-/.test(wd.code), 'WS hello can create private room');
    const snapWs = await latestSnap(d);
    assert(snapWs.ents.filter(e => e.flags & FL_BOT).length === 0, 'WS-created no-bots room has 0 bots');

    a.close(); c.close(); d.close();
  } finally {
    child.kill('SIGTERM');
    await sleep(200);
    try { child.kill('SIGKILL'); } catch (e) {}
  }
}

const tests = [
  ['ui', testParseUi],
  ['room-nobots', testRoomNoBots],
  ['room-default-bots', testRoomDefaultBots],
  ['sim-zero-bots', testSimZeroBots],
  ['http-ws', testHttpWsNoBots]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
