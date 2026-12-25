// Badges, the daily challenge and match history online: the server marks kills after a portal or rail jump,
// and the page counts online kills and wins with the same code and rules as offline.
import fs from 'node:fs';
import {createMatch, trickNames, killPoints, EYE, KILL_PORTAL, KILL_RAIL, TRICKS} from '../sim.js';
import {mpDraw} from '../p2p.js';
import {encodeSnapshotShared, decode, BTN_FIRE, EV_KILL, EV_END} from '../protocol.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const client = fs.readFileSync(new URL('../mp-client.js', import.meta.url), 'utf8');

function match(mode = 0) {
  const m = createMatch({seed: 11, arena: 0, mode}), a = m.addPlayer({id: 0, name: 'A'}), b = m.addPlayer({id: 1, name: 'B'});
  for (const k of ['boxes', 'ramps', 'movers', 'items', 'pads']) m.map[k].length = 0;
  m.map.boxes.push({min: [-60, -1, -60], max: [60, 0, 60]});
  let seq = 1;
  const fire = pitch => { a.charge = 1; a.lock = 0; m.queueInput(0, {seq: seq++, fwd: 0, side: 0, buttons: BTN_FIRE, yaw: 0, pitch}); m.step(); };
  const wait = s => { for (let i = 0; i < s * 60; i++) m.step(); };
  const kill = () => {
    const place = () => {
      Object.assign(a, {x: 0, y: 0, z: 20, vx: 0, vy: 0, vz: 0, ground: true, alive: true});
      Object.assign(b, {x: 0, y: 0, z: 10, vx: 0, vy: 0, vz: 0, ground: true, alive: true, prot: 0});
    };
    place(); m.step(); place(); fire(Math.atan2(.8 - EYE, 10));
    const ev = decode(encodeSnapshotShared(m.snapshotFor(-1))).events.find(e => e.kind === EV_KILL);
    assert(ev, 'a kill'); return ev.extra;
  };
  const portal = () => { const p = m.map.portals[0]; Object.assign(a, {x: p.x, y: 0, z: p.z, vx: -p.nx * 5, vy: 0, vz: -p.nz * 5, prtCd: 0}); m.step(); };
  const rail = () => { Object.assign(a, {x: 0, y: 0, z: 20, vx: 0, vy: 0, vz: 0, ground: true}); Object.assign(b, {x: 30, z: 30}); fire(-1.5); assert(a.vy > 1, 'rail jump'); };
  return {m, b, kill, wait, portal, rail};
}

function testServerMarks() {
  const is = x => [!!(x.t & KILL_PORTAL), !!(x.t & KILL_RAIL)].join();
  assert(is(match().kill()) === 'false,false', 'plain kill');
  let m = match(); m.portal(); assert(is(m.kill()) === 'true,false', 'right after a portal');
  m = match(); m.portal(); m.wait(3.1); assert(is(m.kill()) === 'false,false', 'portal too long ago');
  m = match(); m.rail(); assert(is(m.kill()) === 'false,true', 'right after a rail jump');
  m = match(); m.rail(); m.wait(2.6); assert(is(m.kill()) === 'false,false', 'rail jump too long ago');
}

// the page pays and saves the match when it hears "match over", so the last kill must come first
function testLastKillFirst() {
  const {m, b, kill} = match(3), kinds = []; b.lives = 1;
  const step = m.snapshotFor; m.snapshotFor = id => { const s = step(id); kinds.push(...s.events.map(e => e.kind)); return s; };
  kill();
  assert(m.ended && kinds.indexOf(EV_KILL) >= 0 && kinds.indexOf(EV_KILL) < kinds.indexOf(EV_END), 'last standing: kill, then match over: ' + kinds);
}

function testOldClients() {
  const extra = KILL_PORTAL | KILL_RAIL;
  assert(extra >> TRICKS.length && !(extra & ((1 << TRICKS.length) - 1)), 'spare bits, not a trick');
  assert(trickNames(1 | extra).join() === 'Headshot' && killPoints(1 | extra, 1, 1) === killPoints(1, 1, 1), 'no name and no points');
}

