// The tank column of the Battlefield: three tanks drive south past the wreck and come back on the other side. Same clock and same rules offline and online.
import fs from 'node:fs';
import * as THREE from 'three';
import {buildMap, createMatch, matchEvent, eventStart, rayWorld, tankAt, TANK, BOT_NAMES, EVLEN, HGT, RAD} from '../sim.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const W = 2, seedOf = live => { for (let s = 1; ; s++) if (matchEvent(W, 0, s).live === live) return s; }, yes = seedOf(true), no = seedOf(false), S = eventStart(180);
const tanks = map => map.movers.filter(m => m.tank), html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8'), sim = fs.readFileSync(new URL('../sim.js', import.meta.url), 'utf8');
const place = (map, t) => { for (const m of map.movers) { const p = m.fn(t); m.b.min = [p.x - m.w / 2, p.y - m.h, p.z - m.d / 2]; m.b.max = [p.x + m.w / 2, p.y, p.z + m.d / 2]; } };
const match = (seed, opts = {}) => createMatch({seed, arena: W, mode: 0, ...opts});
// second at which tank i is at z on its way out (lap 0) or back (lap 1)
const when = (i, z, lap = 0) => S + i * TANK.gap + lap * TANK.back + ((lap ? -z : z) + TANK.out) / TANK.v;
// run to second t with nobody in (or the match could end first), then add one player at a spot
function at(t, put) {
  const m = match(yes); while (m.gt < t) m.step();
  const e = m.addPlayer({id: 0, name: 'A', bot: false}); m.addPlayer({id: 1, name: 'B', bot: false}); m.ents[1].x = -38; m.ents[1].z = 10;
  Object.assign(e, {vx: 0, vy: 0, vz: 0, lock: 0, prot: 0, ground: true, alive: true, ...put}); return {m, e};
}

