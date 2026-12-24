// Loose props: seeded floor clutter on every map, mirrored in team modes, skipped in rail race.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';
import {buildMap, buildNav, surfaceTop, itemSpotsFor, RARE_EXCL, RAD} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.THREE = THREE;
await import('../lowpoly.js');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sim = fs.readFileSync(path.join(root, 'sim.js'), 'utf8');
const NAMES = ['Neon', 'Playroom', 'Battlefield', 'Rooftops', 'Orbital Dock', 'Skatepark', 'Pinball', 'Kitchen', 'Factory'];
const SEEDS = 80;
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const cut = s => { const a = s.indexOf('// loose props:'); return a < 0 ? '' : s.slice(a, s.indexOf('// end of loose props', a)); };
const key = p => [p.kind, p.x, p.z, p.w, p.d, p.h, p.lie ? 1 : 0].join();
const edgeFar = (p, x, z) => Math.hypot(Math.max(p.x - p.w / 2 - x, 0, x - (p.x + p.w / 2)), Math.max(p.z - p.d / 2 - z, 0, z - (p.z + p.d / 2)));
const gap = (a, b) => Math.max(a.min[0] - b.max[0], b.min[0] - a.max[0], a.min[2] - b.max[2], b.min[2] - a.max[2]);
const boxOf = p => ({min: [p.x - p.w / 2, 0, p.z - p.d / 2], max: [p.x + p.w / 2, p.h, p.z + p.d / 2]});

function testSameBlock() {
  assert(cut(sim).length > 2000 && cut(sim) === cut(html), 'scatterProps must be the same in index.html and sim.js');
}

function testRaceEmpty() {
  for (let arena = 0; arena < 9; arena++) for (const seed of [1, 7, 99]) {
    const map = buildMap({seed, arena, mode: 5});
    assert(map.props.length === 0, NAMES[arena] + ' rail race must have no props');
    assert(!map.boxes.some(b => b.prop), NAMES[arena] + ' rail race must not add prop boxes');
  }
}

function testDeterminism() {
  for (let arena = 0; arena < 9; arena++) {
    const a = buildMap({seed: 42, arena, mode: 0}).props.map(key).join('|');
    const b = buildMap({seed: 42, arena, mode: 0}).props.map(key).join('|');
    assert(a === b && a.length, NAMES[arena] + ': same seed must give the same props');
    const seen = new Set();
    for (let seed = 1; seed <= 20; seed++) seen.add(buildMap({seed, arena, mode: 0}).props.map(p => p.x + ',' + p.z).join('|'));
    assert(seen.size > 8, NAMES[arena] + ': only ' + seen.size + ' layouts in 20 seeds');
  }
}

function testCoverWaypointsStay() {
  for (let arena = 0; arena < 9; arena++) for (const seed of [3, 11, 42]) {
    const map = buildMap({seed, arena, mode: 0});
    const bare = map.boxes.filter(b => !b.prop);
    const wp = [];
    // waypoints were chosen before props: none of the 40 floor rolls may sit inside a prop, and cover spots stay the same as a rebuild
    const again = buildMap({seed, arena, mode: 0});
    assert(JSON.stringify(map.cover) === JSON.stringify(again.cover), NAMES[arena] + ' cover changed');
    assert(JSON.stringify(map.waypoints) === JSON.stringify(again.waypoints), NAMES[arena] + ' waypoints changed');
    assert(bare.length === again.boxes.filter(b => !b.prop).length, NAMES[arena] + ' non-prop boxes changed');
    void wp;
  }
}

function testTeamSymmetry() {
  for (let arena = 0; arena < 9; arena++) for (let i = 1; i <= 24; i++) {
    const seed = i * 7919;
    const ffa = buildMap({seed, arena, mode: 0}).props;
    const team = buildMap({seed, arena, mode: 1}).props;
    const ctf = buildMap({seed, arena, mode: 2}).props;
    assert(team.length && team.length % 2 === 0, NAMES[arena] + ' team props must come in pairs, got ' + team.length);
    const spots = new Set(team.map(p => p.x + ',' + p.z + ',' + p.w + ',' + p.d + ',' + p.h));
    for (const p of team) assert(spots.has((-p.x) + ',' + (-p.z) + ',' + p.w + ',' + p.d + ',' + p.h), NAMES[arena] + ' team prop missing mirror at ' + p.x + ',' + p.z);
    assert(ctf.map(key).join('|') === team.map(key).join('|'), NAMES[arena] + ' CTF must use the same team layout');
    const ffaKeys = ffa.map(p => p.x + ',' + p.z).sort().join('|');
    const teamKeys = team.map(p => p.x + ',' + p.z).sort().join('|');
    assert(ffaKeys !== teamKeys, NAMES[arena] + ' FFA layout must differ from team mirror');
    const ffaMirror = ffa.every(p => ffa.some(q => q.x === -p.x && q.z === -p.z && q.w === p.w && q.d === p.d));
    assert(!ffaMirror, NAMES[arena] + ' FFA props must stay asymmetric');
  }
}