// run the page's own countKill and netFx.pay with everything around them faked
function page(o = {}) {
  const log = [], add = n => (...a) => log.push([n, ...a].join(':'));
  const store = {}, env = {
    chalAdd: add('chal'), chalMark: add('mark'), trialAdd: add('trial'), matchCount: add('count'), ents: [], LIVES: 3, livesMax: () => 3, PADSHOT: 4000, stat: add('stat'), earn: add('earn'), announce: () => {}, addBank: add('bank'), addXP: () => {}, weekAdd: () => {}, lastXP: 0, lastWin: 0, TRAINING: () => o.mode >= 6, winPay: (won, size) => won && (size > 1 || o.mode === 5) ? 1000 : 0,
    addMatch: o => log.push('match:' + [o.r, o.k, o.d, o.o]), NEED: {streak: 10}, bd: {stats: {}}, player: {style: 900}, mode: 0, arena: 0,
    localStorage: {getItem: k => store[k], setItem: (k, v) => { store[k] = v; }}, ...o
  };
  const count = html.match(/function countKill[\s\S]*?\n}\n/)[0], pay = html.match(/\n  (pay\(xp[\s\S]*?\n  }),\n/)[1];
  const api = new Function(...Object.keys(env), count + 'return {countKill, ' + pay + '};')(...Object.values(env));
  return {...api, log, store};
}

function testKillsCount() {
  const p = page();
  p.countKill(['Headshot', 'Midair', 'Revenge'], 3, 700, true, false);
  assert(p.log.join() === 'chal:head:1,chal:midair:1,chal:portal:1,chal:streak:3:true,chal:style:700:true,chal:revenge:1,mark:mix:head,trial:boss:1,trial:kills:1,trial:head:1,trial:air:1,earn:first,stat:head,stat:midair,stat:portal', p.log.join());
  p.log.length = 0; p.countKill([], 10, 0, false, true);
  assert(p.log.includes('stat:rail') && p.log.includes('earn:streak'), 'rail and streak badge');
}

function testMatchEnd() {
  const run = (o, won, deaths, draw, diff = 1) => { const p = page(o); p.pay(10, won, deaths, 7, draw, diff); return p.log.join(); };
  assert(run({}, false, 0) === 'match:0,7,0,1,count:false:1:1:true,bank:900', 'lost: ' + run({}, false, 0));
  assert(run({}, false, 1, true) === 'match:2,7,1,1,count:false:1:1:true,bank:900', 'draw');
  assert(run({}, true, 2) === 'match:1,7,2,1,count:true:1:1:true,bank:900', 'won');
  assert(run({mode: 3, arena: 1}, true, 0) === 'match:1,7,0,1,count:true:1:1:true,bank:900,stat:flawless,stat:survivor,stat:play', 'win badges');
  assert(run({}, true, 2, false, 2).endsWith(':true,bank:900,stat:hard') && run({}, true, 2, false, 0).endsWith(':1:1:false,bank:900'), 'Hard bots count for the badge, a win over Easy bots not for the daily');
  const me = {score: 7, deaths: 2, inMatch: true}, foe = {score: 1, deaths: 7, inMatch: true};
  assert(run({ents: [me, foe]}, true, 2).includes('bank:1900') && run({ents: [me, foe]}, false, 2).includes('bank:900'), 'a win pays 1000 more');
  assert(!run({mode: 6}, true, 0).includes('bank'), 'training pays nothing');
}

function testDraw() {
  const ents = [{id: 0, team: 1, score: 4}, {id: 1, team: 2, score: 3}, {id: 2, team: 2, score: 1}];
  assert(mpDraw(ents, 0, 1) && !mpDraw([...ents, {id: 3, team: 3, score: 9}], 0, 1) && !mpDraw(ents.slice(0, 2), 0, 1), 'team battle');
  assert(mpDraw(ents, 0, 2, {extra: {w: 0}}) && !mpDraw(ents, 0, 2, {extra: {w: 2}}) && !mpDraw(ents, 0, 2, {a: 0}) && !mpDraw(ents, 0, 0), 'flags, and no draw in free-for-all');
}

function testWired() {
  assert((html.match(/countKill\(/g) || []).length === 3, 'offline and online kills use the same count');
  assert(client.includes('!!(x.t & KILL_PORTAL), !!(x.t & KILL_RAIL)') && client.includes('if (ev.b === 2) bc.netFx.flagCap();') && client.includes('if (ev.b === 3) bc.netFx.hillSecond();') && client.includes('won, me.deaths, me.score, '), 'client passes it on');
}

for (const t of [testServerMarks, testLastKillFirst, testOldClients, testKillsCount, testMatchEnd, testDraw, testWired]) { t(); console.log('ok', t.name); }
