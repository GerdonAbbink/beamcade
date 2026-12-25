// Fixed things on every map: no pad, power-up or start spot in a ramp, a wall, a belt or the way of a moving platform, and no platform through a wall.
import {buildMap, ITEM_R, RARE_R, RAD, HGT} from '../sim.js';

const NAMES = ['Neon', 'Playroom', 'Battlefield', 'Rooftops', 'Orbital Dock', 'Skatepark', 'Pinball', 'Kitchen', 'Factory'];
const ROUNDS = 60, PAD_R = 1.6; // a pad works within 1.6 of its middle
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const far = (x0, x1, z0, z1, x, z) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
const boxFar = (b, x, z) => far(b.min[0], b.max[0], b.min[2], b.max[2], x, z);
const rampRect = r => { const a = [Math.min(r.a0, r.a1), Math.max(r.a0, r.a1)], c = [r.c0, r.c1]; return r.axis === 'x' ? [...a, ...c] : [...c, ...a]; };
const solids = map => map.boxes.filter(b => !b.mover);
const floorSpots = map => [
  ...map.pads.map(p => ['pad', p.x, 0, p.z, PAD_R]),
  ...map.items.map(i => ['power-up ' + i.kind, i.x, i.y, i.z, ITEM_R]),
  ['rare power-up', map.rareSpot.x, map.rareSpot.y, map.rareSpot.z, RARE_R],
  ...map.spawns.map(s => ['start spot', s[0], s[2] || 0, s[1], RAD])
];
function rounds(modes, fn) {
  for (let arena = 0; arena < 9; arena++) for (const mode of modes) for (let i = 1; i <= (mode === 5 ? 5 : ROUNDS); i++) {
    const seed = i * 7919; fn(buildMap({seed, arena, mode}), `${NAMES[arena]} mode ${mode} seed ${seed}`, arena, mode);
  }
}

function testSpotsFree() {
  rounds([0, 1], (map, label) => {
    const walls = solids(map);
    for (const [what, x, y, z, r] of floorSpots(map)) {
      for (const b of walls) assert(!(b.max[1] > y + .05 && b.min[1] < y + HGT && boxFar(b, x, z) < r), `${label}: ${what} at ${x}, ${z} is in a box at ${b.x}, ${b.z}`);
      if (y < .1) for (const q of map.ramps) assert(far(...rampRect(q), x, z) >= r, `${label}: ${what} at ${x}, ${z} is in a ramp`);
      if (y < .1 && what !== 'pad') for (const b of map.belts) assert(far(b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2, x, z) >= r, `${label}: ${what} at ${x}, ${z} is on a belt`);
      if (what === 'start spot') for (const p of map.pads) assert(y > 1 || Math.hypot(p.x - x, p.z - z) >= PAD_R + RAD, `${label}: ${what} at ${x}, ${z} is on a pad`);
    }
  });
}

function testRacePads() {
  rounds([5], (map, label) => { for (const p of map.pads) for (const q of map.ramps) assert(far(...rampRect(q), p.x, p.z) >= PAD_R, `${label}: pad at ${p.x}, ${p.z} is in a ramp`); });
}

function testPlatforms() {
  // only the towers and the shuffled cover change with the seed, so a few rounds are enough here
  for (let arena = 0; arena < 9; arena++) for (const mode of [0, 5]) for (const seed of [1, 2, 3, 4, 5, 6]) {
    const map = buildMap({seed, arena, mode}), label = `${NAMES[arena]} mode ${mode} seed ${seed}`, walls = solids(map), spots = mode === 5 ? [] : floorSpots(map);
    for (const m of map.movers) if (!m.box && !m.press && !m.toast) for (let t = 0; t < 130; t += .1) {
      const p = m.fn(t), x0 = p.x - m.w / 2, x1 = p.x + m.w / 2, z0 = p.z - m.d / 2, z1 = p.z + m.d / 2;
      for (const b of walls) assert(!(x0 < b.max[0] - .01 && x1 > b.min[0] + .01 && z0 < b.max[2] - .01 && z1 > b.min[2] + .01 && p.y - m.h < b.max[1] - .01 && p.y > b.min[1] + .01), `${label}: the platform goes through a box at ${b.x}, ${b.z}`);
      for (const [what, x, y, z, r] of spots) assert(!(p.y > y + .1 && p.y - m.h < y + HGT && far(x0, x1, z0, z1, x, z) < r), `${label}: the platform goes over the ${what} at ${x}, ${z}`);
    }
  }
}

function testHills() {
  rounds([4], (map, label) => { for (const h of map.hills.slice(1)) for (const p of map.pads) assert(far(h.x - h.w / 2, h.x + h.w / 2, h.z - h.d / 2, h.z + h.d / 2, p.x, p.z) >= PAD_R, `${label}: a pad is in the hill at ${h.x}, ${h.z}`); });
}

// room for a player (1.1 wide) to walk up to the foot of every ramp
function testRampFeet() {
  rounds([0, 1], (map, label) => {
    const walls = solids(map);
    for (const r of map.ramps) {
      const up = Math.sign(r.a1 - r.a0), m = (r.c0 + r.c1) / 2, a = r.a0 - up * 1.1, [x, z] = r.axis === 'x' ? [a, m] : [m, a];
      for (const b of walls) if (Math.max(b.w, b.d) < 80) assert(!(b.max[1] > .6 && b.min[1] < HGT && boxFar(b, x, z) < 1), `${label}: a box at ${b.x}, ${b.z} blocks the foot of a ramp`);
    }
  });
}

let failed = 0;
for (const [name, fn] of [['spots-free', testSpotsFree], ['race-pads', testRacePads], ['platforms', testPlatforms], ['hills', testHills], ['ramp-feet', testRampFeet]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
