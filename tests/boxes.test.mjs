// The box event of the Factory: boxes come in through the big door, get pressed flat and leave by the hatch. Same clock and same rules offline and online.
import fs from 'node:fs';
import {buildMap, createMatch, matchEvent, eventStart, rayWorld, BOT_NAMES, HGT, RAD} from '../sim.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const F = 8, seedOf = live => { for (let s = 1; ; s++) if (matchEvent(F, 0, s).live === live) return s; }, yes = seedOf(true), no = seedOf(false);
const boxes = map => map.movers.filter(m => m.box), press = map => map.movers.find(m => m.press);
const place = (map, t) => { for (const m of map.movers) { const p = m.fn(t); m.b.min = [p.x - m.w / 2, p.y - m.h, p.z - m.d / 2]; m.b.max = [p.x + m.w / 2, p.y, p.z + m.d / 2]; } };
const match = (seed, opts = {}) => createMatch({seed, arena: F, mode: 0, ...opts});
// run to second t with nobody in (or the match could end first), then add one player at a spot
function at(t, put, matchLen = 180) {
  const m = match(yes, {matchLen}); while (m.gt < t) m.step();
  const e = m.addPlayer({id: 0, name: 'A', bot: false}); m.addPlayer({id: 1, name: 'B', bot: false}); m.ents[1].x = -34; m.ents[1].z = 30;
  Object.assign(e, {vx: 0, vy: 0, vz: 0, lock: 0, prot: 0, ground: true, alive: true, ...put}); return {m, e};
}

