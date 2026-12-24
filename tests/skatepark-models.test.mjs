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
  let src = cut('function seededRnd(', '\nfunction buildModels') + '\n' + cut('function addBox(', '// item spots:') + cut('const solid = ', '\n') + '\n' + cut('function addRamp(', 'function surfaceTop(') +
    cut('function addFloat(', '// portals:') + cut('const SPAWNS = ', '// Neon low-poly models') + cut('function arenaPark(', '// pinball:');
  if (plain) {
    // the four bowl paint meshes used 3 ids each before layout()
    const bits = [['towerModel: true, rampModel: true, mesaModel: true, ', ''], ['bareBox(x, z, 7,', 'addBox(x, z, 7,'], ['bareRamp(sx === sz', 'addRamp(sx === sz'], ['skipIds(12);', 'for (let i = 0; i < 4; i++) new THREE.Mesh(new THREE.RingGeometry(1, 2, 40), new THREE.MeshLambertMaterial({color: 0}));'],
      ...['bareBox(0, -41,', 'bareBox(0, 41,', 'bareBox(-41, 0,', 'bareBox(41, 0,'].map(b => [b, b.replace('bare', 'add')])];
    for (const [a, b] of bits) { assert(src.split(a).length === 2, 'plain box switch not found: ' + a); src = src.replace(a, b); }
  }
  const env = {
    THREE, LowPoly: globalThis.LowPoly, V: THREE.Vector3, scene: {background: new THREE.Color(), fog: {color: new THREE.Color()}}, world: new THREE.Group(), window: globalThis,
    boxes: [], ramps: [], towers: [], floaters: [], spawns: [], mode, night: false, lampCol: c => c, glowTex: new THREE.Texture(), canvasTex: () => new THREE.Texture(),
    floorPlane() {}, wallSign() {}, addMover() {}, portals: [], arena: 5, pads: [], jets: []
  };
  env.addMover = (w, d, h, fn, col, fill, rig) => { env.drone = {w, d, h, rig}; };
  env.addPortal = (x, z, nx, nz, y, col) => env.portals.push({x, y, z, nx, nz, col});
  env.addPad = (x, z, dx, dz, vy, push) => env.pads.push({x, z, dx, dz, vy, push});
  new Function(...Object.keys(env), 'seed', 'let solidMat, hill, signFn;\n' + src.replace('let layoutRnd = null', 'let layoutRnd = seed ? seededRnd(seed) : null') + '\narenaPark();')(...Object.values(env), seed);
  const frames = html.slice(html.indexOf('// portal frames:'), html.indexOf('// end of portal frames'));
  const solidPortalFrames = new Function(frames + '\nreturn solidPortalFrames;')();
  solidPortalFrames(5, env.portals, (x, z, w, d, y, h) => env.boxes.push({min: [x - w / 2, y, z - d / 2], max: [x + w / 2, y + h, z + d / 2]}));
  return env;
}
const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
const key = b => [...b.min, ...b.max].map(n => n.toFixed(4)).join();

function testHitboxes() {
  for (const seed of seeds) {
    const park = build(seed), sim = buildMap({seed, arena: 5, mode: 0});
    const simBoxes = sim.boxes.filter(b => !b.prop);
    const want = new Set(simBoxes.map(key)), extra = park.boxes.filter(b => !want.has(key(b)));
    assert(!extra.length, 'seed ' + seed + ': box not in sim.js: ' + extra.map(key)[0]);
    assert(park.boxes.length === simBoxes.length - 2, 'seed ' + seed + ': ' + park.boxes.length + ' boxes, sim.js has ' + simBoxes.length + ' (with floor and mover)');
    assert(JSON.stringify(park.ramps) === JSON.stringify(sim.ramps), 'seed ' + seed + ': ramps differ from sim.js');
  }
}

