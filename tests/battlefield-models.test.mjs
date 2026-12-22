// Battlefield low-poly models: same hitboxes as sim.js, faces point outwards, few draw calls, rail race course unchanged.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';
import {buildMap} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.THREE = THREE;
await import('../lowpoly.js');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function assert(cond, msg) { if (!cond) throw new Error(msg); }

const src = html.slice(html.indexOf('// Battlefield low-poly models'), html.indexOf('// rooftops: a city roof'));
assert(src.includes('function arenaWar('), 'Battlefield source not found');

// run arenaWar() without a browser; layout() is random per match, so it only hands back its options
const boxes = [], world = new THREE.Group(), scene = {background: new THREE.Color(), fog: {color: new THREE.Color()}};
const solid = (x, z, w, d, y, h) => boxes.push([x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2]);
let opts = null;
const env = {
  THREE, LowPoly: globalThis.LowPoly, scene, world, solid, V: THREE.Vector3, addBox: solid,
  addFloat: (x, z, w, d, top) => solid(x, z, w, d, top - .5, .5), boxMesh: () => new THREE.Mesh(), floorPlane() {}, addAmbient() {}, addMover() {}, wallSign() {},
  canvasTex: () => new THREE.Texture(), layout: o => { opts = o; }, glowTex: new THREE.Texture(), ramps: [], towers: [], floaters: [], spawns: []
};
const api = new Function(...Object.keys(env), 'let solidMat, ambient = {}, hill, rareXZ, signFn;\n' + src + '\narenaWar(); return {warBagGeo, warLoft, warHex, warSide};')(...Object.values(env));

function testHitboxes() {
  const sim = buildMap({seed: 7, arena: 2, mode: 0});
  const key = b => b.map(v => v.toFixed(4)).join();
  const have = new Set(sim.boxes.map(b => key([...b.min, ...b.max])));
  for (const b of boxes) assert(have.has(key(b)), 'box not in sim.js: ' + key(b));
  // 4 walls, 5 tank, 8 steps, 4 pillars, 4 sandbag walls, 4 crates, 10 watchtower, 2 containers, 4 lift poles
  assert(boxes.length === 45, 'expected 45 fixed boxes, got ' + boxes.length);
}

function testCornerWall() {
  const n = boxes.length, R = Math.random; let draws = 0;
  Math.random = () => { draws++; return .5; };
  // only the bag wall itself, the two crates are still addBox in the game
  try { opts.extra(28, 28, 0, 1, 1); } finally { Math.random = R; }
  assert(draws === 24, 'corner sandbags must use up 24 random numbers or the rail race course moves, got ' + draws);
  assert(boxes[n].join() === [25.4, 0, 24.5, 26.6, 1.6, 31.5].join(), 'corner sandbag hitbox moved');
}

function volume(g) {
  const p = g.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let v = 0;
  for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); v += a.dot(b.cross(c)) / 6; }
  return v;
}

function testFacing() {
  const bag = api.warBagGeo(), col = api.warLoft([api.warHex(2, 2, 0), api.warHex(2, 2, 3)], true), side = api.warSide([[-1, 0], [1, 0], [1, 1], [-1, 1]], 0, 2);
  assert(volume(bag) > .3, 'sandbag faces point inwards');
  assert(volume(col) > 5, 'six-sided column faces point inwards');
  assert(Math.abs(volume(side) - 4) < 1e-6, 'side outline volume');
}

function testBudget() {
  let tris = 0, inst = 0;
  world.traverse(o => {
    if (!o.isMesh || !o.geometry.attributes.color) return;
    tris += o.geometry.attributes.position.count / 3 * (o.isInstancedMesh ? o.count : 1);
    if (o.isInstancedMesh) { inst++; assert(o.frustumCulled === false, 'spread-out copies must not be culled as one'); }
  });
  assert(inst === 3, 'wheels, rubble and sandbags are one instanced mesh each, got ' + inst);
  assert(tris > 1000 && tris < 9000, 'fixed model triangles ' + tris);
  console.log('  fixed model triangles', tris);
}

for (const [name, fn] of [['hitboxes', testHitboxes], ['corner wall', testCornerWall], ['facing', testFacing], ['budget', testBudget]]) { fn(); console.log('ok', name); }
