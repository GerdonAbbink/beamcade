// Big events: by chance, at most one per match, by the match clock, the same offline and online. Playroom: day turns to night, or night to day, and it stays.
import fs from 'node:fs';
import {matchEvent, bigEvent, pickEvent, eventStart, createMatch, EVENTS, EVCHANCE, EVWARN, EVLEN, DARKSEE} from '../sim.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const html = read('index.html'), sim = read('sim.js');
const block = s => { const a = s.indexOf('// big events: with some luck'), b = s.indexOf('// end of big events', a); assert(a > 0 && b > a, 'big events block'); return s.slice(a, b); };
assert(block(html) === block(sim), 'the block is the same in index.html and sim.js');

// when: warning at 1:15, change at 1:20 in a long round; 0:10 and 0:15 in a short one. It never turns back
for (const [len, start] of [[180, 80], [90, 15]]) {
  assert(eventStart(len) === start, 'start');
  const at = el => bigEvent('lights', 0, len, len - el);
  assert(!at(start - EVWARN - .1) && at(start - 4).on === false && at(start + .1).on, 'nothing, warning, then on');
  for (let el = start + .1; el <= len; el += .5) assert(at(el).on, 'stays till the end');
}
for (const mode of [0, 1, 2, 3, 4]) assert(bigEvent('lights', mode, 180, 90).k === 'lights', 'in mode ' + mode);
for (const mode of [5, 6, 7]) assert(!bigEvent('lights', mode, 180, 90) && !pickEvent(1, mode, () => 0, {event: 'always'}), 'not in race or training');
assert(!bigEvent('', 0, 180, 90), 'no event in this match');
for (let a = 0; a < 9; a++) assert(!!pickEvent(a, 0, () => 0) === a in EVENTS, 'map ' + a);

// a map with more events: one of them, each as likely, and the luck stays the same. The seed decides, so everyone has the same one
{
  const was = EVENTS[0]; EVENTS[0] = ['lights', 'boxes', 'other'];
  const got = {}; for (let s = 1; s <= 3000; s++) { const k = matchEvent(0, 0, s).k; assert(k === matchEvent(0, 0, s).k, 'same seed, same event'); got[k] = (got[k] || 0) + 1; }
  assert(Math.abs(got[''] / 3000 - (1 - EVCHANCE)) < .05, 'luck: ' + JSON.stringify(got));
  for (const k of EVENTS[0]) assert(Math.abs(got[k] / 3000 - EVCHANCE / 3) < .04, 'as likely: ' + JSON.stringify(got));
  for (let s = 1; s <= 50; s++) assert(!['', 'boxes'].includes(matchEvent(0, 0, s, null, {event: 'always', press: 'off'}).k) && !matchEvent(0, 0, s, null, {event: 'off'}).k, 'host rules');
  if (was) EVENTS[0] = was; else delete EVENTS[0];
}

// every event in the table has its look and a voice clip on the page
for (const k of new Set(Object.values(EVENTS).flat())) assert(new RegExp(`const EVFX = \\{[\\s\\S]*?\\n  ${k}: \\{`).test(html), k + ' has a look');
assert(html.includes("'Lights out': 'lights', 'Lights on': 'lightson'") && html.includes('"lightson":"') && html.includes('"lights":"') && html.includes("'Boxes incoming': 'boxes'") && html.includes('"boxes":"') && html.includes("'Helicopter incoming': 'helicopter'") && html.includes('"helicopter":"'), 'voice clips');

// everyone's flashlight is on in the dark, and nobody can turn it off
assert(!/bLight|KeyF|torchOn/.test(html), 'no button, no key');

// chance: about half of the matches have it, and online about half of those start at night. The seed decides
let n = 0, nights = 0;
for (let s = 1; s <= 2000; s++) { const e = matchEvent(1, 0, s); n += e.live; nights += e.night; assert(e.live || !e.night, 'no night without the event'); }
assert(Math.abs(n / 2000 - EVCHANCE) < .05 && Math.abs(nights / n - .5) < .07, 'half and half: ' + n + ' ' + nights);
for (let s = 1; s <= 50; s++) assert(!matchEvent(0, 0, s).live && !matchEvent(1, 5, s).live && !matchEvent(1, 6, s).live, 'other maps and modes: none');
assert(html.includes('evLive = pickEvent(arena, mode, Math.random);'), 'offline: own dice');
assert(/const event = matchEvent\(w\.arena, w\.mode, w\.seed, rules\.night, rules\);[\s\S]{0,140}bc\.buildArenaFromSim\(map, event\.night, rules\.theme\);[\s\S]{0,600}bc\.evLive = event\.k;/.test(read('mp-client.js')), 'online: the page asks the same dice as the rules');
const find = f => { for (let s = 1; ; s++) if (f(matchEvent(1, 0, s))) return s; };
const yes = find(e => e.live && !e.night), night = find(e => e.night), no = find(e => !e.live);

// online bots see as far as in a night match while it is dark, and as far as always by day
{
  const look = (dist, el, seed = yes) => {
    const m = createMatch({seed, arena: 1, mode: 0});
    while (180 - m.timeLeft < el) m.step(); // nobody in yet, or the match could end first
    const b = m.addPlayer({id: 0, name: 'Nova', bot: true}), e = m.addPlayer({id: 1, name: 'Guest'});
    m.map.boxes.length = 1; m.map.ramps.length = 0;
    Object.assign(b, {x: -35, y: 0, z: 0, alive: true}); Object.assign(e, {x: -35 + dist, y: 0, z: 0, alive: true});
    b.ai.think = 0; b.ai.tgt = null; m.step();
    return b.ai.tgt === e;
  };
  assert(look(DARKSEE - 3, 85) && !look(DARKSEE + 3, 85), 'dark');
  assert(look(DARKSEE + 3, 70) && !look(DARKSEE + 3, 150), 'light before, dark till the end');
  assert(!look(DARKSEE + 3, 30, night) && look(DARKSEE - 3, 30, night) && look(DARKSEE + 3, 85, night) && look(DARKSEE + 3, 150, night), 'starts at night: dark first, then light till the end');
  assert(look(DARKSEE + 3, 85, no), 'a match without the event stays light');
}
console.log('ok  big-events');
