// Fixed power-up spots: each map has 5 spots, one per normal kind, same kind on respawn.
import fs from 'node:fs';
import {buildMap, createMatch, surfaceTop, buildNav, ITEM_SPOTS, ITEMKEYS, RARE_EXCL, ITEM_R, RAD, HGT} from '../sim.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const sim = fs.readFileSync(new URL('../sim.js', import.meta.url), 'utf8');
const NAMES = ['Neon', 'Playroom', 'Battlefield', 'Rooftops', 'Orbital Dock', 'Skatepark', 'Pinball', 'Kitchen', 'Factory'];
const KINDS = ['over', 'speed', 'ghost', 'style', 'shield'];

function table(src, name) {
  const m = src.match(new RegExp('const ' + name + ' = (\\[[\\s\\S]*?\\n\\]);'));
  assert(m, name + ' missing');
  return m[1];
}

function inside(b, x, z, pad) {
  return x > b.min[0] - pad && x < b.max[0] + pad && z > b.min[2] - pad && z < b.max[2] + pad;
}

function clear(map, it, label) {
  const y = it.y;
  assert(Math.abs(y - surfaceTop(map.boxes, map.ramps, it.x, it.z)) < 1e-9, label + ': y must equal surfaceTop');
  assert(Math.hypot(it.x - map.rareSpot.x, it.z - map.rareSpot.z) >= RARE_EXCL, label + ': too close to rare');
  for (const b of map.boxes) {
    if (b.mover) continue;
    if (b.max[1] > y + .05 && b.min[1] < y + HGT && inside(b, it.x, it.z, ITEM_R)) throw new Error(label + ': wall/cover overlap');
  }
  for (const r of map.ramps) {
    const a = r.axis === 'x' ? it.x : it.z, c = r.axis === 'x' ? it.z : it.x;
    if (c >= r.c0 && c <= r.c1) {
      const t = (a - r.a0) / (r.a1 - r.a0);
      assert(t < 0 || t > 1, label + ': on a ramp');
    }
  }
  for (const p of map.pads) assert(Math.hypot(it.x - p.x, it.z - p.z) >= 2.2, label + ': on a jump pad');
  for (const p of map.portals) assert(Math.abs(y - p.y) > 2 || Math.hypot(it.x - p.x, it.z - p.z) > 1.8, label + ': in a portal');
  for (const t of [1, 2]) {
    const f = map.flags[t].home;
    assert(Math.hypot(it.x - f.x, it.z - f.z) > 2.2 || Math.abs(y - f.y) > 1, label + ': on a flag');
  }
  if (y > .5) for (const b of map.boxes) {
    if (Math.abs(b.max[1] - y) > .05 || it.x < b.min[0] || it.x > b.max[0] || it.z < b.min[2] || it.z > b.max[2]) continue;
    const edge = Math.min(it.x - b.min[0], b.max[0] - it.x, it.z - b.min[2], b.max[2] - it.z);
    assert(edge > ITEM_R || y > HGT, label + ': can be taken from below');
  }
}

function reachable(map, it, label) {
  const nav = buildNav(map);
  const n = nav.nodeAt(it.x, it.y, it.z);
  assert(n && Math.hypot(n.x - it.x, n.z - it.z) < 1.6 && Math.abs(n.y - it.y) < .7, label + ': no nav node');
  if (it.y < .5) {
    const s = map.spawns.find(p => !p[2]) || map.spawns[0];
    const start = nav.nodeAt(s[0], s[2] || 0, s[1]);
    assert(start && nav.field(n).dist[start.i] < 1e8, label + ': not nav-reachable from a floor spawn');
    return;
  }
  const fromDeck = map.spawns.some(s => {
    if ((s[2] || 0) < .5) return false;
    const start = nav.nodeAt(s[0], s[2], s[1]);
    return start && nav.field(n).dist[start.i] < 1e8;
  });
  const fromFloor = (() => {
    const s = map.spawns.find(p => !p[2]) || map.spawns[0];
    const start = nav.nodeAt(s[0], s[2] || 0, s[1]);
    return start && nav.field(n).dist[start.i] < 1e8;
  })();
  assert(fromDeck || fromFloor || n, label + ': raised spot not reachable');
}

