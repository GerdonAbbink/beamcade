// Playroom low-poly models: hitboxes match sim.js, models stay on their hitboxes, Rail race course is unchanged.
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

// run the real arenaPlay() with the browser and shared-layout parts stubbed out
function build() {
  const real = Math.random;
  let draws = 0, atLayout = -1;
  Math.random = () => { draws++; return real(); };
  const src = cut('function addBox(', '// item spots:') + cut('const solid = ', '\n') + '\n' + cut('function addRamp(', 'function rampY(') +
    cut('function addFloat(', '// portals:') + cut('const playMat = ', '// a battlefield:');
  const env = {
    THREE, LowPoly: globalThis.LowPoly, V: THREE.Vector3, scene: {background: new THREE.Color(), fog: {color: new THREE.Color()}}, world: new THREE.Group(),
    boxes: [], ramps: [], towers: [], floaters: [], spawns: [], hex: () => '#fff', canvasTex: () => new THREE.Texture(), floorPlane() {}, wallSign() {},
    layout() { atLayout = draws; }, addMover() {}
  };
  try {
    const models = new Function(...Object.keys(env), 'let solidMat, hill, signFn;\n' + src + '\narenaPlay(); return {playTable, playCrayons, playBlocks};')(...Object.values(env));
    return {...env, ...models, atLayout};
  } finally { Math.random = real; }
}
const play = build();

function testHitboxes() {
  const key = b => [...b.min, ...b.max].map(n => n.toFixed(4)).join();
  const sim = new Set(buildMap({seed: 7, arena: 1, mode: 0}).boxes.map(key));
  // 4 walls, table + 4 legs, 7 books, 4 crayons, 16 blocks, 2 clouds, 2 stools + 8 legs, 4 balls
  assert(play.boxes.length === 52, 'expected 52 Playroom boxes, got ' + play.boxes.length);
  for (const b of play.boxes) assert(sim.has(key(b)), 'box not in sim.js: ' + key(b));
  const simRamps = buildMap({seed: 7, arena: 1, mode: 0}).ramps;
  assert(play.ramps.length === 1 && simRamps.some(r => JSON.stringify(r) === JSON.stringify(play.ramps[0])), 'slide ramp must match sim.js');
}

function testModelBounds() {
  const fits = (geo, min, max, label) => {
    geo.computeBoundingBox();
    const b = geo.boundingBox, slack = .15;
    ['x', 'y', 'z'].forEach((a, i) => assert(b.min[a] >= min[i] - slack && b.max[a] <= max[i] + slack, label + ' leaves its hitbox on ' + a + ': ' + b.min[a] + '..' + b.max[a]));
  };
  fits(play.playTable([1, 2, 3, 4, 5, 6, 7]), [-14, 0, -6], [11.6, 4, 6], 'table');
  fits(play.playCrayons([[16, 0, 1]]), [14.75, 0, -1.25], [17.25, 9, 1.25], 'crayon');
  const g = play.playBlocks([{x: 4, y: 0, z: 2, letter: 'A', c: 0xff0000}]);
  g.children.filter(o => !o.isInstancedMesh).forEach(o => fits(o.geometry, [3, 0, 1], [5, 2, 3], 'block'));
}

function testRaceSeed() {
  // three.js r128 takes object ids from Math.random. Rail race seeds it, so another count here moves the towers and breaks saved ghosts.
  assert(play.atLayout === 256, 'Math.random draws before layout() changed: ' + play.atLayout);
}

let failed = 0;
for (const [name, fn] of [['hitboxes', testHitboxes], ['model-bounds', testModelBounds], ['race-seed', testRaceSeed]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
