// Rooftops helicopter: two colours on (almost) the same plane flicker, from far away most of all (G saw this). Faces that look the same way must lie .029 or more apart where they overlap.
// Other page: node tests/helicopter-flicker.test.mjs path/to/index.html
import fs from 'node:fs';
import * as THREE from 'three';

const html = fs.readFileSync(process.argv[2] || new URL('../index.html', import.meta.url), 'utf8'), GAP = .029;
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function cut(from, to) {
  const a = html.indexOf(from), b = html.indexOf(to, a);
  assert(a >= 0 && b > a, 'index.html is missing ' + from);
  return html.slice(a, b) + to;
}
const model = new Function('THREE', 'const V = THREE.Vector3, night = false;\n' + [
  cut('const LAMP_OFF', '\n'), cut('const ROOF = {', '\n'), cut('const roofBox', '\n'), cut('function roofRod', '\n}\n'), cut('const dockBox', '\n'), cut('const dockTop', '\n'),
  cut('const dockFace', '\n'), cut('const dockSide', '\n'), cut('function dockSlab', '\n}\n'), cut('const dockTurn', '\n'), cut('const HELI_COL', '\n'), cut('function heliModel', '\n}\n'),
].join('') + 'return heliModel();')(THREE);
const LEAFTOP = +(html.match(/const LEAFTOP = ([.\d]+);/) || [0, .5])[1];

// all triangles, in place as makeHeli() puts them with the floor shut
const tris = [];
function add(name, list, at) {
  list.forEach(([geo, color], part) => {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(at), p = g.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      const t = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(p, i + k)), n = t[1].clone().sub(t[0]).cross(t[2].clone().sub(t[0]));
      if (n.length() < 1e-6) continue;
      n.normalize(); tris.push({t, n, d: n.dot(t[0]), color, id: name + part});
    }
  });
}
const at = (x, y, z, turn = 0) => new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z);
add('hull', model.hull, at(0, 0, 0)); add('glow', model.glow, at(0, 0, 0)); add('blades', model.blades, at(0, 4.24, 0)); add('tail', model.tail, at(-7, 3.6, .16));
for (const s of [1, -1]) add('leaf' + s + ' ', model.leaves, at(0, LEAFTOP, s * 1.9, s > 0 ? 0 : Math.PI));

// how much two triangles cover each other, seen along n
function shared(a, b, n) {
  const [u, v] = Math.abs(n.x) > .7 ? ['y', 'z'] : Math.abs(n.y) > .7 ? ['x', 'z'] : ['x', 'y'], flat = t => t.map(p => [p[u], p[v]]);
  const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]), q = flat(b);
  if (side(...q) < 0) q.reverse();
  let poly = flat(a), area = 0;
  for (let i = 0; i < 3; i++) {
    const next = [];
    poly.forEach((p, j) => {
      const r = poly[(j + 1) % poly.length], s = side(q[i], q[(i + 1) % 3], p), e = side(q[i], q[(i + 1) % 3], r);
      if (s >= 0) next.push(p);
      if (s * e < 0) next.push([0, 1].map(k => p[k] + (r[k] - p[k]) * s / (s - e)));
    });
    poly = next;
  }
  poly.forEach((p, j) => { const r = poly[(j + 1) % poly.length]; area += p[0] * r[1] - r[0] * p[1]; });
  return Math.abs(area / 2);
}
const bad = new Set();
for (let i = 0; i < tris.length; i++) for (let j = i + 1; j < tris.length; j++) {
  const a = tris[i], b = tris[j];
  if (a.color === b.color || a.id === b.id || a.n.dot(b.n) < .9995 || Math.abs(a.d - b.d) >= GAP) continue;
  if (shared(a.t, b.t, a.n) > .0005) bad.add(`${a.id} and ${b.id}, ${Math.abs(a.d - b.d).toFixed(3)} apart`);
}
assert(tris.length > 400, 'too few faces checked: ' + tris.length);
assert(!bad.size, 'colours too close: ' + [...bad].join('; '));
console.log('ok  no two colours of the helicopter lie on each other');
