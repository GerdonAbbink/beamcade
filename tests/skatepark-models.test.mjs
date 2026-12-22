// Skatepark low-poly models: hitboxes match sim.js, solid parts stay on their hitboxes, Rail race course is unchanged.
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
function cut(from, to) {
  const a = html.indexOf(from), b = html.indexOf(to, a);
  assert(a >= 0 && b > a, 'index.html is missing ' + from);
  return html.slice(a, b);
}

// run the real arenaPark() and layout() with the browser parts stubbed out, on the same seed as sim.js
// plain: draw the old boxes instead of leaving them out; seed 0: use Math.random like an offline match
function build(seed, mode = 0, plain = false) {
  let src = cut('function seededRnd(', '\nfunction buildModels') + '\n' + cut('function addBox(', '// item spots:') + cut('const solid = ', '\n') + '\n' + cut('function addRamp(', 'function rampY(') +
    cut('function addFloat(', '// portals:') + cut('const SPAWNS = ', '// Neon low-poly models') + cut('function arenaPark(', '// pinball:');
  if (plain) { const n = src.length; src = src.replace('towerModel: true, ', '').replace('bareBox(x, z, 7,', 'addBox(x, z, 7,'); assert(src.length === n - 19, 'plain box switch not found'); }
  const env = {
    THREE, LowPoly: globalThis.LowPoly, V: THREE.Vector3, scene: {background: new THREE.Color(), fog: {color: new THREE.Color()}}, world: new THREE.Group(), window: globalThis,
    boxes: [], ramps: [], towers: [], floaters: [], spawns: [], mode, night: false, glowTex: new THREE.Texture(), canvasTex: () => new THREE.Texture(),
    floorPlane() {}, wallSign() {}, addMover() {}, addPortal() {}, arena: 5, pads: []
  };
  env.addPad = (x, z, dx, dz, vy, push) => env.pads.push({x, z, dx, dz, vy, push});
  new Function(...Object.keys(env), 'seed', 'let solidMat, hill, signFn;\n' + src.replace('let layoutRnd = null', 'let layoutRnd = seed ? seededRnd(seed) : null') + '\narenaPark();')(...Object.values(env), seed);
  return env;
}
const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
const key = b => [...b.min, ...b.max].map(n => n.toFixed(4)).join();

function testHitboxes() {
  for (const seed of seeds) {
    const park = build(seed), sim = buildMap({seed, arena: 5, mode: 0});
    const want = new Set(sim.boxes.map(key)), extra = park.boxes.filter(b => !want.has(key(b)));
    assert(!extra.length, 'seed ' + seed + ': box not in sim.js: ' + extra.map(key)[0]);
    assert(park.boxes.length === sim.boxes.length - 2, 'seed ' + seed + ': ' + park.boxes.length + ' boxes, sim.js has ' + sim.boxes.length + ' (with floor and mover)');
    assert(JSON.stringify(park.ramps) === JSON.stringify(sim.ramps), 'seed ' + seed + ': ramps differ from sim.js');
  }
}

// every hitbox side must be covered by a model, or beams stop in empty air: shoot at each big box from outside
function testNoEmptyAir() {
  for (const seed of seeds.slice(0, 3)) {
    const park = build(seed), ray = new THREE.Raycaster();
    const meshes = []; park.world.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.geometry.attributes.color) { o.updateMatrixWorld(); meshes.push(o); } });
    const targets = [...park.towers.map(t => [t.x, t.z, t.S / 2, t.S / 2, t.h]), [-30, 0, 2.5, 6, 3.5], [30, 0, 2.5, 6, 3.5]];
    for (const [x, z, hw, hd, h] of targets) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const u of [-.9, 0, .9]) for (const v of [.1, .5, .95]) {
      const from = new THREE.Vector3(x + dx * (hw + .5) + dz * hw * u, h * v, z + dz * (hd + .5) + dx * hd * u);
      ray.set(from, new THREE.Vector3(-dx, 0, -dz)); ray.far = .75;
      assert(ray.intersectObjects(meshes).length, 'seed ' + seed + ': hole in the model at ' + from.toArray().map(n => n.toFixed(2)));
    }
  }
}

function testRaceSeed() {
  // three.js r128 takes object ids from Math.random, which Rail race seeds: each plain mesh left out must still use up its numbers
  // so the course must be the same as with plain boxes
  const course = (seed, plain) => { const R = Math.random; let a = seed; Math.random = () => (a = (a * 16807) % 2147483647) / 2147483647; try { const p = build(0, 5, plain); return JSON.stringify([p.towers, p.ramps, p.boxes.map(key).sort()]); } finally { Math.random = R; } };
  for (const seed of seeds) assert(course(seed * 1001, false) === course(seed * 1001, true), 'rail race course moved, saved ghosts would break');
}

function testBudget() {
  for (const seed of seeds) {
    let tris = 0, calls = 0;
    build(seed).world.traverse(o => {
      if (!o.isMesh) return;
      calls++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
    });
    assert(tris < 9000 && calls < 45, 'seed ' + seed + ': ' + tris + ' triangles in ' + calls + ' meshes');
  }
}

let failed = 0;
for (const [name, fn] of [['hitboxes', testHitboxes], ['no-empty-air', testNoEmptyAir], ['race-seed', testRaceSeed], ['budget', testBudget]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
