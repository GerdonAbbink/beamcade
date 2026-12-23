// Tight spots: no tower or ramp leaves a slot a player cannot walk through, on any map (G, 2026-12-23). Rail race keeps its old course.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMap, physics, RAD, TICK_DT} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NAMES = ['Neon', 'Playroom', 'Battlefield', 'Rooftops', 'Orbital Dock', 'Skatepark', 'Pinball', 'Kitchen', 'Factory'];
const WALL = 40, ROOM = 2 * RAD + .4; // a player is 2 x RAD wide, plus room for bad aim
function assert(cond, msg) { if (!cond) throw new Error(msg); }
// outer side of a tower's ramp, measured to the arena wall next to it
const slot = r => WALL - Math.max(Math.abs(r.c0), Math.abs(r.c1));
const isTower = (map, b) => map.towers.some(t => t.x === b.x && t.z === b.z && t.S === b.w && b.min[1] === 0);

function testNoThinSlots() {
  let flush = 0;
  for (let arena = 0; arena < NAMES.length; arena++) for (let seed = 1; seed <= 600; seed++) {
    const map = buildMap({seed, arena}), label = `${NAMES[arena]}, seed ${seed}`;
    // parts too high to step over: towers and ramps, against every other solid part
    const solids = map.boxes.slice(1).filter(b => !b.mover && b.min[1] < 1.5 && b.max[1] > .65).map(b => ({x0: b.min[0], x1: b.max[0], z0: b.min[2], z1: b.max[2], own: isTower(map, b)}));
    for (const r of map.ramps) {
      const foot = r.a0 + (r.a1 - r.a0) * .65 / r.h, lo = Math.min(foot, r.a1), hi = Math.max(foot, r.a1);
      solids.push(r.axis === 'x' ? {x0: lo, x1: hi, z0: r.c0, z1: r.c1, own: true} : {x0: r.c0, x1: r.c1, z0: lo, z1: hi, own: true});
    }
    for (const a of solids) if (a.own) for (const b of solids) if (a !== b) {
      const gx = Math.max(a.x0 - b.x1, b.x0 - a.x1), gz = Math.max(a.z0 - b.z1, b.z0 - a.z1), gap = Math.max(gx, gz);
      assert(gap < .02 || gap >= ROOM || Math.min(gx, gz) > -.3, `${label}: slot of ${gap.toFixed(2)} at ${a.x0.toFixed(1)}, ${a.z0.toFixed(1)}`);
    }
    if (map.towers.some(t => Math.max(Math.abs(t.x), Math.abs(t.z)) + t.S / 2 > WALL - .01)) flush++;
  }
  assert(flush > 500, 'towers against the wall must still happen');
}

// walk in beside the ramp, between it and the wall, up to the tower and back out
function testWalkPast() {
  let walked = 0;
  for (let arena = 0; arena < NAMES.length; arena++) for (let seed = 1; seed <= 200; seed++) {
    const map = buildMap({seed, arena});
    map.towers.forEach((t, i) => {
      const r = map.ramps.filter(q => Math.abs(q.h - t.h) < 1e-9 && Math.abs(Math.abs(q.a1 - (q.axis === 'x' ? t.x : t.z)) - t.S / 2) < 1e-6 && (q.c0 + q.c1) / 2 * (q.axis === 'x' ? t.sz : t.sx) > 0)[0];
      if (!r || slot(r) > 2.01) return;
      const c = Math.sign(r.c0) * (WALL - slot(r) / 2), up = Math.sign(r.a1 - r.a0), foot = r.a0 - up, top = r.a1 - up * 1.2, at = (a, b) => r.axis === 'x' ? [a, b] : [b, a];
      for (const [from, to] of [[at(foot, c), at(top, c)], [at(top, c), at(foot, c)]]) {
        const e = {x: from[0], y: 0, z: from[1], vx: 0, vy: 0, vz: 0, yaw: Math.atan2(from[0] - to[0], from[1] - to[1]), pitch: 0, ground: false, dashCd: 0, pw: {}, inp: {fwd: 1, side: 0, jump: false, dash: false}};
        let near = 99;
        for (let k = 0; k < 300 && near >= .5; k++) { physics(map, e, TICK_DT); near = Math.min(near, Math.hypot(e.x - to[0], e.z - to[1])); }
        assert(near < .5, `${NAMES[arena]}, seed ${seed}, tower ${i}: stuck beside the ramp, ${near.toFixed(1)} short`);
      }
      walked++;
    });
  }
  assert(walked > 100, 'only ' + walked + ' slots walked');
}

// rail race: same ramps as before, some of them close to the wall, so saved ghosts fit
function testRaceKept() {
  let close = 0;
  for (let seed = 1; seed <= 300; seed++) if (buildMap({seed, arena: 0, mode: 5}).ramps.some(r => slot(r) < 1.1)) close++;
  assert(close > 5, 'rail race ramps moved');
}

function testSameRule() {
  const rule = f => fs.readFileSync(path.join(root, f), 'utf8').match(/const off = (.*?), sc/)[1].replace(/rnd|rng/, 'r');
  assert(rule('sim.js') === rule('index.html'), 'the ramp rule must be the same in index.html and sim.js');
}

let failed = 0;
for (const [name, fn] of [['no-thin-slots', testNoThinSlots], ['walk-past', testWalkPast], ['race-kept', testRaceKept], ['same-rule', testSameRule]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
process.exit(failed ? 1 : 0);
