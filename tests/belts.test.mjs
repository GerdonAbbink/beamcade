// Conveyor belts of the Factory: they carry you, add to your own speed and lift you to the side decks, same rule offline and online.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMap, physics, createMatch, BOT_NAMES, TICK_DT} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const ARENA = buildMap({seed: 1, arena: 7}).belts.length ? 7 : 8;
const V = +fs.readFileSync(path.join(root, 'sim.js'), 'utf8').match(/const BELT_V = ([\d.]+)/)[1];
const ent = (x, y, z, o = {}) => ({x, y, z, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, ground: true, dashCd: 0, pw: {}, inp: {fwd: 0, side: 0, jump: false, dash: false}, ...o});
const run = (map, e, secs) => { for (let i = 0; i < secs * 60; i++) physics(map, e, TICK_DT); };
const factory = (seed, mode = 0) => buildMap({seed, arena: ARENA, mode});
const floorBelt = map => map.belts.find(b => !b.r && b.dz > 0); // along +z

function testOnlyFactory() {
  for (let a = 0; a < ARENA + 1; a++) assert(buildMap({seed: 1, arena: a}).belts.length === (a === ARENA ? 9 : 0), 'belt count on arena ' + a);
}
function testCarries() {
  const map = factory(5), b = floorBelt(map), e = ent(b.x, 0, b.z - 12); run(map, e, 1);
  assert(Math.abs(e.vz - V) < .1 && Math.abs(e.vx) < .01, 'standing still you ride at belt speed, got ' + e.vz);
  assert(e.z - b.z + 12 > V * .7, 'must have moved along');
  const start = e.z; run(map, e, 8);
  assert(e.z > start && e.z < b.z + b.d / 2 + 2 && Math.abs(e.vz) < .1, 'off the end you come to rest, at ' + e.z);
}
function testRunning() {
  const map = factory(5), b = floorBelt(map);
  const along = ent(b.x, 0, b.z - 13, {yaw: Math.PI, inp: {fwd: 1, side: 0}}), back = ent(b.x, 0, b.z + 13, {yaw: 0, inp: {fwd: 1, side: 0}});
  run(map, along, .8); run(map, back, .8);
  assert(Math.abs(along.vz - 9.5 - V) < .3, 'running along is faster: ' + along.vz);
  assert(Math.abs(back.vz + 9.5 - V) < .3, 'running back still works: ' + back.vz);
}
function testJumpKeepsSpeed() {
  const map = factory(5), b = floorBelt(map), e = ent(b.x, 0, b.z - 13); run(map, e, .8);
  e.inp.jump = true; physics(map, e, TICK_DT); e.inp.jump = false; run(map, e, .2);
  assert(!e.ground && Math.abs(e.vz - V) < .1, 'a jump keeps the belt speed, got ' + e.vz);
  const over = ent(b.x, 2, b.z - 13, {ground: false}); run(map, over, .2);
  assert(over.vz === 0, 'no pull in the air');
}
function testBeside() {
  const map = factory(5);
  for (const b of map.belts) if (!b.r) { const e = b.d > b.w ? ent(b.x - b.w / 2 - .7, 0, b.z - 8) : ent(b.x, 0, b.z - b.d / 2 - .7), x = e.x, z = e.z; run(map, e, .5); assert(Math.hypot(e.x - x, e.z - z) < .01, 'no pull beside a belt'); }
}
function testUpToDeck() {
  for (let seed = 1; seed <= 10; seed++) for (const mode of [0, 5]) {
    const map = factory(seed, mode);
    for (const b of map.belts.filter(q => q.r)) { const e = ent(b.x, .05, b.r.a0 + b.dz * .3); run(map, e, 4); assert(Math.abs(e.y - 3.5) < .05, `seed ${seed}: hands off, the belt ramp must bring you up, stopped at ${e.y}`); }
  }
}
// you can run through every stamping machine, and a jump inside only bumps your head
function testUnderStamps() {
  for (const jump of [false, true]) for (const b of factory(5).belts.filter(q => !q.r)) {
    const map = factory(5), run0 = Math.min(b.d > b.w ? b.d : b.w, 30) / 2 - 1, e = ent(b.x - b.dx * run0, 0, b.z - b.dz * run0, {yaw: Math.atan2(-b.dx, -b.dz), vx: b.dx * 9.5, vz: b.dz * 9.5}); e.inp.fwd = 1;
    let top = 0; for (let i = 0; i < 240; i++) { e.inp.jump = jump && e.ground; physics(map, e, TICK_DT); top = Math.max(top, e.y); if ((e.x - b.x) * b.dx + (e.z - b.z) * b.dz > run0 - 1) break; }
    assert((e.x - b.x) * b.dx + (e.z - b.z) * b.dz > run0 - 1.5, 'stuck on the belt at ' + [e.x, e.z] + (jump ? ' while jumping' : ''));
  }
}
// the main line: from the big door to the hatch in the other wall, hands off, right under the press and over the ring belts
function testMainLine() {
  for (const seed of [1, 2, 3, 4, 5]) for (const mode of [0, 5]) {
    const map = factory(seed, mode), b = map.belts.find(q => q.d === 80), e = ent(0, 0, -39);
    assert(b && b.x === 0 && b.dz === 1, 'main line runs from z -40 to z 40');
    let top = 0; for (let i = 0; i < 17 * 60; i++) { physics(map, e, TICK_DT); top = Math.max(top, e.y); }
    assert(e.z > 39 && Math.abs(e.x) < .1 && top < .1, `seed ${seed} mode ${mode}: the main line must bring you to the hatch, stopped at ${[e.x, e.z]}, top ${top}`);
    // a box of 2 x 2 x 2 fits all the way, so the big event can send some
    for (const q of map.boxes) if (!q.mover && q.max[1] > .1 && q.min[1] < 2.1 && Math.abs(q.min[0] + q.max[0]) / 2 < 40) assert(q.min[0] >= 1 || q.max[0] <= -1 || q.max[2] <= -40 || q.min[2] >= 40, 'in the way of a box on the main line: ' + JSON.stringify(q));
    for (const r of map.ramps) assert(r.axis === 'x' ? Math.min(r.a0, r.a1) > 1.5 || Math.max(r.a0, r.a1) < -1.5 : r.c0 > 1.5 || r.c1 < -1.5, 'ramp on the main line');
  }
}
// both pads beside the main line land you on a deck of the press, and you can jump the gap between the decks without hitting the raised head
function testPress() {
  const map = factory(5);
  for (const p of map.pads.filter(q => Math.abs(q.z) === 11)) { const e = ent(p.x, 0, p.z); run(map, e, 4); assert(Math.abs(e.y - 2.5) < .01 && Math.abs(e.x) > 2, 'pad must land on a deck, got ' + [e.x, e.y, e.z]); }
  for (const s of [1, -1]) { const e = ent(s * 5.4, 2.5, 0, {yaw: s * Math.PI / 2, vx: -s * 9.5, inp: {fwd: 1, side: 0, jump: false, dash: false}}); let top = 0;
    for (let i = 0; i < 40; i++) { e.inp.jump = e.ground && Math.abs(e.x) < 2.6 && e.x * s > 0; physics(map, e, TICK_DT); top = Math.max(top, e.y); }
    run(map, e, .3); assert(e.x * s < -2 && e.y >= 2.49 && top > 3.7, 'jump over the gap, got ' + [e.x, e.y, top]); }
  const r = map.rareSpot; assert(r.y === 2.5 && Math.abs(r.x) > 2.5, 'rare power-up on a deck, got ' + JSON.stringify(r));
}
// bots keep moving and find each other
function testBots() {
  let kills = 0, still = 0, ticks = 0;
  for (const mode of [0, 2]) for (const seed of [3, 11]) {
    const m = createMatch({seed, arena: ARENA, mode}); for (let i = 0; i < 6; i++) m.addPlayer({id: i, name: BOT_NAMES[i], bot: true});
    const last = m.ents.map(() => ({x: 0, z: 0, n: 0}));
    for (let i = 0; i < 60 * 60; i++) { m.step(); m.ents.forEach((e, k) => { const l = last[k]; ticks++; if (!e.alive || Math.hypot(e.x - l.x, e.z - l.z) > 1.5) Object.assign(l, {x: e.x, z: e.z, n: 0}); else if (++l.n > 180) still++; }); }
    kills += m.ents.reduce((n, e) => n + e.deaths, 0);
  }
  assert(kills > 20, 'bots must fight, kills: ' + kills);
  assert(still / ticks < .05, 'bots stand still too much: ' + (still / ticks * 100).toFixed(1) + '%');
}
function testSameRule() {
  const read = f => fs.readFileSync(path.join(root, f), 'utf8'), html = read('index.html'), sim = read('sim.js');
  const cut = (s, a, b) => { const i = s.indexOf(a); return s.slice(i, s.indexOf(b, i)); };
  assert(cut(html, 'const BELT_V', '\n}\n').length > 200 && cut(html, 'const BELT_V', '\n}\n') === cut(sim, 'const BELT_V', '\n}\n'), 'beltAt must be the same in index.html and sim.js');
  const body = s => cut(s, 'const belt = e.ground && !inp.jump', '  if (inp.dash').replace(/map\.belts && /, '').replace('tune.gacc', 'GACC').replace(/map\.belts/g, 'belts').replace(/e\.pos\./g, 'e.').replace(/e\.vel\.([xyz])/g, 'e.v$1').replace(/ if \(e === player\) sfx\.jump\(\);/, '');
  assert(body(html) === body(sim), 'belts in physics() must work the same in index.html and sim.js');
}

let failed = 0;
for (const [name, fn] of [['only-factory', testOnlyFactory], ['carries', testCarries], ['running', testRunning], ['jump-keeps-speed', testJumpKeepsSpeed], ['beside', testBeside], ['up-to-deck', testUpToDeck], ['under-stamps', testUnderStamps], ['main-line', testMainLine], ['press', testPress], ['bots', testBots], ['same-rule', testSameRule]]) {
  try { fn(); console.log('ok  ' + name); } catch (e) { failed++; console.error('fail  ' + name + ': ' + e.message); }
}
if (failed) process.exit(1);