function testLine() {
  for (const len of [180, 90]) {
    const {map} = match(yes, {matchLen: len}), S = eventStart(len), seen = new Set(); let flat = 0;
    for (let t = 0; t < len; t += 1 / 60) {
      place(map, t); const b = press(map).b;
      boxes(map).forEach((q, i) => {
        const [z, top] = [(q.b.min[2] + q.b.max[2]) / 2, q.b.max[1]]; if (top < 0) return;
        seen.add(i);
        assert(t > S && t < S + 34, 'boxes only in the event, saw one at ' + t);
        assert(z < -2 ? top === 2 : z > 1.6 ? top === .5 : true, `tall before the press, flat after it: ${top} at z ${z}`);
        assert(Math.abs(z) > 3 - 1e-6 || top <= b.min[1] + 1e-6, `the head never goes through a box: box ${top}, head ${b.min[1]}`);
        if (top === .5 && Math.abs(b.min[1] - .5) < 1e-6 && Math.abs(z) < 1) flat++;
      });
    }
    assert(seen.size === 8 && flat >= 8 * 7, 'eight boxes, each really pressed: ' + seen.size + ' ' + flat);
  }
}
function testOnlyEvent() {
  for (const [seed, mode] of [[no, 0], [yes, 5]]) { const m = match(seed, {mode}); assert(!m.map.line.rush, 'no boxes'); }
  assert(boxes(buildMap({seed: 1, arena: F, mode: 5})).length === 0, 'none in a rail race');
  for (let a = 0; a < 8; a++) assert(boxes(buildMap({seed: 1, arena: a})).length === 0, 'only in the Factory');
  assert(eventStart(180) === 80 && match(yes).map.line.rush.from === 80, 'the press goes fast when the event starts');
}
// second at which box i is at z
const when = (i, z) => 88 + i * 2 + 1.37 + z / 5;
function testBeams() {
  const {map} = match(yes); place(map, when(0, -20));
  const hit = y => rayWorld(map, {x: -8, y, z: -20}, {x: 1, y: 0, z: 0}, 30);
  assert(Math.abs(hit(1.5) - 7) < .1 && hit(2.2) > 7.5, 'a tall box stops a beam');
  place(map, when(0, 10)); const over = y => rayWorld(map, {x: 0, y, z: 16}, {x: 0, y: 0, z: -1}, 6);
  assert(over(1.5) === 6 && Math.abs(over(.3) - 5) < .1, 'over a flat one you can shoot');
}
function testRide() {
  const {m, e} = at(when(0, -30), {x: 0, y: 2, z: -30}); for (let i = 0; i < 180; i++) m.step();
  assert(e.alive && Math.abs(e.y - 2) < .05 && Math.abs(e.z + 15) < .4, 'you ride on a box: ' + [e.y, e.z]);
  for (let i = 0; i < 200; i++) m.step(); assert(e.deaths === 1, 'stay on it and the press gets you');
  const f = at(when(0, 10), {x: 0, y: .5, z: 10}); for (let i = 0; i < 240; i++) f.m.step();
  assert(f.e.alive && f.e.deaths === 0 && f.e.z > 28, 'riding a flat one is safe: ' + f.e.z);
  for (let i = 0; i < 600; i++) f.m.step(); assert(f.e.alive && f.e.z <= 40 - RAD && f.e.y < 2.1, 'and at the hatch nothing happens to you: ' + [f.e.y, f.e.z]);
}
// a tall box pushes who runs against it, and never throws them about
function testPush() {
  for (const [x, jump] of [[0, false], [.9, false], [-1.4, false], [0, true]]) {
    const {m, e} = at(when(0, -36), {x, y: 0, z: -32, yaw: 0}); let far = 0, last = null;
    for (let i = 0; i < 180; i++) { e.inp.fwd = 1; e.inp.jump = jump && e.ground; const px = e.x, pz = e.z; m.step(); far = Math.max(far, Math.hypot(e.x - px, e.z - pz)); if (!e.alive) break; }
    last = [e.x, e.y, e.z]; const b = boxes(m.map)[0].b;
    assert(e.alive && far < .45, `pushed gently at x ${x}: jumped ${far}`);
    assert(e.z > b.max[2] || Math.abs(e.x) >= 1 + RAD - .01 || e.y >= 2 - .01 || e.z < b.min[2], 'not inside the box: ' + last);
  }
  const w = at(when(0, 34), {x: 0, y: 0, z: 40 - RAD, yaw: 0}); let d = 0;
  for (let i = 0; i < 300; i++) { w.m.step(); d = Math.max(d, w.e.y); } assert(w.e.alive && w.e.y < .6 && d < .6, 'a flat box slides under you at the hatch');
}
// your own screen online moves you the same way as the host does
function testGuess() {
  for (const put of [{x: 0, y: 2, z: -30}, {x: 0, y: 0, z: -28}]) {
    const {m, e} = at(when(0, -30), put), g = match(yes), q = g.addPlayer({id: 0, name: 'A', bot: false});
    g.syncToTick(m.tick); Object.assign(q, {x: e.x, y: e.y, z: e.z, vx: 0, vy: 0, vz: 0, lock: 0, ground: true, alive: true});
    for (let i = 0; i < 200; i++) { m.step(); g.predictLocal(q); }
    assert(Math.hypot(e.x - q.x, e.y - q.y, e.z - q.z) < .01, 'host and guest agree: ' + [e.x, e.y, e.z, q.x, q.y, q.z]);
  }
}
function testBots() {
  let crush = 0, all = 0;
  for (const mode of [0, 1, 2, 3, 4]) {
    const m = match(yes, {mode, maxScore: 99}); while (m.gt < 78) m.step();
    for (let i = 0; i < 6; i++) m.addPlayer({id: i, name: BOT_NAMES[i], bot: true, team: 1 + i % 2});
    const d = m.ents.map(() => 0), still = m.ents.map(() => ({x: 0, z: 0, n: 0})); let stuck = 0;
    for (let i = 0; i < 35 * 60; i++) { m.step(); m.ents.forEach((e, k) => { if (e.deaths > d[k]) { d[k] = e.deaths; all++; if (e.pressed) crush++; }
      const l = still[k]; if (!e.alive || Math.hypot(e.x - l.x, e.z - l.z) > 1.5) Object.assign(l, {x: e.x, z: e.z, n: 0}); else if (++l.n > 300) stuck++; }); }
    assert(stuck / (35 * 60 * 6) < .08, `mode ${mode}: bots get stuck ${(stuck / 126).toFixed(1)}%`);
  }
  console.log(`    bots: ${crush} of ${all} deaths by the press`); assert(all > 20 && crush / all < .12, 'bots must mind the press');
}
function testPage() {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert(html.includes("facLine.rush = pressPlan('normal', evLive && EVENTS[arena] === 'boxes' && mode < 5 ? eventStart(roundLen) : null);"), 'offline: the same plan as sim.js');
  assert(html.includes('facLine.t0 = gt - (hold ? -cdLeft : roundLen - timeLeft);'), 'offline: on the match clock');
}

let failed = 0;
for (const [name, fn] of [['line', testLine], ['only-event', testOnlyEvent], ['beams', testBeams], ['ride', testRide], ['push', testPush], ['guess', testGuess], ['bots', testBots], ['page', testPage]]) {
  try { fn(); console.log('ok  ' + name); } catch (e) { failed++; console.error('fail  ' + name + ': ' + e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
