// Own layouts (PLANS): same text in index.html and sim.js, fair for both teams, never in a rail race. Orbital Dock: a ring you can run round, with four ramps and four pads up to it. Rooftops: roofs side by side, jumpable gaps, ramps and pads up from the courtyard.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMap, buildNav, physics, RAD, HGT, TICK_DT} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OWN = [3, 4]; // maps with their own layout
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
    assert(race.ramps.length === race.towers.length + 2 && race.floaters.some(f => f.x === -16 && f.z === 16 && f.top === 6), `map ${arena}: rail race must keep the shared layout`);
  }
}

function testChanges() {
  for (const arena of OWN) {
    const seen = new Set();
    for (let seed = 1; seed <= 40; seed++) {
      const map = buildMap({seed, arena});
      seen.add(JSON.stringify(arena === 3 ? [map.towers.map(t => t.i), map.boxes.filter(b => b.h === 4.95).map(b => [b.x, b.z])] : [map.towers.map(t => t.i), map.boxes.filter(b => b.h === 2.2).length]));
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

let failed = 0;
for (const [name, fn] of [['same-text', testSameText], ['fair', testFair], ['race-keeps-old', testRaceKeepsOld], ['changes', testChanges], ['run-ring', testRunRing], ['pads-up', testPadsUp], ['flag-way', testFlagWay], ['roof-jumps', testRoofJumps], ['roof-pads', testRoofPads], ['clear-spots', testClearSpots], ['roof-nav', testRoofNav]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
