// Online power-ups: which items lie where, and the rare power-up, by the same rules as offline
import fs from 'node:fs';
import {createMatch, trickNames, killPoints, EYE, ITEMKEYS, RARES, RAREKEYS, RARELIFE, NUKER, HUNT_AIM, GHOSTNEAR, RARE_R, KILL_KING, KILL_GOLD, STYLE_KING} from '../sim.js';
import {encodeSnapshot, decode} from '../protocol.js';
import {huntAim, rareNews} from '../mp-sync.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

// the page has the same numbers
{
  const src = html.match(/const RARE = (\{[\s\S]*?\n\});/), page = new Function('return ' + src[1])();
  assert(Object.keys(page).join() === RAREKEYS.join(), 'same rare power-ups');
  for (const k of RAREKEYS) assert((page[k].dur || 0) === (RARES[k].t || 0) && (page[k].n || 0) === (RARES[k].n || 0), k + ' lasts the same');
  assert(html.includes(`RARELIFE = ${RARELIFE}, NUKER = ${NUKER};`) && html.includes(`RARE_R = ${RARE_R};`) && html.includes(`GHOSTNEAR = ${GHOSTNEAR};`), 'same sizes and times');
  assert(html.includes(`'Kingslayer': ${STYLE_KING}`) && html.includes(`best = null, ba = ${String(HUNT_AIM).slice(1)};`), 'same bonus and aim');
}

const game = (o = {}) => {
  const m = createMatch({seed: 7, arena: 0, mode: 0, ...o});
  for (let i = 0; i < 3; i++) m.addPlayer({id: i, name: 'P' + i, bot: false});
  const put = (i, x, y, z) => Object.assign(m.ents[i], {x, y, z, vx: 0, vy: 0, vz: 0, prot: 0, lock: 0, charge: 1, alive: true, respT: 9});
  const run = s => { const evs = []; for (let i = 0; i < Math.round(s * 60); i++) { m.step(); evs.push(...m.snapshotFor(-1).events); } return evs; };
  return {m, put, run, power: () => m.snapshotFor(-1).power};
};
const at = (a, b, up = 1) => { const d = {x: b.x - a.x, y: b.y + up - a.y - EYE, z: b.z - a.z}, l = Math.hypot(d.x, d.y, d.z); return {x: d.x / l, y: d.y / l, z: d.z / l}; };
const kills = m => m.snapshotFor(-1).events.filter(e => e.kind === 2);

// a taken item is gone for everyone and comes back
{
  const {m, put, run, power} = game(), spot = m.map.items[1], kind = spot.kind;
  assert(power().items.join() === m.map.items.map(i => i.kind).join(), 'everyone hears what lies there');
  put(0, spot.x, spot.y, spot.z);
  const ev = run(.05).find(e => e.kind === 9);
  assert(ev && ev.a === 0 && ev.b === 1 && ev.extra.k === kind && power().items[1] === null, 'taken');
  put(0, 38, 50, 38); run(20.1);
  assert(ITEMKEYS.includes(power().items[1]), 'back after 20 s');
}

