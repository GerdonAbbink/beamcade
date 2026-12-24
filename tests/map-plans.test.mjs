// Own layouts (PLANS): same text in index.html and sim.js, fair for both teams, never in a rail race. Orbital Dock: a ring you can run round, with four ramps and four pads up to it. Pinball: a real table, mirrored through the middle.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMap, buildNav, physics, TICK_DT} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OWN = [4, 6]; // maps with their own layout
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
    const inCover = b => [...map.cover.walls, ...map.cover.pillars].some(([x, z]) => Math.abs(b.x - x) < .01 && Math.abs(b.z - z) < .01);
    const still = map.boxes.filter(b => !b.mover && !inCover(b));
    const same = (what, l, turn) => assert(sorted(l) === sorted(l.map(turn)), `${label}: ${what} differ for the two teams`);
    same('boxes', still.map(b => [b.x, b.z, b.w, b.d, b.y, b.h]), ([x, z, ...q]) => [-x, -z, ...q]);
    same('ramps', map.ramps.map(q => [q.axis === 'x' ? 1 : 0, q.a0, q.a1, q.c0, q.c1, q.h]), ([x, a0, a1, c0, c1, h]) => [x, -a0, -a1, -c1, -c0, h]);
    same('pads', map.pads.map(p => [p.x, p.z, p.dx, p.dz, p.vy, p.push]), ([x, z, dx, dz, ...q]) => [-x, -z, -dx, -dz, ...q]);
    same('spawns', map.spawns.map(s => [s[0], s[1], s[2] || 0]), ([x, z, y]) => [-x, -z, y]);
    same('flags', [1, 2].map(t => Object.values(map.flags[t].home)), ([x, y, z]) => [-x, y, -z]);
  });
}

function testRaceKeepsOld() {
  for (const arena of OWN) for (let seed = 1; seed <= 40; seed++) {
    const race = buildMap({seed, arena, mode: 5});
    if (arena === 4) assert(race.ramps.length === race.towers.length + 2 && race.floaters.some(f => f.x === -16 && f.z === 16 && f.top === 6), `map ${arena}: rail race must keep the shared layout`);
    else assert(race.floaters.some(f => f.x === -16 && f.z === 16 && f.top === 6) && race.floaters.some(f => f.x === -30 && f.z === 0 && f.top === 3.5) && race.ramps.some(r => r.h === 1.6 && r.axis === 'x'), `map ${arena}: rail race must keep the shared layout`);
  }
}

function testChanges() {
  for (const arena of OWN) {
    const seen = new Set();
    for (let seed = 1; seed <= 40; seed++) {
      const map = buildMap({seed, arena});
      seen.add(JSON.stringify([map.towers.diag, map.towers.map(t => t.look), map.boxes.filter(b => !b.mover).length]));
    }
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

// Pinball: bumper triangles, shooter rails, flippers, and a clear lane down each flank
function testPinTable() {
  for (let i = 1; i <= 12; i++) {
    const map = buildMap({seed: i * 7919, arena: 6, mode: 0}), label = `pinball seed ${i * 7919}`;
    const bumps = map.boxes.filter(b => !b.mover && b.w === 4.4 && b.d === 4.4 && b.min[1] === 0 && b.max[1] >= 3.4);
    assert(bumps.length === 6, `${label}: bumper platforms ${bumps.length}`);
    assert(map.boxes.filter(b => !b.mover && Math.abs(b.w - 1.1) < .01 && b.d === 20).length === 4, `${label}: shooter rails`);
    assert(map.ramps.filter(r => r.h === 1.8 && r.axis === 'x').length === 4, `${label}: flipper ramps`);
    assert(map.pads.length >= 6 && map.floaters.length >= 4 && map.spawns.length >= 12, `${label}: pads, decks or spawns missing`);
    for (const p of [...map.pads, ...map.spawns.filter(s => !s[2]).map(s => ({x: s[0], z: s[1]})), ...map.items.filter(it => !it.y)]) {
      assert(!map.boxes.some(b => !b.mover && p.x > b.min[0] && p.x < b.max[0] && p.z > b.min[2] && p.z < b.max[2] && b.max[1] > .3 && b.min[1] < 1.6), `${label}: blocked spot ${p.x}, ${p.z}`);
    }
    for (const sx of [1, -1]) {
      const e = ent({x: sx * 33.6, z: -8});
      let n = 0;
      while (e.z < 8 && n++ < 400) { e.yaw = Math.atan2(0, -1); e.inp.fwd = 1; physics(map, e, TICK_DT); }
      assert(e.z >= 8 && Math.abs(e.x - sx * 33.6) < 1.2, `${label}: stuck in the shooter lane at ${e.x.toFixed(1)}, ${e.z.toFixed(1)}`);
    }
    const nav = buildNav(map), from = nav.nodeAt(0, 0, 20);
    for (const p of map.portals.filter(q => q.y < 1)) assert(nav.field(nav.nodeAt(p.x + p.nx * .8, p.y, p.z + p.nz * .8)).dist[from.i] < 1e9, `${label}: no bot way to a portal`);
  }
}

let failed = 0;
for (const [name, fn] of [['same-text', testSameText], ['fair', testFair], ['race-keeps-old', testRaceKeepsOld], ['changes', testChanges], ['run-ring', testRunRing], ['pads-up', testPadsUp], ['flag-way', testFlagWay], ['pin-table', testPinTable]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
