// Kitchen: solid parts are covered by their models, the steam carries you up to the pan, and the map stays light enough for phones.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';
import {buildMap, physics, TICK_DT} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.THREE = THREE;
await import('../lowpoly.js');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
function assert(cond, msg) { if (!cond) throw new Error(msg); }

// run the real world section of index.html, with the browser parts stubbed out
const src = html.slice(html.indexOf('// ---------- world ----------'), html.indexOf('// ---------- ray tests ----------'));
const ctx = new Proxy({}, {get: (o, k) => k in o ? o[k] : () => ({width: 10, addColorStop() {}}), set: (o, k, v) => { o[k] = v; return true; }});
const env = {
  THREE, LowPoly: globalThis.LowPoly, window: {LowPoly: globalThis.LowPoly}, V: THREE.Vector3, document: {createElement: () => ({getContext: () => ctx})}, canvasTex: () => new THREE.Texture(), glowTex: new THREE.Texture(), hex: () => '#fff',
  scene: {background: new THREE.Color(), fog: {color: new THREE.Color()}, add() {}}, touch: true, state: 'menu', gt: 0, ents: [], flags: [], RAD: .55, syncViewport() {}, makeVentFx() {}, makeJetFx() {}, ventFx: null, fanFx: null, jetFx: null, jetFan: null, SOLO: () => false, itemAnn: {boot: 0}
};
const build = new Function(...Object.keys(env), `let mode = 0;\n${src}
  return seed => {
    world.clear(); [items, movers, towers, boxes, ramps, floaters, portals, pads, spawns, vents].forEach(a => { a.length = 0; });
    arena = 7; layoutRnd = seededRnd(seed); try { buildModels(); } finally { layoutRnd = null; }
    return {meshes: world.children.filter(o => o.isMesh || o.isGroup), boxes: [...boxes], movers: [...movers], vents: vents.map(v => ({...v})), pads: [...pads]};
  };`)(...Object.values(env));
const seeds = [1, 2, 3, 4, 5, 6];

// shoot at the sides of every big box: a hole means beams stop in empty air
function testNoEmptyAir() {
  for (const seed of seeds.slice(0, 3)) {
    const {meshes, boxes, movers} = build(seed), ray = new THREE.Raycaster(), solid = meshes.filter(o => o.isMesh && o.geometry.attributes.color && !o.isInstancedMesh);
    solid.forEach(o => { o.updateMatrixWorld(); });
    for (const b of boxes) {
      const [w, h, d] = [0, 1, 2].map(i => b.max[i] - b.min[i]);
      if (b === movers[0].b || h > 8 || w < 1 || d < 1 || h === 2.6) continue; // walls, bottles and thin legs are looked at by eye; the water is behind the rim of the sink
      const x = (b.min[0] + b.max[0]) / 2, z = (b.min[2] + b.max[2]) / 2;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const u of [-.7, 0, .7]) for (const v of [.15, .5, .9]) {
        const from = new THREE.Vector3(x + dx * (w / 2 + .3) + dz * w / 2 * u, b.min[1] + h * v, z + dz * (d / 2 + .3) + dx * d / 2 * u);
        ray.set(from, new THREE.Vector3(-dx, 0, -dz)); ray.far = 1.25;
        assert(ray.intersectObjects(solid).length, `seed ${seed}: hole in the ${[w, h, d].map(n => n.toFixed(1))} box at ${from.toArray().map(n => n.toFixed(2))}`);
      }
      ray.set(new THREE.Vector3(x, b.max[1] + .5, z), new THREE.Vector3(0, -1, 0)); ray.far = .7;
      assert(ray.intersectObjects(solid).length, `seed ${seed}: no top on the box at ${x}, ${z}`);
    }
  }
}
function testVentsMatch() {
  for (const seed of seeds) assert(JSON.stringify(build(seed).vents) === JSON.stringify(buildMap({seed, arena: 7}).vents), 'steam spots differ from sim.js');
}

