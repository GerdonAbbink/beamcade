// Big events: by chance, at most one per match, by the match clock, the same offline and online. Playroom: the lights go off, or on in a night match.
import fs from 'node:fs';
import {mulberry32, bigEvent, eventStart, createMatch, EVENTS, EVCHANCE, EVSEED, EVWARN, EVLEN, DARKSEE} from '../sim.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const html = read('index.html'), sim = read('sim.js');
const block = s => { const a = s.indexOf('// big events: with some luck'), b = s.indexOf('// end of big events', a); assert(a > 0 && b > a, 'big events block'); return s.slice(a, b); };
assert(block(html) === block(sim), 'the block is the same in index.html and sim.js');

// when: 1:15 warning, 1:20 to 1:40 in a long round; 0:10 and 0:15 to 0:35 in a short one
for (const [len, start] of [[180, 80], [90, 15]]) {
  assert(eventStart(len) === start, 'start');
  const at = el => bigEvent(1, 0, len, len - el);
  assert(!at(start - EVWARN - .1) && !at(start + EVLEN + .1), 'nothing before or after');
  assert(at(start - 4).on === false && at(start + .1).on && at(start + EVLEN - .1).on, 'warning, then on');
  assert(start + EVLEN <= 110 && start + EVLEN < len - 30, 'over before the second rare power-up and the zone');
}
for (const mode of [0, 1, 2, 3, 4]) assert(bigEvent(1, mode, 180, 90).k === 'lights', 'in mode ' + mode);
for (const mode of [5, 6, 7]) assert(!bigEvent(1, mode, 180, 90), 'not in race or training');
for (let a = 0; a < 9; a++) assert(!!bigEvent(a, 0, 180, 90) === a in EVENTS, 'map ' + a);

// every event in the table has its look and a voice clip on the page
for (const k of new Set(Object.values(EVENTS))) assert(new RegExp(`const EVFX = \\{[\\s\\S]*?\\n  ${k}: \\{`).test(html), k + ' has a look');
assert(html.includes("'Lights out': 'lights', 'Lights on': 'lightson'") && html.includes('const VO_DATA = {"lightson":"') && html.includes('"lights":"'), 'voice clips');

// everyone's flashlight is on in the dark, and nobody can turn it off
assert(!/bLight|KeyF|torchOn/.test(html), 'no button, no key');

// chance: about half of the matches, decided by the seed, the same way in the page and in the rules
const live = seed => mulberry32((seed ^ EVSEED) >>> 0)() < EVCHANCE;
assert(html.includes('evLive = seededRnd((seed ^ EVSEED) >>> 0)() < EVCHANCE;') && sim.includes('const evLive = mulberry32((seed ^ EVSEED) >>> 0)() < EVCHANCE;') && html.includes('evLive = Math.random() < EVCHANCE;'), 'same dice');
let n = 0; for (let s = 1; s <= 2000; s++) n += live(s);
assert(Math.abs(n / 2000 - EVCHANCE) < .05, 'about half: ' + n);
const yes = [1, 2, 3, 4, 5, 6, 7, 8, 9].find(live), no = [1, 2, 3, 4, 5, 6, 7, 8, 9].find(s => !live(s));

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
  assert(look(DARKSEE + 3, 70) && look(DARKSEE + 3, 101), 'light');
  assert(look(DARKSEE + 3, 85, no), 'a match without the event stays light');
}
console.log('ok  big-events');
