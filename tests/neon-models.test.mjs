// Neon low-poly models: they stay on their hitboxes, face outwards, keep the draw budget in all 4 themes, and leave the rail race course alone.
// (tests/online-models.test.mjs checks that the hitboxes themselves match sim.js.)
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';
import {buildMap, physics, TICK_DT} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.THREE = THREE;
await import('../lowpoly.js');
const html = fs.readFileSync(process.env.NEON_HTML || path.join(root, 'index.html'), 'utf8');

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
  small: true, touch: true, state: 'menu', gt: 0, ents: [], flags: [null, flag(), flag()], RAD: .4, syncViewport() {}, makeVentFx() {}, makeJetFx() {}, ventFx: null, fanFx: null, jetFx: null, jetFan: null, SOLO: () => false, itemAnn: {boot: 0}
};
const game = new Function(...Object.keys(env), `let mode = 0;\n${html.slice(from, to)}
  const pal = () => neonPalette(THEMES[theme]);
  return {world, towers, boxes, movers, pads, portals, themes: Object.keys(THEMES), models: () => ({core: neonCore(pal()), pylon: neonPylon(pal()), barrier: neonBarrier(pal()), float: neonFloat(pal(), 1, 6, 1.1), tower: neonTower(pal(), 1, 9, 5), lookout: neonLookout(pal(), 1, 1, -1), ramp: neonRamp(pal(), 1, 10, 5, 4), monolith: neonMonolith(pal(), 1, -1.5, 1.5), mesa: neonMesa(pal(), 1), shell: neonShell(pal(), 84), rib: neonRib(pal()), post: neonPost(pal(), 1), shuttle: neonShuttle(pal(), 1)}),
    build(m, th = 'neon') { arena = 0; theme = th; mode = m; buildArena(); }};`)(...Object.values(env));

function testModelBounds() {
  // hitbox of each model around its own centre: [min, max]; the keel under a float, the pods under the shuttle and the mast on a lookout are looks only
  const BOX = {core: [[-9.2, 0, -6], [9.2, 2.54, 6]], pylon: [[-1.25, 0, -1.25], [1.25, 9, 1.25]], barrier: [[-4, 0, -.6], [4, 1.6, .6]], float: [[-3, -1.12, -3], [3, .5, 3]], tower: [[-4.5, 0, -4.5], [4.5, 5, 4.5]], lookout: [[-1.5, 0, -1.5], [1.5, 2.88, 1.5]], ramp: [[0, 0, -2], [10, 5, 2]], monolith: [[-3, 0, -3], [3, 3.5, 3]], mesa: [[-3, 0, -5], [3, 2, 3]],
    shell: [[-42, 0, -2], [42, 10, 0]], rib: [[-.8, .8, -.26], [.8, 9.4, 0]], post: [[-.8, .8, -.26], [.8, 9.4, 0]], shuttle: [[-3, -1.02, -3], [3, .5, 3]]};
  for (const [name, m] of Object.entries(game.models())) {
    const [lo, hi] = BOX[name], all = new THREE.Box3();
    for (const [g] of [...m.hull, ...m.glow]) { g.computeBoundingBox(); all.union(g.boundingBox); }
    ['x', 'y', 'z'].forEach((a, i) => {
      assert(all.min[a] >= lo[i] - .05 && all.max[a] <= hi[i] + .05, `${name} leaves its hitbox on ${a}: ${all.min[a]}..${all.max[a]}`);
      assert(all.min[a] <= lo[i] + .05 && all.max[a] >= hi[i] - .05, `${name} does not fill its hitbox on ${a}: ${all.min[a]}..${all.max[a]}`);
    });
  }
}

