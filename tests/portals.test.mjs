// Portals: every map has its own spots, in mirrored pairs, the same offline and online. Rail race keeps the old ends, but for the Factory with its main line there.
// You walk in one and come out of the other on its own floor height, and the model round a portal leaves the way through open.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';
import {buildMap, buildNav, physics, RAD, HGT, TICK_DT} from '../sim.js';
import {moveEvents, moveState} from '../mp-sync.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.THREE = THREE;
await import('../lowpoly.js');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), sim = fs.readFileSync(path.join(root, 'sim.js'), 'utf8');
const NAMES = ['Neon', 'Playroom', 'Battlefield', 'Rooftops', 'Orbital Dock', 'Skatepark', 'Pinball', 'Kitchen', 'Factory'];
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function rounds(n, fn) { for (let arena = 0; arena < 9; arena++) for (let i = 1; i <= n; i++) fn(buildMap({seed: i * 7919, arena, mode: 0}), `${NAMES[arena]} seed ${i * 7919}`, arena); }
const ent = o => ({vx: 0, vy: 0, vz: 0, yaw: 0, ground: true, dashCd: 0, pw: {}, prtCd: 0, inp: {fwd: 0, side: 0, jump: false, dash: false}, ...o});

function testSameTable() {
  const cut = s => { const a = s.indexOf('// portals per map:'); return a < 0 ? '' : s.slice(a, s.indexOf('// end of portals', a)); };
  assert(cut(sim).length > 500 && cut(sim) === cut(html), 'the portal table must be the same in index.html and sim.js');
}

function testSpots() {
  const seen = new Set(), at = p => [p.x, p.y, p.z, p.nx, p.nz].join();
  for (let arena = 0; arena < 9; arena++) {
    const l = buildMap({seed: 3, arena, mode: 0}).portals, keys = l.map(at);
    assert(l.length % 2 === 0 && l.length >= 2, NAMES[arena] + ': portals come in pairs');
    for (const p of l) assert(keys.includes(at({x: 0 - p.x, y: p.y, z: 0 - p.z, nx: 0 - p.nx, nz: 0 - p.nz})), NAMES[arena] + ': no mirrored spot for ' + at(p));
    seen.add(keys.join(' '));
    assert(arena === 8 || buildMap({seed: 3, arena, mode: 5}).portals.map(at).join(' ') === '0,0,36,0,-1 0,0,-36,0,1', NAMES[arena] + ': rail race must keep the old ends');
  }
  assert(buildMap({seed: 3, arena: 4, mode: 0}).portals.map(at).join(' ') === '0,0,36,0,-1 0,0,-36,0,1', 'Orbital Dock portals stay where they are (G)');
  assert(seen.size >= 6, 'maps share portal spots');
}

// room for a body in front of each portal, and firm ground under it
function testRoom() {
  rounds(150, (map, label) => {
    for (const p of map.portals) for (const k of [0, .6, 1.2, 2]) {
      const x = p.x + p.nx * k, z = p.z + p.nz * k, over = b => x + RAD > b.min[0] && x - RAD < b.max[0] && z + RAD > b.min[2] && z - RAD < b.max[2];
      assert(!map.boxes.some(b => !b.mover && over(b) && b.max[1] > p.y + .02 && b.min[1] < p.y + HGT), `${label}: something stands in the portal at ${p.x}, ${p.z}`);
      assert(!p.y || map.boxes.some(b => over(b) && Math.abs(b.max[1] - p.y) < .01), `${label}: no floor at the portal at ${p.x}, ${p.z}`);
      assert(map.pads.every(q => Math.hypot(q.x - x, q.z - z) > 1.7), `${label}: you come out on a jump pad`);
    }
  });
}

