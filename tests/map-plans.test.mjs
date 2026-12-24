// Own layouts (PLANS): same text in index.html and sim.js, fair for both teams, never in a rail race. Orbital Dock: a ring you can run round, with four ramps and four pads up to it. Skatepark: no corner towers, two long banks and two side decks.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMap, buildNav, physics, TICK_DT} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OWN = [4, 5]; // maps with their own layout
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
    assert(race.floaters.some(f => f.x === -16 && f.z === 16 && f.top === 6), `map ${arena}: rail race must keep the shared layout`);
    if (arena === 4) assert(race.ramps.length === race.towers.length + 2, `map ${arena}: rail race must keep the shared layout`);
    else assert(race.towers.length >= 2 && race.towers.every(t => Math.max(Math.abs(t.x), Math.abs(t.z)) > 20), `map ${arena}: rail race must keep the corner towers`);
  }
}

function testChanges() {
  for (const arena of OWN) {
    const seen = new Set();
    for (let seed = 1; seed <= 40; seed++) seen.add(JSON.stringify([buildMap({seed, arena}).towers.map(t => t.i), buildMap({seed, arena}).boxes.filter(b => b.h === 2.2).length]));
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

// Skatepark: no corner towers, long banks on ±z, side decks on ±x, flags on the two long banks
function testParkBanks() {
  for (let i = 1; i <= 20; i++) {
    const map = buildMap({seed: i * 7919, arena: 5}), label = `seed ${i * 7919}`;
    assert(map.towers.length === 2 && map.towers.every(t => Math.abs(t.x) < 1 && Math.abs(t.z) > 36 && t.h >= 3.5 && t.h <= 4), label + ': flags must sit on the long banks');
    assert(!map.boxes.some(b => b.min[1] === 0 && b.w >= 8 && b.d >= 8 && Math.abs(b.x) > 20 && Math.abs(b.z) > 20), label + ': corner tower left on the park');
    assert(map.ramps.filter(r => r.axis === 'z' && r.h >= 3.5).length === 2, label + ': two long bank ramps');
    assert(map.ramps.filter(r => r.axis === 'x' && r.h >= 2.2 && r.h <= 2.6).length === 2, label + ': two side deck ramps');
    const decks = map.boxes.filter(b => b.min[1] > 1 && b.h < .6);
    assert(decks.some(b => b.w > 70 && Math.abs(b.z) > 36) && decks.some(b => b.d > 14 && Math.abs(b.x) > 35), label + ': missing a bank deck');
  }
}

// run each long bank and each side deck, both ways, without falling off
function testRunBanks() {
  for (let i = 1; i <= 8; i++) for (const s of [1, -1]) {
    const map = buildMap({seed: i * 7919, arena: 5});
    for (const [x0, z0, x1, z1, y] of [[0, s * 27, 0, s * 37.6, 3.8], [s * 27, 0, s * 36.8, 0, map.floaters.find(f => Math.abs(f.x) > 36).top]]) {
      const e = ent({x: x0, y: 0, z: z0});
      let n = 0;
      while (Math.hypot(e.x - x1, e.z - z1) > .9 && n++ < 500) {
        e.yaw = Math.atan2(e.x - x1, e.z - z1); e.inp.fwd = 1; physics(map, e, TICK_DT);
      }
      assert(n < 500 && Math.abs(e.y - y) < .15, `seed ${i * 7919}: bank run ended at ${e.x.toFixed(1)}, ${e.y.toFixed(2)}, ${e.z.toFixed(1)}`);
    }
  }
}

// park pads: long-bank pads land on the coping deck, side pads land on the side deck
function testParkPads() {
  for (let i = 1; i <= 8; i++) {
    const map = buildMap({seed: i * 7919, arena: 5});
    for (const p of map.pads.filter(p => Math.abs(p.x) < 1 && Math.abs(p.z) > 20 || Math.abs(p.z) < 1 && Math.abs(p.x) > 20)) {
      const e = ent({x: p.x, z: p.z}); let flew = false, n = 0;
      while (n++ < 220) { physics(map, e, TICK_DT); if (!e.ground) flew = true; else if (flew) break; }
      const want = Math.abs(p.z) > 20 ? 3.8 : map.floaters.find(f => Math.abs(f.x) > 36).top;
      assert(flew && Math.abs(e.y - want) < .15, `seed ${i * 7919}: pad at ${p.x}, ${p.z} drops you at height ${e.y.toFixed(2)}`);
    }
  }
}

// spawns, items, pads and portals stay clear of each other
function testParkClear() {
  for (let i = 1; i <= 20; i++) {
    const map = buildMap({seed: i * 7919, arena: 5}), label = `seed ${i * 7919}`;
    for (const s of map.spawns) {
      assert(map.pads.every(p => Math.hypot(s[0] - p.x, s[1] - p.z) > 1.8), label + ': spawn on a pad');
      assert(map.portals.every(p => Math.hypot(s[0] - p.x, s[1] - p.z) > 1.6), label + ': spawn in a portal');
    }
    for (const it of map.items) assert(map.pads.every(p => Math.hypot(it.x - p.x, it.z - p.z) > 1.6), label + ': item on a pad');
  }
}

// bots can walk from the middle to every pad, portal, item and flag
function testParkNav() {
  for (let i = 1; i <= 8; i++) {
    const map = buildMap({seed: i * 7919, arena: 5}), nav = buildNav(map), from = nav.nodeAt(0, 2.5, 0), label = `seed ${i * 7919}`;
    const reach = (x, y, z, what) => {
      const n = nav.nodeAt(x, y, z);
      assert(n && nav.field(n).dist[from.i] < 1e9, `${label}: no way to the ${what} at ${x}, ${z}`);
    };
    for (const p of map.pads) reach(p.x, 0, p.z, 'pad');
    for (const p of map.portals) reach(p.x + p.nx, p.y, p.z + p.nz, 'portal');
    for (const it of map.items) reach(it.x, it.y, it.z, 'item');
    for (const t of [1, 2]) reach(map.flags[t].home.x, map.flags[t].home.y, map.flags[t].home.z, 'flag');
  }
}

let failed = 0;
for (const [name, fn] of [['same-text', testSameText], ['fair', testFair], ['race-keeps-old', testRaceKeepsOld], ['changes', testChanges], ['run-ring', testRunRing], ['pads-up', testPadsUp], ['flag-way', testFlagWay], ['park-banks', testParkBanks], ['run-banks', testRunBanks], ['park-pads', testParkPads], ['park-clear', testParkClear], ['park-nav', testParkNav]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
