// The toast event of the Kitchen: two toasters, three times both slices fly up and fall back. Who stands on one flies along. Same clock and same rules offline and online.
import fs from 'node:fs';
import {buildMap, createMatch, matchEvent, eventStart, rayWorld, BOT_NAMES, HGT, RAD, TICK_DT} from '../sim.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const K = 7, ON = {event: 'always'}, seedOf = k => { for (let s = 1; ; s++) if (matchEvent(K, 0, s, null, ON).k === k) return s; }, yes = seedOf('toast');
const slices = map => map.movers.filter(m => m.toast);
const match = (o = {}) => createMatch({seed: yes, arena: K, mode: 0, matchLen: 180, ...o, rules: {...ON, ...o.rules}});
// run to second t with nobody in (or the match could end first), then add one player at a spot
function at(t, put, o) {
  const m = match(o); while (m.gt < t - 1e-6) m.step();
  const e = m.addPlayer({id: 0, name: 'A', bot: false}); m.addPlayer({id: 1, name: 'B', bot: false}); m.ents[1].x = -20; m.ents[1].z = -30;
  Object.assign(e, {vx: 0, vy: 0, vz: 0, lock: 0, prot: 0, ground: true, alive: true, ...put}); return {m, e};
}
const S = eventStart(180), REST = 2.9;

