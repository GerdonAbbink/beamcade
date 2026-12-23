import {createMatch, INPUT_Q_MAX, BTN_JUMP, BTN_DASH, BTN_FIRE, TICK_DT} from '../sim.js';
import {encodeSnapshot, decode} from '../protocol.js';
import {
  lerpYaw, lerpPitch, shouldHardSnap, easeRecon, interpTick, findSnapPair,
  restoreLocalPhysics, boardSignature, reconDist, RECON_SNAP_M
} from '../mp-sync.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function testQueueAck() {
  const match = createMatch({seed: 1, arena: 0, mode: 0});
  const p = match.addPlayer({id: 0, name: 'A', bot: false});
  match.queueInput(0, {seq: 1, fwd: 1, side: 0, buttons: 0, yaw: 0, pitch: 0, ping: 0});
  match.queueInput(0, {seq: 2, fwd: 1, side: 0, buttons: 0, yaw: 0, pitch: 0, ping: 0});
  match.queueInput(0, {seq: 3, fwd: 0, side: 1, buttons: 0, yaw: 0.2, pitch: 0, ping: 0});
  assert(p.inputQ.length === 3, 'queued 3 inputs, got ' + p.inputQ.length);
  assert(p.lastSeq === 0, 'ack stays 0 until simulated');
  match.step();
  assert(p.lastSeq === 1, 'ack advances to simulated seq 1, got ' + p.lastSeq);
  assert(p.inputQ.length === 2, 'one input consumed per tick');
  match.step();
  assert(p.lastSeq === 2, 'ack 2');
  match.step();
  assert(p.lastSeq === 3, 'ack 3');
  const snap = match.snapshotFor(0);
  assert(snap.lastProcessedSeq === 3, 'snapshot ack is last simulated seq');
}

function testEdgePreserve() {
  const match = createMatch({seed: 2, arena: 0, mode: 0});
  const p = match.addPlayer({id: 0, name: 'A', bot: false});
  p.charge = 1; p.lock = 0; p.prot = 0; p.dashCd = 0;
  for (let i = 1; i <= INPUT_Q_MAX; i++) {
    match.queueInput(0, {seq: i, fwd: 0, side: 0, buttons: 0, yaw: 0, pitch: 0, ping: 0});
  }
  assert(p.inputQ.length === INPUT_Q_MAX, 'queue filled');
  match.queueInput(0, {seq: INPUT_Q_MAX + 1, fwd: 0, side: 0, buttons: BTN_FIRE | BTN_DASH | BTN_JUMP, yaw: 0, pitch: 0, ping: 0});
  assert(p.inputQ.length === INPUT_Q_MAX, 'queue stays capped');
  const kept = p.inputQ.reduce((b, inp) => b | inp.buttons, 0);
  assert(kept & BTN_FIRE, 'overflow keeps fire edge');
  assert(kept & BTN_DASH, 'overflow keeps dash edge');
  // drain until the merged edge is simulated
  let sawDash = false, sawFire = false;
  for (let i = 0; i < INPUT_Q_MAX + 1; i++) {
    match.step();
    if (p.dashCd > 0) sawDash = true;
    if (p.charge < 1) sawFire = true;
  }
  assert(sawDash, 'dash survived queue overflow');
  assert(sawFire, 'fire survived queue overflow');
}

function testDupDrop() {
  const match = createMatch({seed: 3, arena: 0, mode: 0});
  const p = match.addPlayer({id: 0, name: 'A', bot: false});
  assert(match.queueInput(0, {seq: 5, fwd: 1, side: 0, buttons: 0, yaw: 0, pitch: 0}) === true, 'first seq accepted');
  assert(match.queueInput(0, {seq: 5, fwd: 0, side: 0, buttons: BTN_FIRE, yaw: 0, pitch: 0}) === false, 'dup seq dropped');
  assert(match.queueInput(0, {seq: 4, fwd: 0, side: 0, buttons: 0, yaw: 0, pitch: 0}) === false, 'old seq dropped');
  assert(p.inputQ.length === 1, 'dup did not enqueue');
}

function testSnapshotLocalAndRestore() {
  const match = createMatch({seed: 4, arena: 0, mode: 0});
  const p = match.addPlayer({id: 0, name: 'A', bot: false});
  match.queueInput(0, {seq: 1, fwd: 1, side: 0, buttons: BTN_JUMP, yaw: 0.3, pitch: -0.1, ping: 0});
  match.step();
  p.vx = 4.25; p.vy = 2.5; p.vz = -1.75; p.dashCd = 1.1; p.ground = false;
  const snap = match.snapshotFor(0);
  const decoded = decode(encodeSnapshot(snap));
  assert(Math.abs(decoded.local.vx - 4.25) < 0.02, 'snap vx');
  assert(Math.abs(decoded.local.vy - 2.5) < 0.02, 'snap vy');
  assert(Math.abs(decoded.local.vz + 1.75) < 0.02, 'snap vz');
  assert(Math.abs(decoded.local.dashCd - 1.1) < 0.002, 'snap dashCd');
  assert(decoded.local.onGround === false, 'snap onGround');
  const ghost = {x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, ground: true, dashCd: 0};
  restoreLocalPhysics(ghost, decoded.ents[0], decoded.local);
  assert(Math.abs(ghost.vx - decoded.local.vx) < 1e-9, 'restore vx');
  assert(ghost.ground === false, 'restore ground');
  assert(Math.abs(ghost.dashCd - decoded.local.dashCd) < 1e-9, 'restore dashCd');
}