// walk in from the front: you come out of the other one, on its floor, going the way it faces
function testTrip() {
  rounds(10, (map, label) => map.portals.forEach((p, i) => {
    const q = map.portals[i ^ 1], e = ent({x: p.x + p.nx * 1.6, y: p.y, z: p.z + p.nz * 1.6, yaw: Math.atan2(p.nx, p.nz)});
    e.inp.fwd = 1;
    let n = 0; while (!e.prtCd && n++ < 60) physics(map, e, TICK_DT);
    assert(e.prtCd > 0, `${label}: portal ${i} did not work`);
    assert(Math.hypot(e.x - q.x - q.nx * 1.2, e.z - q.z - q.nz * 1.2) < .01 && Math.abs(e.y - q.y) < .3, `${label}: portal ${i} put you at ${e.x}, ${e.y}, ${e.z}`);
    assert(e.vx * q.nx + e.vz * q.nz > 1, `${label}: portal ${i} throws you back in`);
    for (let k = 0; k < 12; k++) physics(map, e, TICK_DT);
    assert(Math.abs(e.y - q.y) < .3, `${label}: you do not stay on the floor behind portal ${i}`);
  }));
  // under a high portal nothing happens
  const map = buildMap({seed: 3, arena: 6, mode: 0}), p = map.portals.find(p => p.y > 1), e = ent({x: p.x + p.nx * .2, y: 0, z: p.z, vx: -p.nx * 3});
  physics(map, e, TICK_DT);
  assert(!e.prtCd, 'a high portal must not catch players on the floor under it');
}

// from the front, from the back and backwards: always out of the front of the other one, and you look straight out of it. Sides of the frame are solid
function testAnySide() {
  rounds(3, (map, label) => map.portals.forEach((p, i) => {
    const q = map.portals[i ^ 1], wall = Math.abs(p.x) > 39;
    // [start in front of the ring, start beside it, velocity along the way it faces, velocity sideways, view compared with the velocity]
    for (const [f, s, vf, vs, turn] of [[1.2, 0, -8, 0, 0], [1.2, 0, -8, 0, Math.PI], ...wall ? [] : [[-1.2, 0, 8, 0, 0], [-1.2, 1, 8, 0, 0], [-1.2, 0, 8, 0, Math.PI]]]) {
      const vx = p.nx * vf + p.nz * vs, vz = p.nz * vf - p.nx * vs, e = ent({x: p.x + p.nx * f + p.nz * s, y: p.y, z: p.z + p.nz * f - p.nx * s, vx, vz, yaw: Math.atan2(-vx, -vz) + turn});
      const l = `${label}: portal ${i} from ${f}, ${s}`;
      let n = 0; while (!e.prtCd && n++ < 30) physics(map, e, TICK_DT);
      assert(e.prtCd > 0 && Math.hypot(e.x - q.x - q.nx * 1.2, e.z - q.z - q.nz * 1.2) < .01, l + ' did not work');
      assert(e.vx * q.nx + e.vz * q.nz > 0, l + ' throws you back in');
      assert(-Math.sin(e.yaw) * q.nx - Math.cos(e.yaw) * q.nz > .999, l + ' does not make you look out of the front');
    }
    if (wall) return;
    for (const s of [1.9, -1.9]) {
      const e = ent({x: p.x + p.nz * Math.sign(s) * 3.5, y: p.y, z: p.z - p.nx * Math.sign(s) * 3.5, vx: -p.nz * Math.sign(s) * 8, vz: p.nx * Math.sign(s) * 8});
      e.yaw = Math.atan2(-e.vx, -e.vz);
      for (let n = 0; n < 30; n++) physics(map, e, TICK_DT);
      assert(!e.prtCd, `${label}: portal ${i} opened from the side at ${s}`);
    }
  }));
}

// skatepark pipe: walk at the side, you stop on the pipe; front still goes through
function testPipeSide() {
  const map = buildMap({seed: 3, arena: 5, mode: 0}), p = map.portals[0];
  const side = ent({x: p.x + p.nz * 3.2, y: p.y, z: p.z - p.nx * 3.2, vx: -p.nz * 10, vz: p.nx * 10});
  for (let i = 0; i < 40; i++) physics(map, side, TICK_DT);
  assert(!side.prtCd, 'side of the skatepark pipe must not teleport');
  const along = (side.x - p.x) * p.nz - (side.z - p.z) * p.nx;
  assert(Math.abs(along) > 1.7, 'pipe side stops you, at ' + along);
  const front = ent({x: p.x + p.nx * 1.6, y: p.y, z: p.z + p.nz * 1.6, yaw: Math.atan2(p.nx, p.nz)});
  front.inp.fwd = 1;
  let n = 0; while (!front.prtCd && n++ < 60) physics(map, front, TICK_DT);
  assert(front.prtCd > 0, 'front of the skatepark pipe still teleports');
}