function testClock() {
  for (const len of [180, 90]) {
    const m = match({matchLen: len}), s0 = eventStart(len), high = [0, 0, 0]; let moved = 0;
    while (m.gt < len - 1) {
      m.step(); const tops = slices(m.map).map(q => q.b.max[1]), t = m.gt - s0;
      assert(tops.length === 4 && tops.every(y => y === tops[0]), 'all four together');
      if (tops[0] > REST + 1e-6) { moved++; assert(t > 0 && t < 17, 'only in the event, saw one up at ' + t); const n = Math.floor(t / 7); high[n] = Math.max(high[n], tops[0]); }
    }
    assert(moved && high.every(y => Math.abs(y - 12.9) < .1), 'three times, 10 up: ' + high);
  }
}
function testOnlyEvent() {
  assert(!slices(buildMap({seed: 1, arena: K, mode: 5})).length, 'no toasters in a rail race');
  for (let a = 0; a < 9; a++) if (a !== K) assert(!slices(buildMap({seed: 1, arena: a})).length, 'only in the Kitchen');
  const m = match({rules: {event: 'off'}}); assert(m.map.line.toast === null, 'host turned it off');
  while (m.gt < 100) { m.step(); assert(slices(m.map).every(q => q.b.max[1] === REST), 'slices stay in'); }
}
// from the floor over the step onto the toaster and onto a slice
function testClimb() {
  for (const s of [1, -1]) {
    const {m, e} = at(60, {x: s * 26, y: 0, z: s * 14, yaw: s > 0 ? -Math.PI / 2 : Math.PI / 2}, {seed: yes});
    let top = 0;
    for (let i = 0; i < 180 && e.y < 2.3; i++) { e.inp.fwd = 1; e.inp.jump = e.ground && i % 4 === 0; m.step(); top = Math.max(top, e.y); }
    assert(top >= 2.3, 'you get onto the toaster: ' + top);
  }
}
// on a slice: up in the air, loose from it, and down again unhurt. With low gravity too, without going through the top of the room
function testRide() {
  for (const mut of [undefined, 'gravity']) for (const [x, z] of [[33, 12.4], [33, 15.6], [-33, -12.4], [-34, -15.6]]) {
    const {m, e} = at(S - .5, {x, y: REST, z}, {rules: mut ? {mut} : {}}); let top = 0, air = 0;
    for (let i = 0; i < 60 * 4; i++) { m.step(); top = Math.max(top, e.y); if (!e.ground) air++; assert(e.alive && e.y > 2, 'not thrown off or through: ' + e.y); assert(e.y > -1 && Math.hypot(e.x - x, e.z - z) < .1, 'straight up'); }
    assert(top > 12.5 && top < 15.5, `${mut || 'normal'}: flies high, but under the cupboards' top: ${top}`);
    assert(air * TICK_DT > 1.7, 'in the air long enough for two shots: ' + air * TICK_DT);
    assert(e.ground && Math.abs(e.y - REST) < .02, 'back on the slice: ' + e.y);
  }
}
// someone who jumps on the slice just as it goes is thrown up too
function testJumpOn() {
  const {m, e} = at(S - .1, {x: 33, y: REST + .5, z: 12.4, ground: false, vy: -2}); let top = 0;
  for (let i = 0; i < 90; i++) { m.step(); top = Math.max(top, e.y); } assert(top > 12, 'thrown up: ' + top);
}
// under a falling slice, or running against it: moved aside, never thrown about, never inside it
function testUnder() {
  for (const [dx, dz, fwd] of [[0, 0, 0], [0, .3, 0], [1.5, -.4, 0], [0, .9, 1], [0, -1, 1], [2.2, .1, 0]]) {
    const {m, e} = at(S + 1.2, {x: 33 + dx, y: 2.4, z: 12.4 + dz, yaw: dz > 0 ? 0 : Math.PI}); let far = 0;
    for (let i = 0; i < 80; i++) {
      e.inp.fwd = fwd; const px = e.x, pz = e.z; m.step(); far = Math.max(far, Math.hypot(e.x - px, e.z - pz));
      for (const {b} of slices(m.map)) assert(!(e.x + RAD > b.min[0] + .01 && e.x - RAD < b.max[0] - .01 && e.z + RAD > b.min[2] + .01 && e.z - RAD < b.max[2] - .01 && e.y + HGT > b.min[1] + .01 && e.y < b.max[1] - .01), `in a slice at ${[e.x, e.y, e.z]}`);
    }
    assert(e.alive && far < .7, `moved gently from ${dx}, ${dz}: ${far}`);
  }
}
function testBeams() {
  const m = match(), ray = y => rayWorld(m.map, {x: 33, y, z: 20}, {x: 0, y: 0, z: -1}, 6);
  while (m.gt < S + .9) m.step();
  assert(ray(11.5) < 4 && ray(3.5) === 6, 'a slice in the air stops a beam, the slot is open');
}
// your own screen online moves you the same way as the host does
function testGuess() {
  for (const [t, put] of [[S - .3, {x: 33, y: REST, z: 12.4}], [S + 1.2, {x: 33, y: 2.4, z: 12.5}]]) {
    const {m, e} = at(t, put), g = match(), q = g.addPlayer({id: 0, name: 'A', bot: false});
    g.syncToTick(m.tick); Object.assign(q, {x: e.x, y: e.y, z: e.z, vx: 0, vy: 0, vz: 0, lock: 0, ground: true, alive: true});
    for (let i = 0; i < 180; i++) { m.step(); g.predictLocal(q); assert(Math.hypot(e.x - q.x, e.y - q.y, e.z - q.z) < .01, 'host and guest agree: ' + [e.x, e.y, e.z, q.x, q.y, q.z]); }
  }
}
function testBots() {
  for (const mode of [0, 2, 4]) {
    const m = match({mode, maxScore: 99}); while (m.gt < 78) m.step();
    for (let i = 0; i < 6; i++) m.addPlayer({id: i, name: BOT_NAMES[i], bot: true, team: 1 + i % 2});
    const still = m.ents.map(() => ({x: 0, z: 0, n: 0})); let stuck = 0;
    for (let i = 0; i < 25 * 60; i++) { m.step(); m.ents.forEach((e, k) => { const l = still[k]; if (!e.alive || Math.hypot(e.x - l.x, e.z - l.z) > 1.5) Object.assign(l, {x: e.x, z: e.z, n: 0}); else if (++l.n > 300 && Math.hypot(Math.abs(e.x) - 32, Math.abs(e.z) - 14) < 6) stuck++; }); }
    assert(stuck / (25 * 60 * 6) < .03, `mode ${mode}: bots get stuck at a toaster ${stuck}`);
  }
}
function testPage() {
  const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), html = read('index.html'), sim = read('sim.js');
  const cut = s => s.slice(s.indexOf('// the toasters of the Kitchen'), s.indexOf('// end of toasters'));
  assert(cut(sim).length > 1000 && cut(sim) === cut(html), 'the block is the same in index.html and sim.js');
  assert(html.includes("facLine.toast = evLive === 'toast' ? eventStart(roundLen) : null;"), 'offline: on the match clock');
  assert(html.includes("'Toast incoming': 'toast'") && html.includes('"toast":"'), 'voice clip');
}

let failed = 0;
for (const [name, fn] of [['clock', testClock], ['only-event', testOnlyEvent], ['climb', testClimb], ['ride', testRide], ['jump-on', testJumpOn], ['under', testUnder], ['beams', testBeams], ['guess', testGuess], ['bots', testBots], ['page', testPage]]) {
  try { fn(); console.log('ok  ' + name); } catch (e) { failed++; console.error('fail  ' + name + ': ' + e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
