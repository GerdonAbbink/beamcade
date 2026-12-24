// Own layouts (PLANS): same text in index.html and sim.js, fair for both teams, never in a rail race. Playroom: bunk and bookcase. Battlefield: two front lines. Rooftops: roofs side by side. Orbital Dock: a ring. Skatepark: long banks. Pinball: a real table. Kitchen: two L worktops.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMap, buildNav, physics, RAD, HGT, TICK_DT} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OWN = [1, 2, 3, 4, 5, 6, 7]; // maps with their own layout
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const ent = o => ({y: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, ground: true, dashCd: 9, pw: {}, prtCd: 0, inp: {fwd: 0, side: 0, jump: false, dash: false}, ...o});
const rounds = (n, fn, mode = 0) => { for (const arena of OWN) for (let i = 1; i <= n; i++) fn(buildMap({seed: i * 7919, arena, mode}), `map ${arena} seed ${i * 7919}`); };
const roofsOf = map => map.boxes.filter(b => !b.mover && b.min[1] === 0 && b.h >= 2.4 && b.h <= 6.4 && (b.w >= 6 || b.d >= 6) && Math.max(Math.abs(b.x), Math.abs(b.z)) > 18);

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
    const inCover = b => [...map.cover.walls, ...map.cover.pillars, ...(map.cover.crates || [])].some(([x, z]) => Math.abs(b.x - x) < .01 && Math.abs(b.z - z) < .01);
    const inMid = b => map.arena === 2 && Math.abs(b.x) < 10 && Math.abs(b.z) < 6; // tank wreck stays as it was, and is not a team base
    const still = map.boxes.filter(b => !b.mover && !b.prop && !inCover(b) && !inMid(b));
    const same = (what, l, turn) => assert(sorted(l) === sorted(l.map(turn)), `${label}: ${what} differ for the two teams`);
    same('boxes', still.map(b => [b.x, b.z, b.w, b.d, b.y, b.h]), ([x, z, ...q]) => [-x, -z, ...q]);
    same('ramps', map.ramps.map(q => [q.axis === 'x' ? 1 : 0, q.a0, q.a1, q.c0, q.c1, q.h]), ([x, a0, a1, c0, c1, h]) => [x, -a0, -a1, -c1, -c0, h]);
    same('pads', map.pads.map(p => [p.x, p.z, p.dx, p.dz, p.vy, p.push]), ([x, z, dx, dz, ...q]) => [-x, -z, -dx, -dz, ...q]);
    same('spawns', map.spawns.filter(s => !(map.arena === 2 && s[2] && Math.abs(s[0]) < 6 && Math.abs(s[1]) < 4)).map(s => [s[0], s[1], s[2] || 0]), ([x, z, y]) => [-x, -z, y]);
    same('flags', flags.map(f => Object.values(f)), ([x, y, z]) => [-x, y, -z]);
  });
}

function testRaceKeepsOld() {
  for (const arena of OWN) for (let seed = 1; seed <= 40; seed++) {
    const race = buildMap({seed, arena, mode: 5});
    if (arena === 1) {
      assert(race.floaters.some(f => f.x === -16 && f.z === 16 && f.top === 6) && !race.towers.some(t => t.kind), `map ${arena}: rail race must keep the shared layout`);
      assert(race.ramps.length === race.towers.length + 3, `map ${arena}: rail race ramps changed`);
    } else if (arena === 5) {
      assert(race.floaters.some(f => f.x === -16 && f.z === 16 && f.top === 6), `map ${arena}: rail race must keep the shared layout`);
      assert(race.towers.length >= 2 && race.towers.every(t => Math.max(Math.abs(t.x), Math.abs(t.z)) > 20), `map ${arena}: rail race must keep the corner towers`);
    } else if (arena === 6) {
      assert(race.floaters.some(f => f.x === -16 && f.z === 16 && f.top === 6) && race.floaters.some(f => f.x === -30 && f.z === 0 && f.top === 3.5) && race.ramps.some(r => r.h === 1.6 && r.axis === 'x'), `map ${arena}: rail race must keep the shared layout`);
    } else {
      assert(race.ramps.length === race.towers.length + 2 && race.floaters.some(f => f.x === -16 && f.z === 16 && f.top === 6), `map ${arena}: rail race must keep the shared layout`);
    }
  }
}

