// Own layouts (PLANS): same text in index.html and sim.js, fair for both teams, never in a rail race. Orbital Dock: a ring you can run round, with four ramps and four pads up to it. Battlefield: two front lines of bunkers and trenches.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMap, buildNav, physics, TICK_DT} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OWN = [2, 4]; // maps with their own layout
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const ent = o => ({y: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, ground: true, dashCd: 9, pw: {}, prtCd: 0, inp: {fwd: 0, side: 0, jump: false, dash: false}, ...o});
const rounds = (n, fn, mode = 0) => { for (const arena of OWN) for (let i = 1; i <= n; i++) fn(buildMap({seed: i * 7919, arena, mode}), `map ${arena} seed ${i * 7919}`); };

function testSameText() {
  const cut = f => { const s = fs.readFileSync(path.join(root, f), 'utf8'), a = s.indexOf('// own layouts:'); return a < 0 ? '' : s.slice(a, s.indexOf('// end of own layouts', a)); };
  assert(cut('sim.js').length > 2000 && cut('sim.js') === cut('index.html'), 'the plans must be the same in index.html and sim.js');
}

// everything but the shuffled cover and the platform lies the same for both teams, turned half round the middle
function testFair() {
  const r = n => (Math.round(n * 1e4) / 1e4 || 0), sorted = l => l.map(p => p.map(r).join()).sort().join(' ');
  rounds(60, (map, label) => {
    const inCover = b => [...map.cover.walls, ...map.cover.pillars, ...(map.cover.crates || [])].some(([x, z]) => Math.abs(b.x - x) < .01 && Math.abs(b.z - z) < .01);
    const inMid = b => Math.abs(b.x) < 10 && Math.abs(b.z) < 6; // tank wreck stays as it was, and is not a team base
    const still = map.boxes.filter(b => !b.mover && !inCover(b) && !inMid(b));
    const same = (what, l, turn) => assert(sorted(l) === sorted(l.map(turn)), `${label}: ${what} differ for the two teams`);
    same('boxes', still.map(b => [b.x, b.z, b.w, b.d, b.y, b.h]), ([x, z, ...q]) => [-x, -z, ...q]);
    same('ramps', map.ramps.map(q => [q.axis === 'x' ? 1 : 0, q.a0, q.a1, q.c0, q.c1, q.h]), ([x, a0, a1, c0, c1, h]) => [x, -a0, -a1, -c1, -c0, h]);
    same('pads', map.pads.map(p => [p.x, p.z, p.dx, p.dz, p.vy, p.push]), ([x, z, dx, dz, ...q]) => [-x, -z, -dx, -dz, ...q]);
    same('spawns', map.spawns.filter(s => !(s[2] && Math.abs(s[0]) < 6 && Math.abs(s[1]) < 4)).map(s => [s[0], s[1], s[2] || 0]), ([x, z, y]) => [-x, -z, y]);
    same('flags', [1, 2].map(t => Object.values(map.flags[t].home)), ([x, y, z]) => [-x, y, -z]);
  });
}

function testRaceKeepsOld() {
  for (const arena of OWN) for (let seed = 1; seed <= 40; seed++) {
    const race = buildMap({seed, arena, mode: 5});
    assert(race.ramps.length === race.towers.length + 2 && race.floaters.some(f => f.x === -16 && f.z === 16 && f.top === 6), `map ${arena}: rail race must keep the shared layout`);
  }
}

function testChanges() {
  for (const arena of OWN) {
    const seen = new Set();
    for (let seed = 1; seed <= 40; seed++) seen.add(JSON.stringify([buildMap({seed, arena}).towers.map(t => t.i), buildMap({seed, arena}).towers.diag, buildMap({seed, arena}).towers.map(t => t.h), buildMap({seed, arena}).boxes.filter(b => b.h === 2.2).length]));
    assert(seen.size >= 4, `map ${arena}: rounds look the same, ${seen.size} kinds`);
  }
}

// Orbital Dock: run the whole ring, both ways, without a jump and without falling off
function testRunRing() {
  for (let i = 1; i <= 12; i++) for (const way of [1, -1]) {
    const map = buildMap({seed: i * 7919, arena: 4}), stops = [[20, 20], [-20, 20], [-20, -20], [20, -20]];
    if (way < 0) stops.reverse();
    const e = ent({x: stops[3][0], y: 5, z: stops[3][1]});
    for (const [x, z] of stops) {
      let n = 0;
      while (Math.hypot(e.x - x, e.z - z) > .8 && n++ < 600) {
        e.yaw = Math.atan2(e.x - x, e.z - z); e.inp.fwd = 1; physics(map, e, TICK_DT);
        assert(Math.abs(e.y - 5) < .1, `seed ${i * 7919}: off the ring at ${e.x.toFixed(1)}, ${e.z.toFixed(1)}, height ${e.y.toFixed(2)}`);
      }
      assert(n < 600, `seed ${i * 7919}: stuck on the ring at ${e.x.toFixed(1)}, ${e.z.toFixed(1)}`);
    }
  }
}

