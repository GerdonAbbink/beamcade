import {encodeHello, encodeInput, encodePing, encodeSnapshot, encodeSnapshotShared, patchSnapshotClient, encodeWelcome, encodePong, decode, C_HELLO, C_INPUT, S_SNAPSHOT, BTN_FIRE, BTN_JUMP} from '../protocol.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function testHello() {
  const buf = encodeHello({name: 'Ada', playerId: 'p1', token: 'tok', room: 'BEAM-7K2', mode: 2});
  const m = decode(buf);
  assert(m.type === C_HELLO, 'hello type');
  assert(m.name === 'Ada' && m.playerId === 'p1' && m.token === 'tok' && m.room === 'BEAM-7K2' && m.mode === 2, 'hello fields');
  assert(m.bots === true && m.privateRoom === false, 'legacy hello keeps bots on');
  assert(m.rfx === 0, 'hello without a look is Flash');
  const look = decode(encodeHello({name: 'Ada', rfx: 2}));
  assert(look.rfx === 2, 'hello carries the shop respawn look');
  const off = decode(encodeHello({name: 'Ada', room: '', mode: 0, bots: false, privateRoom: true}));
  assert(off.bots === false && off.privateRoom === true, 'hello can request a private no-bots room');
}

function testInput() {
  const buf = encodeInput({seq: 9, tick: 40, fwd: 1, side: -1, buttons: BTN_FIRE | BTN_JUMP, yaw: 0.5, pitch: -0.2, ping: 42});
  const m = decode(buf);
  assert(m.type === C_INPUT && m.seq === 9 && m.tick === 40, 'input ids');
  assert(Math.abs(m.fwd - 1) < 0.02 && Math.abs(m.side + 1) < 0.02, 'input axes');
  assert(m.buttons === (BTN_FIRE | BTN_JUMP), 'input buttons');
  assert(Math.abs(m.yaw - 0.5) < 0.001 && Math.abs(m.pitch + 0.2) < 0.001, 'input angles');
  assert(m.ping === 42, 'input ping');
}

function testSnapshot() {
  const snap = {
    tick: 12, lastProcessedSeq: 7, timeLeft: 33.3,
    local: {vx: 3.5, vy: -1.25, vz: 0.75, dashCd: 1.2, onGround: true},
    ents: [{id: 0, x: 1.25, y: 2.5, z: -3.75, yaw: 1.1, pitch: -0.3, flags: 5, charge: 0.5, score: 4, team: 1, deaths: 2, rfx: 3}],
    events: [{kind: 2, a: 0, b: 1, extra: {score: 4}}]
  };
  const m = decode(encodeSnapshot(snap));
  assert(m.type === S_SNAPSHOT && m.tick === 12 && m.lastProcessedSeq === 7, 'snap header');
  assert(Math.abs(m.timeLeft - 33.3) < 0.11, 'snap time');
  assert(m.ents.length === 1 && m.ents[0].id === 0, 'snap ent');
  assert(Math.abs(m.ents[0].x - 1.25) < 0.02 && Math.abs(m.ents[0].z + 3.75) < 0.02, 'snap pos');
  assert(m.ents[0].score === 4 && m.ents[0].deaths === 2, 'snap score');
  assert(m.ents[0].rfx === 3, 'snap carries the shop respawn look');
  assert(m.events.length === 1 && m.events[0].kind === 2 && m.events[0].extra.score === 4, 'snap event');
  assert(Math.abs(m.local.vx - 3.5) < 0.02 && Math.abs(m.local.vy + 1.25) < 0.02 && Math.abs(m.local.vz - 0.75) < 0.02, 'snap local vel');
  assert(Math.abs(m.local.dashCd - 1.2) < 0.002 && m.local.onGround === true, 'snap local dash/ground');
}

function testSharedPatch() {
  const snap = {
    tick: 4, lastProcessedSeq: 0, timeLeft: 10,
    ents: [{id: 1, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, flags: 1, charge: 1, score: 0, team: 0, deaths: 0}],
    events: []
  };
  const shared = encodeSnapshotShared(snap);
  const a = decode(patchSnapshotClient(shared, {lastProcessedSeq: 11, local: {vx: 1, vy: 2, vz: 3, dashCd: 0.5, onGround: false}}));
  const b = decode(patchSnapshotClient(shared, {lastProcessedSeq: 22, local: {vx: -1, vy: 0, vz: 0.5, dashCd: 0, onGround: true}}));
  assert(a.lastProcessedSeq === 11 && b.lastProcessedSeq === 22, 'per-client ack');
  assert(Math.abs(a.local.vx - 1) < 0.02 && Math.abs(b.local.vx + 1) < 0.02, 'per-client vel');
  assert(a.local.onGround === false && b.local.onGround === true, 'per-client ground');
  assert(a.ents[0].id === 1 && b.ents[0].id === 1, 'shared ents survive patch');
}

function testWelcomePong() {
  const w = decode(encodeWelcome({playerId: 'abc', slot: 3, room: 'r1', code: 'BEAM-7K2', mode: 1, arena: 2, seed: 99, tickHz: 60, snapHz: 30}));
  assert(w.playerId === 'abc' && w.slot === 3 && w.code === 'BEAM-7K2' && w.seed === 99 && w.arena === 2, 'welcome');
  const ping = encodePing(123456);
  assert(decode(ping).t === 123456, 'ping');
  const pong = decode(encodePong(123456, 18));
  assert(pong.t === 123456 && pong.ping === 18, 'pong');
}

const tests = [
  ['hello', testHello],
  ['input', testInput],
  ['snapshot', testSnapshot],
  ['shared-patch', testSharedPatch],
  ['welcome-pong', testWelcomePong]
];
let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