function testChanges() {
  for (const arena of OWN) {
    const seen = new Set();
    for (let seed = 1; seed <= 40; seed++) {
      const map = buildMap({seed, arena});
      const key = arena === 1 ? [map.towers.map(t => [t.i, t.kind || '']), map.boxes.filter(b => b.h === 2.2).length]
        : arena === 2 ? [map.towers.map(t => t.i), map.towers.diag, map.towers.map(t => t.h), map.boxes.filter(b => b.h === 2.2).length]
        : arena === 3 ? [map.towers.map(t => t.i), map.boxes.filter(b => b.h === 4.95).map(b => [b.x, b.z])]
        : arena === 6 ? [map.towers.diag, map.towers.map(t => t.look), map.boxes.filter(b => !b.mover && !b.prop).length]
        : arena === 7 ? map.boxes.filter(b => b.h === 1.2 && b.y === 0).map(b => [Math.round(b.x * 10), Math.round(b.z * 10)])
        : [map.towers.map(t => t.i), map.boxes.filter(b => b.h === 2.2).length];
      seen.add(JSON.stringify(key));
    }
    assert(seen.size >= (arena === 3 ? 2 : 4), `map ${arena}: rounds look the same, ${seen.size} kinds`);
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

// Rooftops: neighbouring roofs sit a short gap apart, and a running jump from one lands on the other
function testRoofJumps() {
  const on = (b, e) => e.ground && e.x > b.min[0] + .15 && e.x < b.max[0] - .15 && e.z > b.min[2] + .15 && e.z < b.max[2] - .15 && Math.abs(e.y - b.max[1]) < .2;
  const jump = (map, a, b) => {
    const gx = Math.max(a.min[0] - b.max[0], b.min[0] - a.max[0]), gz = Math.max(a.min[2] - b.max[2], b.min[2] - a.max[2]);
    let sx = Math.max(a.min[0] + .6, Math.min(a.max[0] - .6, b.x)), sz = Math.max(a.min[2] + .6, Math.min(a.max[2] - .6, b.z));
    if (gx >= gz) sx = b.x > a.x ? a.max[0] - 1.4 : a.min[0] + 1.4;
    else sz = b.z > a.z ? a.max[2] - 1.4 : a.min[2] + 1.4;
    // corner gaps: stand on the corner of a that faces b, then aim at the near corner of b
    if (gx > .05 && gz > -.2 && Math.min(Math.abs(gx), Math.abs(gz)) < 1.2) {
      sx = b.x > a.x ? a.max[0] - 1.3 : a.min[0] + 1.3;
      sz = b.z > a.z ? a.max[2] - 1.3 : a.min[2] + 1.3;
    }
    const aims = [[Math.max(b.min[0] + .8, Math.min(b.max[0] - .8, sx)), Math.max(b.min[2] + .8, Math.min(b.max[2] - .8, sz))], [b.x, b.z], [b.x > a.x ? b.min[0] + 1.2 : b.max[0] - 1.2, b.z > a.z ? b.min[2] + 1.2 : b.max[2] - 1.2]];
    for (const [tx, tz] of aims) for (const wait of [4, 6, 8, 10, 12, 14, 16, 18, 20]) {
      const e = ent({x: sx, y: a.max[1], z: sz});
      let n = 0, jumped = false;
      while (n++ < 200) {
        e.yaw = Math.atan2(e.x - tx, e.z - tz); e.inp.fwd = 1;
        e.inp.jump = !jumped && e.ground && n > wait; if (e.inp.jump) jumped = true;
        physics(map, e, TICK_DT);
        if (jumped && e.ground && n > wait + 4) break;
      }
      if (on(b, e)) return true;
    }
    return false;
  };
  for (let i = 1; i <= 12; i++) {
    const map = buildMap({seed: i * 7919, arena: 3}), roofs = roofsOf(map);
    assert(roofs.length >= 10, `seed ${i * 7919}: only ${roofs.length} rooftops`);
    const hs = new Set(roofs.map(b => b.h));
    assert([...hs].some(h => h >= 2 && h <= 2.8) && [...hs].some(h => h >= 3.5 && h <= 4.2) && [...hs].some(h => h >= 4.9 && h <= 5.5), `seed ${i * 7919}: roof heights ${[...hs]}`);
    for (const a of roofs) for (const b of roofs) if (a !== b) {
      const gx = Math.max(a.min[0] - b.max[0], b.min[0] - a.max[0]), gz = Math.max(a.min[2] - b.max[2], b.min[2] - a.max[2]), gap = Math.max(gx, gz);
      if (!(gap > .05 && gap < 4 && Math.min(gx, gz) < 1.2)) continue;
      assert(gap >= 1.5, `seed ${i * 7919}: roof gap ${gap.toFixed(2)} is too tight to walk`);
      assert(jump(map, a, b), `seed ${i * 7919}: can't jump from roof ${a.x},${a.z} h${a.h} to ${b.x},${b.z} h${b.h}`);
    }
  }
}

// Rooftops pads: hands off, you land on a roof
function testRoofPads() {
  for (let i = 1; i <= 12; i++) {
    const map = buildMap({seed: i * 7919, arena: 3});
    assert(map.pads.length >= 6, 'rooftop pads');
    for (const p of map.pads) {
      const e = ent({x: p.x, z: p.z}); let flew = false, n = 0;
      while (n++ < 220) { physics(map, e, TICK_DT); if (!e.ground) flew = true; else if (flew) break; }
      assert(flew && e.y >= 2.5, `seed ${i * 7919}: pad at ${p.x}, ${p.z} drops you at height ${e.y.toFixed(1)}`);
    }
  }
}

// spawns, items, pads and portals sit in the open, on firm ground
function testClearSpots() {
  for (let i = 1; i <= 20; i++) {
    const map = buildMap({seed: i * 7919, arena: 3}), label = `seed ${i * 7919}`;
    const blocked = (x, y, z) => map.boxes.some(b => !b.mover && x + RAD > b.min[0] && x - RAD < b.max[0] && z + RAD > b.min[2] && z - RAD < b.max[2] && b.max[1] > y + .05 && b.min[1] < y + HGT);
    for (const s of map.spawns) {
      const y = s[2] || 0;
      assert(!blocked(s[0], y, s[1]), `${label}: spawn ${s} is blocked`);
      assert(y < .1 || map.boxes.some(b => s[0] > b.min[0] && s[0] < b.max[0] && s[1] > b.min[2] && s[1] < b.max[2] && Math.abs(b.max[1] - y) < .05), `${label}: spawn ${s} has no floor`);
    }
    for (const it of map.items) assert(!blocked(it.x, it.y, it.z), `${label}: item at ${it.x},${it.z} is blocked`);
    for (const p of map.pads) assert(!blocked(p.x, 0, p.z), `${label}: pad at ${p.x},${p.z} is blocked`);
    for (const p of map.portals) {
      assert(!blocked(p.x + p.nx * .8, p.y, p.z + p.nz * .8), `${label}: portal at ${p.x},${p.z} is blocked`);
      assert(map.boxes.some(b => Math.abs(b.max[1] - p.y) < .05 && p.x > b.min[0] && p.x < b.max[0] && p.z > b.min[2] && p.z < b.max[2]), `${label}: portal at ${p.x},${p.z} has no roof`);
    }
  }
}

// bots can walk from the courtyard up a ramp onto a mid roof, and from one flag roof to the other
function testRoofNav() {
  for (let i = 1; i <= 8; i++) {
    const map = buildMap({seed: i * 7919, arena: 3}), nav = buildNav(map);
    const yard = nav.nodeAt(0, 0, 12), roof = nav.nodeAt(28, 4, 0), [a, b] = [1, 2].map(t => map.flags[t].home);
    assert(nav.field(roof).dist[yard.i] < 1e9, `seed ${i * 7919}: bots cannot reach the side roof`);
    assert(nav.field(nav.nodeAt(b.x, b.y, b.z)).dist[nav.nodeAt(a.x, a.y, a.z).i] < 1e9, `seed ${i * 7919}: bots cannot go from flag to flag`);
  }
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

const clearSpot = (map, x, y, z, r = .7) => !map.boxes.some(b => !b.mover && b.max[1] > y + .05 && b.min[1] < y + 1.8 && x + r > b.min[0] && x - r < b.max[0] && z + r > b.min[2] && z - r < b.max[2]);

// Battlefield: six bunkers, trenches, spawns/items/pads/portals free, bots can walk the roofs and both flags
function testFrontLines() {
  for (let i = 1; i <= 24; i++) {
    const seed = i * 7919, map = buildMap({seed, arena: 2, mode: 0}), label = `battlefield seed ${seed}`;
    assert(map.towers.length === 6 && map.ramps.length === 6, label + ': six bunkers and six ramps');
    assert(map.towers.every(t => t.h >= 3.2 && t.h <= 3.8 && t.S === 6 && Math.abs(t.x) === 33), label + ': bunker size');
    assert(map.boxes.filter(b => b.h === 1.6 && b.w === 1.2 && ((Math.abs(b.x) === 19.4 && b.d === 9 && [18, 0, -18].includes(b.z)) || (Math.abs(b.x) === 14.5 && b.d === 8 && [12, -12].includes(b.z)))).length === 10, label + ': trench rows');
    assert(map.boxes.filter(b => b.h === 1.2 && b.w === 1.6 && b.d === 1.6).length === 4, label + ': rubble');
    for (const s of map.spawns) assert(clearSpot(map, s[0], s[2] || 0, s[1]), `${label}: spawn blocked at ${s}`);
    for (const it of map.items) assert(clearSpot(map, it.x, it.y, it.z, .5), `${label}: item blocked at ${it.x}, ${it.z}`);
    for (const p of map.pads) assert(clearSpot(map, p.x, 0, p.z, 1.1), `${label}: pad blocked at ${p.x}, ${p.z}`);
    for (const p of map.portals) assert(clearSpot(map, p.x + p.nx * 1.2, p.y, p.z + p.nz * 1.2), `${label}: portal blocked at ${p.x}, ${p.z}`);
    const nav = buildNav(map);
    for (const t of map.towers) {
      const n = nav.nodeAt(t.x, t.h, t.z);
      assert(n && Math.abs(n.y - t.h) < .2, `${label}: no nav node on bunker ${t.x}, ${t.z}`);
    }
    const floor = map.spawns.find(s => !s[2]), a = nav.nodeAt(floor[0], 0, floor[1]), b = nav.nodeAt(map.flags[1].home.x, map.flags[1].home.y, map.flags[1].home.z);
    assert(a && b && nav.field(b).dist[a.i] < 1e9, label + ': bots cannot reach a flag from the floor');
  }
  const race = buildMap({seed: 7, arena: 2, mode: 5});
  assert(race.floaters.some(f => f.x === -16 && f.z === 16 && f.top === 6), 'battlefield rail race must keep the shared layout');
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

// Kitchen: drawer stairs reach the worktop, pads land on it, portals sit on it, items and spawns stay clear
function testKitchen() {
  for (let i = 1; i <= 12; i++) {
    const map = buildMap({seed: i * 7919, arena: 7, mode: 0});
    assert(map.towers.length === 2 && map.ramps.length === 4 && map.pads.length === 4, `seed ${i * 7919}: kitchen plan counts`);
    for (const p of map.portals) assert(Math.abs(p.y - 5) < .01, 'doughnut portals stay on the high decks');
    for (const p of map.pads.filter(q => q.x)) {
      const e = ent({x: p.x, z: p.z}); let flew = false, n = 0;
      while (n++ < 220) { physics(map, e, TICK_DT); if (!e.ground) flew = true; else if (flew) break; }
      assert(flew && Math.abs(e.y - 5) < .1, `seed ${i * 7919}: pad at ${p.x}, ${p.z} drops you at height ${e.y.toFixed(1)}`);
    }
    for (const [x, z, yaw] of [[-22, 23.6, Math.PI], [22, -23.6, 0]]) {
      const e = ent({x, z}); e.yaw = yaw; e.inp.fwd = 1;
      for (let n = 0; n < 360 && !(e.ground && e.y > 4.9); n++) {
        const ax = e.x - Math.sin(yaw) * .9, az = e.z - Math.cos(yaw) * .9; let floor = 0;
        for (const b of map.boxes) if (ax > b.min[0] - .2 && ax < b.max[0] + .2 && az > b.min[2] - .2 && az < b.max[2] + .2 && b.max[1] > floor) floor = b.max[1];
        e.inp.jump = e.ground && floor > e.y + .55 && floor < e.y + 1.35; physics(map, e, TICK_DT);
      }
      assert(e.ground && e.y > 4.9, `seed ${i * 7919}: drawers at ${x}, ${z} do not reach the worktop`);
    }
    for (const s of map.spawns) assert(!map.boxes.some(b => !b.mover && s[0] > b.min[0] && s[0] < b.max[0] && s[1] > b.min[2] && s[1] < b.max[2] && (s[2] || 0) + 1.7 > b.min[1] && (s[2] || 0) < b.max[1] - .05), `seed ${i * 7919}: spawn in a box`);
    for (const it of map.items) assert(!map.portals.some(p => Math.hypot(it.x - p.x, it.z - p.z) < 1.6 && Math.abs((it.y || 0) - p.y) < 2), `seed ${i * 7919}: item in a portal`);
    const nav = buildNav(map);
    for (const t of [1, 2]) {
      const f = map.flags[t].home, field = nav.field(f);
      for (const [x, z, y] of map.spawns) assert(field.dist[nav.nodeAt(x, y || 0, z).i] < 1e9, `seed ${i * 7919}: no bot route from ${x}, ${z} to flag ${t}`);
    }
  }
  const race = buildMap({seed: 7, arena: 7, mode: 5});
  assert(race.floaters.some(f => f.x === -16 && f.z === 16 && f.top === 6) && race.portals.every(p => p.y === 0), 'rail race keeps the old kitchen');
}

let failed = 0;
for (const [name, fn] of [['same-text', testSameText], ['fair', testFair], ['race-keeps-old', testRaceKeepsOld], ['changes', testChanges], ['run-ring', testRunRing], ['pads-up', testPadsUp], ['flag-way', testFlagWay], ['roof-jumps', testRoofJumps], ['roof-pads', testRoofPads], ['clear-spots', testClearSpots], ['roof-nav', testRoofNav], ['play-climb', testPlayClimb], ['front-lines', testFrontLines], ['park-banks', testParkBanks], ['run-banks', testRunBanks], ['park-pads', testParkPads], ['park-clear', testParkClear], ['park-nav', testParkNav], ['pin-table', testPinTable], ['kitchen', testKitchen]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
