// Rooftops low-poly models (phases 2 to 4): they stay on their hitboxes, face outwards, and leave the rail race course alone.
// (tests/online-models.test.mjs checks that the hitboxes themselves match sim.js.)
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.THREE = THREE;
await import('../lowpoly.js');
const {buildMap} = await import('../sim.js');
const html = fs.readFileSync(process.env.ROOF_HTML || path.join(root, 'index.html'), 'utf8');

function assert(cond, msg) { if (!cond) throw new Error(msg); }

// run the real world section of index.html, with the browser parts stubbed out
const from = html.indexOf('// ---------- world ----------'), to = html.indexOf('// ---------- ray tests ----------');
assert(from >= 0 && to > from, 'index.html world section not found');
const ctx = new Proxy({}, {get: (o, k) => k in o ? o[k] : () => ({width: 10, addColorStop() {}}), set: (o, k, v) => { o[k] = v; return true; }});
const flag = () => ({home: new THREE.Vector3(), pos: new THREE.Vector3(), base: new THREE.Object3D()});
const env = {
  THREE, LowPoly: globalThis.LowPoly, window: {LowPoly: globalThis.LowPoly}, V: THREE.Vector3,
  document: {createElement: () => ({getContext: () => ctx})}, canvasTex: (w, h, draw) => { draw(ctx, w, h); return new THREE.Texture(); }, glowTex: new THREE.Texture(), hex: () => '#fff',
  scene: {background: new THREE.Color(), fog: {color: new THREE.Color(), near: 0, far: 0}, add() {}},
  small: true, touch: true, state: 'menu', gt: 0, ents: [], flags: [null, flag(), flag()], RAD: .4, syncViewport() {}, makeVentFx() {}, makeJetFx() {}, ventFx: null, fanFx: null, jetFx: null, jetFan: null, SOLO: () => false, itemAnn: {boot: 0}
};
const game = new Function(...Object.keys(env), `let mode = 0;\n${html.slice(from, to)}
  return {world, towers, boxes, stairs: roofStairHouse, billboard: roofBillboard, shed: roofShed, gondola: roofGondola, parapet: roofParapet, building: roofBuilding, skin: roofSkin, movers, ramps, hills: () => hills, night(v) { night = v; }, build(m) { arena = 3; mode = m; buildArena(); }};`)(...Object.values(env));

const TOWERS = [];
for (let i = 0; i < 4; i++) for (const h of [3, 4, 7]) for (const S of [8, 11]) for (const look of [false, true]) TOWERS.push({S, h, i, sx: [1, -1, 1, -1][i], sz: [1, -1, -1, 1][i], look});
const models = () => [
  ...TOWERS.map(t => ({name: 'stairs ' + JSON.stringify(t), m: game.stairs(t), half: [t.S / 2, t.S / 2], top: t.h})),
  {name: 'billboard', m: game.billboard([0, 3]), half: [3, 3], top: 6}, {name: 'shed', m: game.shed(), half: [2.5, 6], top: 3.5}];
const loose = () => [{name: 'gondola', m: game.gondola()}, {name: 'roof edge', m: game.parapet()}, ...[0, 1, 2, 3, 4].map(k => ({name: 'building ' + k, m: game.building(12, 40, k)}))];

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