// nobody starts in a portal and no item lies in one
function testClear() {
  rounds(20, (map, label) => {
    for (const p of map.portals) for (const [x, z, y] of [...map.spawns, ...map.items.map(i => [i.x, i.z, i.y])]) assert(Math.abs((y || 0) - p.y) > 2 || Math.hypot(x - p.x, z - p.z) > 1.6, `${label}: something starts in the portal at ${p.x}, ${p.z}`);
  });
}

// online: the view turns with you, for the host and for a guest, and a late snapshot does not undo the trip
function testOnlineView() {
  const src = fs.readFileSync(path.join(root, 'mp-client.js'), 'utf8');
  const cut = name => { const a = src.indexOf('function ' + name + '('); return src.slice(a, src.indexOf('\n}\n', a) + 3); };
  const bc = {player: {yaw: 1, prevYaw: 1}, netFx: {move() {}}};
  const moveFx = new Function('bc', 'moveEvents', cut('moveFx') + 'return moveFx;')(bc, moveEvents);
  const map = buildMap({seed: 3, arena: 7, mode: 0}), p = map.portals[0], e = ent({alive: true, x: p.x + p.nx, y: p.y, z: p.z + p.nz, vx: -p.nx * 8, vz: -p.nz * 8, yaw: 1});
  let a; do { a = moveState(e); physics(map, e, TICK_DT); moveFx(a, moveState(e), 1); } while (!e.prtCd);
  assert(bc.player.yaw === e.yaw && bc.player.prevYaw === e.yaw, 'the view does not turn with the portal');
  // replay: back to before the portal, then the same inputs again
  const pending = [], live = ent({alive: true, x: p.x + p.nx * 1.5, y: p.y, z: p.z + p.nz * 1.5, vx: -p.nx * 14, vz: -p.nz * 14, yaw: 1}), start = {...live};
  for (let i = 0; i < 12; i++) { pending.push({prtCd: live.prtCd}); physics(map, live, TICK_DT); }
  const again = {...live, ...start, inp: live.inp, prtCd: live.prtCd};
  const part = src.slice(src.indexOf('    if (pending.length) e.prtCd'), src.indexOf('\n', src.indexOf('    for (const inp of pending)')));
  new Function('pending', 'e', 'applyPredictInput', part)(pending, again, x => physics(map, x, TICK_DT));
  assert(live.prtCd > 0 && Math.hypot(again.x - live.x, again.z - live.z) < 1e-6, 'a snapshot puts you back in front of the portal');
}

// online bots know the way: floor portals can be walked to from the middle of the floor
function testRoutes() {
  rounds(8, (map, label) => {
    const nav = buildNav(map), from = nav.nodeAt(0, 0, 30);
    map.portals.forEach((p, i) => {
      const n = nav.nodeAt(p.x + p.nx * .8, p.y, p.z + p.nz * .8), q = map.portals[i ^ 1];
      assert(n.portal && Math.abs(n.y - p.y) < .1 && Math.abs(n.portal.to.y - q.y) < .1, `${label}: portal ${i} is missing in the route map`);
      if (p.y < 1) assert(nav.field(n).dist[from.i] < 1e9, `${label}: no way to portal ${i}`);
    });
  });
}

// Rooftops: the shed roofs with the portals can be reached from the high decks with a jump and a dash
function testShedRoof() {
  for (let i = 1; i <= 10; i++) for (const s of [1, -1]) {
    const map = buildMap({seed: i * 7919, arena: 3, mode: 0});
    const made = [-5, -4, -3, -2].some(tz => [6, 10, 14, 18].some(wait => {
      const e = ent({x: 16 * s, y: 6, z: -16 * s, prtCd: 9}); e.yaw = Math.atan2(-(29 * s - e.x), -(tz * s - e.z)); e.inp.fwd = 1;
      let off = -1;
      for (let k = 0; k < 240; k++) {
        const go = off < 0 && e.ground && Math.max(Math.abs(e.x - 16 * s), Math.abs(e.z + 16 * s)) > 2.7;
        if (go) off = k;
        e.inp.jump = go; e.inp.dash = off >= 0 && k === off + wait;
        physics(map, e, 1 / 60);
        if (off >= 0 && k > off + 3 && e.ground) break;
      }
      return Math.abs(e.y - 3.5) < .1 && Math.abs(e.x) > 27;
    }));
    assert(made, `seed ${i * 7919}: can't get on the shed roof at x ${30 * s}`);
  }
}

