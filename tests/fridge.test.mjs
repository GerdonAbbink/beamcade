// The fridge event of the Kitchen: both doors open, ice cubes slide out, stop and stay as cover. Same clock and same rules offline and online.
import fs from 'node:fs';
import {buildMap, buildNav, createMatch, matchEvent, eventStart, rayWorld, ICE, iceSize, BOT_NAMES, RAD, HGT, EVENTS} from '../sim.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const K = 7, is = (s, k) => matchEvent(K, 0, s, null).k === k, seeds = k => Array.from({length: 4000}, (_, i) => i + 1).filter(s => is(s, k));
const yes = seeds('fridge'), no = seeds('')[0], S = eventStart(180);
const cubes = map => map.movers.filter(m => m.ice), mid = m => [(m.b.min[0] + m.b.max[0]) / 2, (m.b.min[2] + m.b.max[2]) / 2];
const place = (map, t) => { for (const m of map.movers) { const p = m.fn(t); m.b.min = [p.x - m.w / 2, p.y - m.h, p.z - m.d / 2]; m.b.max = [p.x + m.w / 2, p.y, p.z + m.d / 2]; } };
const match = (seed, opts = {}) => createMatch({seed, arena: K, mode: 0, ...opts});
function at(seed, t, put, opts) {
  const m = match(seed, opts); while (m.gt < t) m.step(); // nobody in yet, or the match could end first
  const e = m.addPlayer({id: 0, name: 'A', bot: false}); m.addPlayer({id: 1, name: 'B', bot: false}); Object.assign(m.ents[1], {x: -34, y: 5, z: 34});
  Object.assign(e, {vx: 0, vy: 0, vz: 0, lock: 0, prot: 0, ground: true, alive: true, ...put}); return {m, e};
}

