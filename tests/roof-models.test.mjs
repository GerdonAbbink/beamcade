// Rooftops low-poly models (phase 2): they stay on their hitboxes, face outwards, and leave the rail race course alone.
// (tests/online-models.test.mjs checks that the hitboxes themselves match sim.js.)
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.THREE = THREE;
await import('../lowpoly.js');
const html = fs.readFileSync(process.env.ROOF_HTML || path.join(root, 'index.html'), 'utf8');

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
  return {world, towers, boxes, stairs: roofStairHouse, billboard: roofBillboard, shed: roofShed, build(m) { arena = 3; mode = m; buildArena(); }};`)(...Object.values(env));

const TOWERS = [];
for (let i = 0; i < 4; i++) for (const h of [3, 4, 7]) for (const S of [8, 11]) for (const look of [false, true]) TOWERS.push({S, h, i, sx: [1, -1, 1, -1][i], sz: [1, -1, -1, 1][i], look});
const models = () => [
  ...TOWERS.map(t => ({name: 'stairs ' + JSON.stringify(t), m: game.stairs(t), half: [t.S / 2, t.S / 2], top: t.h})),
  {name: 'billboard', m: game.billboard([0, 3]), half: [3, 3], top: 6}, {name: 'shed', m: game.shed(), half: [2.5, 6], top: 3.5}];

function testBounds() {
  for (const {name, m, half, top} of models()) {
    const all = new THREE.Box3();
    for (const [g] of [...m.hull, ...m.glow]) {
      g.computeBoundingBox(); const b = g.boundingBox; all.union(b);
      // only thin see-through parts may leave the hitbox: mast, rail, floodlight arms; walls and roofs may not
      const big = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) > 1.3 && b.max.y - b.min.y > .1;
      if (big && !/stairs.*"look":true/.test(name)) assert(b.max.y <= top + .001, `${name} has a big part above its top: ${b.max.y}`);
    }
    for (const [a, h] of [['x', half[0]], ['z', half[1]]]) {
      const lim = name === 'billboard' ? .9 : .13;
      assert(all.max[a] <= h + lim && all.min[a] >= -h - lim, `${name} leaves its hitbox on ${a}: ${all.min[a]}..${all.max[a]}`);
      assert(all.max[a] >= h - .02 && all.min[a] <= -h + .02, `${name} does not fill its hitbox on ${a}`);
    }
    assert(all.min.y > -.001 && all.min.y < .01, name + ' must stand on the floor');
  }
}

function testFacing() {
  // signed volume of every solid part: negative means the faces point inwards and the part looks hollow
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const {name, m} of models()) [...m.hull, ...m.glow].forEach(([geo], n) => {
    if (/Plane|Shape|Ring|Circle/.test(geo.type) || geo.parameters && geo.parameters.openEnded) return;
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position; let v = 0;
    for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); v += a.dot(b.cross(c)) / 6; }
    assert(v > 0, `${name} part ${n} (${geo.type}) faces inwards`);
  });
}

function testBudget() {
  let most = 0, calls = 0;
  for (let i = 0; i < 20; i++) {
    game.build(0); let tris = 0; calls = 0;
    game.world.traverse(o => { if (!o.isMesh || !o.geometry.attributes.color) return; calls++; tris += o.geometry.attributes.position.count / 3 * (o.isInstancedMesh ? o.count : 1); });
    most = Math.max(most, tris);
  }
  console.log('  model draw calls', calls, 'most triangles', most);
  assert(calls === 6, 'models should take 6 draw calls, got ' + calls);
  assert(most < 15000, 'model triangles ' + most);
}

function testRaceCourse() {
  // rail race seeds Math.random and three.js draws from it per object, so one object more or less in layout() moves the towers and breaks saved ghosts
  game.build(5);
  const got = game.towers.map(t => [t.x, t.z, t.h, t.S].map(n => +n.toFixed(3)).join()).join(' ');
  assert(got === RACE, 'rail race towers moved: ' + got);
}
const RACE = '36,27.621,4,8 32.762,-29.037,5,9 -36,33.296,6,8';

let failed = 0;
for (const [name, fn] of [['bounds', testBounds], ['facing', testFacing], ['budget', testBudget], ['race-course', testRaceCourse]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
