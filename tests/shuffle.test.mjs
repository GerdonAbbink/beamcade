// Shuffled cover: walls, pillars and crates get a new spot each round on every map, and never block anything. Rail race keeps the old spots.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMap, RAD} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NAMES = ['Neon', 'Playroom', 'Battlefield', 'Rooftops', 'Orbital Dock', 'Skatepark', 'Pinball', 'Kitchen', 'Factory'];
const ROUNDS = 150;
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const rects = (arena, c) => {
  const p = [2.5, 2.5, 2.5, 2.5, 2.2, 1.2, 2.2, 2.5, 2.2][arena];
  return [...c.walls.map(([x, z, w, d]) => ({x, z, w, d, top: arena === 4 ? 1.6 : arena === 5 ? 1.15 : 99})), ...c.pillars.map(([x, z]) => ({x, z, w: p, d: p, top: 99})), ...c.crates.map(([x, z, s]) => ({x, z, w: s, d: s, top: 99}))];
};
const inside = (r, b) => (b.min[0] + b.max[0]) / 2 > r.x - r.w / 2 && (b.min[0] + b.max[0]) / 2 < r.x + r.w / 2 && (b.min[2] + b.max[2]) / 2 > r.z - r.d / 2 && (b.min[2] + b.max[2]) / 2 < r.z + r.d / 2;
const dist = (r, x, z) => Math.hypot(Math.max(Math.abs(x - r.x) - r.w / 2, 0), Math.max(Math.abs(z - r.z) - r.d / 2, 0));
const gap = (r, x0, x1, z0, z1) => Math.max(x0 - r.x - r.w / 2, r.x - r.w / 2 - x1, z0 - r.z - r.d / 2, r.z - r.d / 2 - z1);
function rounds(fn) {
  for (let arena = 0; arena < 9; arena++) for (let i = 1; i <= ROUNDS; i++) { const seed = i * 7919, map = buildMap({seed, arena, mode: 0}); fn(map, rects(arena, map.cover), `${NAMES[arena]} seed ${seed}`, arena); }
}

function testSameBlock() {
  const read = f => fs.readFileSync(path.join(root, f), 'utf8');
  const cut = s => { const a = s.indexOf('// shuffled cover:'); return s.slice(a, s.indexOf('// end of shuffled cover', a)); };
  assert(cut(read('sim.js')).length > 2000 && cut(read('sim.js')) === cut(read('index.html')), 'shuffleCover must be the same in index.html and sim.js');
}

function testMoves() {
  for (let arena = 0; arena < 9; arena++) {
    const seen = new Set();
    for (let seed = 1; seed <= 20; seed++) for (const r of rects(arena, buildMap({seed, arena, mode: 0}).cover)) seen.add([r.x, r.z].join());
    assert(seen.size > 100, NAMES[arena] + ': only ' + seen.size + ' different spots in 20 rounds');
    const again = () => JSON.stringify(buildMap({seed: 5, arena, mode: 0}).cover);
    assert(again() === again(), 'the same match seed must give the same spots');
  }
}

function testRaceFixed() {
  for (let arena = 0; arena < 9; arena++) for (const seed of [1, 99]) {
    const c = buildMap({seed, arena, mode: 5}).cover;
    assert(JSON.stringify(c.pillars) === (arena === 8 ? '[[16,0],[-16,0],[4.5,16],[-4.5,-16]]' : arena === 1 ? '[[16,0],[-16.9,0],[0,16],[0,-16]]' : '[[16,0],[-16,0],[0,16],[0,-16]]') && c.walls.map(w => w.slice(0, 2).join()).join(' ') === '-14,24 14,-24 24,14 -24,-14', NAMES[arena] + ': rail race cover must not move');
  }
}

