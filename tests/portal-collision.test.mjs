// Portal frames: same hitboxes offline and online, sides block, front and back still teleport, bots and spawns stay free.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';
import {buildMap, buildNav, physics, rayWorld, createMatch, BOT_NAMES, RAD, HGT, TICK_DT} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.THREE = THREE;
await import('../lowpoly.js');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), sim = fs.readFileSync(path.join(root, 'sim.js'), 'utf8');
const NAMES = ['Neon', 'Playroom', 'Battlefield', 'Rooftops', 'Orbital Dock', 'Skatepark', 'Pinball', 'Kitchen', 'Factory'];
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const ent = o => ({vx: 0, vy: 0, vz: 0, yaw: 0, ground: true, dashCd: 0, pw: {}, prtCd: 0, inp: {fwd: 0, side: 0, jump: false, dash: false}, ...o});
const key = b => [...b.min, ...b.max].map(n => n.toFixed(4)).join();
const cut = s => { const a = s.indexOf('// portal frames:'); return a < 0 ? '' : s.slice(a, s.indexOf('// end of portal frames', a)); };

function testSameFrames() {
  assert(cut(sim).length > 800 && cut(sim) === cut(html), 'portal frames must be the same in index.html and sim.js');
}

const from = html.indexOf('// ---------- world ----------'), to = html.indexOf('// ---------- ray tests ----------');
const ctx = new Proxy({}, {get: (o, k) => k in o ? o[k] : () => ({width: 10, addColorStop() {}}), set: (o, k, v) => { o[k] = v; return true; }});
const env = {
  THREE, LowPoly: globalThis.LowPoly, window: {LowPoly: globalThis.LowPoly}, V: THREE.Vector3, document: {createElement: () => ({getContext: () => ctx})}, canvasTex: () => new THREE.Texture(), glowTex: new THREE.Texture(), hex: () => '#fff',
  scene: {background: new THREE.Color(), fog: {color: new THREE.Color(), near: 0, far: 0}, add() {}}, touch: true, ents: [], RAD, makeVentFx() {}, makeJetFx() {}
};
const game = new Function(...Object.keys(env), `let mode = 0, gt = 0, ventFx, fanFx, jetFx, jetFan;\n${html.slice(from, to)}
  return {boxes, portals, build(a, m, seed) {
    world.clear(); [items, movers, towers, boxes, ramps, floaters, portals, pads, spawns, vents, jets, belts].forEach(l => { l.length = 0; });
    boxes.push({min: [-42, -2, -42], max: [42, 0, 42]});
    arena = a; mode = m; layoutSeed = seed; layoutRnd = seededRnd(seed); try { buildModels(); solidPortalFrames(arena, portals, solid); placeLooseProps(seed); } finally { layoutRnd = null; }
  }};`)(...Object.values(env));

function testParity() {
  for (let arena = 0; arena < 9; arena++) for (const mode of [0, 5]) for (const seed of [1, 7, 42]) {
    const map = buildMap({seed, arena, mode});
    game.build(arena, mode, seed);
    const a = game.boxes.filter(b => b.min[1] > -2).map(key).sort(), b = map.boxes.filter(x => x.min[1] > -2).map(key).sort();
    assert(a.join('|') === b.join('|'), `${NAMES[arena]} mode ${mode} seed ${seed}: portal frames differ`);
    assert(map.portals.every(p => map.boxes.some(box => {
      const along = Math.abs((box.min[0] + box.max[0]) / 2 - p.x) * Math.abs(p.nx) + Math.abs((box.min[2] + box.max[2]) / 2 - p.z) * Math.abs(p.nz);
      const side = Math.abs(((box.min[0] + box.max[0]) / 2 - p.x) * p.nz - ((box.min[2] + box.max[2]) / 2 - p.z) * p.nx);
      return along < 1.2 && side > 1.4 && box.max[1] > p.y + 1 && box.min[1] < p.y + 2;
    })), `${NAMES[arena]}: no side box on a portal`);
  }
}

function walk(map, e, n = 40) { for (let i = 0; i < n && !e.prtCd; i++) physics(map, e, TICK_DT); }