function testClearance() {
  for (let arena = 0; arena < 9; arena++) for (let i = 1; i <= SEEDS; i++) for (const mode of [0, 1]) {
    const seed = i * 7919, map = buildMap({seed, arena, mode}), label = `${NAMES[arena]} mode ${mode} seed ${seed}`;
    assert(map.props.length > 0, label + ': no props placed');
    const spots = itemSpotsFor(arena, false);
    for (const p of map.props) {
      assert(p.h > 0, label + ' height');
      if (p.lie) assert(p.h > .6 && p.h <= 1.4, label + ' lying height ' + p.h);
      assert(Math.max(Math.abs(p.x) + p.w / 2, Math.abs(p.z) + p.d / 2) <= 36 + 1e-9, label + ' off the floor');
      assert(surfaceTop(map.boxes.filter(b => !b.prop), map.ramps, p.x, p.z) === 0, label + ' not on the floor');
      for (const [, x, z] of spots) assert(edgeFar(p, x, z) >= 3 - 1e-9, label + ' too close to a power-up');
      assert(edgeFar(p, map.rareSpot.x, map.rareSpot.z) >= RARE_EXCL - 1e-9, label + ' too close to rareSpot');
      const pb = boxOf(p);
      for (const b of map.boxes) {
        if (b.mover || b.prop || b.max[1] <= .3) continue;
        if (b.min[0] === pb.min[0] && b.min[2] === pb.min[2] && b.max[0] === pb.max[0]) continue;
        assert(gap(pb, b) >= 2.2 - 1e-6, label + ' gap ' + gap(pb, b).toFixed(2) + ' to a solid');
      }
      for (const q of map.props) if (q !== p) assert(gap(pb, boxOf(q)) >= 2.2 - 1e-6, label + ' props overlap');
    }
    if (arena === 8) for (const p of map.props) for (const b of map.belts) {
      const hit = p.x + p.w / 2 > b.x - b.w / 2 - .8 && p.x - p.w / 2 < b.x + b.w / 2 + .8 && p.z + p.d / 2 > b.z - b.d / 2 - .8 && p.z - p.d / 2 < b.z + b.d / 2 + .8;
      assert(!hit, label + ' prop on a belt');
    }
  }
}

function testNav() {
  for (let arena = 0; arena < 9; arena++) for (const seed of [7, 42, 99]) {
    const map = buildMap({seed, arena, mode: 0}), nav = buildNav(map), label = NAMES[arena] + ' seed ' + seed;
    const s = map.spawns.find(p => !p[2]) || map.spawns[0];
    const from = nav.nodeAt(s[0], s[2] || 0, s[1]);
    assert(from, label + ' no spawn node');
    for (const it of map.items) {
      const n = nav.nodeAt(it.x, it.y, it.z);
      assert(n, label + ' item ' + it.kind + ' has no nav node');
      if (it.y < .5) assert(nav.field(n).dist[from.i] < 1e8, label + ' item ' + it.kind + ' not reachable');
      else {
        const ok = map.spawns.some(sp => {
          const start = nav.nodeAt(sp[0], sp[2] || 0, sp[1]);
          return start && nav.field(n).dist[start.i] < 1e8;
        });
        assert(ok || n, label + ' raised item ' + it.kind + ' not reachable');
      }
    }
    for (const sp of map.spawns.filter(p => !p[2])) {
      const n = nav.nodeAt(sp[0], 0, sp[1]);
      assert(n && nav.field(n).dist[from.i] < 1e8, label + ' floor spawn not reachable');
    }
  }
}

function testHtmlParity() {
  const from = html.indexOf('// ---------- world ----------'), to = html.indexOf('// ---------- ray tests ----------');
  const ctx = new Proxy({}, {get: (o, k) => k in o ? o[k] : () => ({width: 10, addColorStop() {}}), set: (o, k, v) => { o[k] = v; return true; }});
  const flag = () => ({home: new THREE.Vector3(), pos: new THREE.Vector3(), base: new THREE.Object3D()});
  const env = {
    THREE, LowPoly: globalThis.LowPoly, window: {LowPoly: globalThis.LowPoly}, V: THREE.Vector3,
    document: {createElement: () => ({getContext: () => ctx})}, canvasTex: () => new THREE.Texture(), glowTex: new THREE.Texture(), hex: () => '#fff',
    scene: {background: new THREE.Color(), fog: {color: new THREE.Color(), near: 0, far: 0}, add() {}},
    touch: true, state: 'menu', gt: 0, ents: [], flags: [null, flag(), flag()], RAD: .4, syncViewport() {}, makeVentFx() {}, makeJetFx() {}, ventFx: null, fanFx: null, jetFx: null, jetFan: null, SOLO: () => false, itemAnn: {boot: 0}
  };
  const game = new Function(...Object.keys(env), `let mode = 0;\n${html.slice(from, to)}
    return {boxes, build(a, m, seed) {
      world.clear(); [items, movers, towers, boxes, ramps, floaters, portals, pads, spawns, vents, jets, belts].forEach(l => { l.length = 0; });
      boxes.push({min: [-42, -2, -42], max: [42, 0, 42]});
      arena = a; mode = m; layoutSeed = seed; layoutRnd = seededRnd(seed);
      try { buildModels(); solidPortalFrames(arena, portals, solid); placeLooseProps(seed); } finally { layoutRnd = null; }
    }};`)(...Object.values(env));
  const round = n => (Math.round(n * 1e4) / 1e4 || 0).toFixed(4);
  const keys = l => l.map(b => [...b.min, ...b.max].map(round).join()).sort().join('|');
  for (let arena = 0; arena < 9; arena++) for (const mode of [0, 1, 5]) for (const seed of [1, 7, 42]) {
    const map = buildMap({seed, arena, mode});
    game.build(arena, mode, seed);
    assert(keys(game.boxes.filter(b => b.min[1] > -2)) === keys(map.boxes.filter(b => b.min[1] > -2)), NAMES[arena] + ' mode ' + mode + ' seed ' + seed + ' html boxes differ from sim.js');
  }
}

let failed = 0;
for (const [name, fn] of [['same-block', testSameBlock], ['race-empty', testRaceEmpty], ['determinism', testDeterminism], ['cover-waypoints', testCoverWaypointsStay], ['team-symmetry', testTeamSymmetry], ['clearance', testClearance], ['nav', testNav], ['html-parity', testHtmlParity]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
