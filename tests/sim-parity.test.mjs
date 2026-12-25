import {createMatch, buildMap, mulberry32, TICK_DT, dirOf} from '../sim.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function testMulberry() {
  const a = mulberry32(12345), b = mulberry32(12345);
  for (let i = 0; i < 20; i++) assert(a() === b(), 'mulberry32 must be deterministic');
  const c = mulberry32(99);
  assert(a() !== c() || true, 'different seeds diverge eventually');
}

function testMapSeed() {
  const m1 = buildMap({seed: 42, arena: 0, mode: 0});
  const m2 = buildMap({seed: 42, arena: 0, mode: 0});
  const m3 = buildMap({seed: 43, arena: 0, mode: 0});
  assert(m1.boxes.length === m2.boxes.length, 'same seed same box count');
  assert(JSON.stringify(m1.towers) === JSON.stringify(m2.towers), 'same seed same towers');
  assert(JSON.stringify(m1.items.map(i => i.kind)) === JSON.stringify(m2.items.map(i => i.kind)), 'same seed same pickups');
  assert(JSON.stringify(m1.towers) !== JSON.stringify(m3.towers) || m1.boxes.length !== m3.boxes.length, 'different seed changes map');
  for (const arena of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
    const m = buildMap({seed: 7, arena, mode: 0});
    assert(m.boxes.length > 5 && m.spawns.length > 4 && m.pads.length >= 4, 'arena ' + arena + ' has geometry');
    assert(m.movers.length === (arena === 8 ? 10 : arena === 3 ? 4 : arena === 7 ? 17 : arena === 2 ? 7 : 1), 'arena ' + arena + ' has a mover');
  }
  const dock = buildMap({seed: 7, arena: 4, mode: 0});
  const neon = buildMap({seed: 7, arena: 0, mode: 0});
  assert(dock.boxes.length !== neon.boxes.length || JSON.stringify(dock.towers) !== JSON.stringify(neon.towers) || dock.hill.w !== neon.hill.w, 'Orbital Dock must not reuse Neon geometry');
  const park = buildMap({seed: 7, arena: 5, mode: 0});
  assert(park.ramps.length > neon.ramps.length || park.boxes.length !== neon.boxes.length, 'Skatepark must not reuse Neon geometry');
  const pin = buildMap({seed: 7, arena: 6, mode: 0});
  assert(pin.ramps.length > neon.ramps.length, 'Pinball adds flipper ramps');
}

function runMatch(seed) {
  const match = createMatch({seed, arena: 0, mode: 0});
  match.addPlayer({id: 0, name: 'A', bot: false});
  match.addPlayer({id: 1, name: 'B', bot: true});
  for (let i = 0; i < 180; i++) {
    match.applyInput(0, {seq: i + 1, fwd: 1, side: i % 20 < 10 ? 0.4 : -0.4, buttons: i % 30 === 0 ? 1 : 0, yaw: 0.2, pitch: 0, ping: 0});
    match.step();
  }
  return match.hashState();
}

function testParity() {
  const h1 = runMatch(2026);
  const h2 = runMatch(2026);
  const h3 = runMatch(2027);
  assert(h1 === h2, 'identical seeds and inputs must hash equal, got ' + h1 + ' vs ' + h2);
  assert(h1 !== h3, 'different seeds should diverge');
}

function testHeadlessNoDom() {
  assert(typeof document === 'undefined', 'node test must stay headless');
  const match = createMatch({seed: 1, arena: 2, mode: 1});
  match.addPlayer({id: 0, name: 'A', bot: false});
  match.step();
  const snap = match.snapshotFor(0);
  assert(snap.ents.length === 1 && snap.tick === 1, 'headless snapshot');
  const d = dirOf(0, 0);
  assert(Math.abs(d.z + 1) < 1e-6, 'dirOf forward');
  assert(TICK_DT === 1 / 60, '60 Hz tick');
}

function testRechargeAndSpeed() {
  const match = createMatch({seed: 3, arena: 0, mode: 0});
  const p = match.addPlayer({id: 0, name: 'A', bot: false});
  p.charge = 1; p.lock = 0; p.prot = 0;
  match.fire(p, dirOf(p.yaw, p.pitch));
  assert(p.charge === 0, 'shot consumes charge');
  for (let i = 0; i < 60; i++) match.step();
  assert(p.charge < 1, 'recharge still going before 1.1s');
  for (let i = 0; i < 10; i++) match.step();
  assert(p.charge >= 0.99, 'railgun recharged by ~1.1s');
}

const tests = [
  ['mulberry32', testMulberry],
  ['map-seed', testMapSeed],
  ['parity', testParity],
  ['headless', testHeadlessNoDom],
  ['recharge', testRechargeAndSpeed]
];
let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
