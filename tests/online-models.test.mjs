// Online matches draw the same map models as offline play, on the towers, ramps and hitboxes of the shared sim map.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';
import {buildMap} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.THREE = THREE;
await import('../lowpoly.js');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const NAMES = ['Neon', 'Playroom', 'Battlefield', 'Rooftops', 'Orbital Dock', 'Skatepark', 'Pinball', 'Kitchen', 'Factory'];
const SEEDS = [1, 7, 42, 2026, 0xfffffff0];

function assert(cond, msg) { if (!cond) throw new Error(msg); }

// run the real world section of index.html, with the browser parts stubbed out
const from = html.indexOf('// ---------- world ----------'), to = html.indexOf('// ---------- ray tests ----------');
assert(from >= 0 && to > from, 'index.html world section not found');
const flag = () => ({home: new THREE.Vector3(), pos: new THREE.Vector3(), base: new THREE.Object3D()});
const ctx = new Proxy({}, {get: (o, k) => k in o ? o[k] : () => ({width: 10, addColorStop() {}}), set: (o, k, v) => { o[k] = v; return true; }});
const env = {
  THREE, LowPoly: globalThis.LowPoly, window: {LowPoly: globalThis.LowPoly}, V: THREE.Vector3,
  document: {createElement: () => ({getContext: () => ctx})}, canvasTex: () => new THREE.Texture(), glowTex: new THREE.Texture(), hex: () => '#fff',
  scene: {background: new THREE.Color(), fog: {color: new THREE.Color(), near: 0, far: 0}, add() {}},
  small: true, touch: true, state: 'menu', gt: 0, ents: [], flags: [null, flag(), flag()], RAD: .4, syncViewport() {}, makeVentFx() {}, makeJetFx() {}, ventFx: null, fanFx: null, jetFx: null, jetFan: null, SOLO: () => false, itemAnn: {boot: 0}
};
const game = new Function(...Object.keys(env), `let mode = 0;\n${html.slice(from, to)}
  return {world, boxes, ramps, towers, pads, portals, movers, buildArenaFromSim, buildModels, syncVisualMovers,
    set(a, m) { arena = a; mode = m; },
    // the hitboxes the models were made for, before the sim map replaces them
    drawn(map) {
      world.clear(); [items, movers, towers, boxes, ramps, floaters, portals, pads, spawns, vents, jets, belts].forEach(a => { a.length = 0; });
      layoutSeed = map.seed; layoutRnd = seededRnd(map.seed); try { buildModels(); solidPortalFrames(arena, portals, solid); placeLooseProps(map.seed); } finally { layoutRnd = null; }
      return {boxes: [...boxes], ramps: [...ramps], towers: [...towers], pads: [...pads], portals: [...portals]};
    }};`)(...Object.values(env));

const round = n => (Math.round(n * 1e4) / 1e4 || 0).toFixed(4);
const boxKeys = l => l.map(b => [...b.min, ...b.max].map(round).join()).sort();
const keys = (l, ...f) => l.map(o => f.map(k => typeof o[k] === 'number' ? round(o[k]) : o[k]).join()).sort();
const same = (a, b, msg) => { const x = a.filter(k => !b.includes(k)), y = b.filter(k => !a.includes(k)); assert(!x.length && !y.length && a.length === b.length, `${msg}: only drawn ${x.slice(0, 3).join(' | ')}; only in sim.js ${y.slice(0, 3).join(' | ')}; ${a.length} vs ${b.length}`); };

function eachMap(fn) {
  for (let arena = 0; arena < 9; arena++) for (const mode of [0, 5]) for (const seed of SEEDS) {
    game.set(arena, mode);
    fn(buildMap({seed, arena, mode}), `${NAMES[arena]} mode ${mode} seed ${seed}`, arena);
  }
}

function testModelsMatchSim() {
  eachMap((map, label) => {
    const d = game.drawn(map);
    same(boxKeys(d.boxes.filter(b => b.min[1] > -2)), boxKeys(map.boxes.filter(b => b.min[1] > -2)), label + ' boxes');
    same(keys(d.ramps, 'axis', 'a0', 'a1', 'c0', 'c1', 'h'), keys(map.ramps, 'axis', 'a0', 'a1', 'c0', 'c1', 'h'), label + ' ramps');
    same(keys(d.towers, 'x', 'z', 'h', 'S', 'i', 'look'), keys(map.towers, 'x', 'z', 'h', 'S', 'i', 'look'), label + ' towers');
    same(keys(d.pads, 'x', 'z', 'dx', 'dz', 'vy', 'push'), keys(map.pads, 'x', 'z', 'dx', 'dz', 'vy', 'push'), label + ' pads');
    same(keys(d.portals, 'x', 'y', 'z', 'nx', 'nz'), keys(map.portals, 'x', 'y', 'z', 'nx', 'nz'), label + ' portals');
  });
}

function testOnlineCollision() {
  eachMap((map, label) => {
    game.buildArenaFromSim(map);
    same(boxKeys(game.boxes), boxKeys(map.boxes), label + ' online boxes');
    assert(game.ramps.length === map.ramps.length && game.towers.length === map.towers.length, label + ' online ramps and towers');
    assert(game.movers.length === (map.arena === 8 ? map.mode === 5 ? 2 : 10 : map.arena === 3 && map.mode !== 5 ? 4 : map.arena === 7 && map.mode !== 5 ? 17 : map.arena === 2 && map.mode !== 5 ? 7 : 1) && game.movers.every(m => game.boxes.includes(m.b)), label + ' moving platform');
  });
}

function testMoverModels() {
  for (let arena = 0; arena < 9; arena++) {
    game.set(arena, 0);
    const map = buildMap({seed: 7, arena, mode: 0}), sm = map.movers[0];
    game.buildArenaFromSim(map);
    const m = game.movers[0];
    const at = t => {
      const p = sm.fn(t); Object.assign(sm.last, p);
      sm.b.min = [p.x - sm.w / 2, p.y - sm.h, p.z - sm.d / 2]; sm.b.max = [p.x + sm.w / 2, p.y, p.z + sm.d / 2];
      game.syncVisualMovers(map);
    };
    for (let i = 0; i <= 120; i++) at(i / 60);
    const y = sm.last.y - (m.visual ? m.h : m.h / 2);
    assert(Math.abs(m.mesh.position.y - y) < 1e-6, NAMES[arena] + ' moving platform height ' + m.mesh.position.y + ' should be ' + y);
    if (!m.visual) continue;
    // faces the way it went (0 is right for a platform that slides towards +z)
    const turn = m.mesh.rotation.y, a = {...sm.fn(1.5)}, b = {...sm.fn(2)}, way = Math.atan2(b.x - a.x, b.z - a.z);
    if (Math.hypot(b.x - a.x, b.z - a.z) > .5) assert(Math.cos(turn - way) > .9, NAMES[arena] + ' moving model faces ' + turn + ', should be ' + way);
    at(118 / 60);
    assert(m.mesh.rotation.y === turn, NAMES[arena] + ' moving model must not flip on a small server correction');
  }
}

let failed = 0;
for (const [name, fn] of [['models-match-sim', testModelsMatchSim], ['online-collision', testOnlineCollision], ['mover-models', testMoverModels]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.stack.split('\n').slice(0, 4).join('\n')); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