function testReplayAfterRestore() {
  const match = createMatch({seed: 5, arena: 0, mode: 0});
  const p = match.addPlayer({id: 0, name: 'A', bot: false});
  p.lock = 0; // the wait after a spawn is over, you can move
  const inputs = [];
  for (let i = 1; i <= 8; i++) {
    const inp = {seq: i, fwd: 1, side: 0, buttons: i === 3 ? BTN_JUMP : 0, yaw: 0.1, pitch: 0, ping: 0};
    inputs.push(inp);
    match.queueInput(0, inp);
    match.step();
  }
  const snap = match.snapshotFor(0);
  const auth = {x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz};
  // rewind local prediction to snapshot, restore physics, replay later inputs
  const replay = createMatch({seed: 5, arena: 0, mode: 0});
  const e = replay.addPlayer({id: 0, name: 'A', bot: false});
  restoreLocalPhysics(e, snap.ents[0], snap.local);
  e.alive = true;
  replay.syncToTick(snap.tick);
  // snapshot already includes all 8 inputs; replay none and compare restored pose
  assert(reconDist(e.x, e.y, e.z, auth.x, auth.y, auth.z) < 0.03, 'restored pos matches auth');
  assert(Math.abs(e.vx - snap.local.vx) < 1e-9, 'restored vx');
  // now simulate extra unacked inputs on both
  const extra = {seq: 9, fwd: 0, side: 1, buttons: BTN_DASH, yaw: 0.4, pitch: 0, ping: 0};
  match.queueInput(0, extra); match.step();
  e.yaw = extra.yaw; e.pitch = extra.pitch;
  e.inp.fwd = extra.fwd; e.inp.side = extra.side; e.inp.jump = false; e.inp.dash = true;
  replay.predictLocal(e);
  assert(reconDist(e.x, e.y, e.z, match.ents[0].x, match.ents[0].y, match.ents[0].z) < 0.08, 'replay dash stays close');
}

function testYawWrap() {
  const a = 3.0, b = -3.0;
  const mid = lerpYaw(a, b, 0.5);
  const naive = a + (b - a) * 0.5;
  assert(Math.abs(naive) < 0.1, 'naive lerp crosses zero the long way');
  assert(Math.abs(Math.abs(mid) - Math.PI) < 0.2, 'yaw wrap takes short path, got ' + mid);
  const p = lerpPitch(-0.4, 0.2, 0.5);
  assert(Math.abs(p + 0.1) < 1e-9, 'pitch lerps linearly');
}

function testReconSmooth() {
  assert(!shouldHardSnap(0.4), 'small error eases');
  assert(shouldHardSnap(RECON_SNAP_M + 0.01), 'large error snaps');
  const eased = easeRecon({x: 1, y: 0, z: 0}, 0);
  assert(Math.abs(eased.x - 1) < 1e-9, 'ease starts at full error');
  const half = easeRecon({x: 1, y: 0, z: 0}, 50);
  assert(Math.abs(half.x - 0.5) < 1e-9, 'ease halfway at 50ms');
  const done = easeRecon({x: 1, y: 0, z: 0}, 100);
  assert(Math.abs(done.x) < 1e-9, 'ease done at 100ms');
}

function testTickInterp() {
  assert(interpTick(10, 60, 30, 2) === 6, '2 snaps at 30Hz is 4 ticks');
  const snaps = [
    {snap: {tick: 4, ents: []}},
    {snap: {tick: 6, ents: []}},
    {snap: {tick: 8, ents: []}}
  ];
  const pair = findSnapPair(snaps, 7);
  assert(pair.a.snap.tick === 6 && pair.b.snap.tick === 8, 'pair brackets render tick');
  assert(Math.abs(pair.k - 0.5) < 1e-9, 'midpoint k');
}

function testBoardSig() {
  const a = boardSignature([{id: 0, score: 1, deaths: 0, team: 0, flags: 1}], {0: {name: 'A'}});
  const b = boardSignature([{id: 0, score: 1, deaths: 0, team: 0, flags: 1}], {0: {name: 'A'}});
  const c = boardSignature([{id: 0, score: 2, deaths: 0, team: 0, flags: 1}], {0: {name: 'A'}});
  assert(a === b, 'same roster same sig');
  assert(a !== c, 'score change new sig');
}

function testMoversPredict() {
  const match = createMatch({seed: 7, arena: 0, mode: 0});
  const p = match.addPlayer({id: 0, name: 'A', bot: false});
  match.syncToTick(30);
  const m0 = match.map.movers[0];
  const x0 = m0.last.x, z0 = m0.last.z;
  p.x = m0.last.x; p.y = m0.b.max[1]; p.z = m0.last.z; p.ground = true; p.vx = p.vy = p.vz = 0;
  match.predictLocal(p);
  const m1 = match.map.movers[0];
  const moved = Math.hypot(m1.last.x - x0, m1.last.z - z0);
  assert(moved > 0.001, 'predictLocal steps movers');
}

function testSnapHzConst() {
  assert(TICK_DT === 1 / 60, 'tick dt');
}

const tests = [
  ['queue-ack', testQueueAck],
  ['edge-preserve', testEdgePreserve],
  ['dup-drop', testDupDrop],
  ['snap-local-restore', testSnapshotLocalAndRestore],
  ['replay-restore', testReplayAfterRestore],
  ['yaw-wrap', testYawWrap],
  ['recon-smooth', testReconSmooth],
  ['tick-interp', testTickInterp],
  ['board-sig', testBoardSig],
  ['movers-predict', testMoversPredict],
  ['tick-dt', testSnapHzConst]
];
let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
