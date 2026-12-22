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
    cut('function addFloat(', '// portals:') + cut('function dockSlab(', 'function dockPad(') + cut('const playMat = ', '// a battlefield:');
  const env = {
    THREE, LowPoly: globalThis.LowPoly, mode: 0, V: THREE.Vector3, scene: {background: new THREE.Color(), fog: {color: new THREE.Color()}}, world: new THREE.Group(),
    boxes: [], ramps: [], towers: [], floaters: [], spawns: [], hex: () => '#fff', canvasTex: () => new THREE.Texture(), floorPlane() {}, wallSign() {},
    layout() { atLayout = draws; }, addMover() {}, shuffled: () => buildMap({seed: 7, arena: 1, mode: 0}).cover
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

// Phase 2 toys (chests, tracks, drums, Lego), from the whole world section with the browser parts stubbed out
const ctx = new Proxy({}, {get: (o, k) => k in o ? o[k] : () => ({width: 10, addColorStop() {}}), set: (o, k, v) => { o[k] = v; return true; }});
const flag = () => ({home: new THREE.Vector3(), pos: new THREE.Vector3(), base: new THREE.Object3D()});
const env2 = {
  THREE, LowPoly: globalThis.LowPoly, window: {LowPoly: globalThis.LowPoly}, V: THREE.Vector3,
  document: {createElement: () => ({getContext: () => ctx})}, canvasTex: () => new THREE.Texture(), glowTex: new THREE.Texture(), hex: () => '#fff',
  scene: {background: new THREE.Color(), fog: {color: new THREE.Color(), near: 0, far: 0}, add() {}},
  touch: true, state: 'menu', gt: 0, ents: [], flags: [null, flag(), flag()], RAD: .4, syncViewport() {}, makeVentFx() {}, makeJetFx() {}, ventFx: null, fanFx: null, jetFx: null, jetFan: null, SOLO: () => false, itemAnn: {boot: 0}
};
const game = new Function(...Object.keys(env2), 'let mode = 0;\n' + cut('// ---------- world ----------', '// ---------- ray tests ----------') + `
  return {world, towers, playChest, playTrack, playDrum, playLego, build(m) { arena = 1; mode = m; buildArena(); }};`)(...Object.values(env2));

function toys() {
  const out = [];
  for (const S of [8, 11]) for (const h of [3, 7]) out.push([`chest ${S}x${h}`, game.playChest(S, h, 0xff0000, 0x880000, 0, Math.PI / 2), [-S / 2, 0, -S / 2], [S / 2, h, S / 2], .2]);
  for (const [L, W, h] of [[4, 3, 2], [6, 4, 3], [14, 4, 7]]) out.push([`track ${L}`, game.playTrack(L, W, h), [0, 0, -W / 2], [L, h, W / 2], .15]);
  out.push(['drum', game.playDrum(0xff0000), [-2.5, 0, -2.5], [2.5, 2.5, 2.5], .45]); // the sticks lie on top
  for (const [w, h, layers, pitch] of [[6, 2, [[1, 2], [3, 4]], 1.5], [3, 1.2, [[1]], 1.5], [2, 1.2, [[1]], 1]]) {
    const studs = [], m = game.playLego(w, w, h, layers, pitch, studs, 0, 0, 0);
    assert(studs.length === (w / pitch) ** 2, 'Lego stud count ' + studs.length);
    studs.forEach(s => assert(Math.abs(s.pos[1] + .14 - h) < 1e-9, 'stud tops must sit at the hitbox top'));
    out.push([`lego ${w}`, m, [-w / 2, 0, -w / 2], [w / 2, h, w / 2], .01]);
  }
  return out;
}

function testToyBounds() {
  for (const [name, m, lo, hi, slack] of toys()) {
    const all = new THREE.Box3();
    for (const [g] of [...m.matte, ...m.metal, ...m.glow]) { g.computeBoundingBox(); all.union(g.boundingBox); }
    ['x', 'y', 'z'].forEach((a, i) => {
      assert(all.min[a] >= lo[i] - slack && all.max[a] <= hi[i] + slack, `${name} leaves its hitbox on ${a}: ${all.min[a]}..${all.max[a]}`);
      assert(all.min[a] <= lo[i] + .15 && all.max[a] >= hi[i] - .15, `${name} does not fill its hitbox on ${a}: ${all.min[a]}..${all.max[a]}`);
    });
  }
}

function testToyFacing() {
  // signed volume of every solid part: negative means the faces point inwards and the part looks hollow
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const [name, m] of toys()) [...m.matte, ...m.metal, ...m.glow].forEach(([geo], n) => {
    if (geo.type === 'ShapeGeometry') return;
    const p = (geo.index ? geo.toNonIndexed() : geo).attributes.position; let v = 0;
    for (let i = 0; i < p.count; i += 3) v += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2)));
    assert(v > 0, `${name} part ${n} (${geo.type}) faces inwards`);
  });
}

function testToyBudget() {
  let worst = 0;
  for (let k = 0; k < 20; k++) {
    game.build(0);
    let calls = 0, tris = 0;
    game.world.traverseVisible(o => { if (!o.isMesh) return; calls++; tris += (o.geometry.index || o.geometry.attributes.position).count / 3 * (o.isInstancedMesh ? o.count : 1); });
    assert(calls < 130, 'Playroom meshes ' + calls);
    worst = Math.max(worst, tris);
  }
  console.log('  most triangles in 20 random rooms', worst);
  assert(worst < 21000, 'Playroom triangles ' + worst);
}

function testRaceCourse() {
  // the course before Phase 2: saved ghosts and best times need these exact towers
  game.build(5);
  const got = game.towers.map(t => [t.x, t.z, t.h, t.S].map(n => +n.toFixed(3)).join()).join(' ');
  assert(got === '29.773,31.192,4,11 -32.222,-30.075,4,10 -31.254,32.325,5,10', 'rail race towers moved: ' + got);
}

let failed = 0;
for (const [name, fn] of [['hitboxes', testHitboxes], ['model-bounds', testModelBounds], ['race-seed', testRaceSeed], ['toy-bounds', testToyBounds], ['toy-facing', testToyFacing], ['toy-budget', testToyBudget], ['race-course', testRaceCourse]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