function testGondola() {
  // built around the hitbox of the moving platform, 3 wide and 4 long, with its deck at the top of it
  const box = l => { const b = new THREE.Box3(); for (const [g] of l) { g.computeBoundingBox(); b.union(g.boundingBox); } return b; };
  const m = game.gondola(), all = box([...m.hull, ...m.glow]), deck = box(m.hull.filter(([g]) => { g.computeBoundingBox(); return g.boundingBox.max.y < .51; }));
  assert(Math.abs(all.min.y) < .001 && Math.abs(deck.max.y - .5) < .01, `gondola must stand on 0 with its deck at .5, got ${all.min.y} and ${deck.max.y}`);
  for (const [a, h] of [['x', 1.5], ['z', 2]]) assert(Math.abs(all.max[a] - h) < .02 && Math.abs(all.min[a] + h) < .02, `gondola does not fit its hitbox on ${a}: ${all.min[a]}..${all.max[a]}`);
  // riders stand in the middle: nothing may be in the way there
  for (const [g] of [...m.hull, ...m.glow]) { g.computeBoundingBox(); const b = g.boundingBox; assert(b.max.y < .52 || Math.min(Math.abs(b.min.x), Math.abs(b.max.x)) > .9 || Math.min(Math.abs(b.min.z), Math.abs(b.max.z)) > 1.4, 'gondola part in the middle of the deck'); }
  // it turns round at each end of the cable, so both halves must be the same
  const spots = l => l.map(([g]) => { const c = g.boundingBox.getCenter(new THREE.Vector3()); return [c.x, c.y, c.z]; }), key = p => p.map(n => (Math.round(n * 1e3) / 1e3 || 0).toFixed(3)).join();
  const here = new Set(spots([...m.hull, ...m.glow]).map(key));
  for (const [x, y, z] of spots([...m.hull, ...m.glow])) assert(here.has(key([-x, y, -z])), 'gondola halves differ at ' + key([x, y, z]));
  game.build(0); assert(game.movers.length === 4 && game.movers.slice(1).every(m => m.heli) && game.movers[0].visual && game.movers[0].mesh.children.length === 2, 'the gondola must be the moving platform, in 2 draw calls');
}

function testEdgeAndSkyline() {
  const m = game.parapet(), all = new THREE.Box3();
  for (const [g] of m.hull) { g.computeBoundingBox(); all.union(g.boundingBox); }
  assert(all.min.z >= -42.01 && all.max.z <= -39.9 && all.max.y <= 1.41 && Math.abs(all.min.y) < .001, 'roof edge leaves its hitbox: ' + JSON.stringify(all));
  for (let kind = 0; kind < 5; kind++) for (const top of [14, 30, 64]) {
    const b = game.building(12, top, kind);
    assert(b.walls[0][1] === -22 && b.walls[b.walls.length - 1][2] === top - 22, 'skyline building height');
    b.walls.reduce((y, w) => { assert(w[1] === y && w[2] > y, 'gap in a skyline building'); return w[2]; }, -22);
  }
}

function testSkin() {
  const box = (w, h, d, y) => ({geo: new THREE.BoxGeometry(w, h, d).translate(0, y + h / 2, 0), color: 1}), n = l => l.reduce((s, p) => s + p.geo.attributes.position.count / 3, 0);
  assert(n(game.skin([box(1, 1, 1, 0)])) === 10, 'only the underside goes');
  assert(n(game.skin([box(1, 1, 1, 0)], [], false)) === 12, 'a moving model keeps its underside');
  assert(n(game.skin([box(2, 1, 2, 0), box(1, 1, 1, 1)])) === 20, 'the hidden underside of the upper box goes, the roof under it stays');
  assert(n(game.skin([box(1, .5, 1, .2)], [box(2, 1, 2, 0)])) === 0, 'a box inside another box goes');
}

function testFacing() {
  // signed volume of every solid part: negative means the faces point inwards and the part looks hollow
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const {name, m} of [...models(), ...loose()]) [...m.hull, ...m.glow].forEach(([geo], n) => {
    if (/Plane|Shape|Ring|Circle/.test(geo.type) || geo.parameters && geo.parameters.openEnded) return;
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position; let v = 0;
    for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); v += a.dot(b.cross(c)) / 6; }
    assert(v > 0, `${name} part ${n} (${geo.type}) faces inwards`);
  });
}

function testBudget() {
  // one mesh each: solid models, lamps, tar patches, fans, and two for the gondola. The helicopter only shows during its event
  let most = 0, calls = 0;
  for (let i = 0; i < 20; i++) {
    game.build(0); let tris = 0; calls = 0;
    game.world.traverseVisible(o => { if (!o.isMesh || !o.geometry.attributes.color) return; calls++; tris += o.geometry.attributes.position.count / 3 * (o.isInstancedMesh ? o.count : 1); });
    most = Math.max(most, tris);
  }
  console.log('  model draw calls', calls, 'most triangles', most);
  assert(calls === 7, 'models should take 7 draw calls, got ' + calls);
  assert(most < 15000, 'model triangles ' + most);
}