// run the real world section of index.html, with the browser parts stubbed out
const from = html.indexOf('// ---------- world ----------'), to = html.indexOf('// ---------- ray tests ----------');
const ctx = new Proxy({}, {get: (o, k) => k in o ? o[k] : () => ({width: 10, addColorStop() {}}), set: (o, k, v) => { o[k] = v; return true; }});
const env = {
  THREE, LowPoly: globalThis.LowPoly, window: {LowPoly: globalThis.LowPoly}, V: THREE.Vector3, document: {createElement: () => ({getContext: () => ctx})}, canvasTex: () => new THREE.Texture(), glowTex: new THREE.Texture(), hex: () => '#fff',
  scene: {background: new THREE.Color(), fog: {color: new THREE.Color(), near: 0, far: 0}, add() {}}, touch: true, ents: [], RAD, makeVentFx() {}, makeJetFx() {}
};
const game = new Function(...Object.keys(env), `let mode = 0, gt = 0, ventFx, fanFx, jetFx, jetFan;\n${html.slice(from, to)}
  return {world, portals, build(a, m, seed) {
    world.clear(); [items, movers, towers, boxes, ramps, floaters, portals, pads, spawns, vents, jets, belts].forEach(l => { l.length = 0; });
    arena = a; mode = m; layoutRnd = seededRnd(seed); try { buildModels(); } finally { layoutRnd = null; }
  }};`)(...Object.values(env));

// the way through: nothing solid where a body walks, from 1 in front of the ring to 1 behind it (.3 for a hole in the wall). What lies up to knee height does not count
function testOpen() {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), t = new THREE.Triangle(a, b, c), box = new THREE.Box3(), inv = new THREE.Matrix4(), m = new THREE.Matrix4();
  for (let arena = 0; arena < 9; arena++) for (const mode of [0, 5]) {
    game.build(arena, mode, 7919);
    game.world.updateMatrixWorld(true);
    let near = 0;
    for (const p of game.portals) {
      inv.makeRotationY(Math.atan2(p.nx, p.nz)).setPosition(p.x, p.y, p.z).invert();
      box.set(new THREE.Vector3(-.65, .6, Math.abs(p.x) > 39 ? -.3 : -1), new THREE.Vector3(.65, 2.6, 1));
      game.world.traverse(o => {
        if (!o.isMesh || o.isInstancedMesh || o.material.transparent) return;
        m.multiplyMatrices(inv, o.matrixWorld);
        const v = o.geometry.attributes.position, ix = o.geometry.index, n = ix ? ix.count : v.count, at = i => ix ? ix.getX(i) : i;
        for (let i = 0; i < n; i += 3) {
          a.fromBufferAttribute(v, at(i)).applyMatrix4(m); b.fromBufferAttribute(v, at(i + 1)).applyMatrix4(m); c.fromBufferAttribute(v, at(i + 2)).applyMatrix4(m);
          assert(!box.intersectsTriangle(t), `${NAMES[arena]} mode ${mode}: a model blocks the portal at ${p.x}, ${p.z}: ${a.toArray().map(q => q.toFixed(1))}`);
          if (Math.abs(a.z) < 1.2 && Math.hypot(a.x, a.y - 1.7) > 1.66 && Math.hypot(a.x, a.y - 1.7) < 3.2 && a.y > .1) near++;
        }
      });
    }
    assert(near > 60 * game.portals.length, `${NAMES[arena]} mode ${mode}: no object round the portals`);
  }
}

let failed = 0;
for (const [name, fn] of [['same-table', testSameTable], ['spots', testSpots], ['room', testRoom], ['trip', testTrip], ['any-side', testAnySide], ['pipe-side', testPipeSide], ['clear', testClear], ['online-view', testOnlineView], ['routes', testRoutes], ['shed-roof', testShedRoof], ['way-open', testOpen]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
