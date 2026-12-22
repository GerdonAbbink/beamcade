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
  canvasTex: () => new THREE.Texture(), layout: o => { opts = o; }, glowTex: new THREE.Texture(), ramps: [], towers: [], floaters: [], spawns: [],
  shuffled: () => buildMap({seed: 7, arena: 2, mode: 0}).cover
};
const api = new Function(...Object.keys(env), 'let solidMat, ambient = {}, hill, rareXZ, signFn;\n' + src + '\narenaWar(); return {warBagGeo, warLoft, warHex, warSide, warBox, warSquare, warBunker};')(...Object.values(env));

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
  try { opts.extra(28, 28, 0, 1, 1); } finally { Math.random = R; }
  assert(draws === 72, 'corner cover must use up 72 random numbers (3 old boxes) or the rail race course moves, got ' + draws);
  assert(boxes[n].join() === [25.4, 0, 24.5, 26.6, 1.6, 31.5].join(), 'corner sandbag hitbox moved');
  assert(boxes[n + 1].join() === [28, 0, 29, 30, 2, 31].join() && boxes[n + 2].join() === [28.5, 0, 25.5, 30.5, 2, 27.5].join() && boxes.length === n + 3, 'corner crate hitboxes moved');
}

function volume(g) {
  const p = g.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let v = 0;
  for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); v += a.dot(b.cross(c)) / 6; }
  return v;
}

function testFacing() {
  const bag = api.warBagGeo(), col = api.warLoft([api.warHex(2, 2, 0), api.warHex(2, 2, 3)], true), side = api.warSide([[-1, 0], [1, 0], [1, 1], [-1, 1]], 0, 2);
  assert(api.warBox(1, 1, 1, 0, 0, 0, 0, 'TB').geo.index.count === 24, 'warBox must drop hidden faces');
  assert(volume(bag) > .3, 'sandbag faces point inwards');
  assert(volume(col) > 5, 'six-sided column faces point inwards');
  assert(Math.abs(volume(side) - 4) < 1e-6, 'side outline volume');
}

// bunkers: looks stay close to the hitbox, never above the ramp, and no firing slit behind the ramp
function testBunker() {
  for (const h of [3, 5, 7]) for (const S of [8, 11]) for (const off of [.5, S - 4.5]) for (const i of [0, 1, 2, 3]) {
    const [sx, sz] = [[1, 1], [-1, -1], [1, -1], [-1, 1]][i], x = sx * 30, z = sz * 30, q = S / 2, onX = i < 2, sg = onX ? sx : sz, sc = onX ? sz : sx;
    const c = [(30 - q + off) * sc, (30 - q + off + 4) * sc].sort((a, b) => a - b), ramp = {axis: onX ? 'x' : 'z', a0: sg * (30 - q - 2 * h), a1: sg * (30 - q), c0: c[0], c1: c[1], h};
    env.ramps.length = 0; env.ramps.push(ramp);
    const parts = []; api.warBunker(parts, {x, z, sx, sz, S, h, i, look: false});
    const p = globalThis.LowPoly.mergeGeos(parts).attributes.position;
    for (let k = 0; k < p.count; k++) {
      const [px, py, pz] = [p.getX(k), p.getY(k), p.getZ(k)], out = Math.max(Math.abs(px - x), Math.abs(pz - z)) - q;
      if (py <= h) assert(out < .35, 'bunker part sticks out ' + out);
      const a = (onX ? px : pz) * sg, w = onX ? pz : px, d = 30 - q - a;
      if (d > .001 && py > .7 && w > c[0] + .01 && w < c[1] - .01) assert(py <= h - d / 2 + 1e-4, 'bunker part pokes through the ramp');
    }
  }
}

function testBudget() {
  let tris = 0, inst = 0;
  world.traverse(o => {
    if (!o.isMesh || !o.geometry.attributes.color) return;
    tris += o.geometry.attributes.position.count / 3 * (o.isInstancedMesh ? o.count : 1);
    if (o.isInstancedMesh) { inst++; assert(o.frustumCulled === false, 'spread-out copies must not be culled as one'); }
  });
  assert(inst === 4, 'wheels, rubble, sandbags and crates are one instanced mesh each, got ' + inst);
  assert(tris > 1000 && tris < 9000, 'fixed model triangles ' + tris);
  console.log('  fixed model triangles', tris);
}

for (const [name, fn] of [['hitboxes', testHitboxes], ['corner wall', testCornerWall], ['facing', testFacing], ['bunker', testBunker], ['budget', testBudget]]) { fn(); console.log('ok', name); }