function testFloorPatches() {
  // the tar patches are flat paint: drawn first and without depth, or they cover jump pads and the king of the hill mark
  game.build(0);
  const flat = game.world.children.filter(o => o.isMesh && o.geometry.attributes.color && [...o.geometry.attributes.position.array].every((v, i) => i % 3 !== 1 || Math.abs(v - .025) < 1e-6));
  assert(flat.length === 1, 'expected one mesh of tar patches, got ' + flat.length);
  const {material: m, renderOrder} = flat[0];
  assert(m.transparent && !m.depthWrite && !m.polygonOffset && renderOrder < 0, 'tar patches can cover jump pads');
}

function testNightCover() {
  // night only: light bands and lit outlines on cover; by day nothing extra is drawn
  const size = () => { let n = 0, line = 0; game.world.traverse(o => { if (o.isMesh && o.material.isMeshBasicMaterial && o.geometry.attributes.color && !o.parent.parent) n = o.geometry.attributes.position.count / 3; if (o.isLineSegments) line = o.material.color.getHex(); }); return [n, line]; };
  game.night(false); game.build(5); const [day, dark] = size(), at = JSON.stringify([game.towers, game.boxes]);
  game.night(true); game.build(5); const [lit, glow] = size();
  assert(JSON.stringify([game.towers, game.boxes]) === at, 'night lights move the rail race course');
  assert(lit > day && lit - day <= 160, `night bands: ${lit - day} extra triangles`);
  assert(dark === 0x1a1424 && glow !== dark, 'outlines must glow at night only');
  game.night(false);
}

function testHills() {
  // king of the hill: every spot lies flat on what is under it, with no ramp over any part of it, offline and online
  const check = (hills, boxes, ramps, where) => {
    assert(hills.length > 1, where + ' has no spot to move the hill to');
    for (const h of hills) for (let a = 0; a < 16; a++) for (const f of [0, .5, 1]) {
      const r = Math.min(h.w, h.d) * .49 * f, x = h.x + Math.cos(a * Math.PI / 8) * r, z = h.z + Math.sin(a * Math.PI / 8) * r;
      const y = Math.max(0, ...boxes.filter(b => b.min[1] < h.top + 2 && x > b.min[0] && x < b.max[0] && z > b.min[2] && z < b.max[2]).map(b => b.max[1]));
      assert(Math.abs(y - h.top) < 1e-6, `${where} hill at ${h.x},${h.z} is at ${h.top}, ground is at ${y}`);
      assert(!ramps.some(q => { const u = q.axis === 'x' ? x : z, v = q.axis === 'x' ? z : x; return v > q.c0 && v < q.c1 && u > Math.min(q.a0, q.a1) && u < Math.max(q.a0, q.a1); }), where + ' hill lies in a ramp');
    }
  };
  for (let i = 0; i < 20; i++) { game.build(4); check(game.hills(), game.boxes, game.ramps, 'offline'); }
  for (let seed = 1; seed <= 100; seed++) { const m = buildMap({seed, arena: 3, mode: 4}); check(m.hills, m.boxes.filter(b => !m.movers.some(v => v.b === b)), m.ramps, 'online seed ' + seed); }
}

function testRaceCourse() {
  // rail race seeds Math.random and three.js draws from it per object, so one object more or less in layout() moves the towers and breaks saved ghosts
  game.build(5);
  const got = game.towers.map(t => [t.x, t.z, t.h, t.S].map(n => +n.toFixed(3)).join()).join(' ');
  assert(got === RACE, 'rail race towers moved: ' + got);
}
const RACE = '29.751,29.159,5,10 -30.57,-31.392,4,9 30.097,-28.783,4,10 -35.5,30.659,4,9';

let failed = 0;
for (const [name, fn] of [['bounds', testBounds], ['gondola', testGondola], ['edge-and-skyline', testEdgeAndSkyline], ['skin', testSkin], ['facing', testFacing], ['budget', testBudget], ['floor-patches', testFloorPatches], ['night-cover', testNightCover], ['hills', testHills], ['race-course', testRaceCourse]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
