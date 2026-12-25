// The helicopter event of the Rooftops: it lands on the house in the middle, waits, flies one round and opens its floor. Same clock and same rules offline and online.
import fs from 'node:fs';
import {buildMap, createMatch, matchEvent, eventStart, rayWorld, BOT_NAMES, HGT, RAD} from '../sim.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const R = 3, seedsOf = (live, n) => { const l = []; for (let s = 1; l.length < n; s++) if (matchEvent(R, 0, s).live === live) l.push(s); return l; }, SEEDS = seedsOf(true, 6), yes = SEEDS[0], no = seedsOf(false, 1)[0];
const match = (seed, opts = {}) => createMatch({seed, arena: R, mode: 0, ...opts});
const DOWN = 3.5, UP = 11, BACK = 36, DROP = 37, GONE = 42, PAD = 3, FLY = 12.5;
// run to t seconds after the event began with nobody in (or the match could end first), then add one player at a spot
function at(t, put, {seed = yes, ...opts} = {}) {
  const m = match(seed, opts), S = eventStart(opts.matchLen || 180); while (m.gt < S + t) m.step();
  const e = m.addPlayer({id: 0, name: 'A', bot: false}); m.addPlayer({id: 1, name: 'B', bot: false}); Object.assign(m.ents[1], {x: 36, y: 0, z: 36});
  Object.assign(e, {vx: 0, vy: 0, vz: 0, lock: 0, prot: 0, ground: true, alive: true, ...put}); return {m, e, t: () => m.gt - S, h: () => m.map.heli.now};
}
const run = (o, secs, each) => { for (let i = 0; i < secs * 60; i++) { if (each) each(o, i); o.m.step(); } };