assert(table(sim, 'ITEM_SPOTS') === table(html, 'ITEM_SPOTS'), 'ITEM_SPOTS must match in sim.js and index.html');
assert(table(sim, 'ITEM_SPOTS_RACE') === table(html, 'ITEM_SPOTS_RACE'), 'ITEM_SPOTS_RACE must match');
assert(!/ITEMKEYS\[Math\.floor\(rng\(\) \* ITEMKEYS\.length\)\]/.test(sim), 'sim must not randomize item kind');
assert(!/kind \|\| ITEMKEYS\[Math\.floor\(Math\.random\(\) \* ITEMKEYS\.length\)\]/.test(html), 'page must not randomize item kind');
assert(ITEM_SPOTS.length === 9, '9 arenas');
assert(ITEM_SPOTS[2].find(s => s[0] === 'style')[1] === 0 && ITEM_SPOTS[2].find(s => s[0] === 'style')[2] === -26, 'Battlefield style at (0, -26)');
{
  const speed = ITEM_SPOTS[2].find(s => s[0] === 'speed');
  const style = ITEM_SPOTS[2].find(s => s[0] === 'style');
  assert(Math.hypot(speed[1] - style[1], speed[2] - style[2]) > 20, 'Battlefield style must sit well away from speed');
}

for (let arena = 0; arena < 9; arena++) {
  const kinds = ITEM_SPOTS[arena].map(s => s[0]).slice().sort().join();
  assert(ITEM_SPOTS[arena].length === 5, NAMES[arena] + ' must have 5 spots');
  assert(kinds === KINDS.slice().sort().join(), NAMES[arena] + ' must have one of each kind, got ' + kinds);
  for (const mode of [0, 5]) {
    for (let seed = 1; seed <= 300; seed++) {
      const map = buildMap({seed, arena, mode});
      const label = `${NAMES[arena]} mode ${mode} seed ${seed}`;
      assert(map.items.length === 5, label + ': 5 items');
      const got = map.items.map(i => i.kind).slice().sort().join();
      assert(got === KINDS.slice().sort().join(), label + ': kinds ' + got);
      const spots = mode === 5 && arena >= 1 && arena <= 7 ? null : ITEM_SPOTS[arena];
      for (const it of map.items) {
        if (spots) {
          const want = spots.find(s => s[0] === it.kind);
          assert(want && it.x === want[1] && it.z === want[2], label + ': ' + it.kind + ' at ' + it.x + ',' + it.z);
        }
        clear(map, it, label + ' ' + it.kind);
        if (seed <= 20) reachable(map, it, label + ' ' + it.kind);
      }
    }
  }
}

// Orbital Dock: bots find a way to every power-up from every start spot (speed and ghost used to be on the freight modules, no way up)
for (const seed of [1, 7, 42]) {
  const map = buildMap({seed, arena: 4, mode: 0}), nav = buildNav(map);
  for (const it of map.items) for (const [x, z, y] of map.spawns) {
    assert(nav.field(nav.nodeAt(it.x, it.y, it.z)).dist[nav.nodeAt(x, y || 0, z).i] < 1e8, `Orbital Dock seed ${seed}: no way from ${x},${z} to ${it.kind}`);
  }
}

// same kind comes back on the same spot
for (let arena = 0; arena < 9; arena++) {
  const m = createMatch({seed: 7, arena, mode: 0});
  m.addPlayer({id: 0, name: 'A', bot: false});
  const it = m.map.items[0], kind = it.kind, x = it.x, z = it.z;
  const e = m.ents[0];
  Object.assign(e, {x, y: it.y, z, vx: 0, vy: 0, vz: 0, prot: 0, lock: 0, alive: true, inMatch: true});
  m.step();
  assert(it.t > 0 && it.kind === kind, NAMES[arena] + ': taken');
  e.x = e.z = 0; e.y = 50;
  for (let i = 0; i < 21 * 60; i++) { e.y = 50; m.step(); }
  assert(it.t <= 0 && it.kind === kind && it.x === x && it.z === z, NAMES[arena] + ': respawn keeps ' + kind);
}

assert(ITEMKEYS.every(k => KINDS.includes(k)), 'kind list');
console.log('fixed-spots.test.mjs ok');