function testFrontBack() {
  for (let arena = 0; arena < 9; arena++) for (const mode of [0, 5]) {
    const map = buildMap({seed: 3, arena, mode}), label = `${NAMES[arena]} mode ${mode}`;
    map.portals.forEach((p, i) => {
      const q = map.portals[i ^ 1];
      for (const dir of Math.abs(p.x) > 39 ? [1] : [1, -1]) {
        const e = ent({x: p.x + p.nx * 1.25 * dir, y: p.y, z: p.z + p.nz * 1.25 * dir, yaw: Math.atan2(p.nx * dir, p.nz * dir)});
        e.inp.fwd = 1; walk(map, e, 50);
        assert(e.prtCd > 0, `${label}: portal ${i} blocked from ${dir > 0 ? 'front' : 'back'}`);
        assert(Math.hypot(e.x - q.x - q.nx * 1.2, e.z - q.z - q.nz * 1.2) < .05, `${label}: portal ${i} exit snagged`);
      }
    });
  }
}

function testSideBlocked() {
  for (const arena of [0, 2, 3, 4, 5, 6, 7, 8]) for (const seed of [3, 11]) {
    const map = buildMap({seed, arena, mode: 0});
    map.portals.forEach((p, i) => {
      if (Math.abs(p.x) > 39) return;
      for (const s of [3.5, -3.5]) {
        const e = ent({x: p.x + p.nz * s, y: p.y, z: p.z - p.nx * s, vx: -p.nz * Math.sign(s) * 9, vz: p.nx * Math.sign(s) * 9});
        walk(map, e, 36);
        const side = Math.abs((e.x - p.x) * p.nz - (e.z - p.z) * p.nx);
        assert(!e.prtCd, `${NAMES[arena]} seed ${seed}: portal ${i} teleported from the side`);
        assert(side > 1.35, `${NAMES[arena]} seed ${seed}: walked through portal ${i} side, side=${side.toFixed(2)}`);
      }
    });
  }
  // Skatepark pipe: brush the outer wall, no teleport
  const map = buildMap({seed: 5, arena: 5, mode: 0}), p = map.portals[0];
  const e = ent({x: p.x + 3.4, y: 0, z: p.z, vx: -8, vz: 0});
  walk(map, e, 30);
  assert(!e.prtCd && e.x > p.x + 1.5, 'Skatepark pipe let a side brush teleport or pass through');
}

function testShots() {
  for (let arena = 0; arena < 9; arena++) {
    const map = buildMap({seed: 7, arena, mode: 0});
    for (const p of map.portals) {
      if (Math.abs(p.x) > 39) continue;
      const o = {x: p.x + p.nz * 3.2, y: p.y + 1.5, z: p.z - p.nx * 3.2}, d = {x: -p.nz, y: 0, z: p.nx};
      assert(rayWorld(map, o, d, 3.2) < 2.4, `${NAMES[arena]}: beam passed through portal side at ${p.x}, ${p.z}`);
      const f = {x: p.x + p.nx * 2.2, y: p.y + 1.5, z: p.z + p.nz * 2.2}, fd = {x: -p.nx, y: 0, z: -p.nz};
      assert(rayWorld(map, f, fd, 2.2) > 2.1, `${NAMES[arena]}: beam blocked in the portal opening at ${p.x}, ${p.z}`);
    }
  }
}

function testClear() {
  for (let arena = 0; arena < 9; arena++) for (let i = 1; i <= 12; i++) {
    const map = buildMap({seed: i * 7919, arena, mode: 0}), label = `${NAMES[arena]} seed ${i * 7919}`;
    const frame = b => map.portals.some(p => Math.hypot((b.min[0] + b.max[0]) / 2 - p.x, (b.min[2] + b.max[2]) / 2 - p.z) < 4.5 && b.min[1] >= p.y - .01 && b.max[0] - b.min[0] < 6 && b.max[2] - b.min[2] < 6);
    for (const [x, z, y] of map.spawns) {
      const over = b => x + RAD > b.min[0] && x - RAD < b.max[0] && z + RAD > b.min[2] && z - RAD < b.max[2] && (y || 0) + HGT > b.min[1] && (y || 0) < b.max[1];
      assert(!map.boxes.some(b => !b.mover && frame(b) && over(b) && b.max[1] > (y || 0) + .05), `${label}: spawn stuck in a portal frame at ${x}, ${z}`);
    }
    const nav = buildNav(map);
    map.portals.forEach((p, n) => {
      const node = nav.nodeAt(p.x + p.nx * 1.1, p.y, p.z + p.nz * 1.1);
      assert(node && Math.abs(node.y - p.y) < .35, `${label}: bot cannot stand in front of portal ${n}`);
    });
  }
}