const ent = (x, y, z) => ({x, y, z, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, ground: false, dashCd: 0, pw: {}, inp: {fwd: 0, side: 0, jump: false, dash: false}});
const place = (map, t) => { const m = map.movers[0], p = m.fn(t); m.b.min = [p.x - m.w / 2, p.y - m.h, p.z - m.d / 2]; m.b.max = [p.x + m.w / 2, p.y, p.z + m.d / 2]; return p; };
// ride the steam to the top, then step onto the pan as it slides by
function testSteamToPan() {
  const map = buildMap({seed: 5, arena: 7}), pan = place(map, 0);
  for (const s of [1, -1]) {
    place(map, 3); // pan away while you go up
    const v = map.vents[s > 0 ? 0 : 1], e = ent(v.x, v.y, v.z);
    for (let i = 0; i < 600; i++) physics(map, e, TICK_DT);
    assert(e.y > v.y + 2.4, 'steam does not lift');
    map.movers[0].b.min[0] = v.x - 2.5; map.movers[0].b.max[0] = v.x + 2.5;
    for (let i = 0; i < 240 && e.y < pan.y; i++) physics(map, e, TICK_DT);
    e.yaw = s > 0 ? 0 : Math.PI; e.inp.fwd = 1; // towards the middle
    for (let i = 0; i < 75; i++) physics(map, e, TICK_DT);
    e.inp.fwd = 0;
    for (let i = 0; i < 60; i++) physics(map, e, TICK_DT);
    assert(e.ground && Math.abs(e.y - pan.y) < .01, `side ${s}: ended at ${e.x.toFixed(1)}, ${e.y.toFixed(2)}, ${e.z.toFixed(1)}, not on the pan`);
  }
}
// two steps up to the sink and the toaster, and out of the water again, with plain jumps
function testStepsUp() {
  const map = buildMap({seed: 5, arena: 7});
  for (const s of [1, -1]) {
    const e = ent(s * 26.4, 0, s * 6), go = (yaw, until, what) => { e.yaw = yaw; e.inp.fwd = 1; for (let i = 0; i < 150 && !until(); i++) { e.inp.jump = e.ground; physics(map, e, TICK_DT); } e.inp.fwd = 0; e.inp.jump = false; for (let i = 0; i < 30; i++) physics(map, e, TICK_DT); assert(until(), `side ${s}: can't get ${what} (${[e.x, e.y, e.z].map(n => n.toFixed(2))})`); };
    const along = s > 0 ? 0 : Math.PI, out = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    go(along, () => e.y >= 1.19 && e.y < 1.3 && e.ground, 'on the low step');
    go(along, () => e.y >= 2.39 && e.y < 2.5 && e.ground, 'on the high step');
    go(out, () => e.ground && Math.abs(e.x) > 28 && e.y > 2.5, s > 0 ? 'on the toaster' : 'in the sink');
    if (s < 0) go(-out, () => Math.abs(e.x) < 27 && e.y < 2.5, 'out of the sink');
  }
}
// between the stove and the waffles you walk through on the floor, both ways, also when you don't aim well
function testWaysPast() {
  for (const seed of seeds) {
    const map = buildMap({seed, arena: 7});
    place(map, 0);
    for (const s of [1, -1]) for (const back of [false, true]) for (const off of [-.5, 0, .5]) {
      const a = [s * (9 + off), s * (5.5 + off)], b = [s * (5.5 + off), s * (9 + off)], [from, to] = back ? [b, a] : [a, b], e = ent(from[0], 0, from[1]);
      e.yaw = Math.atan2(from[0] - to[0], from[1] - to[1]); e.inp.fwd = 1;
      let near = 99;
      for (let i = 0; i < 90 && near >= .5; i++) { physics(map, e, TICK_DT); near = Math.min(near, Math.hypot(e.x - to[0], e.z - to[1])); assert(e.y < .1, `seed ${seed}: left the floor`); }
      assert(near < .5, `seed ${seed}: stuck between stove and waffle at ${from}, ${near.toFixed(1)} short`);
    }
  }
}
// jump pad up to a baking tray, walk into the doughnut, come out standing on the other tray
function testPadToDoughnut() {
  for (const seed of seeds) for (const s of [1, -1]) {
    const map = buildMap({seed, arena: 7}), e = ent(-10 * s, 0, 10 * s), p = map.portals.find(p => p.x * s < 0);
    const to = (x, z) => { e.yaw = Math.atan2(e.x - x, e.z - z); e.inp.fwd = 1; };
    e.prtCd = 0; place(map, 0);
    for (let i = 0; i < 90 && !(e.ground && e.y > 5.9); i++) { to(-16 * s, 16 * s); physics(map, e, TICK_DT); }
    assert(e.ground && Math.abs(e.y - 6) < .05, `seed ${seed}: the pad does not bring you on the tray`);
    for (let i = 0; i < 90 && !e.prtCd; i++) { to(p.x, p.z); physics(map, e, TICK_DT); }
    e.inp.fwd = 0;
    for (let i = 0; i < 30; i++) physics(map, e, TICK_DT);
    assert(e.ground && Math.abs(e.y - 6) < .05 && Math.hypot(e.x - 16 * s, e.z + 16 * s) < 3.5, `seed ${seed}: not on the other tray but at ${[e.x, e.y, e.z].map(n => n.toFixed(1))}`);
  }
}
function testPadRings() {
  const {meshes, pads} = build(1), halo = meshes.find(o => o.isInstancedMesh && o.geometry.type === 'TorusGeometry'), m = new THREE.Matrix4(), at = new THREE.Vector3();
  assert(halo && halo.count === pads.length, 'every jump pad needs its ring');
  pads.forEach((p, i) => { p.cone.position.copy(p.ld); });
  halo.onBeforeRender();
  pads.forEach((p, i) => { halo.getMatrixAt(i, m); at.setFromMatrixPosition(m); assert(Math.hypot(at.x - p.x - p.ld.x, at.z - p.z - p.ld.z) < .01 && at.y > .5, 'ring is not over its pad'); });
}
function testBudget() {
  for (const seed of seeds) {
    let tris = 0, calls = 0;
    for (const top of build(seed).meshes) top.traverse(o => { if (!o.isMesh) return; calls++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); });
    assert(tris < 20000 && calls < 16, `seed ${seed}: ${tris} triangles in ${calls} meshes`);
  }
}

let failed = 0;
for (const [name, fn] of [['no-empty-air', testNoEmptyAir], ['vents', testVentsMatch], ['steam-to-pan', testSteamToPan], ['steps-up', testStepsUp], ['ways-past', testWaysPast], ['pad-to-doughnut', testPadToDoughnut], ['pad-rings', testPadRings], ['budget', testBudget]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