// nothing it flies past may be in its way, in any layout, and it moves without jumps
function testPath() {
  for (const len of [180, 90]) for (const seed of SEEDS) {
    const m = match(seed, {matchLen: len}), S = eventStart(len), parts = m.map.movers.filter(q => q.heli), rest = m.map.boxes.filter(b => !b.heli && !b.mover);
    assert(parts.length === 3, 'floor, nose and roof'); let was = null, round = 0;
    while (m.gt < Math.min(len - 1, S + GONE + 2)) {
      m.step(); const t = m.gt - S, h = m.map.heli.now;
      assert(!!h === (t >= -5 && t < GONE), 'there from the warning until it is gone, not at ' + t);
      for (const {b} of parts) {
        assert(b.max[1] > 0 === !!(h && h.solid), 'solid while someone can be on it');
        if (b.max[1] > 0) for (const q of rest) assert(b.max[0] <= q.min[0] || b.min[0] >= q.max[0] || b.max[2] <= q.min[2] || b.min[2] >= q.max[2] || b.max[1] <= q.min[1] || b.min[1] >= q.max[1] - 1e-6, `flies into something at ${t}`);
        const g = m.map.movers[0].b; if (b.max[1] > 0) assert(b.max[0] <= g.min[0] || b.min[0] >= g.max[0] || b.max[2] <= g.min[2] || b.min[2] >= g.max[2] || b.min[1] >= g.max[1] + HGT || b.max[1] <= g.min[1], 'hits the gondola or its rider at ' + t);
      }
      if (h && was && t > 0 && t < DROP) {
        const v = Math.hypot(h.x - was.x, h.y - was.y, h.z - was.z) * 60, turn = Math.abs(Math.atan2(Math.sin(h.a - was.a), Math.cos(h.a - was.a))) * 60;
        assert(v < 14 && turn < 3, `too fast at ${t}: ${v} m/s, turn ${turn}`);
        if (Math.hypot(h.x, h.z) > 15) { const p = Math.atan2(h.z, h.x), q = Math.atan2(was.z, was.x); round += Math.atan2(Math.sin(p - q), Math.cos(p - q)); }
      }
      if (h && t > DOWN + .1 && t < UP - .1) assert(h.y === PAD && !h.x && !h.z, 'it stands on the house');
      was = h;
    }
    assert(round > Math.PI * 1.8, 'about a whole round: ' + round);
  }
}
function testOnlyEvent() {
  const quiet = match(no); while (quiet.gt < 100) { quiet.step(); assert(!quiet.map.heli.now, 'no event, no helicopter'); }
  assert(!buildMap({seed: 1, arena: R, mode: 5}).heli && buildMap({seed: 1, arena: R, mode: 5}).movers.length === 1, 'none in a rail race');
  for (let a = 0; a < 9; a++) if (a !== R) assert(!buildMap({seed: 1, arena: a}).heli, 'only on the Rooftops');
  assert(match(no, {rules: {event: 'always'}}).map.heli.start === 80 && match(yes, {rules: {event: 'off'}}).map.heli.start === null, 'the host can pick');
}
// stand on the house while it lands: blown off or put aside, never crushed, thrown or lifted on board through the floor
function testLanding() {
  for (const seed of SEEDS.slice(0, 2)) for (const [x, z] of [[0, 0], [1, -1], [-1.9, 1.5], [3, .5], [4.4, -.4], [0, 2]]) for (const hold of [0, 1]) {
    const o = at(-1, {x, y: 2.5, z}, {seed}); let far = 0;
    run(o, 5, ({e}, i) => {
      if (i) far = Math.max(far, Math.hypot(e.x - e.px, e.z - e.pz)); e.px = e.x; e.pz = e.z;
      if (hold) { e.yaw = Math.atan2(e.x, e.z); e.inp.fwd = 1; e.inp.jump = i % 50 < 3; } // run back to the middle and jump, all the time
      const h = o.h(); if (h.y > PAD + .3) assert(!(Math.abs(e.x) < 2 && Math.abs(e.z) < 2 && e.y < h.y && e.y > h.y - .5 - HGT + .05), 'stuck in its floor');
    });
    assert(o.e.alive && o.e.deaths === 0 && far < .6, `at ${x},${z}: moved ${far} in one tick`);
    if (!hold) assert(Math.hypot(o.e.x, o.e.z) > 5, 'the wind blows you away: ' + [o.e.x, o.e.z]);
  }
  // against the wind you are slow, without wind you are not
  const walk = t => { const o = at(t, {x: 0, y: 2.5, z: 2.9, yaw: 0}); run(o, .25, ({e}) => { e.inp.fwd = 1; }); return 2.9 - o.e.z; };
  assert(walk(2.5) < walk(5) * .5, `wind slows you: ${walk(2.5)} and ${walk(5)}`);
}
function testBoard() {
  for (const [x, z, yaw] of [[0, 2.9, 0], [0, -2.9, Math.PI], [-4.5, 0, -Math.PI / 2]]) {
    const o = at(5, {x, y: 2.5, z, yaw}); run(o, .45, ({e}) => { e.inp.fwd = 1; }); o.e.inp.fwd = 0; run(o, .3);
    assert(Math.abs(o.e.y - PAD) < .02 && Math.hypot(o.e.x, o.e.z) < 2.6, `you walk on board from ${x},${z}: ${[o.e.x, o.e.y, o.e.z]}`);
  }
}
function testRide() {
  for (const [x, z, jump] of [[0, 0, 0], [1.2, 1, 0], [-1.6, 0, 0], [0, -1.7, 0], [0, 0, 1], [-1, 1, 1]]) for (const len of [180, 90]) for (const mode of [0, 3]) {
    const o = at(9, {x, y: PAD, z}, {matchLen: len, mode}); let high = 0, far = 0;
    run(o, DROP - 9 - .1, ({e}, i) => { e.inp.jump = !!jump && i % 60 === 0; const h = o.h(); high = Math.max(high, e.y); far = Math.max(far, Math.hypot(e.x - h.x, e.z - h.z)); });
    assert(o.e.alive && o.e.deaths === 0 && high > FLY - .01 && far < 3, `ride from ${x},${z} jump ${jump} mode ${mode} len ${len}: high ${high}, ${far} from the middle, deaths ${o.e.deaths}`);
    run(o, 2.5); assert(o.e.alive && Math.hypot(o.e.x, o.e.z) < 6 && o.e.y < 3, 'the floor opens and you land in the middle: ' + [o.e.x, o.e.y, o.e.z]);
  }
}
// stops beams from below and above, not from the side
function testBeams() {
  const o = at(20, {x: 30, y: 0, z: 36}), h = o.h(), ray = (x, y, z, dx, dy, dz) => rayWorld(o.m.map, {x: h.x + x, y: h.y + y, z: h.z + z}, {x: dx, y: dy, z: dz}, 6);
  assert(ray(0, -3, 0, 0, 1, 0) < 3 && ray(0, 5, 0, 0, -1, 0) < 3, 'floor and roof stop a beam');
  const c = Math.cos(h.a), s = Math.sin(h.a); assert(ray(-s * 5, 1.2, c * 5, s, 0, -c) === 6 && ray(c * 6, 1, s * 6, -c, 0, -s) < 4, 'open sides, solid nose');
}
// nobody appears under it or in it, and a flag dropped on board falls to the roofs
function testSpawnFlag() {
  const o = at(1, {x: 20, y: 0, z: 9}); for (let i = 0; i < 40; i++) { const e = o.m.addPlayer({id: 2 + i % 5, name: 'C' + i, bot: false}); assert(!e.alive || Math.hypot(e.x, e.z) > 5, 'spawned under it'); o.m.removePlayer && o.m.removePlayer(2 + i % 5); }
  const f = at(9, {x: .5, y: PAD, z: 0, team: 1}, {mode: 2}), {e} = f, b = f.m.ents[1], flag = f.m.map.flags[2]; run(f, 11);
  Object.assign(b, {x: e.x - 1.5, y: e.y, z: e.z, vx: 0, vy: 0, vz: 0, lock: 0, ground: true, team: 2, charge: 1, yaw: -Math.PI / 2, pitch: 0}); flag.carrier = e.id; e.flag = flag; e.prot = 0; b.fireBuf = 1;
  f.m.step(); assert(!e.alive && flag.carrier == null && flag.pos.y < 8, `the flag falls off: alive ${e.alive}, flag at ${flag.pos.y}`);
}
// your own screen online moves you the same way as the host does
function testGuess() {
  for (const [t, put] of [[.5, {x: 1, y: 2.5, z: .5}], [9.5, {x: .5, y: PAD, z: -1}], [20, null], [35, null]]) {
    const o = at(t, put || {}), {m, e} = o; if (!put) { const h = o.h(); Object.assign(e, {x: h.x + .4, y: h.y, z: h.z - .9}); }
    const g = match(yes), q = g.addPlayer({id: 0, name: 'A', bot: false});
    g.syncToTick(m.tick); Object.assign(q, {x: e.x, y: e.y, z: e.z, vx: 0, vy: 0, vz: 0, lock: 0, ground: true, alive: true});
    for (let i = 0; i < 200; i++) { m.step(); g.predictLocal(q); }
    assert(Math.hypot(e.x - q.x, e.y - q.y, e.z - q.z) < .01, `host and guest agree from ${t}: ` + [e.x, e.y, e.z, q.x, q.y, q.z]);
  }
}
function testBots() {
  let all = 0, aboard = 0;
  for (const mode of [0, 1, 2, 3, 4]) {
    const m = match(yes, {mode, maxScore: 99}); while (m.gt < 74) m.step();
    for (let i = 0; i < 6; i++) m.addPlayer({id: i, name: BOT_NAMES[i], bot: true, team: 1 + i % 2});
    const d = m.ents.map(() => 0), still = m.ents.map(() => ({x: 0, z: 0, n: 0})); let stuck = 0;
    for (let i = 0; i < 50 * 60; i++) { m.step(); const h = m.map.heli.now; m.ents.forEach((e, k) => { if (e.deaths > d[k]) { d[k] = e.deaths; all++; }
      if (h && h.y > 6 && e.alive && Math.hypot(e.x - h.x, e.z - h.z) < 2.6 && Math.abs(e.y - h.y) < 1.5) aboard++;
      const l = still[k]; if (!e.alive || h && h.y > 3 || Math.hypot(e.x - l.x, e.z - l.z) > 1.5) Object.assign(l, {x: e.x, z: e.z, n: 0}); else if (++l.n > 300) stuck++; }); }
    assert(stuck / (50 * 60 * 6) < .08, `mode ${mode}: bots get stuck ${(stuck / 180).toFixed(1)}%`);
  }
  console.log(`    bots: ${all} deaths, ${(aboard / 60).toFixed(0)} s on board in the air`); assert(all > 20, 'bots keep fighting');
}
function testPage() {
  const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), html = read('index.html'), sim = read('sim.js');
  const cut = s => { const a = s.indexOf('const HELI = {'); return s.slice(a, s.indexOf('const COVER_WALLS', a)); };
  assert(cut(html).length > 4000 && cut(html) === cut(sim), 'the rules are the same in index.html and sim.js');
  assert(html.includes("heli.start = evLive && EVENTS[arena] === 'helicopter' && mode < 5 ? eventStart(roundLen) : null;"), 'offline: the same start as sim.js');
  assert(html.includes('heli.now = simMap && simMap.heli ? simMap.heli.now : null;'), 'online the model follows the rules');
}

let failed = 0;
for (const [name, fn] of [['path', testPath], ['only-event', testOnlyEvent], ['landing', testLanding], ['board', testBoard], ['ride', testRide], ['beams', testBeams], ['spawn', testSpawnFlag], ['guess', testGuess], ['bots', testBots], ['page', testPage]]) {
  try { fn(); console.log('ok  ' + name); } catch (e) { failed++; console.error('fail  ' + name + ': ' + e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
