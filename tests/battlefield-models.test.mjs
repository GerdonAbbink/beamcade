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
let opts = null, lift = null;
const env = {
  THREE, LowPoly: globalThis.LowPoly, night: true, lampCol: c => c, scene, world, solid, V: THREE.Vector3, addBox: solid,
  bareBox: solid, skipIds() {}, boxes: [], pads: [], portals: [],
  addFloat: (x, z, w, d, top) => solid(x, z, w, d, top - .5, .5), boxMesh: () => new THREE.Mesh(), floorPlane() {}, addAmbient() {}, addMover: (w, d, h, fn, col, fill, visual) => { lift = {w, d, h, visual}; }, wallSign() {},
  canvasTex: () => new THREE.Texture(), layout: o => { opts = o; }, glowTex: new THREE.Texture(), ramps: [], towers: [], floaters: [], spawns: [],
  shuffled: () => buildMap({seed: 7, arena: 2, mode: 5}).cover
};
const api = new Function(...Object.keys(env), 'let solidMat, ambient = {}, hill, rareXZ, signFn, plan = null;\n' + src + '\narenaWar(); return {warCraterFree, warCraters, warRamp, warBagGeo, warLoft, warHex, warOct, warSide, warBox, warSquare, warBunker};')(...Object.values(env));

function testHitboxes() {
  const sim = buildMap({seed: 7, arena: 2, mode: 5});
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

// the lift deck fills its hitbox: y 0 up to h, never wider than w x d; only the low rails stand above it
function testLift() {
  assert(lift && lift.visual, 'the lift needs its own model');
  const b = new THREE.Box3().setFromObject(lift.visual), near = (a, c) => Math.abs(a - c) < .011;
  assert(near(b.min.x, -lift.w / 2) && near(b.max.x, lift.w / 2) && near(b.min.z, -lift.d / 2) && near(b.max.z, lift.d / 2) && near(b.min.y, 0), 'lift deck does not fill its hitbox');
  const p = lift.visual.children[0].geometry.attributes.position; let deck = 0;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < .6) deck = Math.max(deck, y); }
  assert(near(deck, lift.h), 'lift floor is not level with its hitbox top: ' + deck);
}

// crater rims are low, face up and stay off jump pads and ramps
function testCraters() {
  const p = api.warCraters([[0, 0, 4], [12, 5, 1.5]]).geometry.attributes, up = p.normal;
  for (let i = 0; i < p.position.count; i++) { assert(p.position.getY(i) >= 0 && p.position.getY(i) <= .18, 'crater rim too high'); assert(up.getY(i) > 0, 'crater faces down'); }
  env.pads.push({x: 20, z: 20}); env.ramps.length = 0; env.ramps.push({axis: 'x', a0: -10, a1: -20, c0: -30, c1: -26, h: 5});
  assert(!api.warCraterFree(22, 20, 2) && !api.warCraterFree(-9, -28, 2) && api.warCraterFree(12, -12, 2), 'crater may cover a pad or a ramp');
}

// the wedge follows rampY() for all four ways a ramp can point
function testRamps() {
  for (const axis of ['x', 'z']) for (const s of [1, -1]) {
    const parts = [], r = {axis, a0: s * 10, a1: s * 18, c0: 3, c1: 7, h: 4}; api.warRamp(parts, [], r, 0);
    const p = parts[0].geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = axis === 'x' ? p.getX(i) : p.getZ(i), c = axis === 'x' ? p.getZ(i) : p.getX(i), t = (a - r.a0) / (r.a1 - r.a0);
      assert(t > -1e-5 && t < 1 + 1e-5 && c > 3 - 1e-5 && c < 7 + 1e-5 && p.getY(i) <= r.h * t + 1e-5, 'ramp model is off its hitbox');
    }
  }
}

// pillars and the tank turret fill their square hitboxes: a beam that hits the box hits something you can see, bar a small cut corner
function testFill() {
  const ray = new THREE.Raycaster(), meshes = [];
  world.updateMatrixWorld(true); world.traverse(o => { if (o.isMesh && o.geometry.attributes.color) meshes.push(o); });
  const {pillars} = env.shuffled(); let shots = 0, air = 0;
  const probe = (cx, cz, hx, hz, y0, y1) => {
    for (let k = 0; k < 24; k++) for (const y of [y0, (y0 + y1) / 2, y1]) {
      const a = k / 24 * Math.PI * 2, dir = new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a));
      for (const o of [-1.1, -.6, 0, .6, 1.1]) {
        const from = new THREE.Vector3(cx + Math.cos(a) * 4 - dir.z * o, y, cz + Math.sin(a) * 4 + dir.x * o), box = new THREE.Box3(new THREE.Vector3(cx - hx, y0 - 1, cz - hz), new THREE.Vector3(cx + hx, y1 + 1, cz + hz));
        ray.set(from, dir); const at = ray.ray.intersectBox(box, new THREE.Vector3()); if (!at) continue;
        const hit = ray.intersectObjects(meshes, false)[0]; shots++;
        if (!hit || hit.distance > at.distanceTo(from) + .6) air++;
      }
    }
  };
  for (const [x, z] of pillars) probe(x, z, 1.25, 1.25, .3, 6.3);
  probe(-1.2, 0, 2, 1.8, 2.7, 3.7);
  console.log('  beams that stop on empty air', air, 'of', shots);
  assert(shots > 1000 && air < shots * .04, 'a pillar or the turret is much smaller than its hitbox');
}

function testBudget() {
  let tris = 0, inst = 0;
  world.traverse(o => {
    if (!o.isMesh || !o.geometry.attributes.color) return;
    tris += o.geometry.attributes.position.count / 3 * (o.isInstancedMesh ? o.count : 1);
    if (o.isInstancedMesh) { inst++; assert(o.frustumCulled === false, 'spread-out copies must not be culled as one'); }
  });
  assert(inst === 5, 'wheels, rubble, sandbags, crates and buttresses are one instanced mesh each, got ' + inst);
  assert(tris > 1000 && tris < 12000, 'fixed model triangles ' + tris);
  console.log('  fixed model triangles', tris);
}

for (const [name, fn] of [['hitboxes', testHitboxes], ['corner wall', testCornerWall], ['facing', testFacing], ['bunker', testBunker], ['lift', testLift], ['craters', testCraters], ['ramps', testRamps], ['fill', testFill], ['budget', testBudget]]) { fn(); console.log('ok', name); }