// step on a pad inside the ring, hands off: you land on the ring or on a control room
function testPadsUp() {
  for (let i = 1; i <= 12; i++) {
    const map = buildMap({seed: i * 7919, arena: 4}), up = map.pads.filter(p => p.x);
    assert(up.length === 4, 'four pads to the ring');
    for (const p of up) {
      const e = ent({x: p.x, z: p.z}); let flew = false, n = 0;
      while (n++ < 200) { physics(map, e, TICK_DT); if (!e.ground) flew = true; else if (flew) break; }
      assert(flew && Math.abs(e.y - 5) < .1, `seed ${i * 7919}: pad at ${p.x}, ${p.z} drops you at height ${e.y.toFixed(1)}`);
    }
  }
}

// both flags: about the same way from the other base
function testFlagWay() {
  rounds(6, (map, label) => {
    const nav = buildNav(map), [a, b] = [1, 2].map(t => map.flags[t].home), at = q => nav.nodeAt(q.x, q.y, q.z).i;
    const there = nav.field(b).dist[at(a)], back = nav.field(a).dist[at(b)];
    assert(there < 1e9 && back < 1e9 && Math.abs(there - back) < .15 * Math.max(there, back), `${label}: way to the flags ${there} and ${back}`);
  }, 2);
}

const clear = (map, x, y, z, r = .7) => !map.boxes.some(b => !b.mover && b.max[1] > y + .05 && b.min[1] < y + 1.8 && x + r > b.min[0] && x - r < b.max[0] && z + r > b.min[2] && z - r < b.max[2]);

// Battlefield: six bunkers, trenches, spawns/items/pads/portals free, bots can walk the roofs and both flags
function testFrontLines() {
  for (let i = 1; i <= 24; i++) {
    const seed = i * 7919, map = buildMap({seed, arena: 2, mode: 0}), label = `battlefield seed ${seed}`;
    assert(map.towers.length === 6 && map.ramps.length === 6, label + ': six bunkers and six ramps');
    assert(map.towers.every(t => t.h >= 3.2 && t.h <= 3.8 && t.S === 6 && Math.abs(t.x) === 33), label + ': bunker size');
    assert(map.boxes.filter(b => b.h === 1.6 && b.w === 1.2 && ((Math.abs(b.x) === 21 && b.d === 9 && [18, 0, -18].includes(b.z)) || (Math.abs(b.x) === 14.5 && b.d === 8 && [12, -12].includes(b.z)))).length === 10, label + ': trench rows');
    assert(map.boxes.filter(b => b.h === 1.2 && b.w === 1.6 && b.d === 1.6).length === 4, label + ': rubble');
    for (const s of map.spawns) assert(clear(map, s[0], s[2] || 0, s[1]), `${label}: spawn blocked at ${s}`);
    for (const it of map.items) assert(clear(map, it.x, it.y, it.z, .5), `${label}: item blocked at ${it.x}, ${it.z}`);
    for (const p of map.pads) assert(clear(map, p.x, 0, p.z, 1.1), `${label}: pad blocked at ${p.x}, ${p.z}`);
    for (const p of map.portals) assert(clear(map, p.x + p.nx * 1.2, p.y, p.z + p.nz * 1.2), `${label}: portal blocked at ${p.x}, ${p.z}`);
    const nav = buildNav(map);
    for (const t of map.towers) {
      const n = nav.nodeAt(t.x, t.h, t.z);
      assert(n && Math.abs(n.y - t.h) < .2, `${label}: no nav node on bunker ${t.x}, ${t.z}`);
    }
    const floor = map.spawns.find(s => !s[2]), a = nav.nodeAt(floor[0], 0, floor[1]), b = nav.nodeAt(map.flags[1].home.x, map.flags[1].home.y, map.flags[1].home.z);
    assert(a && b && nav.field(b).dist[a.i] < 1e9, label + ': bots cannot reach a flag from the floor');
  }
  const race = buildMap({seed: 7, arena: 2, mode: 5});
  assert(!race.plan && race.floaters.some(f => f.x === -16 && f.z === 16 && f.top === 6), 'battlefield rail race must keep the shared layout');
}

let failed = 0;
for (const [name, fn] of [['same-text', testSameText], ['fair', testFair], ['race-keeps-old', testRaceKeepsOld], ['changes', testChanges], ['run-ring', testRunRing], ['pads-up', testPadsUp], ['flag-way', testFlagWay], ['front-lines', testFrontLines]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