// the rare one: times, spot, 30 s, one holder
for (const seed of [1, 2, 3, 4]) {
  const {m, put, run, power} = game({seed}), s = m.map.rareSpot, seen = [];
  const away = () => [0, 1, 2].forEach(i => put(i, 38 - i, 0, 38));
  assert(m.rare.next.length === 2, 'two in 3 minutes');
  let was = 0;
  for (let i = 0; i < 175 * 10; i++) { away(); run(.1); const p = power().state; if (p !== was) seen.push([p, 180 - m.timeLeft]); was = p; }
  assert(seen.map(x => x[0]).join() === '1,2,0,1,2,0', 'coming, there, gone, twice: ' + JSON.stringify(seen));
  assert(seen[1][1] >= 40 && seen[1][1] < 70.3 && seen[4][1] >= 110 && seen[4][1] < 140.3, 'on time');
  assert(Math.abs(seen[1][1] - seen[0][1] - 5) < .3 && Math.abs(seen[2][1] - seen[1][1] - RARELIFE) < .3, '5 s warning, stays 30 s');
  Object.assign(m.rare, {state: 2, kind: 'gold', life: 30, next: [0]});
  put(1, s.x, s.y, s.z);
  const ev = run(.05).find(e => e.kind === 10), p = power();
  assert(ev && ev.a === 1 && ev.b === 1 && ev.extra.k === 'gold' && p.state === 0 && p.holder === 1 && p.kind === 'gold' && p.left === 3, 'taken ' + JSON.stringify(p));
}
assert(createMatch({seed: 1, matchLen: 90}).rare.next.length === 1 && !createMatch({seed: 1, mode: 5}).rare.next.length && createMatch({seed: 1, mode: 6}).snapshotFor(-1).power === null, 'short round one, race and training none');

// Railstorm: through the middle block and through two players
{
  const {m, put} = game(); put(0, -9.5, 0, 3); put(1, 11, 0, 3); put(2, 14, 0, 3);
  m.fire(m.ents[0], at(m.ents[0], m.ents[1])); assert(!kills(m).length, 'a normal beam stops at the block');
  m.ents[0].charge = 1; m.ents[0].rare = {k: 'rail', t: 10};
  m.fire(m.ents[0], at(m.ents[0], m.ents[1]));
  const evs = m.snapshotFor(-1).events;
  assert(evs.filter(e => e.kind === 2).length === 2 && evs.find(e => e.kind === 1).extra.r === 'rail', 'both die');
}
// it ends after its time, and when you die
{
  const {m, run, put} = game(); m.ents[0].rare = {k: 'hunt', t: 12}; run(11.9); assert(m.ents[0].rare, 'still there'); run(.2); assert(!m.ents[0].rare, 'over');
  put(0, -20, 0, 30); put(1, -20, 0, 20); m.ents[1].rare = {k: 'gold', n: 3};
  m.fire(m.ents[0], at(m.ents[0], m.ents[1]));
  const k = kills(m)[0]; assert(!m.ents[1].rare && k.extra.t & KILL_KING && trickNames(k.extra.t).includes('Kingslayer') && k.extra.p >= 100 + STYLE_KING, 'Kingslayer');
}
// Golden beam: 3 kills pay triple, the 4th does not
{
  const {m, put} = game(); m.ents[0].rare = {k: 'gold', n: 3};
  const gold = [1, 2, 3, 4].map(() => { put(0, -20, 0, 30); put(1, -20, 0, 20); m.fire(m.ents[0], at(m.ents[0], m.ents[1])); return !!(kills(m)[0].extra.t & KILL_GOLD); });
  assert(gold.join() === 'true,true,true,false' && killPoints(KILL_GOLD, 1, 1) === 300 && killPoints(KILL_GOLD, 1, 1, true) === 600, 'triple style ' + gold);
}
// Nuke pulse: near dies, far and shielded live, used once
{
  const {m, put} = game(); put(0, -20, 0, 30); put(1, -20, 0, 20); put(2, -20, 0, 15); m.ents[0].rare = {k: 'nuke', n: 1};
  m.fire(m.ents[0], {x: 1, y: 0, z: 0});
  const evs = m.snapshotFor(-1).events;
  assert(evs.some(e => e.kind === 10 && e.b === 2) && !evs.some(e => e.kind === 1) && !m.ents[1].alive && m.ents[2].alive && !m.ents[0].rare, 'blast');
  put(1, -20, 0, 20); m.ents[1].pw = {shield: true}; m.ents[0].charge = 1; m.ents[0].rare = {k: 'nuke', n: 1};
  m.fire(m.ents[0], {x: 1, y: 0, z: 0}); assert(m.ents[1].alive && !m.ents[1].pw.shield, 'shield takes it');
}
// Hunter sight turns a near miss to the head, not a far one
{
  const {map} = createMatch({seed: 7}), o = {x: -20, y: EYE, z: 30}, foe = [{x: -20, y: 0, z: 15}];
  assert(huntAim(map, o, .03, 0, foe) && Math.abs(huntAim(map, o, .03, 0, foe).yaw) < .001 && !huntAim(map, o, .08, 0, foe), 'aim');
}
// bots do not see a ghost, and walk to the rare one on every map
{
  const look = ghost => { const m = createMatch({seed: 7}); m.addPlayer({id: 0, bot: false}); m.addPlayer({id: 1, bot: true}); for (let i = 0; i < 30; i++) { Object.assign(m.ents[0], {x: -20, y: 0, z: 30, prot: 0}); Object.assign(m.ents[1], {x: -20, y: 0, z: 20}); m.ents[0].pw = ghost ? {ghost: 5} : {}; m.step(); } return !!m.ents[1].ai.tgt; };
  assert(look(false) && !look(true), 'ghost');
  for (let arena = 0; arena < 9; arena++) {
    let took = 0; // in about 1 of 40 matches nobody gets there in time, so look at 20
    for (let seed = 1; seed <= 20; seed++) {
      const m = createMatch({seed, arena}); for (let i = 0; i < 4; i++) m.addPlayer({id: i, bot: true});
      m.ents.forEach(e => { e.ai.wantRare = true; e.lock = 0; }); Object.assign(m.rare, {state: 2, kind: 'rail', life: 30, next: [0]});
      let who = null; for (let i = 0; i < 30 * 60 && who == null; i++) { m.step(); who = m.snapshotFor(-1).power.holder; }
      if (who != null) took++;
    }
    assert(took >= 17, `a bot takes it on map ${arena}: ${took} of 20`);
  }
}

