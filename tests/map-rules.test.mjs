// The map rules a host can pick: power-ups, the big event, the closing zone and the press of the Factory.
import fs from 'node:fs';
import {createMatch, matchEvent, eventStart, BOT_NAMES} from '../sim.js';
import {encodeSnapshot, decode} from '../protocol.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const F = 8, run = (m, secs, each = () => {}) => { for (let i = 0; i < secs * 60; i++) { m.step(); each(i); } };
const empty = (opt, rules) => createMatch({seed: 5, mode: 0, ...opt, rules}); // nobody in it, so it lasts till the clock is out

// power-ups: all = normal and rare, common = no rare ones, off = nothing at all
for (const [power, items, rare] of [['all', true, true], ['common', true, false], ['off', false, false], [undefined, true, true]]) {
  const m = empty({}, {power}); let seen = false; run(m, 170, () => { seen ||= m.rare.state > 0; });
  assert(m.map.items.length > 0 === items && seen === rare, `power-ups ${power}: ${m.map.items.length} spots, rare ${seen}`);
  m.addPlayer({id: 0}); const s = m.snapshotFor(0); assert(s.power.items.length === m.map.items.length, 'guests hear the same');
}
// an empty list of power-ups survives the trip to a guest
{
  const m = empty({}, {power: 'off'}); m.addPlayer({id: 0}); m.step();
  const got = decode(encodeSnapshot(m.snapshotFor(0)));
  assert(got.power && got.power.items.length === 0 && got.power.state === 0, 'no power-ups on the wire');
}
// bots play on without them
for (const arena of [0, 1, F]) {
  const m = createMatch({seed: 4, arena, mode: 0, maxScore: 30, rules: {power: 'off'}}); for (let i = 0; i < 6; i++) m.addPlayer({id: i, name: BOT_NAMES[i], bot: true});
  run(m, 60); assert(m.ents.reduce((a, e) => a + e.score, 0) > 5 && m.ents.every(e => !e.rare && !Object.values(e.pw || {}).some(Boolean)), 'bots without power-ups, map ' + arena);
}

// big event: off, by chance as always, or for sure. The host's day or night stays
for (let s = 1; s <= 300; s++) for (const arena of [0, 1, F]) {
  const luck = matchEvent(arena, 0, s), on = matchEvent(arena, 0, s, null, {event: 'always'}), off = matchEvent(arena, 0, s, null, {event: 'off'});
  assert(on.live === (arena > 0) && !off.live && !off.night, 'always and off, map ' + arena);
  assert(JSON.stringify(matchEvent(arena, 0, s, null, {event: 'chance', press: 'normal'})) === JSON.stringify(luck), 'by chance: the same dice');
  for (const night of [true, false]) assert(matchEvent(arena, 0, s, night, {event: 'always'}).night === night, 'day or night stays');
  assert(!matchEvent(arena, 5, s, null, {event: 'always'}).live, 'never in a race');
  assert(!matchEvent(F, 0, s, null, {event: 'always', press: 'off'}).live && matchEvent(1, 0, s, null, {event: 'always', press: 'off'}).live, 'no boxes without the press, the lights do not care');
}

// closing zone
for (const [mode, on] of [[0, true], [1, true], [3, true], [4, true], [2, false]]) for (const zone of [true, false]) {
  const m = empty({mode}, {zone}); let small = 999; run(m, 175, () => { small = Math.min(small, m.zoneR); });
  assert(small < 60 === (on && zone), `mode ${mode}, zone ${zone}: ${small}`);
}
{
  const out = zone => { const m = empty({}, {zone}); run(m, 170); const e = m.addPlayer({id: 0}); m.addPlayer({id: 1}); let n = 0; run(m, 9, () => { if (e.alive) { e.x = -37; e.z = 37; } n = e.deaths; }); return n; };
  assert(out(true) > 0 && out(false) === 0, 'without the zone the corner is safe');
}

