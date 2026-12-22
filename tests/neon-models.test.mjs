// Neon low-poly models (phase 2): they stay on their hitboxes, face outwards, keep the draw budget in all 4 themes, and leave the rail race course alone.
// (tests/online-models.test.mjs checks that the hitboxes themselves match sim.js.)
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.THREE = THREE;
await import('../lowpoly.js');
const html = fs.readFileSync(process.env.NEON_HTML || path.join(root, 'index.html'), 'utf8');

function assert(cond, msg) { if (!cond) throw new Error(msg); }

// run the real world section of index.html, with the browser parts stubbed out
const from = html.indexOf('// ---------- world ----------'), to = html.indexOf('// ---------- ray tests ----------');
assert(from >= 0 && to > from, 'index.html world section not found');
const ctx = new Proxy({}, {get: (o, k) => k in o ? o[k] : () => ({width: 10, addColorStop() {}}), set: (o, k, v) => { o[k] = v; return true; }});
const flag = () => ({home: new THREE.Vector3(), pos: new THREE.Vector3(), base: new THREE.Object3D()});
const env = {
  THREE, LowPoly: globalThis.LowPoly, window: {LowPoly: globalThis.LowPoly}, V: THREE.Vector3,
  document: {createElement: () => ({getContext: () => ctx})}, canvasTex: () => new THREE.Texture(), glowTex: new THREE.Texture(), hex: () => '#fff',
  scene: {background: new THREE.Color(), fog: {color: new THREE.Color(), near: 0, far: 0}, add() {}},
  touch: true, state: 'menu', gt: 0, ents: [], flags: [null, flag(), flag()], RAD: .4, syncViewport() {}, makeVentFx() {}, makeJetFx() {}, ventFx: null, fanFx: null, jetFx: null, jetFan: null, SOLO: () => false, itemAnn: {boot: 0}
};
const game = new Function(...Object.keys(env), `let mode = 0;\n${html.slice(from, to)}
  const pal = () => neonPalette(THEMES[theme]);
  return {world, towers, themes: Object.keys(THEMES), models: () => ({barrier: neonBarrier(pal()), float: neonFloat(pal(), 1, 6, 1.1), tower: neonTower(pal(), 1, 9, 5), lookout: neonLookout(pal(), 1, 1, -1), ramp: neonRamp(pal(), 1, 10, 5, 4), monolith: neonMonolith(pal(), 1, -1.5, 1.5), mesa: neonMesa(pal(), 1)}),
    build(m, th = 'neon') { arena = 0; theme = th; mode = m; buildArena(); }};`)(...Object.values(env));

function testModelBounds() {
  // hitbox of each model around its own centre: [min, max]; the keel under a float and the mast on a lookout are looks only
  const BOX = {barrier: [[-4, 0, -.6], [4, 1.6, .6]], float: [[-3, -1.12, -3], [3, .5, 3]], tower: [[-4.5, 0, -4.5], [4.5, 5, 4.5]], lookout: [[-1.5, 0, -1.5], [1.5, 2.88, 1.5]], ramp: [[0, 0, -2], [10, 5, 2]], monolith: [[-3, 0, -3], [3, 3.5, 3]], mesa: [[-3, 0, -5], [3, 2, 3]]};
  for (const [name, m] of Object.entries(game.models())) {
    const [lo, hi] = BOX[name], all = new THREE.Box3();
    for (const [g] of [...m.hull, ...m.glow]) { g.computeBoundingBox(); all.union(g.boundingBox); }
    ['x', 'y', 'z'].forEach((a, i) => {
      assert(all.min[a] >= lo[i] - .05 && all.max[a] <= hi[i] + .05, `${name} leaves its hitbox on ${a}: ${all.min[a]}..${all.max[a]}`);
      assert(all.min[a] <= lo[i] + .05 && all.max[a] >= hi[i] - .05, `${name} does not fill its hitbox on ${a}: ${all.min[a]}..${all.max[a]}`);
    });
  }
}

function testFacing() {
  // signed volume of every solid part: negative means the faces point inwards and the part looks hollow
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const [name, m] of Object.entries(game.models())) [...m.hull, ...m.glow].forEach(([geo], n) => {
    if (/Plane|Shape|Ring|Circle/.test(geo.type)) return;
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position; let v = 0;
    for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); v += a.dot(b.cross(c)) / 6; }
    assert(v > 0, `${name} part ${n} (${geo.type}) faces inwards`);
  });
}

function testBudget() {
  for (const th of game.themes) for (let round = 0; round < 5; round++) {
    game.build(0, th);
    let calls = 0, tris = 0;
    game.world.traverse(o => {
      if (!o.isMesh || !o.geometry.attributes.color) return;
      calls++; tris += o.geometry.attributes.position.count / 3 * (o.isInstancedMesh ? o.count : 1);
      assert(!o.geometry.attributes.position.array.some(Number.isNaN), th + ' broken model points');
    });
    if (!round) console.log('  ' + th, 'model draw calls', calls, 'triangles', tris);
    assert(calls === 8, th + ' models should take 8 draw calls (4 per phase), got ' + calls);
    assert(tris > 4000 && tris < 14000, th + ' model triangles ' + tris);
  }
}

function testRaceCourse() {
  // rail race seeds Math.random and three.js draws from it per object, so an extra object before or in layout() moves the towers and breaks saved ghosts
  game.build(5);
  const got = game.towers.map(t => [t.x, t.z, t.h, t.S].map(n => +n.toFixed(3)).join()).join(' ');
  assert(got === RACE, 'rail race towers moved: ' + got);
}
const RACE = '31.609,34.5,5,11 29.458,-29.206,6,10 -29.027,34.5,4,11';

let failed = 0;
for (const [name, fn] of [['model-bounds', testModelBounds], ['facing', testFacing], ['budget', testBudget], ['race-course', testRaceCourse]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