function testDrive() {
  const last = S + (TANK.n - 1) * TANK.gap + TANK.back + 2 * TANK.out / TANK.v;
  assert(last - S < EVLEN.tanks && last - S > EVLEN.tanks - 2, 'the event ends when the last tank is gone: ' + (last - S));
  for (const len of [180, 90]) {
    const {map} = match(yes, {matchLen: len}), from = eventStart(len), east = new Set(), west = new Set(); let far = 0;
    for (let t = 0; t < len; t += .1) {
      place(map, t); const on = tanks(map).slice(0, 3).filter(m => m.b.max[1] > 0);
      for (const m of on) { const p = m.fn(t); assert(t >= from && t < from + EVLEN.tanks, 'only in the event'); (p.x > 0 ? east : west).add(tanks(map).indexOf(m)); far = Math.max(far, Math.abs(p.z)); assert(p.y === TANK.h, 'on the ground'); }
      for (const a of on) for (const b of on) if (a !== b && a.b.min[0] === b.b.min[0]) assert(Math.abs(a.b.min[2] - b.b.min[2]) > TANK.d + 4, 'room to cross between two tanks');
      tanks(map).slice(0, 3).forEach((m, i) => { const q = tanks(map)[i + 3], p = m.fn(t), r = q.fn(t); assert(p.x === r.x && p.z === r.z, 'the turret stays on its hull'); });
    }
    assert(east.size === 3 && west.size === 3 && far > 43, 'three tanks, both sides, out through the wall');
  }
  // half a turn of the map gives the same ride for the other team
  for (let k = 0; k < 14; k++) { const a = tankAt(k, 0, 0), b = tankAt(k + TANK.back, 0, 0); assert(Math.abs(a.x + b.x) + Math.abs(a.z + b.z) < 1e-9, 'fair for both teams'); }
}
function testOnlyEvent() {
  assert(match(no).map.column.from === null && match(yes, {mode: 6}).map.column.from === null, 'no event, no tanks');
  assert(match(no, {rules: {event: 'always'}}).map.column.from === S && match(yes, {rules: {event: 'off'}}).map.column.from === null, 'the host decides');
  assert(!tanks(buildMap({seed: 1, arena: W, mode: 5})).length, 'none in a rail race');
  for (let a = 0; a < 9; a++) if (a !== W) assert(!tanks(buildMap({seed: 1, arena: a})).length, 'only on the Battlefield');
}
// nothing stands in the way in any random round, and a player beside a tank is never squeezed
function testFree() {
  let cover = 0;
  for (let seed = 1; seed <= 150; seed++) for (const mode of [0, 1, 2, 4]) {
    const map = buildMap({seed, arena: W, mode}); cover += map.cover.walls.length + map.cover.pillars.length + map.cover.crates.length;
    for (const s of [1, -1]) {
      const x0 = s * TANK.lane - TANK.w / 2, x1 = s * TANK.lane + TANK.w / 2, room = 2 * RAD;
      const hit = b => b.max[1] > .05 && b.min[1] < 3.6 && b.max[0] > x0 - room && b.min[0] < x1 + room && b.max[2] > -40 && b.min[2] < 40;
      for (const b of map.boxes) assert(b.mover || b.min[2] >= 40 || b.max[2] <= -40 || !hit(b), `seed ${seed} mode ${mode}: something stands in the way at ${b.x} ${b.z}`);
      for (const r of map.ramps) { const X = r.axis === 'x' ? [r.a0, r.a1] : [r.c0, r.c1]; assert(Math.max(...X) <= x0 - room || Math.min(...X) >= x1 + room, 'a ramp in the way'); }
      for (const [x, z, y] of map.spawns) assert(y || x < x0 - RAD || x > x1 + RAD, 'nobody starts in front of a tank: ' + [x, z]);
    }
  }
  assert(cover / 600 > 11, 'there is still room for the cover: ' + cover / 600);
}
function testBeams() {
  const {map} = match(yes); place(map, when(1, 10));
  const hit = (y, z) => rayWorld(map, {x: 8.9, y, z}, {x: 1, y: 0, z: 0}, 4);
  assert(Math.abs(hit(1, 12.5) - .6) < .01 && hit(1.5, 12.5) === 4, 'the hull stops a beam, over the nose you can shoot');
  assert(Math.abs(hit(1.6, 10) - .95) < .01 && hit(1.9, 10) === 4, 'behind the turret you are safe up to your eyes');
}
function testRide() {
  for (const [y, dz] of [[TANK.h, -2.3], [TANK.h + TANK.th, 0]]) {
    const {m, e} = at(when(0, -30), {x: TANK.lane, y, z: -30 + dz}); for (let i = 0; i < 300; i++) m.step();
    assert(e.alive && Math.abs(e.y - y) < .05 && Math.abs(e.z - dz) < .3, 'you ride along, also under the lift: ' + [e.x, e.y, e.z]);
    let far = 0; for (let i = 0; i < 600; i++) { const x = e.x, z = e.z; m.step(); far = Math.max(far, Math.hypot(e.x - x, e.z - z)); }
    assert(e.alive && e.deaths === 0 && e.z <= 40 - RAD + 1e-6 && e.y < .05 && far < .5, 'at the gate you slide off and nothing happens: ' + [e.x, e.y, e.z, far]);
  }
  // jump up from the ground beside it, then one step onto the turret
  const {m, e} = at(when(0, -10), {x: TANK.lane - 2.6, y: 0, z: -8, yaw: -Math.PI / 2}); let top = 0;
  for (let i = 0; i < 90; i++) { e.inp.fwd = 1; e.inp.jump = i < 5; m.step(); if (e.ground) top = Math.max(top, e.y); }
  assert(top >= TANK.h - .01, 'you can jump onto a tank: ' + top);
}
// a tank shoves you along and to the side, and never throws you about
function testPush() {
  for (const lap of [0, 1]) for (const x of [0, .9, -1.4, 2.1]) for (const [z, move, jump] of [[-20, 1, false], [-20, 0, false], [-20, 1, true], [30, 0, false], [35.5, 0, false], [39.4, 0, false], [39.4, 1, false], [-39.4, 0, false]]) {
    const s = lap ? -1 : 1, {m, e} = at(when(0, s * (z - 6), lap), {x: s * TANK.lane + x, y: 0, z: s * z, yaw: lap ? Math.PI : 0}), hull = tanks(m.map)[0]; let far = 0;
    for (let i = 0; i < 240; i++) {
      e.inp.fwd = move; e.inp.jump = jump && e.ground; const px = e.x, pz = e.z; m.step(); far = Math.max(far, Math.hypot(e.x - px, e.z - pz)); if (!e.alive) break;
      const b = hull.b; assert(b.max[1] < 0 || e.y >= b.max[1] - .61 || Math.min(e.x + RAD - b.min[0], b.max[0] - e.x + RAD, e.z + RAD - b.min[2], b.max[2] - e.z + RAD) < .15, 'not inside the tank');
    }
    assert(e.alive && e.deaths === 0 && far < .5, `lap ${lap}, x ${x}, z ${z}, ${move ? 'running' : 'standing'}: jumped ${far}`);
    assert(Math.abs(e.x) <= 40 && Math.abs(e.z) <= 40 - RAD + 1e-6, 'still on the field');
  }
}
// your own screen online moves you the same way as the host does
function testGuess() {
  for (const [z, put] of [[-30, {y: TANK.h, z: -32.3}], [-30, {y: 0, z: -25}], [30, {y: 0, z: 36}]]) {
    const {m, e} = at(when(0, z), {x: TANK.lane + .3, ...put}), g = match(yes), q = g.addPlayer({id: 0, name: 'A', bot: false});
    g.syncToTick(m.tick); Object.assign(q, {x: e.x, y: e.y, z: e.z, vx: 0, vy: 0, vz: 0, lock: 0, ground: true, alive: true});
    for (let i = 0; i < 200; i++) { m.step(); g.predictLocal(q); }
    assert(Math.hypot(e.x - q.x, e.y - q.y, e.z - q.z) < .01, 'host and guest agree: ' + [e.x, e.y, e.z, q.x, q.y, q.z]);
  }
}
function testBots() {
  for (const mode of [0, 1, 2, 3, 4]) {
    const m = match(yes, {mode, maxScore: 99}); while (m.gt < S - 2) m.step();
    for (let i = 0; i < 6; i++) m.addPlayer({id: i, name: BOT_NAMES[i], bot: true, team: 1 + i % 2});
    const d = m.ents.map(() => 0), still = m.ents.map(() => ({x: 0, z: 0, n: 0})); let stuck = 0, all = 0;
    for (let i = 0; i < 36 * 60; i++) { m.step(); m.ents.forEach((e, k) => { if (e.deaths > d[k]) { d[k] = e.deaths; all++; }
      const l = still[k]; if (!e.alive || Math.hypot(e.x - l.x, e.z - l.z) > 1.5) Object.assign(l, {x: e.x, z: e.z, n: 0}); else if (++l.n > 300) stuck++; }); }
    // last standing: bots wait for each other there, just as much without tanks
    assert(stuck / (36 * 60 * 6) < (mode === 3 ? .3 : .08) && all > 5, `mode ${mode}: bots get stuck ${(stuck / 129.6).toFixed(1)}%, ${all} deaths`);
  }
}
function testPage() {
  const cut = s => { const a = s.indexOf('// the tank column of the Battlefield'), b = s.indexOf('// someone at x, y, z (feet) and the head b', a); assert(a > 0 && b > a, 'tank rules'); return s.slice(a, b); };
  assert(cut(html) === cut(sim), 'the rules are the same in index.html and sim.js');
  assert(html.includes("warColumn.from = evLive && EVENTS[arena] === 'tanks' && mode < 5 ? eventStart(roundLen) : null;") && html.includes('tankAt(t - facLine.t0, warColumn.from, i)'), 'offline: on the match clock');
  assert(html.includes("'Tanks incoming': 'tanks'") && html.includes('"tanks":"'), 'voice clip');
}
// the model fills its hitboxes, only the barrel, hatch, exhausts and mast stick out
async function testModel() {
  globalThis.THREE = THREE; await import('../lowpoly.js');
  const a = html.indexOf('// Battlefield low-poly models'), src = html.slice(a, html.indexOf('// all three tanks with their running tracks', a));
  const geo = new Function('THREE', 'LowPoly', 'TANK', src + '\nreturn warDriver();')(THREE, globalThis.LowPoly, TANK), p = geo.attributes.position, n = p.count / 3;
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  for (let i = 0; i < p.count; i++) { const v = [p.getX(i), p.getY(i), p.getZ(i)]; if (v[1] > TANK.h + .1 || Math.abs(v[2]) > TANK.d / 2 + .01) continue; v.forEach((q, k) => { lo[k] = Math.min(lo[k], q); hi[k] = Math.max(hi[k], q); }); }
  assert(Math.abs(hi[0] - TANK.w / 2) < .05 && Math.abs(lo[0] + TANK.w / 2) < .05 && lo[1] >= 0 && Math.abs(hi[2] - 3) < .06 && Math.abs(lo[2] + 3) < .06, 'the hull fits: ' + [lo, hi]);
  assert(n < 700, 'light enough for a phone: ' + n + ' triangles'); console.log('    triangles in a tank', n);
}

let failed = 0;
for (const [name, fn] of [['drive', testDrive], ['only-event', testOnlyEvent], ['free', testFree], ['beams', testBeams], ['ride', testRide], ['push', testPush], ['guess', testGuess], ['bots', testBots], ['page', testPage], ['model', testModel]]) {
  try { await fn(); console.log('ok  ' + name); } catch (e) { failed++; console.error('fail  ' + name + ': ' + e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