// packets: what goes in comes out, and an old client reads the same as before
{
  const snap = {tick: 9, timeLeft: 5, ents: [{id: 3, x: 1, y: 2, z: 3, yaw: 0, pitch: 0, flags: 1}], events: [{kind: 9, a: 1, b: 2, extra: {k: 'over'}}]};
  const ctf = {caps: [1, 2], flags: [{carrier: 0, x: 1, y: 2, z: 3}, {carrier: null, x: 4, y: 5, z: 6}]};
  const power = {items: ['ghost', null, 'style'], state: 0, kind: 'hunt', holder: 0, left: 11.7};
  for (const c of [null, ctf]) {
    const plain = new Uint8Array(encodeSnapshot({...snap, ctf: c})), full = new Uint8Array(encodeSnapshot({...snap, ctf: c, power})), got = decode(full.buffer);
    const look = 2 + snap.ents.length * 2;
    assert(plain.slice(0, -look).every((b, i) => full[i] === b), 'only bytes at the end are new');
    assert(JSON.stringify(got.power) === JSON.stringify(power) && JSON.stringify(got.ctf) === JSON.stringify(c), 'round trip ' + JSON.stringify(got.power));
    assert(decode(plain.buffer).power === null, 'an old host sends none');
  }
  for (const p of [{items: [], state: 2, kind: 'gold', holder: null, left: 0}, {items: ['speed'], state: 0, kind: 'gold', holder: 7, left: 3}, {items: ['speed'], state: 0, kind: null, holder: null, left: 0}])
    assert(JSON.stringify(decode(encodeSnapshot({...snap, power: p})).power) === JSON.stringify(p), 'round trip ' + JSON.stringify(p));
}
{
  const s = (state, holder = null) => ({state, holder});
  assert(rareNews(null, s(2)) === '' && rareNews(s(0), s(1)) === 'warn' && rareNews(s(1), s(2)) === 'here' && rareNews(s(2), s(0)) === 'gone' && rareNews(s(2), s(0, 1)) === '' && rareNews(s(2), s(2)) === '', 'news');
}
console.log('online-power.test.mjs ok');