function testFacing() {
  // signed volume of every solid part: negative means the faces point inwards and the part looks hollow
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const [name, m] of Object.entries(game.models())) [...m.hull, ...m.glow].forEach(([geo], n) => {
    if (geo.userData.open) { // wall plate without a back: nothing may face into the wall
      const g = geo.clone(); g.computeVertexNormals();
      assert(g.attributes.normal.array.every((v, i) => i % 3 !== 2 || v > -1e-6) && g.attributes.normal.array.includes(1), `${name} plate ${n} faces the wall`);
      return;
    }
    if (geo.parameters && geo.parameters.openEnded) { // tube: its faces point away from its own middle
      const g = geo.toNonIndexed(), p = g.attributes.position; g.computeVertexNormals(); g.computeBoundingBox(); g.boundingBox.getCenter(c);
      for (let i = 0; i < p.count; i++) assert(a.fromBufferAttribute(p, i).sub(c).dot(b.fromBufferAttribute(g.attributes.normal, i)) > 0, `${name} tube ${n} faces inwards`);
      return;
    }
    if (/Plane|Shape|Ring|Circle/.test(geo.type)) return;
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position; let v = 0;
    for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); v += a.dot(b.cross(c)) / 6; }
    assert(v > 0, `${name} part ${n} (${geo.type}) faces inwards`);
  });
}

function testBudget() {
  for (const th of game.themes) for (let round = 0; round < 5; round++) {
    game.build(0, th);
    let calls = 0, tris = 0;
    game.world.traverse(o => {
      if (!o.isMesh || !o.geometry.attributes.color) return;
      calls++; tris += o.geometry.attributes.position.count / 3 * (o.isInstancedMesh ? o.count : 1);
      assert(!o.geometry.attributes.position.array.some(Number.isNaN), th + ' broken model points');
    });
    if (!round) console.log('  ' + th, 'model draw calls', calls, 'triangles', tris);
    assert(calls === 9, th + ' models should take 9 draw calls (2 for all fixed models, 2 for the shuttle, 4 for pad rings, pad discs, portal rings and portal discs, 1 for loose props), got ' + calls);
    assert(tris > 4000 && tris < 14000, th + ' model triangles ' + tris);
  }
}

function testRaceCourse() {
  // rail race seeds Math.random and three.js draws from it per object, so an extra object before or in layout() moves the towers and breaks saved ghosts
  game.build(5);
  const got = game.towers.map(t => [t.x, t.z, t.h, t.S].map(n => +n.toFixed(3)).join()).join(' ');
  assert(got === RACE, 'rail race towers moved: ' + got);
}
const RACE = '31.609,34.5,5,11 29.458,-29.206,6,10 -29.027,34.5,4,11';

function testShell() {
  // outer walls: hitboxes as in sim.js, and the platform uses its own model
  game.build(0);
  const walls = game.boxes.filter(b => b.max[1] === 10).map(b => [...b.min, ...b.max].join()).sort();
  assert(walls.join(' ') === ['-42,0,-42,42,10,-40', '-42,0,40,42,10,42', '-42,0,-40,-40,10,40', '40,0,-40,42,10,40'].sort().join(' '), 'outer wall hitboxes moved: ' + walls.join(' '));
  assert(game.movers.length === 1 && game.movers[0].visual && [game.movers[0].w, game.movers[0].d, game.movers[0].h].join() === '6,6,0.5', 'sky shuttle hitbox or model wrong');
}

