// Big events: one per round, by the match clock, the same offline and online. Playroom: lights off.
import fs from 'node:fs';
import {bigEvent, eventStart, createMatch, EVENTS, EVWARN, EVLEN, DARKSEE, DARKHIDE, BTN_LIGHT} from '../sim.js';
import {encodeSnapshotShared, decode, BTN_LIGHT as WIRE_LIGHT} from '../protocol.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const html = read('index.html'), sim = read('sim.js');
const block = s => { const a = s.indexOf('// big events: once a round'), b = s.indexOf('// end of big events', a); assert(a > 0 && b > a, 'big events block'); return s.slice(a, b); };
assert(block(html) === block(sim), 'the block is the same in index.html and sim.js');
assert(BTN_LIGHT === WIRE_LIGHT, 'same flashlight bit');

// when: 1:15 warning, 1:20 to 1:40 in a long round; 0:10 and 0:15 to 0:35 in a short one
for (const [len, start] of [[180, 80], [90, 15]]) {
  assert(eventStart(len) === start, 'start');
  const at = el => bigEvent(1, 0, len, len - el);
  assert(!at(start - EVWARN - .1) && !at(start + EVLEN + .1), 'nothing before or after');
  assert(at(start - 4).on === false && at(start + .1).on && at(start + EVLEN - .1).on, 'warning, then on');
  assert(start + EVLEN <= 110 && start + EVLEN < len - 30, 'over before the second rare power-up and the zone');
}
for (const mode of [0, 1, 2, 3, 4]) assert(bigEvent(1, mode, 180, 90).k === 'dark', 'in mode ' + mode);
for (const mode of [5, 6, 7]) assert(!bigEvent(1, mode, 180, 90), 'not in race or training');
for (let a = 0; a < 9; a++) assert(!!bigEvent(a, 0, 180, 90) === a in EVENTS, 'map ' + a);

// every event in the table has its look and a voice clip on the page
for (const k of new Set(Object.values(EVENTS))) assert(new RegExp(`const EVFX = \\{[\\s\\S]*?\\n  ${k}: \\{`).test(html), k + ' has a look');
assert(html.includes("'Lights out': 'lights'") && html.includes('const VO_DATA = {"lights":"'), 'voice clip');

// online: who has the flashlight on is sent only while it is dark, and survives the trip together with the power-ups
{
  const m = createMatch({seed: 3, arena: 1, mode: 0, matchLen: 90});
  m.addPlayer({id: 0, name: 'Host'}); m.addPlayer({id: 1, name: 'Guest'}); m.addPlayer({id: 7, name: 'Nova', bot: true});
  let seen = 0, seq = 0;
  while (m.timeLeft > 50) {
    m.queueInput(0, {seq: ++seq, fwd: 0, side: 0, buttons: BTN_LIGHT, yaw: 0, pitch: 0}); m.queueInput(1, {seq, fwd: 0, side: 0, buttons: 0, yaw: 0, pitch: 0});
    m.step();
    const s = m.snapshotFor(-1), el = 90 - m.timeLeft, d = decode(encodeSnapshotShared(s));
    if (el > 15.1 && el < 34.9) { assert(d.lights.join() === '0,7', 'host and bot, not the guest: ' + d.lights); seen++; }
    else if (el < 14.9 || el > 35.1) assert(s.lights === null && d.lights === null, 'nothing sent by day');
    assert(d.power && d.power.items.length === m.map.items.length, 'power-ups still arrive');
  }
  assert(seen > 1000, 'dark for 20 s');
  const ctf = createMatch({seed: 3, arena: 1, mode: 2}).snapshotFor(-1);
  assert(decode(encodeSnapshotShared({...ctf, lights: [2, 5]})).lights.join() === '2,5' && decode(encodeSnapshotShared({...ctf, lights: []})).lights.length === 0, 'after the flags too');
}

// a bot sees you far away with the flashlight on, only close by with it off
{
  const look = (dist, light, el) => {
    const m = createMatch({seed: 5, arena: 1, mode: 0});
    const b = m.addPlayer({id: 0, name: 'Nova', bot: true}), e = m.addPlayer({id: 1, name: 'Guest'});
    m.map.boxes.length = 1; m.map.ramps.length = 0;
    while (180 - m.timeLeft < el) m.step();
    Object.assign(b, {x: -20, y: 0, z: 20, alive: true}); Object.assign(e, {x: -20 + dist, y: 0, z: 20, alive: true, light});
    b.ai.think = 0; b.ai.tgt = null; m.step();
    return b.ai.tgt === e;
  };
  assert(look(DARKHIDE + 10, true, 85) && !look(DARKHIDE + 10, false, 85), 'the flashlight gives you away');
  assert(look(DARKHIDE - 5, false, 85), 'close by they see you anyway');
  assert(look(DARKHIDE + 10, false, 70) && DARKSEE > DARKHIDE, 'by day it does not matter');
}
console.log('ok  big-events');
