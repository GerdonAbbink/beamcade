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
  const src = cut('function addBox(', '// item spots:') + cut('const solid = ', '\n') + '\n' +
    cut('function addFloat(', '// portals:') + cut('function dockSlab(', 'function dockPad(') + cut('const playPart = ', '// a battlefield:');
  const env = {
    THREE, LowPoly: globalThis.LowPoly, lampCol: c => c, night: false, mode: 5, portals: [], V: THREE.Vector3, scene: {background: new THREE.Color(), fog: {color: new THREE.Color()}}, world: new THREE.Group(),
    skipIds(n) { for (let i = 0; i < n * 4; i++) Math.random(); }, // rail race: burn the numbers of the old room meshes
    boxes: [], ramps: [], towers: [], floaters: [], spawns: [], pads: [], hex: () => '#fff', canvasTex: () => new THREE.Texture(), floorPlane() {}, wallSign() {},
    layout() { atLayout = draws; }, addMover() {}, plan: null, shuffled: () => buildMap({seed: 7, arena: 1, mode: 5}).cover
  };
  try {
    const models = new Function(...Object.keys(env), 'let solidMat, hill, signFn;\n' + src + '\narenaPlay(); return {playTable, playCrayons, playBlocks};')(...Object.values(env));
    return {...env, ...models, atLayout};
  } finally { Math.random = real; }
}
const play = build();

function testHitboxes() {
  const key = b => [...b.min, ...b.max].map(n => n.toFixed(4)).join();
  const sim = new Set(buildMap({seed: 7, arena: 1, mode: 5}).boxes.map(key));
  // 4 walls, table + 4 legs, 7 books, 4 crayons, 16 blocks, 2 clouds, 2 stools + 8 legs, 4 balls
  assert(play.boxes.length === 52, 'expected 52 Playroom boxes, got ' + play.boxes.length);
  for (const b of play.boxes) assert(sim.has(key(b)), 'box not in sim.js: ' + key(b));
  const simRamps = buildMap({seed: 7, arena: 1, mode: 5}).ramps;
  assert(play.ramps.length === 1 && simRamps.some(r => JSON.stringify(r) === JSON.stringify(play.ramps[0])), 'slide ramp must match sim.js');
}

function testModelBounds() {
  const fits = (m, min, max, label) => {
    const b = new THREE.Box3(), slack = .15;
    for (const [geo] of [...m.matte, ...m.metal, ...m.glow]) { geo.computeBoundingBox(); b.union(geo.boundingBox); }
    ['x', 'y', 'z'].forEach((a, i) => assert(b.min[a] >= min[i] - slack && b.max[a] <= max[i] + slack, label + ' leaves its hitbox on ' + a + ': ' + b.min[a] + '..' + b.max[a]));
  };
  fits(play.playTable([1, 2, 3, 4, 5, 6, 7]), [-14, 0, -6], [11.6, 4, 6], 'table');
  fits(play.playCrayons([[16, 0, 1]]), [14.75, 0, -1.25], [17.25, 9, 1.25], 'crayon');
  const m = play.playBlocks([{x: 4, y: 0, z: 2, letter: 'A', c: 0xff0000}]);
  fits(m, [3, 0, 1], [5, 2, 3], 'block'); fits({matte: [[m.letters.geometry]], metal: [], glow: []}, [3, 0, 1], [5, 2, 3], 'block letters');
}

function testRaceSeed() {
  // three.js r128 takes object ids from Math.random. Rail race seeds it, so another count here (256, plus 12 for the floor) moves the towers and breaks saved ghosts.
  assert(play.atLayout === 268, 'Math.random draws before layout() changed: ' + play.atLayout);
}

