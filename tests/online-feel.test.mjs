// Online feel: what the server tells you about yourself and others, names in a full room, and your own gun run ahead of the server.
import {createMatch, RECHARGE, SPAWNLOCK, TICK_DT, BTN_FIRE} from '../sim.js';
import {encodeSnapshotShared, patchSnapshotClient, encodeMatch, decode, S_MATCH, FL_GHOST, FL_SHIELD} from '../protocol.js';
import {predictGun, moveState, moveEvents, firstSeen, restoreLocalPhysics} from '../mp-sync.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }

// a match with player 0 (you) and what a client of it would know after a snapshot
function clientOf(match, id) {
  const loc = match.localPhysics(id);
  const snap = decode(patchSnapshotClient(encodeSnapshotShared(match.snapshotFor(-1)), {lastProcessedSeq: loc.lastSeq, local: loc}));
  return {snap, me: snap.ents.find(e => e.id === id)};
}

function testFlags() {
  const m = createMatch({seed: 1, arena: 0, mode: 0});
  const a = m.addPlayer({id: 0, name: 'A'}), b = m.addPlayer({id: 1, name: 'B'});
  let f = clientOf(m, 0).snap.ents[1].flags;
  assert(!(f & FL_GHOST) && !(f & FL_SHIELD), 'no power-up, no flags');
  b.pw = {ghost: 3, shield: true}; a.pw = {speed: 8, over: 2};
  const {snap} = clientOf(m, 0);
  f = snap.ents[1].flags;
  assert(f & FL_GHOST && f & FL_SHIELD, 'ghost and shield reach other players');
  assert(!(snap.ents[0].flags & (FL_GHOST | FL_SHIELD)), 'only on the one who has them');
  assert(Math.abs(snap.local.speed - 8) < .07 && snap.local.over, 'own speed boost and overcharge arrive, got ' + snap.local.speed);
  a.pw = {speed: .01};
  assert(clientOf(m, 0).snap.local.speed > 0, 'the last bit of boost is not rounded away');
}

function testSpeedBoost() {
  // you run with a speed boost, your screen is 6 ticks ahead of the last snapshot
  const srv = createMatch({seed: 3, arena: 0, mode: 0}), cl = createMatch({seed: 3, arena: 0, mode: 0});
  const s = srv.addPlayer({id: 0, name: 'A'}), c = cl.addPlayer({id: 0, name: 'A'});
  s.x = -30; s.y = 0; s.z = 0; s.pw = {speed: 8}; s.lock = 0; // the wait after a spawn is over, you can move
  const inp = {fwd: 1, side: 0, buttons: 0, yaw: Math.PI, pitch: 0};
  let seq = 1;
  const run = n => { for (let i = 0; i < n; i++) { srv.queueInput(0, {...inp, seq: seq++}); srv.step(); } };
  run(20);
  const {snap, me} = clientOf(srv, 0);
  restoreLocalPhysics(c, me, snap.local); c.alive = true; c.pw = {speed: snap.local.speed};
  cl.syncToTick(snap.tick);
  for (let i = 0; i < 12; i++) { c.yaw = inp.yaw; c.inp.fwd = 1; cl.predictLocal(c); }
  run(12);
  const off = Math.hypot(c.x - s.x, c.z - s.z);
  assert(off < .05, 'boosted run matches the server, off by ' + off.toFixed(3));
}

function testNames() {
  const names = Array.from({length: 8}, (_, id) => ({id, name: 'Long player name ' + id, bot: id > 1}));
  const buf = encodeMatch({seed: 4294967295, arena: 6, mode: 0, code: 'BEAM-ABC', slot: 3, names});
  const d = decode(buf);
  assert(d.type === S_MATCH && d.info.names.length === 8 && d.info.names[7].name === 'Long player name 7', 'all 8 names arrive');
}

function testGun() {
  // fires on the same tick as the server
  const m = createMatch({seed: 5, arena: 0, mode: 0}), s = m.addPlayer({id: 0, name: 'A'});
  const c = {alive: true, charge: 1, pw: {}}, lock = m.tick + Math.ceil(SPAWNLOCK / TICK_DT);
  let seq = 1; const srv = [], cl = [];
  for (let i = 0; i < 300; i++) {
    m.queueInput(0, {seq: seq++, fwd: 0, side: 0, buttons: BTN_FIRE, yaw: 0, pitch: 1.2});
    m.step();
    if (m.snapshotFor(-1).events.some(e => e.kind === 1)) srv.push(m.tick);
    if (predictGun(c, true, m.tick, lock, TICK_DT, RECHARGE)) cl.push(m.tick);
  }
  assert(srv.length >= 3, 'server shot ' + srv.length);
  assert(srv.length === cl.length && srv.every((t, i) => Math.abs(t - cl[i]) <= 1), 'same shots: ' + srv + ' / ' + cl);
  assert(!predictGun({alive: false, charge: 1}, true, 999, 0, TICK_DT, RECHARGE), 'the dead do not shoot');
}

function testMoves() {
  const base = {alive: true, ground: true, dashCd: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0};
  const ev = (a, b) => moveEvents({...base, ...a}, {...base, ...b}).join();
  assert(ev({}, {ground: false, vy: 7.8}) === 'jump', 'jump');
  assert(ev({}, {ground: false, vy: 2.1, dashCd: 2.2, vx: 12}) === 'dash', 'dash');
  assert(ev({ground: false, vy: -14}, {ground: false, vy: 18}) === 'pad', 'pad');
  assert(ev({}, {x: 30}) === 'portal', 'portal');
  assert(ev({ground: false, vy: -12}, {}) === '', 'landing is quiet');
  assert(ev({}, {ground: false, vy: -.4}) === '', 'walking off an edge is quiet');
  assert(ev({alive: false}, {x: 30}) === '', 'a respawn is not a portal');
  // the real thing
  const m = createMatch({seed: 7, arena: 0, mode: 0}), e = m.addPlayer({id: 0, name: 'A'}), got = [];
  for (let i = 0; i < 120; i++) { const a = moveState(e); m.queueInput(0, {seq: i + 1, fwd: 0, side: 0, buttons: i === 60 ? 1 : 0, yaw: 0, pitch: 0}); m.step(); got.push(...moveEvents(a, moveState(e))); }
  assert(got.join() === 'jump', 'one jump, one sound: ' + got);
}

function testDouble() {
  const seen = new Set();
  assert(firstSeen(seen, {kind: 2, tick: 10, a: 1, b: 2}) && !firstSeen(seen, {kind: 2, tick: 10, a: 1, b: 2}), 'same event twice shows once');
  assert(firstSeen(seen, {kind: 2, tick: 90, a: 1, b: 2}), 'a later kill on the same player shows');
}

for (const t of [testFlags, testSpeedBoost, testNames, testGun, testMoves, testDouble]) { t(); console.log('ok', t.name); }
