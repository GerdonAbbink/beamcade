// Playroom stairs: two colours on the same side of a stair flicker (G saw this on the bunk bed and bookcase steps). Steps may only meet, never overlap.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.THREE = THREE;
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function cut(from, to) {
  const a = html.indexOf(from), b = html.indexOf(to, a);
  assert(a >= 0 && b > a, 'index.html is missing ' + from);
  return html.slice(a, b);
}
const {plan1, room} = new Function('THREE', 'const PLANS = [];\n' + cut('PLANS[1] = rnd', '\n};\n') + '\n};\n' + cut('function playStepCut(', '// draws the toys on the hitboxes') + '\nreturn {plan1: PLANS[1], room: playPlanRoom};')(THREE);

// every side face of every upright box: where it lies, which way it looks, what it covers
function sides(parts) {
  const out = [];
  for (const [geo, color] of parts) {
    geo.computeBoundingBox(); const {min, max} = geo.boundingBox;
    for (const [n, u] of [['x', 'z'], ['z', 'x']]) for (const s of ['min', 'max']) {
      out.push({n, s, at: (s === 'min' ? min : max)[n], u0: min[u], u1: max[u], y0: min.y, y1: max.y, color});
    }
  }
  return out;
}
let checked = 0;
for (let seed = 1; seed <= 24; seed++) {
  let a = seed * 7919;
  const plan = plan1(() => (a = (a * 16807) % 2147483647) / 2147483647), list = sides(room(plan).matte);
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const p = list[i], q = list[j];
    if (p.n !== q.n || p.s !== q.s || p.color === q.color || Math.abs(p.at - q.at) > .004) continue;
    const w = Math.min(p.u1, q.u1) - Math.max(p.u0, q.u0), h = Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0);
    assert(w < .002 || h < .002, `seed ${seed}: colours ${p.color.toString(16)} and ${q.color.toString(16)} share a side at ${p.n} ${p.at.toFixed(2)}, ${w.toFixed(2)} x ${h.toFixed(2)}`);
  }
  checked += list.length;
}
assert(checked > 24 * 100, 'too few faces checked: ' + checked);
console.log('ok  playroom stairs share no side');