// Phase 2 toys (chests, tracks, drums, Lego), from the whole world section with the browser parts stubbed out
const ctx = new Proxy({}, {get: (o, k) => k in o ? o[k] : () => ({width: 10, addColorStop() {}}), set: (o, k, v) => { o[k] = v; return true; }});
const flag = () => ({home: new THREE.Vector3(), pos: new THREE.Vector3(), base: new THREE.Object3D()});
const env2 = {
  THREE, LowPoly: globalThis.LowPoly, window: {LowPoly: globalThis.LowPoly}, V: THREE.Vector3,
  document: {createElement: () => ({getContext: () => ctx})}, canvasTex: () => new THREE.Texture(), glowTex: new THREE.Texture(), hex: () => '#fff',
  scene: {background: new THREE.Color(), fog: {color: new THREE.Color(), near: 0, far: 0}, add() {}},
  small: true, touch: true, state: 'menu', gt: 0, ents: [], flags: [null, flag(), flag()], RAD: .4, syncViewport() {}, makeVentFx() {}, makeJetFx() {}, ventFx: null, fanFx: null, jetFx: null, jetFan: null, SOLO: () => false, itemAnn: {boot: 0}
};
const game = new Function(...Object.keys(env2), 'let mode = 0;\n' + cut('// ---------- world ----------', '// ---------- ray tests ----------') + `
  let tracks = 0; const track0 = playTrack; playTrack = (...a) => { tracks++; return track0(...a); };
  return {world, ramps, tracks: () => tracks, towers, playChest, playTrack, playDrum, playLego, playCloud, playStool, playBall, playTramp, playTrain, playTrim, playWindow, playDoor, playPicture, playWalls, pads, portals, movers, floaters, build(m, n) { arena = 1; mode = m; night = !!n; tracks = 0; buildArena(); }};`)(...Object.values(env2));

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

// Phase 3 toys: clouds, stools, balls, trampolines and the train
function toys3() {
  const train = game.playTrain(), ball = r => ['ball ' + r, game.playBall(r, 0xff0000, 1.3), [-r * .8, 0, -r * .8], [r * .8, r * 2, r * .8], r * .2 + .01];
  return [
    ['cloud', game.playCloud(0), [-3, 5.5, -3], [3, 6, 3], .45],
    ['stool', game.playStool(), [-2.5, 0, -2.5], [2.5, 3.5, 2.5], .03],
    ball(1.6), ball(1.1),
    ['trampoline', game.playTramp(0xff0000), [-1.4, 0, -1.4], [1.4, .38, 1.4], .03],
    ['train', {matte: [[train.children[0].geometry]], metal: [], glow: [[train.children[1].geometry]]}, [-1.6, 0, -1.6], [1.6, 2, 1.6], .15]
  ];
}

function testPhase3Bounds() {
  for (const [name, m, lo, hi, slack] of toys3()) {
    const all = new THREE.Box3(), v = new THREE.Vector3();
    for (const [g] of [...m.matte, ...m.metal, ...m.glow]) {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        if (name === 'cloud' && (v.y > 6.1 || v.y < 4.9)) continue; // cords and stars
        if (name === 'train' && v.y > 2.001) { assert(v.y < 2.5 && Math.abs(v.x) < .45, 'only the stack may stand above the train roof'); continue; }
        all.expandByPoint(v);
      }
    }
    ['x', 'y', 'z'].forEach((a, i) => {
      assert(all.min[a] >= lo[i] - slack && all.max[a] <= hi[i] + slack, `${name} leaves its hitbox on ${a}: ${all.min[a]}..${all.max[a]}`);
      assert(all.min[a] <= lo[i] + .15 && all.max[a] >= hi[i] - .15, `${name} does not fill its hitbox on ${a}: ${all.min[a]}..${all.max[a]}`);
    });
  }
  // nothing but the thin cords stands on a cloud: players spawn there and must be able to see
  for (const [g] of game.playCloud(0).matte) { g.computeBoundingBox(); const b = g.boundingBox; assert(b.max.y < 6.001 || g.type === 'BoxGeometry', 'a puff rises above the cloud top'); }
}

function testPhase3Facing() {
  // the volume of a whole toy: negative means its faces point inwards
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const vol = geo => { const p = (geo.index ? geo.toNonIndexed() : geo).attributes.position; let v = 0; for (let i = 0; i < p.count; i += 3) v += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2))); return v; };
  for (const [name, m] of toys3()) {
    // ball panels and trampoline sheets are open, so those are only checked as a sum
    if (name.startsWith('ball') || name === 'trampoline' || name === 'train') assert([...m.matte, ...m.glow].reduce((v, [g]) => v + vol(g), 0) > 0, name + ' faces inwards');
    else [...m.matte, ...m.glow].forEach(([g], n) => { if (g.type !== 'ShapeGeometry') assert(vol(g) > 0, `${name} part ${n} (${g.type}) faces inwards`); });
  }
}

