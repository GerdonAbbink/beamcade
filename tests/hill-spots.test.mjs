// King of the hill: no part of a floor hill spot may lie under a ramp, and index.html and sim.js must pick the same spots.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMap, onRamp} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NAMES = ['Neon', 'Playroom', 'Battlefield', 'Rooftops', 'Orbital Dock', 'Skatepark', 'Pinball', 'Kitchen', 'Factory'];
const ROUNDS = 400;
function assert(cond, msg) { if (!cond) throw new Error(msg); }

function testClear() {
  for (let arena = 0; arena < 9; arena++) for (let i = 1; i <= ROUNDS; i++) {
    const seed = i * 7919, map = buildMap({seed, arena, mode: 4}), label = `${NAMES[arena]} seed ${seed}`;
    assert(map.hills[0] === map.hill, label + ': the middle comes first');
    assert(map.hills.length >= 3, label + ': the hill needs at least two floor spots to move to, got ' + (map.hills.length - 1));
    for (const h of map.hills.slice(1)) for (const r of map.ramps) {
      // on purpose not onRamp(): overlap of the two rectangles, worked out from the ramp's corners
      const xs = r.axis === 'x' ? [r.a0, r.a1] : [r.c0, r.c1], zs = r.axis === 'x' ? [r.c0, r.c1] : [r.a0, r.a1];
      const w = Math.min(h.x + h.w / 2, Math.max(...xs)) - Math.max(h.x - h.w / 2, Math.min(...xs));
      const d = Math.min(h.z + h.d / 2, Math.max(...zs)) - Math.max(h.z - h.d / 2, Math.min(...zs));
      assert(w <= 1e-9 || d <= 1e-9, `${label}: hill spot ${h.x}, ${h.z} is ${Math.round(w * d / h.w / h.d * 100)}% under a ramp`);
    }
  }
}

function testOnRamp() {
  for (const [a0, a1] of [[10, 16], [16, 10]]) {
    const r = {axis: 'x', a0, a1, c0: -2, c1: 2, h: 4}, q = {...r, axis: 'z'};
    assert(onRamp(r, 7, 0, 4, 3) && !onRamp(r, 5, 0, 4, 3) && onRamp(r, 13, 4, 4, 3) && !onRamp(r, 13, 6, 4, 3), 'ramp along x');
    assert(onRamp(q, 0, 8, 4, 3) && !onRamp(q, 0, 6, 4, 3) && onRamp(q, 5, 13, 4, 3) && !onRamp(q, 7, 13, 4, 3), 'ramp along z');
  }
}

function testSameRule() {
  const read = f => fs.readFileSync(path.join(root, f), 'utf8');
  const cut = (s, from, to) => { const a = s.indexOf(from); assert(a >= 0, 'missing: ' + from); return s.slice(a, s.indexOf(to, a)); };
  const page = read('index.html'), sim = read('sim.js');
  assert(cut(page, 'function onRamp(', '\n}') === cut(sim, 'function onRamp(', '\n}'), 'onRamp must be the same in index.html and sim.js');
  const rule = s => cut(s, 'for (const [x, z] of hillSpots(arena, plan))', 'hills.push(') + cut(s, 'const hillSpots =', '\n');
  assert(rule(page) === rule(sim), 'the hill spot rule must be the same in index.html and sim.js');
}

testClear();
testOnRamp();
testSameRule();
console.log('hill spots ok');