function testNothingBlocked() {
  rounds((map, cover, label, arena) => {
    assert(cover.length === ([1, 2, 7, 8].includes(arena) ? 12 : 8), label + ': something was left out');
    for (const r of cover) {
      const at = ` at ${r.x}, ${r.z}`;
      assert(gap(r, -40, 40, -40, 40) <= -2 || Math.max(Math.abs(r.x) + r.w / 2, Math.abs(r.z) + r.d / 2) <= 38, label + at + ': too close to the arena wall');
      const high = b => b.min[1] >= r.top + 2; // a deck to walk under, only on maps with their own layout
      for (const b of map.boxes) if (!b.mover && b.max[1] > .3 && !inside(r, b) && !high(b)) assert(gap(r, b.min[0], b.max[0], b.min[2], b.max[2]) > 2 * RAD + .5, label + at + ': no room to walk past a box');
      for (const p of map.ramps) {
        const up = Math.sign(p.a1 - p.a0), lo = Math.min(p.a0 - up * 3, p.a1), hi = Math.max(p.a0 - up * 3, p.a1);
        assert((p.axis === 'x' ? gap(r, lo, hi, p.c0, p.c1) : gap(r, p.c0, p.c1, lo, hi)) > .6, label + at + ': blocks a ramp');
      }
      for (const p of map.pads) {
        assert(dist(r, p.x, p.z) >= 3 - 1e-9, label + at + ': on a jump pad');
        const h = Math.max(...map.boxes.filter(b => inside(r, b)).map(b => b.max[1]));
        for (let t = 0; t < p.vy / 12; t += .02) assert(p.vy * t - 12 * t * t > h || dist(r, p.x + p.dx * p.push * t, p.z + p.dz * p.push * t) > RAD, label + at + ': in the flight of a jump pad');
      }
      for (const p of map.portals) for (const k of p.y > 1 ? [0, 3] : [0, 3, 6]) assert(dist(r, p.x + p.nx * k, p.z + p.nz * k) > 2.5, label + at + ': in front of a portal');
      for (const i of map.items) assert(dist(r, i.x, i.z) > 2, label + at + ': on an item');
      for (const s of map.spawns) if (!(s[2] >= r.top + 2)) assert(dist(r, s[0], s[1]) >= 2 - 1e-9, label + at + ': on a spawn');
      for (const j of map.jets) for (let k = 0; k < 9; k++) assert(dist(r, j.x + j.nx * k, j.z) > 1.3, label + at + ': in the side wind');
    }
    // same floor spots for King of the hill as without shuffled cover
    const bare = map.boxes.filter(b => !cover.some(r => inside(r, b)));
    for (const [x, z] of arena === 4 ? [[12, 29], [-12, -29], [29, -12], [-29, 12]] : arena === 3 ? [[0, 15], [0, -15], [14, 8], [-14, -8], [8, -14], [-8, 14]] : arena === 5 ? [[18, 12], [-18, -12], [-18, 12], [18, -12]] : arena === 1 ? [[0, 31], [0, -31], [31, 8], [-31, -8], [8, -31], [-8, 31]] : arena === 2 ? [[0, 26], [0, -26], [26, 30], [-26, -30], [26, -30], [-26, 30]] : arena === 6 ? [[22, -8], [-22, 8], [0, 35], [0, -35], [20, 8], [-20, -8]] : arena === 7 ? [[0, 24], [0, -24], [24, 0], [-24, 0]] : [...arena === 8 ? [[-6.5, 26], [6.5, -26]] : [[0, 26], [0, -26]], [26, 0], [-26, 0], [22, 22], [-22, -22]]) {
      const hit = l => l.some(b => b.max[1] > .3 && b.min[1] < 3 && x + 4 > b.min[0] && x - 4 < b.max[0] && z + 3 > b.min[2] && z - 3 < b.max[2]);
      assert(hit(bare) === hit(map.boxes), label + ': cover on a hill spot');
    }
  });
}

function testMovingPlatform() {
  rounds((map, cover, label) => {
    for (const m of map.movers) if (!m.box) for (let t = 0; t < 60; t += .25) {
      const p = m.fn(t);
      for (const r of cover) {
        const h = Math.max(...map.boxes.filter(b => !b.mover && inside(r, b)).map(b => b.max[1]));
        assert(h + 1.8 <= p.y - m.h || gap(r, p.x - m.w / 2, p.x + m.w / 2, p.z - m.d / 2, p.z + m.d / 2) > 1, `${label} at ${r.x}, ${r.z}: in the way of the moving platform`);
      }
    }
  });
}

// the whole floor stays one piece: from the first floor spawn you can walk to every pad, portal, floor item and ramp foot
function testWalkable() {
  rounds((map, cover, label) => {
    const N = 160, S = .5, open = new Uint8Array(N * N), id = v => Math.max(0, Math.min(N - 1, Math.floor((v + 40) / S)));
    for (let i = 0; i < N; i++) for (let k = 0; k < N; k++) {
      const x = -40 + (i + .5) * S, z = -40 + (k + .5) * S;
      if (map.boxes.some(b => !b.mover && b.max[1] > .3 && b.min[1] < 1.8 && x > b.min[0] - RAD && x < b.max[0] + RAD && z > b.min[2] - RAD && z < b.max[2] + RAD)) continue;
      if (map.ramps.some(r => { const [a, c] = r.axis === 'x' ? [x, z] : [z, x]; return a > Math.min(r.a0, r.a1) && a < Math.max(r.a0, r.a1) && c > r.c0 && c < r.c1; })) continue;
      open[i * N + k] = 1;
    }
    const s = map.spawns.find(p => !p[2]), todo = [id(s[0]) * N + id(s[1])]; open[todo[0]] = 2;
    while (todo.length) { const c = todo.pop(), i = Math.floor(c / N), k = c % N; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = (i + a) * N + k + b; if (i + a >= 0 && i + a < N && k + b >= 0 && k + b < N && open[n] === 1) { open[n] = 2; todo.push(n); } } }
    const near = (x, z) => { for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (open[id(x + a * S) * N + id(z + b * S)] === 2) return true; return false; };
    for (const [what, x, z] of [...map.pads.map(p => ['pad', p.x, p.z]), ...map.portals.filter(p => p.y < 1).map(p => ['portal', p.x + p.nx, p.z + p.nz]), ...map.items.filter(i => !i.y).map(i => ['item', i.x, i.z]), ...map.rampEnds.map(e => ['ramp', e.lo.x, e.lo.z])]) assert(near(x, z), `${label}: can't walk to the ${what} at ${x}, ${z}`);
  });
}

let failed = 0;
for (const [name, fn] of [['same-block', testSameBlock], ['moves', testMoves], ['race-fixed', testRaceFixed], ['nothing-blocked', testNothingBlocked], ['moving-platform', testMovingPlatform], ['walkable', testWalkable]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