// Phase 4: the room shell. Wall things have the wall at z = 0 and face +z
function testShell() {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const n of [false, true]) {
    game.build(0, n);
    for (const [name, m] of [['trim', game.playTrim()], ['window', game.playWindow()], ['door', game.playDoor()], ['house', game.playPicture(false)], ['rocket', game.playPicture(true)]]) for (const [g] of [...m.matte, ...m.metal, ...m.glow]) {
      g.computeBoundingBox(); const {min, max} = g.boundingBox;
      assert(min.z >= -.001 && max.z <= .6, `${name} must stay flat on the wall, or players walk into it: ${min.z}..${max.z}`);
      assert(min.y >= 0 && max.y <= 24.05, `${name} leaves the wall: ${min.y}..${max.y}`);
      if (min.z !== max.z) continue;
      const p = (g.index ? g.toNonIndexed() : g).attributes.position;
      for (let i = 0; i < p.count; i += 3) assert(b.fromBufferAttribute(p, i + 1).sub(a.fromBufferAttribute(p, i)).cross(c.fromBufferAttribute(p, i + 2).sub(a)).z > -1e-9, name + ' has a flat part that faces the wall');
    }
  }
  const box = new THREE.Box3().setFromObject(game.playWalls([[0, -41, 84, 2], [41, 0, 2, 80]], new THREE.MeshBasicMaterial()));
  assert(box.min.toArray().join() === '-42,0,-42' && box.max.toArray().join() === '42,24,40', 'walls must fill their hitboxes');
}

function testMerged() {
  game.build(5);
  assert(game.movers[0].mesh.children.length === 2, 'the train must be two meshes');
  assert(game.floaters.map(f => [f.x, f.z, f.top].join()).join(' ') === '-16,16,6 16,-16,6 -30,0,3.5 30,0,3.5', 'platform spots changed');
  assert(game.tracks() === game.ramps.length - 1, 'every ramp but the slide is a race track, got ' + game.tracks());
  assert(game.pads.length >= 6 && game.pads.every(p => p.cone && p.disc && !game.world.children.includes(p.cone.parent)), 'trampolines must be drawn with the other toys');
  game.build(0);
  assert(game.towers.some(t => t.kind === 'bunk') && game.towers.some(t => t.kind === 'shelf'), 'bunk and bookcase missing');
  assert(game.tracks() === 0, 'own layout ramps must not be race tracks');
  assert(!game.floaters.some(f => f.top === 6), 'clouds must stay off the bunk layout');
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
  let worst = 0, most = 0;
  for (let k = 0; k < 20; k++) {
    game.build(0, k % 2);
    let calls = 0, tris = 0;
    game.world.traverseVisible(o => { if (!o.isMesh) return; calls++; tris += (o.geometry.index || o.geometry.attributes.position).count / 3 * (o.isInstancedMesh ? o.count : 1); });
    assert(calls <= 45, 'Playroom meshes ' + calls);
    worst = Math.max(worst, tris); most = Math.max(most, calls);
  }
  console.log('  most triangles in 20 random rooms', worst, 'most meshes', most);
  assert(worst < 20000, 'Playroom triangles ' + worst);
}

function testRaceCourse() {
  // the course before Phase 2: saved ghosts and best times need these exact towers
  game.build(5);
  const got = game.towers.map(t => [t.x, t.z, t.h, t.S].map(n => +n.toFixed(3)).join()).join(' ');
  assert(got === '29.773,31.192,4,11 -32.222,-30.075,4,10 -31.254,32.325,5,10', 'rail race towers moved: ' + got);
}

let failed = 0;
for (const [name, fn] of [['hitboxes', testHitboxes], ['model-bounds', testModelBounds], ['race-seed', testRaceSeed], ['toy-bounds', testToyBounds], ['toy-facing', testToyFacing], ['phase3-bounds', testPhase3Bounds], ['phase3-facing', testPhase3Facing], ['shell', testShell], ['merged', testMerged], ['toy-budget', testToyBudget], ['race-course', testRaceCourse]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
