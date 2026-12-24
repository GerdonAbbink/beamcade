// Own layouts (PLANS): same text in index.html and sim.js, fair for both teams, never in a rail race. Orbital Dock: a ring you can run round, with four ramps and four pads up to it.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMap, buildNav, physics, TICK_DT} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OWN = [1, 4]; // maps with their own layout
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
    const flags = [1, 2].map(t => map.flags[t].home);
    assert(flags[0].y === flags[1].y && Math.hypot(flags[0].x, flags[0].z) === Math.hypot(flags[1].x, flags[1].z), `${label}: flags differ in height or distance`);
    if (map.arena === 1) {
      assert(map.towers.length === 2 && map.towers.every(t => t.h === 5.4) && map.towers.some(t => t.kind === 'bunk') && map.towers.some(t => t.kind === 'shelf'), `${label}: bunk and bookcase bases`);
      assert(map.pads.length === 4 && map.spawns.length >= 12 && map.floaters.length === 4, `${label}: pads, spawns or items missing`);
      const clear = (x, z, y, rad, what) => assert(!map.boxes.some(b => !b.mover && b.max[1] > y + .2 && b.min[1] < y + 1.6 && x + rad > b.min[0] && x - rad < b.max[0] && z + rad > b.min[2] && z - rad < b.max[2]), `${label}: ${what} blocked at ${x}, ${z}`);
      for (const s of map.spawns) if ((s[2] || 0) < .1) clear(s[0], s[1], 0, .6, 'spawn');
      for (const it of map.items) clear(it.x, it.z, it.y, .5, 'item');
      for (const p of map.pads) clear(p.x, p.z, 0, .8, 'pad');
      for (const p of map.portals) clear(p.x + p.nx * 1.6, p.z + p.nz * 1.6, p.y, .6, 'portal');
      return;
    }
    const inCover = b => [...map.cover.walls, ...map.cover.pillars].some(([x, z]) => Math.abs(b.x - x) < .01 && Math.abs(b.z - z) < .01);
    const still = map.boxes.filter(b => !b.mover && !inCover(b));
    const same = (what, l, turn) => assert(sorted(l) === sorted(l.map(turn)), `${label}: ${what} differ for the two teams`);
    same('boxes', still.map(b => [b.x, b.z, b.w, b.d, b.y, b.h]), ([x, z, ...q]) => [-x, -z, ...q]);
    same('ramps', map.ramps.map(q => [q.axis === 'x' ? 1 : 0, q.a0, q.a1, q.c0, q.c1, q.h]), ([x, a0, a1, c0, c1, h]) => [x, -a0, -a1, -c1, -c0, h]);
    same('pads', map.pads.map(p => [p.x, p.z, p.dx, p.dz, p.vy, p.push]), ([x, z, dx, dz, ...q]) => [-x, -z, -dx, -dz, ...q]);
    same('spawns', map.spawns.map(s => [s[0], s[1], s[2] || 0]), ([x, z, y]) => [-x, -z, y]);
    same('flags', flags.map(f => Object.values(f)), ([x, y, z]) => [-x, y, -z]);
  });
}

function testRaceKeepsOld() {
  for (const arena of OWN) for (let seed = 1; seed <= 40; seed++) {
    const race = buildMap({seed, arena, mode: 5});
    assert(race.floaters.some(f => f.x === -16 && f.z === 16 && f.top === 6) && !race.towers.some(t => t.kind), `map ${arena}: rail race must keep the shared layout`);
    assert(race.ramps.length === race.towers.length + (arena === 1 ? 3 : 2), `map ${arena}: rail race ramps changed`);
  }
}

function testChanges() {
  for (const arena of OWN) {
    const seen = new Set();
    for (let seed = 1; seed <= 40; seed++) seen.add(JSON.stringify([buildMap({seed, arena}).towers.map(t => [t.i, t.kind || '']), buildMap({seed, arena}).boxes.filter(b => b.h === 2.2).length]));
    assert(seen.size >= (arena === 1 ? 4 : 4), `map ${arena}: rounds look the same, ${seen.size} kinds`);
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

// Playroom: walk the bunk stairs, the bookcase L and both ramps up to the flag height
function testPlayClimb() {
  const walk = (map, from, to, label) => {
    const e = ent({x: from[0], y: from[2] || 0, z: from[1]});
    let n = 0;
    while ((Math.hypot(e.x - to[0], e.z - to[1]) > .8 || Math.abs(e.y - (to[2] || 0)) > .3) && n++ < 1000) {
      e.yaw = Math.atan2(e.x - to[0], e.z - to[1]); e.inp.fwd = 1; physics(map, e, TICK_DT);
    }
    assert(n < 1000, `${label}: stuck at ${e.x.toFixed(1)}, ${e.y.toFixed(2)}, ${e.z.toFixed(1)}`);
  };
  for (let i = 1; i <= 8; i++) {
    const map = buildMap({seed: i * 7919, arena: 1}), bunk = map.towers.find(t => t.kind === 'bunk'), shelf = map.towers.find(t => t.kind === 'shelf');
    walk(map, [bunk.x, bunk.z - bunk.sz * 18, 0], [bunk.x, bunk.z, bunk.h], `seed ${i * 7919} bunk stairs`);
    walk(map, [bunk.x + bunk.sx * 15.1, bunk.z, 0], [bunk.x, bunk.z, bunk.h], `seed ${i * 7919} bunk ramp`);
    walk(map, [shelf.x - shelf.sx * 12.4, shelf.z - shelf.sz * 12, 0], [shelf.x, shelf.z, shelf.h], `seed ${i * 7919} bookcase`);
    walk(map, [shelf.x + shelf.sx * 13.2, shelf.z, 0], [shelf.x, shelf.z, shelf.h], `seed ${i * 7919} bookcase ramp`);
    for (const p of map.pads.filter(p => p.x)) {
      const e = ent({x: p.x, z: p.z}); let flew = false, n = 0;
      while (n++ < 220) { physics(map, e, TICK_DT); if (!e.ground) flew = true; else if (flew) break; }
      assert(flew && Math.abs(e.y - 5.4) < .15, `seed ${i * 7919}: pad at ${p.x}, ${p.z} drops you at height ${e.y.toFixed(1)}`);
    }
  }
}

let failed = 0;
for (const [name, fn] of [['same-text', testSameText], ['fair', testFair], ['race-keeps-old', testRaceKeepsOld], ['changes', testChanges], ['run-ring', testRunRing], ['pads-up', testPadsUp], ['flag-way', testFlagWay], ['play-climb', testPlayClimb]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
