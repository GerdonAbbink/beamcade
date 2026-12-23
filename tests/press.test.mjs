// The big press of the Factory: slow beat, fast in a rush, and it only kills who it presses onto the belt.
import {buildMap, createMatch, BOT_NAMES, TICK_DT, HGT} from '../sim.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const F = 8, press = map => map.movers.find(m => m.press);
const top = (map, t) => press(map).fn(t).y;

function testBeat() {
  const map = buildMap({seed: 1, arena: F}), lows = (a, b) => { let n = 0, was = false; for (let t = a; t < b; t += .01) { const low = top(map, t) < 1.77; if (low && !was) n++; was = low; } return n; };
  assert(lows(0, 48) === 6, 'slow: once per 8 s');
  assert(Math.abs(top(map, 5.5) - press(map).h - .06) < .001, 'down to the belt');
  map.line.rush = {from: 16, to: 32};
  assert(lows(0, 16) === 2 && lows(16, 32) === 8 && lows(32, 48) === 2, 'fast in a rush only');
  for (let t = 0; t < 48; t += 1 / 60) assert(Math.abs(top(map, t + 1 / 60) - top(map, t)) < .4, 'no jumps in height at ' + t);
  assert([0, 3, 5.5].every(t => top(buildMap({seed: 1, arena: F, mode: 5}), t) === 7.5), 'up all the time in a rail race');
}
// one player, put somewhere and held there by its keys for one beat
function beat(put, each = () => {}) {
  const m = createMatch({seed: 5, arena: F}); m.addPlayer({id: 0, name: 'A', bot: false}); m.addPlayer({id: 1, name: 'B', bot: false});
  const e = m.ents[0]; m.ents[1].x = -34; let crushed = 0, n = 0;
  const b = press(m.map).b; m.map.belts.length = 0; // no belt, or nobody stays under it
  for (let i = 0; i < 8 * 60; i++) { if (i === 60) { Object.assign(e, {vx: 0, vy: 0, vz: 0, lock: 0, prot: 0, ground: true, ...put}); } if (e.alive || !crushed) each(e, b, i); m.step(); n = Math.max(n, e.deaths); if (e.deaths && !crushed) crushed = b.min[1]; }
  return {e, deaths: n, at: crushed};
}
function testCrush() {
  const r = beat({x: 0, y: 0, z: 0}); assert(r.deaths === 1 && r.at < HGT + .01 && r.at > HGT - .3, 'under it: dead when it reaches your head, at ' + r.at);
  const j = beat({x: .5, y: 0, z: 1}, (e, b, i) => { e.inp.jump = i > 60 && e.ground; }); assert(j.deaths === 1, 'jumping does not help');
}
function testTouch() {
  for (const [what, put, each] of [
    ['on a deck beside it', {x: 2.2, y: 2.5, z: 0}],
    ['on a deck, between the posts', {x: -2.05, y: 2.5, z: 1.4}],
    ['with a shoulder under the edge', {x: 0, y: 0, z: 2.3}],
    ['at the other edge', {x: 1.2, y: 0, z: -2.2}],
    ['on top of it', {x: 0, y: 7.5, z: 0}],
    ['running into its side while it is down', {x: 0, y: 0, z: 4.5}, (e, b) => { e.yaw = 0; e.inp.fwd = b.max[1] < 1.8 ? 1 : 0; }]
  ]) { const r = beat(put, each); assert(r.deaths === 0, what + ': only touching must not kill'); }
  const up = beat({x: 0, y: 7.5, z: 0}); assert(Math.abs(up.e.y - 7.5) < .05 && Math.abs(up.e.x) < .1, 'you ride down and up on top of it, at ' + [up.e.x, up.e.y]);
}
// your own screen online never decides a death, and does not throw you aside either
function testGuess() {
  const m = createMatch({seed: 5, arena: F}); m.addPlayer({id: 0, name: 'A', bot: false}); m.map.belts.length = 0; const e = m.ents[0];
  Object.assign(e, {x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, lock: 0}); for (let i = 0; i < 6 * 60; i++) m.predictLocal(e);
  assert(e.alive && Math.hypot(e.x, e.z) < .1 && Math.abs(e.y) < .1, 'stay put until the server says so, at ' + [e.x, e.y, e.z]);
}
function testBots() {
  let crush = 0, all = 0;
  for (const seed of [3, 11, 27]) for (const mode of [0, 4]) {
    const m = createMatch({seed, arena: F, mode}); for (let i = 0; i < 6; i++) m.addPlayer({id: i, name: BOT_NAMES[i], bot: true});
    if (seed === 27) m.map.line.rush = {from: 0, to: 999};
    let d = m.ents.map(() => 0); for (let i = 0; i < 60 * 60; i++) { m.step(); const b = press(m.map).b; m.ents.forEach((e, k) => { if (e.deaths > d[k]) { d[k] = e.deaths; all++; if (e.pressed) crush++; } }); }
  }
  console.log(`    bots: ${crush} of ${all} deaths by the press`);
  assert(crush / all < .1, 'bots must mind the press');
}

let failed = 0;
for (const [name, fn] of [['beat', testBeat], ['crush', testCrush], ['touch', testTouch], ['guess', testGuess], ['bots', testBots]]) {
  try { fn(); console.log('ok  ' + name); } catch (e) { failed++; console.error('fail  ' + name + ': ' + e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
