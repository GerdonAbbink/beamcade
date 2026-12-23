// A ramp is a solid wedge: beams stop at its sides, tall end and slope, same rule offline and online.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMap, createMatch, dirOf, rayWorld} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const near = (a, b) => Math.abs(a - b) < 1e-6;
// point on a ramp: t = 0 foot to 1 top, c = across, y = height
const at = (r, t, c, y) => { const a = r.a0 + (r.a1 - r.a0) * t; return r.axis === 'x' ? {x: a, y, z: c} : {x: c, y, z: a}; };
const shoot = (r, from, to, max = 1e3) => {
  const d = {x: to.x - from.x, y: to.y - from.y, z: to.z - from.z}, len = Math.hypot(d.x, d.y, d.z);
  return rayWorld({boxes: [], ramps: [r]}, from, {x: d.x / len, y: d.y / len, z: d.z / len}, max);
};
function everyRamp(fn) {
  let n = 0;
  for (let arena = 0; arena < 9; arena++) for (let seed = 1; seed <= 4; seed++) for (const r of buildMap({seed, arena, mode: 0}).ramps) { fn(r, `arena ${arena} seed ${seed}`); n++; }
  assert(n > 100, 'too few ramps tried: ' + n);
}

function testSides() {
  everyRamp((r, name) => {
    for (const t of [.3, .6, .95]) for (const f of [.1, .5, .9]) for (const [c, far] of [[r.c0 - 2, r.c1 + 2], [r.c1 + 2, r.c0 - 2]]) {
      const y = r.h * t * f;
      assert(near(shoot(r, at(r, t, c, y), at(r, t, far, y)), 2), name + ': a level beam must stop at the side');
      // a little up or down must not matter
      const s = shoot(r, at(r, t, c, y + .02), at(r, t, far, y - .02));
      assert(s < 2.01, name + ': a tilted beam went into the side');
    }
  });
}
function testBackAndSlope() {
  everyRamp((r, name) => {
    const L = Math.abs(r.a1 - r.a0), c = (r.c0 + r.c1) / 2;
    assert(near(shoot(r, at(r, 1 + 2 / L, c, r.h * .5), at(r, 0, c, r.h * .5)), 2), name + ': the tall end must stop a beam');
    assert(near(shoot(r, at(r, -2 / L, c, r.h * .5), at(r, 1, c, r.h * .5)), 2 + L / 2), name + ': the slope must stop a beam');
    assert(near(shoot(r, at(r, .5, c, r.h * .5 + 3), at(r, .5, c, 0)), 3), name + ': the slope must stop a beam from above');
  });
}
function testMisses() {
  everyRamp((r, name) => {
    const c = (r.c0 + r.c1) / 2;
    assert(shoot(r, at(r, .5, r.c0 - 2, r.h * .5 + .05), at(r, .5, r.c1 + 2, r.h * .5 + .05)) === 1e3, name + ': a beam just over the slope must pass');
    assert(shoot(r, at(r, -.2, r.c0 - .05, .5), at(r, 1.2, r.c0 - .05, .5)) === 1e3, name + ': a beam beside the ramp must pass');
    assert(shoot(r, at(r, .5, c, r.h * .5 + .05), at(r, .5, c, r.h + 5)) === 1e3, name + ': a beam up from the slope must pass');
    // someone standing on the slope can shoot off to the side
    assert(shoot(r, at(r, .5, c, r.h * .5 + 1.6), at(r, .5, r.c1 + 9, r.h * .5 + 1.6)) === 1e3, name + ': a beam from a player on the ramp must pass');
  });
}
// random rays against tiny steps through the wedge
function testAgainstSteps() {
  let q = 7; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647;
  const inside = (r, p) => { const a = r.axis === 'x' ? p.x : p.z, c = r.axis === 'x' ? p.z : p.x, t = (a - r.a0) / (r.a1 - r.a0); return t >= 0 && t <= 1 && c >= r.c0 && c <= r.c1 && p.y >= 0 && p.y <= r.h * t; };
  let hits = 0;
  for (const r of [{axis: 'x', a0: -4, a1: 4, c0: -2, c1: 2, h: 4}, {axis: 'x', a0: 4, a1: -4, c0: -2, c1: 2, h: 4}, {axis: 'z', a0: -4, a1: 4, c0: -2, c1: 2, h: 4}, {axis: 'z', a0: 4, a1: -4, c0: -2, c1: 2, h: 4}]) for (let i = 0; i < 1500; i++) {
    const o = {x: rnd() * 20 - 10, y: rnd() * 6, z: rnd() * 20 - 10}, to = {x: rnd() * 8 - 4, y: rnd() * 4, z: rnd() * 8 - 4};
    if (inside(r, o)) continue;
    const len = Math.hypot(to.x - o.x, to.y - o.y, to.z - o.z), d = {x: (to.x - o.x) / len, y: (to.y - o.y) / len, z: (to.z - o.z) / len};
    let s = 0; while (s < 40 && !inside(r, {x: o.x + d.x * s, y: o.y + d.y * s, z: o.z + d.z * s})) s += .01;
    const got = shoot(r, o, to);
    if (s < 40) { hits++; assert(got <= s + 1e-6 && got > s - .011, `ray ${i}: hit at ${got}, steps say ${s}`); }
    else if (got < 1e3) { const e = 1e-4, a = got + e, p = {x: o.x + d.x * a, y: o.y + d.y * a, z: o.z + d.z * a}, b = got + .011; assert(inside(r, p) || !inside(r, {x: o.x + d.x * b, y: o.y + d.y * b, z: o.z + d.z * b}), `ray ${i}: hit nothing at ${got}`); }
  }
  assert(hits > 1500, 'too few hits: ' + hits);
}
// a real shot in an online match: enemy behind the ramp lives, enemy seen over it dies
function testOnlineShot() {
  for (let arena = 0; arena < 9; arena++) {
    const m = createMatch({seed: 3, arena, mode: 0});
    for (const id of [0, 1]) m.addPlayer({id, name: 'P' + id, bot: false});
    m.map.boxes.length = 0; // only the ramps count here
    const [a, b] = m.ents, r = m.map.ramps.find(q => q.h >= 3);
    const shot = y => {
      Object.assign(a, at(r, .9, r.c0 - 3, y), {alive: true, lock: 0, charge: 1, rare: null, inMatch: true});
      Object.assign(b, at(r, .9, r.c1 + 3, y), {alive: true, prot: 0, pw: {}, rare: null, inMatch: true});
      m.fire(a, dirOf(Math.atan2(a.x - b.x, a.z - b.z), 0));
      return b.alive;
    };
    assert(shot(0), `arena ${arena}: a beam killed someone through a ramp`);
    assert(!shot(r.h + 1), `arena ${arena}: a beam over the ramp must still hit`);
  }
}
function testSameRule() {
  const cut = f => { const s = fs.readFileSync(path.join(root, f), 'utf8'), a = s.indexOf('function rayRamp('); return s.slice(a, s.indexOf('\n}\n', a)); };
  assert(cut('sim.js').length > 300 && cut('index.html') === cut('sim.js'), 'rayRamp() must be the same in index.html and sim.js');
}

let failed = 0;
for (const [name, fn] of [['sides', testSides], ['back-and-slope', testBackAndSlope], ['misses', testMisses], ['against-steps', testAgainstSteps], ['online-shot', testOnlineShot], ['same-rule', testSameRule]]) {
  try { fn(); console.log('ok  ' + name); } catch (e) { failed++; console.error('fail  ' + name + ': ' + e.message); }
}
if (failed) process.exit(1);