function testGaps() {
  for (let arena = 0; arena < 9; arena++) for (const mode of [0, 5]) for (const seed of [1, 7, 42]) {
    const map = buildMap({seed, arena, mode});
    for (const p of map.portals) {
      const frames = map.boxes.filter(b => !b.mover && Math.hypot((b.min[0] + b.max[0]) / 2 - p.x, (b.min[2] + b.max[2]) / 2 - p.z) < 5 && b.min[1] >= p.y - .01 && b.max[1] <= p.y + 4.8);
      for (const f of frames) for (const o of map.boxes) {
        if (o === f || o.mover || frames.includes(o)) continue;
        if (o.max[1] <= f.min[1] + .55 || o.min[1] >= f.min[1] + 1.7) continue;
        const gapX = f.max[0] < o.min[0] ? o.min[0] - f.max[0] : o.max[0] < f.min[0] ? f.min[0] - o.max[0] : -1;
        const gapZ = f.max[2] < o.min[2] ? o.min[2] - f.max[2] : o.max[2] < f.min[2] ? f.min[2] - o.max[2] : -1;
        const zOv = Math.min(f.max[2], o.max[2]) - Math.max(f.min[2], o.min[2]);
        const xOv = Math.min(f.max[0], o.max[0]) - Math.max(f.min[0], o.min[0]);
        if (Math.abs(p.x) > 39 || Math.abs(p.z) > 39) continue;
        assert(!(zOv > .25 && gapX > .02 && gapX < 1.3), `${NAMES[arena]}: portal frame leaves a ${gapX.toFixed(2)} gap`);
        assert(!(xOv > .25 && gapZ > .02 && gapZ < 1.3), `${NAMES[arena]}: portal frame leaves a ${gapZ.toFixed(2)} gap`);
      }
    }
  }
}

function testBots() {
  for (let arena = 0; arena < 9; arena++) {
    const m = createMatch({seed: 5, arena, mode: 0, maxScore: 99});
    while (m.gt < 2) m.step();
    for (let i = 0; i < 4; i++) m.addPlayer({id: i, name: BOT_NAMES[i], bot: true, team: 1 + i % 2});
    const still = m.ents.map(() => ({x: 0, z: 0, n: 0}));
    for (let t = 0; t < 12 * 60; t++) {
      m.step();
      m.ents.forEach((e, k) => {
        const l = still[k];
        if (!e.alive || Math.hypot(e.x - l.x, e.z - l.z) > 1.5) Object.assign(l, {x: e.x, z: e.z, n: 0});
        else if (++l.n > 240) {
          const near = m.map.portals.some(p => Math.hypot(e.x - p.x, e.z - p.z) < 4.2 && Math.abs(e.y - p.y) < 1.2);
          assert(!near, `${NAMES[arena]}: ${e.name} wedged by a portal at ${e.x.toFixed(1)}, ${e.z.toFixed(1)}`);
        }
      });
    }
  }
}

function testRace() {
  for (let arena = 0; arena < 9; arena++) {
    const map = buildMap({seed: 9, arena, mode: 5});
    assert(map.portals.length >= 2, NAMES[arena] + ': rail race lost its portals');
    map.portals.forEach((p, i) => {
      const e = ent({x: p.x + p.nx * 1.25, y: p.y, z: p.z + p.nz * 1.25});
      e.yaw = Math.atan2(p.nx, p.nz); e.inp.fwd = 1; walk(map, e, 50);
      assert(e.prtCd > 0, `${NAMES[arena]} rail race: portal ${i} broken`);
    });
  }
}

let failed = 0;
for (const [name, fn] of [['same-frames', testSameFrames], ['parity', testParity], ['front-back', testFrontBack], ['side-blocked', testSideBlocked], ['shots', testShots], ['clear', testClear], ['gaps', testGaps], ['bots', testBots], ['rail-race', testRace]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