// the press: how often it comes down in 80 s, and whether it kills
const press = m => m.map.movers.find(q => q.press), boxes = m => m.map.movers.filter(q => q.box);
const beats = (rules, a = 0, b = 80) => { const m = empty({arena: F, matchLen: 180}, rules), y = press(m).fn; let n = 0, was = false; for (let t = a; t < b; t += .01) { const low = y(t).y < 2.3; if (low && !was) n++; was = low; } return n; };
assert(beats({event: 'off'}) === 10 && beats({event: 'off', press: 'fast'}) === 40 && beats({event: 'off', press: 'off'}) === 0, 'normal, fast, off');
assert(beats({event: 'always', press: 'off'}, 80, 180) === 0, 'off is off, also at the time of the event');
for (const [pick, dead] of [['normal', true], ['fast', true], ['off', false]]) {
  const m = empty({arena: F}, {press: pick, event: 'off'}); m.map.belts.length = 0; const e = m.addPlayer({id: 0}); m.addPlayer({id: 1}); m.ents[1].x = -34;
  Object.assign(e, {x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, lock: 0, prot: 0, ground: true}); let n = 0; run(m, 8, () => { n = Math.max(n, e.deaths); });
  assert(n > 0 === dead, `press ${pick}: ${n} deaths`);
}
// fast with the boxes: the head lands on each box and never goes through one, before and after it hits the belt, and it never jumps
for (const len of [90, 180]) {
  const m = empty({arena: F, matchLen: len}, {press: 'fast', event: 'always'}), S = eventStart(len), y = press(m).fn; let flat = 0, belt = 0, seen = new Set();
  for (let t = 0; t < len; t += 1 / 60) {
    const head = y(t).y - press(m).h; assert(Math.abs(y(t + 1 / 60).y - y(t).y) < .4, 'no jumps at ' + t);
    boxes(m).forEach((b, i) => { const p = b.fn(t); if (p.y < 0) return; seen.add(i); assert(t > S, 'boxes only in the event'); assert(Math.abs(p.z) > 3 - 1e-6 || p.y <= head + 1e-6, 'through a box at ' + t); if (p.y === .5 && Math.abs(head - .5) < 1e-6 && Math.abs(p.z) < 1) flat++; });
    if (t > S + 34 && head < .07) belt++;
  }
  assert(seen.size === 8 && flat >= 56 && belt > 0, `boxes ${seen.size}, pressed ${flat}, on the belt again ${belt}`);
}
// bots mind a press that is fast all match
{
  let crush = 0, all = 0;
  for (const seed of [3, 11, 27]) { const m = createMatch({seed, arena: F, mode: 0, maxScore: 30, rules: {press: 'fast', event: 'off'}}); for (let i = 0; i < 6; i++) m.addPlayer({id: i, name: BOT_NAMES[i], bot: true}); const d = m.ents.map(() => 0); run(m, 60, () => m.ents.forEach((e, k) => { if (e.deaths > d[k]) { d[k] = e.deaths; all++; crush += !!e.pressed; } })); }
  console.log(`    bots: ${crush} of ${all} deaths by a fast press`); assert(all > 20 && crush / all < .12, 'bots mind the fast press');
}

// the plan of the press is the same text in both files
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), cut = s => { const a = s.indexOf('const PRESS = {'), b = s.indexOf('// box i at time t', a); assert(a > 0 && b > a, 'press block'); return s.slice(a, b); };
assert(cut(read('index.html')) === cut(read('sim.js')), 'press block');
assert(/buildMap\(\{seed: w\.seed[\s\S]{0,400}if \(rules\.power === 'off'\) map\.items\.length = 0;[\s\S]{0,200}buildArenaFromSim/.test(read('mp-client.js')), 'the page draws no spots');
assert(/SOLO\(\) \|\| !zoneOn\(\)\) zoneR = 999/.test(read('index.html')), 'the page draws no zone');
console.log('ok  map-rules');