// every lane is clear with room for a player beside it, the cubes never touch each other, and both sides are the same turned round
function testLanes() {
  let full = 0; const list = yes.slice(0, 150);
  for (const seed of list) {
    const {map} = match(seed), L = map.ice.lanes, c = cubes(map); assert(c.length === 8 && L.length === 8, 'eight cubes');
    const n = L.filter(Boolean).length; assert(n >= 4, `seed ${seed}: only ${n} cubes`); full += n === 8;
    const solids = map.boxes.filter(b => !b.mover && b.max[1] > .3 && b.min[1] < 2.2 && Math.abs(b.min[0] + b.max[0]) < 80 && Math.abs(b.min[2] + b.max[2]) < 80);
    for (let i = 0; i < 8; i += 2) assert(!L[i] === !L[i + 1] && (!L[i] || ['x0', 'z0', 'x1', 'z1'].every(k => Math.abs(L[i][k] + L[i + 1][k]) < 1e-9)), 'mirrored');
    for (let t = S; t < S + 12; t += .1) {
      place(map, t); const on = c.filter(m => m.b.max[1] > 0);
      on.forEach((m, i) => {
        const gap = b => Math.max(m.b.min[0] - b.max[0], b.min[0] - m.b.max[0], m.b.min[2] - b.max[2], b.min[2] - m.b.max[2]);
        for (const b of solids) assert(gap(b) > 2 * RAD, `seed ${seed}: no room beside a cube at ${mid(m)}`);
        for (const q of on.slice(i + 1)) assert(gap(q.b) > (t > S + 11 ? 2 * RAD : 0), `seed ${seed}: two cubes too close`);
      });
    }
    // where they stay: not on a jump pad, a spawn, a power-up or a flag
    for (const m of c) if (m.b.max[1] > 0) { const [x, z] = mid(m); for (const p of [...map.pads, ...map.items, ...map.spawns.filter(s => !s[2]).map(([x, z]) => ({x, z}))]) assert(Math.hypot(p.x - x, p.z - z) > 2.4, `seed ${seed}: on a spot that must stay free`); }
  }
  console.log(`    all 8 cubes in ${full} of ${list.length} rounds`); assert(full / list.length > .85, 'most rounds have all of them');
}
function testClock() {
  for (const len of [180, 90]) {
    const {map} = match(yes[0], {matchLen: len}), s = eventStart(len), rest = {};
    for (let t = 0; t <= len; t += .25) { place(map, t); cubes(map).forEach((m, i) => {
      if (t <= s + ICE.first) assert(m.b.max[1] < 0, 'not before the doors open');
      if (t > s + 12 && map.ice.lanes[i]) { assert(m.b.max[1] === iceSize(i)[1] && Math.abs(m.b.min[1]) < 1e-9, 'on the floor'); rest[i] ??= String(mid(m)); assert(rest[i] === String(mid(m)), 'they stay till the end'); }
    }); }
  }
  for (const [seed, mode] of [[no, 0], [yes[0], 5]]) { const m = match(seed, {mode}); assert(m.map.ice.start === null, 'no event, no ice'); place(m.map, 120); assert(cubes(m.map).every(c => c.b.max[1] < 0), 'no cubes'); }
  assert(cubes(buildMap({seed: 1, arena: K, mode: 5})).length === 0, 'none in a rail race');
  for (const a of [0, 1, 8]) assert(cubes(buildMap({seed: 1, arena: a})).length === 0, 'only in the Kitchen');
}
function testBeams() {
  const {map} = match(yes[0]); place(map, 120);
  cubes(map).forEach((m, i) => { if (!map.ice.lanes[i]) return; const [x, z] = mid(m), h = iceSize(i)[1];
    assert(Math.abs(rayWorld(map, {x: x + m.w / 2 + 1, y: h * .8, z}, {x: -1, y: 0, z: 0}, 3) - 1) < .01 && rayWorld(map, {x: x + m.w / 2 + 1, y: h + .1, z}, {x: -1, y: 0, z: 0}, 2) === 2, 'a cube stops beams, over it you can shoot'); });
}
const go = (i, u) => S + ICE.first + (i >> 1) * ICE.gap + u;
// on top you ride along to where it stops; in front of it you get pushed along, never thrown and never inside it or a wall
function testRide() {
  for (const seed of yes.slice(0, 12)) for (const i of [2, 3]) {
    const {m, e} = at(seed, go(i, .5), {}), c = cubes(m.map)[i], [x, z] = mid(c), l = m.map.ice.lanes[i];
    Object.assign(e, {x, y: c.b.max[1], z}); for (let k = 0; k < 400; k++) m.step();
    assert(e.alive && Math.abs(e.y - iceSize(i)[1]) < .05 && Math.hypot(e.x - l.x1, e.z - l.z1) < .5, `seed ${seed}: you ride along: ${[e.x, e.y, e.z]} to ${[l.x1, l.z1]}`);
  }
}
function testPush() {
  for (const seed of yes.slice(0, 25)) for (const i of [0, 3]) for (const off of [-1.2, 0, .8]) for (const run of [0, 1, 2]) { // 2 = right against the door when the cube comes out
    const {m, e} = at(seed, go(i, run === 2 ? 0 : .35), {}), l = m.map.ice.lanes[i], L = Math.hypot(l.x1 - l.x0, l.z1 - l.z0), dx = (l.x1 - l.x0) / L, dz = (l.z1 - l.z0) / L, c = cubes(m.map)[i], [x, z] = mid(c);
    Object.assign(e, {x: x + dx * 4 - dz * off, y: 0, z: z + dz * 4 + dx * off, yaw: Math.atan2(dx, dz)}); let far = 0;
    if (run === 2) Object.assign(e, {x: l.x0 + off, z: Math.sign(l.z0) * 39.45}); else e.z = Math.max(-38, Math.min(38, e.z));
    for (let k = 0; k < 300; k++) {
      e.inp.fwd = run === 1 ? 1 : 0; const px = e.x, pz = e.z; m.step(); far = Math.max(far, Math.hypot(e.x - px, e.z - pz)); assert(e.alive, 'a cube never kills');
      for (const b of m.map.boxes) assert(!(e.x + RAD > b.min[0] + .02 && e.x - RAD < b.max[0] - .02 && e.z + RAD > b.min[2] + .02 && e.z - RAD < b.max[2] - .02 && e.y < b.max[1] - .02 && e.y + HGT > b.min[1] + .02), `seed ${seed} cube ${i} off ${off}: inside something at ${[e.x, e.y, e.z]}`);
    }
    assert(far < .6, `seed ${seed} cube ${i} off ${off} run ${run}: thrown ${far}`);
  }
}
// your own screen online moves you the same way as the host does
function testGuess() {
  for (const [i, top] of [[3, true], [0, false]]) {
    const {m, e} = at(yes[0], go(i, .4), {}), c = cubes(m.map)[i], [x, z] = mid(c), l = m.map.ice.lanes[i], L = Math.hypot(l.x1 - l.x0, l.z1 - l.z0);
    Object.assign(e, top ? {x, y: c.b.max[1], z} : {x: x + (l.x1 - l.x0) / L * 4, y: 0, z: z + (l.z1 - l.z0) / L * 4});
    const g = match(yes[0]), q = g.addPlayer({id: 0, name: 'A', bot: false}); g.syncToTick(m.tick); Object.assign(q, {x: e.x, y: e.y, z: e.z, vx: 0, vy: 0, vz: 0, lock: 0, ground: true, alive: true});
    for (let k = 0; k < 240; k++) { m.step(); g.predictLocal(q); }
    assert(Math.hypot(e.x - q.x, e.y - q.y, e.z - q.z) < .01, 'host and guest agree: ' + [e.x, e.y, e.z, q.x, q.y, q.z]);
  }
}
// bots: no route and no strolling spot goes through a cube that lies there, and they get stuck no more than without cubes
function testBots() {
  for (const seed of yes.slice(0, 6)) {
    const {map} = match(seed), nav = buildNav(map);
    map.ice.lanes.forEach((l, i) => { if (!l) return; const n = nav.nodeAt(l.x1, 0, l.z1); assert(!n || Math.max(Math.abs(n.x - l.x1), Math.abs(n.z - l.z1)) > iceSize(i)[0] / 2 || n.y > 3, 'no floor spot inside a cube');
      const f = nav.field({x: l.x1 + 2.6, y: 0, z: l.z1}), a = nav.nodeAt(l.x1 - 2.6, 0, l.z1); assert(f.dist[a.i] < 14, 'a short way round: ' + f.dist[a.i]);
      for (const p of map.waypoints) assert(Math.max(Math.abs(p.x - l.x1), Math.abs(p.z - l.z1)) >= iceSize(i)[0] / 2 + 1.2, 'strolling spot in a cube'); });
  }
  const run = (seed, mode) => {
    const m = match(seed, {mode, maxScore: 99}); while (m.gt < S + 12) m.step();
    for (let i = 0; i < 6; i++) m.addPlayer({id: i, name: BOT_NAMES[i], bot: true, team: 1 + i % 2});
    const still = m.ents.map(() => ({x: 0, z: 0, n: 0})); let stuck = 0; const N = 40 * 60;
    for (let i = 0; i < N; i++) { m.step(); m.ents.forEach((e, k) => { const l = still[k]; if (!e.alive || Math.hypot(e.x - l.x, e.z - l.z) > 1.5) Object.assign(l, {x: e.x, z: e.z, n: 0}); else if (++l.n > 300) stuck++; }); }
    return stuck / (N * 6);
  };
  for (const mode of [0, 1, 2, 3, 4]) { const a = run(yes[mode], mode), b = run(seeds('')[mode], mode); console.log(`    mode ${mode}: stuck ${(a * 100).toFixed(1)}% with cubes, ${(b * 100).toFixed(1)}% without`); assert(a < Math.max(.08, b + .05), `mode ${mode}: bots get stuck`); }
}
function testPage() {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert(html.includes("if (evLive === 'fridge') iceStart();") && html.includes('ice.start = eventStart(roundLen); ice.lanes = iceLanes(arena, layoutSeed, {boxes, ramps, pads, portals, spawns, plan});'), 'offline: the same lanes as sim.js');
  assert(html.includes("'Fridge opening': 'fridge'") && html.includes('"fridge":"'), 'voice clip'); assert(EVENTS[K].includes('fridge'), 'in the table');
}

let failed = 0;
for (const [name, fn] of [['lanes', testLanes], ['clock', testClock], ['beams', testBeams], ['ride', testRide], ['push', testPush], ['guess', testGuess], ['bots', testBots], ['page', testPage]]) {
  try { fn(); console.log('ok  ' + name); } catch (e) { failed++; console.error('fail  ' + name + ': ' + e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