function testPads() {
  // the frame code moves and fades p.cone and p.disc of each pad: the shared meshes must show exactly that
  game.build(0);
  const halo = game.world.children.find(o => o.isInstancedMesh), n = game.pads.length, m = new THREE.Matrix4(), at = new THREE.Vector3(), want = new THREE.Vector3(), c = new THREE.Color();
  assert(halo && halo.count === n && n > 0, 'one shared mesh with a halo per pad');
  const disc = game.world.children.find(o => o.isMesh && !o.isInstancedMesh && Object.prototype.hasOwnProperty.call(o, 'onBeforeRender'));
  assert(disc, 'shared pad disc mesh not found');
  for (const step of [0, 1]) {
    game.pads.forEach((p, i) => { p.cone.position.set(0, 1 + i + step, 0); p.cone.material.opacity = .1 + .01 * i; p.disc.material.opacity = .25 + .02 * i + .05 * step; });
    halo.onBeforeRender(); disc.onBeforeRender();
    game.pads.forEach((p, i) => {
      halo.getMatrixAt(i, m); at.setFromMatrixPosition(m); want.set(p.x, .03 + 1 + i + step, p.z);
      assert(at.distanceTo(want) < 1e-4, `halo ${i} does not follow its pad`);
      halo.getColorAt(i, c); assert(Math.abs(c.r * halo.material.opacity - p.cone.material.color.r * p.cone.material.opacity) < 1e-5, `halo ${i} brightness`);
      const pos = disc.geometry.attributes.position, col = disc.geometry.attributes.color, k = i * pos.count / n;
      assert(Math.hypot(pos.getX(k) - p.x, pos.getZ(k) - p.z) <= 1.001, `disc ${i} is not on its pad`);
      assert(Math.abs(col.getX(k) * disc.material.opacity - p.disc.material.color.r * p.disc.material.opacity) < 1e-5, `disc ${i} brightness`);
    });
  }
  const fade = game.portals.map(p => p.disc.material);
  assert(fade.length && game.world.children.some(o => o.isMesh && o.material === fade[0]) && fade.every(f => f === fade[0]), 'portal discs must share the drawn material');
}

// the drawn mid blocks stand on their hitboxes, also in rail race, where they keep the old spot
function testMidBlocks() {
  for (const mode of [0, 5]) {
    game.build(mode);
    const at = mode === 5 ? 10 : 11.5, top = game.boxes.filter(b => b.max[1] === 2 && b.max[0] - b.min[0] === 6).map(b => (b.min[0] + b.max[0]) / 2).sort((a, b) => a - b);
    assert(top.join() === [-at, at].join(), `mode ${mode}: mid blocks at ${top}`);
    const pos = game.world.children.filter(o => o.isMesh && o.geometry.attributes.color).map(o => o.geometry.attributes.position);
    // the lit square in the deck of each block (y 2.02) reaches 2.7 to each side
    for (const s of [1, -1]) {
      let lo = 99, hi = -99;
      for (const p of pos) for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - 2.02) < 1e-4 && Math.abs(p.getX(i) - s * at) < 2.8 && Math.abs(p.getZ(i) - s * at) < 2.8) { lo = Math.min(lo, p.getX(i)); hi = Math.max(hi, p.getX(i)); }
      assert(Math.abs(lo - s * at + 2.7) < .01 && Math.abs(hi - s * at - 2.7) < .01, `mode ${mode}: drawn mid block is not on its hitbox: ${lo}..${hi}`);
    }
  }
}
// between the centre and the mid blocks you walk through on the floor, both ways, also when you don't aim well
function testWaysPast() {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const map = buildMap({seed, arena: 0});
    for (const s of [1, -1]) for (const back of [false, true]) for (const off of [-.5, 0, .5]) {
      const a = [s * (9 + off), s * (5.5 + off)], b = [s * (5.5 + off), s * (9 + off)], [from, to] = back ? [b, a] : [a, b];
      const e = {x: from[0], y: 0, z: from[1], vx: 0, vy: 0, vz: 0, yaw: Math.atan2(from[0] - to[0], from[1] - to[1]), pitch: 0, ground: false, dashCd: 0, pw: {}, inp: {fwd: 1, side: 0, jump: false, dash: false}};
      let near = 99;
      for (let i = 0; i < 90 && near >= .5; i++) { physics(map, e, TICK_DT); near = Math.min(near, Math.hypot(e.x - to[0], e.z - to[1])); assert(e.y < .1, `seed ${seed}: left the floor`); }
      assert(near < .5, `seed ${seed}: stuck between centre and mid block at ${from}, ${near.toFixed(1)} short`);
    }
  }
}

let failed = 0;
for (const [name, fn] of [['model-bounds', testModelBounds], ['facing', testFacing], ['budget', testBudget], ['shell', testShell], ['race-course', testRaceCourse], ['pads', testPads], ['mid-blocks', testMidBlocks], ['ways-past', testWaysPast]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