// every hitbox side must be covered by a model, or beams stop in empty air: shoot at each big box from outside
function testNoEmptyAir() {
  for (const seed of seeds.slice(0, 3)) {
    const park = build(seed), ray = new THREE.Raycaster();
    const meshes = []; park.world.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.geometry.attributes.color) { o.updateMatrixWorld(); meshes.push(o); } });
    const plan = park.towers.length === 2 && park.towers.every(t => t.h === 3.8);
    const decks = park.boxes.filter(b => b.min[1] > 1 && b.max[1] - b.min[1] < .6 && (b.max[0] - b.min[0] > 10 || b.max[2] - b.min[2] > 10));
    const targets = plan
      ? decks.map(b => [(b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2, (b.max[0] - b.min[0]) / 2, (b.max[2] - b.min[2]) / 2, b.min[1], b.max[1]])
      : [...park.towers.map(t => [t.x, t.z, t.S / 2, t.S / 2, 0, t.h]), [-30, 0, 2.5, 6, 0, 3.5], [30, 0, 2.5, 6, 0, 3.5]];
    for (const [x, z, hw, hd, y0, h] of targets) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const u of [-.9, 0, .9]) for (const v of [.1, .5, .95]) {
      const from = new THREE.Vector3(x + dx * (hw + .5) + dz * hw * u, y0 + (h - y0) * v, z + dz * (hd + .5) + dx * hd * u);
      ray.set(from, new THREE.Vector3(-dx, 0, -dz)); ray.far = .75;
      assert(ray.intersectObjects(meshes).length, 'seed ' + seed + ': hole in the model at ' + from.toArray().map(n => n.toFixed(2)));
    }
  }
}

// players stand on the drone deck, so it has to fill its hitbox (local y 0 to h) and not stick out of it
function testDrone() {
  const {w, d, h, rig} = build(1).drone, deck = new THREE.Box3().setFromBufferAttribute(rig.children[0].geometry.attributes.position);
  const want = [-w / 2, 0, -d / 2, w / 2, h, d / 2], got = [...deck.min.toArray(), ...deck.max.toArray()];
  assert(got.every((n, i) => Math.abs(n - want[i]) < .03), 'deck ' + got.map(n => n.toFixed(2)) + ' does not fill the hitbox ' + want);
  const ray = new THREE.Raycaster();
  for (const x of [-1.9, -1.4, 0, 1.4, 1.9]) for (const z of [-1.5, -.9, 0, .9, 1.5]) { ray.set(new THREE.Vector3(x, 2, z), new THREE.Vector3(0, -1, 0)); assert(ray.intersectObject(rig.children[0]).length, 'hole in the deck at ' + [x, z]); }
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
    assert(tris < 9000 && calls < 20, 'seed ' + seed + ': ' + tris + ' triangles in ' + calls + ' meshes');
  }
}

// the bowl paint lies under the jump pads: if it writes depth or is pulled toward the camera, it hides them
function testPadsOnPaint() {
  const {world, pads} = build(1), paint = [];
  world.traverse(o => { if (o.isMesh && !o.isInstancedMesh && !o.material.depthWrite) paint.push(o); });
  assert(paint.length === 1, 'expected one bowl paint mesh, found ' + paint.length);
  const m = paint[0], ray = new THREE.Raycaster();
  assert(m.material.transparent && !m.material.polygonOffset && m.renderOrder < 0, 'bowl paint can cover the jump pads');
  assert(pads.some(p => { ray.set(new THREE.Vector3(p.x, 1, p.z), new THREE.Vector3(0, -1, 0)); return ray.intersectObject(m).length; }), 'no pad on the bowl paint: this test checks nothing');
}

// day: sun and sky must not add up past white on the floor, or pad rings, rain and snow disappear on it
function testDaylight() {
  const src = html.slice(html.indexOf('function arenaPark('), html.indexOf('// pinball:'));
  const hemi = +src.match(/HemisphereLight\(0xffffff, 0x\w+, ([\d.]+)\)/)[1], [, power, at] = src.match(/DirectionalLight\(0x\w+, ([\d.]+)\); sun\.position\.set\(([^)]+)\)/);
  const [x, y, z] = at.split(',').map(Number), light = hemi + power * y / Math.hypot(x, y, z);
  const floor = new THREE.Color(+src.match(/floorPlane\(night \? 0x\w+ : (0x\w+)\)/)[1]);
  assert(floor.r * light < .9 && floor.r * light > .6, 'floor brightness by day is ' + (floor.r * light).toFixed(2));
}

let failed = 0;
for (const [name, fn] of [['hitboxes', testHitboxes], ['no-empty-air', testNoEmptyAir], ['drone', testDrone], ['pads-on-paint', testPadsOnPaint], ['race-seed', testRaceSeed], ['budget', testBudget], ['daylight', testDaylight]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
