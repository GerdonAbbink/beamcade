// Headshots and style online: the server names the tricks and counts the points, with the same numbers as offline.
import fs from 'node:fs';
import {createMatch, TRICKS, trickNames, killPoints, isHead, EYE, HEAD_Y, HEAD_RAD, HEAD_RAD_TOUCH, STYLE_FLAG_BACK, STYLE_FLAG_CAP, STYLE_HILL} from '../sim.js';
import {mpWon, mpMatchXp} from '../p2p.js';
import {aimLagMs} from '../mp-sync.js';
import {encodeSnapshotShared, decode, BTN_FIRE, BTN_TOUCH, FL_STYLE, EV_KILL, EV_STYLE} from '../protocol.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function testSameAsOffline() {
  const table = html.match(/const bonus = \{([^}]*)\}/)[1];
  for (const [name, pts] of TRICKS) assert(table.includes(`'${name}': ${pts}`), name + ' is worth the same offline');
  assert(html.includes('(k.multi - 1) * 100 + (k.streak >= 3 ? k.streak * 25 : 0)'), 'same multi kill and streak points');
  assert(html.includes(`hit.pos.y + ${HEAD_Y}`) && html.includes(`touch ? ${String(HEAD_RAD_TOUCH).slice(1)} : ${String(HEAD_RAD).slice(1)}`), 'same head');
  for (const n of [STYLE_FLAG_BACK, STYLE_FLAG_CAP, STYLE_HILL]) assert(html.includes('player.style += ' + n + ';'), 'same flag and hill points: ' + n);
  assert(killPoints(0, 1, 1) === 100 && killPoints(1, 2, 3) === 475 && killPoints(1, 2, 3, true) === 950, 'points');
}

// A stands on open floor and shoots B, d meters away, at height y on B's body
function duel({y = 1.52, d = 10, by = 0, buttons = BTN_FIRE, set} = {}) {
  const m = createMatch({seed: 11, arena: 0, mode: 0}), a = m.addPlayer({id: 0, name: 'A'}), b = m.addPlayer({id: 1, name: 'B'});
  m.map.boxes.length = 0; m.map.ramps.length = 0; m.map.movers.length = 0; m.map.items.length = 0;
  m.map.boxes.push({min: [-60, -1, -60], max: [60, 0, 60]});
  let seq = 1;
  const shoot = (at = y, extra) => {
    const place = () => {
      Object.assign(a, {x: 0, y: 0, z: 20, vx: 0, vy: 0, vz: 0, ground: true, alive: true, charge: 1, lock: 0});
      Object.assign(b, {x: 0, y: by, z: 20 - d, vx: 0, vy: 0, vz: 0, ground: !by, alive: true, prot: 0});
      if (extra) extra(a, b);
    };
    const pw = a.pw; place(); m.step(); a.pw = pw; place(); // the shot looks back at where B was a tick ago
    m.queueInput(0, {seq: seq++, fwd: 0, side: 0, buttons, yaw: 0, pitch: Math.atan2(b.y + at - a.y - EYE, d)});
    m.step();
    const snap = decode(encodeSnapshotShared(m.snapshotFor(-1)));
    return snap.events.find(e => e.kind === EV_KILL);
  };
  if (set) set(a, b);
  return {m, a, b, shoot};
}

function testTricks() {
  const names = (o, extra) => { const ev = duel(o).shoot(undefined, extra); assert(ev, 'a kill'); return trickNames(ev.extra.t).join(); };
  assert(names() === 'Headshot', 'head');
  assert(names({y: .8}) === '', 'body');
  assert(names({y: .8, d: 45}) === 'Long shot', 'long: ' + names({y: .8, d: 45}));
  assert(names({y: .8, by: 5}) === 'Midair', 'midair: ' + names({y: .8, by: 5}));
  assert(names({y: .8}, a => { a.y = 3; a.ground = false; }) === 'Air shot', 'air shot');
  assert(names({y: .8}, a => { a.vx = 18; }).includes('Speed kill'), 'speed');
}

function testTouchHead() {
  const o = {x: 0, y: EYE, z: 0}, d = {x: 0, y: 0, z: -1}, e = {x: .41, y: EYE - HEAD_Y, z: -10};
  assert(!isHead(o, d, e, HEAD_RAD) && isHead(o, d, e, HEAD_RAD_TOUCH), 'a touch player gets a slightly bigger head');
  const {a, shoot} = duel({buttons: BTN_FIRE | BTN_TOUCH}); shoot();
  assert(a.touch, 'the server knows who plays on touch');
}

function testTotals() {
  const {a, b, shoot} = duel();
  let x = shoot().extra;
  assert(x.p === 300 && x.st === 300 && x.m === 1 && x.s === 1, 'first ' + JSON.stringify(x));
  a.pw = {style: 5};
  x = shoot().extra;
  assert(x.p === 800 && x.st === 1100 && x.m === 2, 'double kill with Double style ' + JSON.stringify(x));
  a.pw = {}; b.killer = null; a.killer = b.id;
  x = shoot(.8).extra;
  assert(trickNames(x.t).join() === 'Revenge' && x.p === 50 + 100 + 200 + 75, 'revenge ' + JSON.stringify(x));
}

// every time a rival beams you, you can pay them back once. Online and offline
function testRevengeEveryTime() {
  const {m, a, b, shoot} = duel();
  const revenge = () => trickNames(shoot(.8).extra.t).includes('Revenge');
  const beamed = () => { // B beams A, by the real rules
    Object.assign(a, {x: 0, y: 0, z: 20, vx: 0, vy: 0, vz: 0, alive: true, prot: 0});
    Object.assign(b, {x: 0, y: 0, z: 10, vx: 0, vy: 0, vz: 0, alive: true, charge: 1, lock: 0});
    m.queueInput(1, {seq: beamed.seq = (beamed.seq || 0) + 1, fwd: 0, side: 0, buttons: BTN_FIRE, yaw: Math.PI, pitch: Math.atan2(.8 - EYE, 10)});
    m.step();
    const ev = m.snapshotFor(-1).events.filter(e => e.kind === EV_KILL).pop();
    assert(ev && ev.a === 1 && ev.b === 0, 'B beams A');
  };
  assert(!revenge(), 'no revenge before they beam you');
  for (let i = 1; i <= 3; i++) {
    beamed();
    assert(revenge(), 'revenge number ' + i);
    assert(!revenge(), 'only one revenge per death, round ' + i);
  }
  const off = html.slice(html.indexOf('function kill(v, k, dist, head)'));
  assert(/const wasKiller = k\.killer === v;\s+if \(wasKiller\) k\.killer = null;/.test(off.slice(0, 400)), 'same rule offline');
}

function testDoubleStyleShows() {
  const {m, a} = duel(); a.pw = {style: 9};
  const s = decode(encodeSnapshotShared(m.snapshotFor(-1)));
  assert(s.ents[0].flags & FL_STYLE && !(s.ents[1].flags & FL_STYLE), 'you see that you have Double style');
}

function testFlagAndHill() {
  const m = createMatch({seed: 3, arena: 0, mode: 2}), a = m.addPlayer({id: 0, name: 'A'}), f = m.flags[a.team];
  const ev = () => m.snapshotFor(-1).events.find(e => e.kind === EV_STYLE);
  f.pos = {x: a.x, y: a.y, z: a.z}; f.dropT = 9; m.step();
  let e = ev(); assert(e && e.a === 0 && e.extra.p === 100 && e.extra.st === 100, 'flag brought back');
  const h = createMatch({seed: 3, arena: 0, mode: 4}), b = h.addPlayer({id: 0, name: 'B'}); let got = 0;
  for (let i = 0; i < 60 * 8; i++) {
    const k = h.map.hill; Object.assign(b, {x: k.x, z: k.z, y: k.top, vx: 0, vy: 0, vz: 0}); h.step();
    got += h.snapshotFor(-1).events.filter(q => q.kind === EV_STYLE).length;
  }
  assert(got > 1 && b.style === got * 10 && b.score === got, 'hill gives 10 a second, got ' + b.style);
}

function testAimLag() {
  // B strafes. A sees B 15 ticks late and aims right at the head they see: a headshot, not a miss
  for (const back of [0, 8, 15]) {
    const {m, a, b} = duel(), seen = [];
    let seq = 1, ev = null;
    for (let i = 0; i < 40; i++) {
      Object.assign(a, {x: 0, y: 0, z: 20, vx: 0, vy: 0, vz: 0, charge: 1, lock: 0, prot: 9});
      Object.assign(b, {x: -4 + i * .16, y: 0, z: 10, vx: 0, vy: 0, vz: 0, prot: 0});
      if (i === 35) {
        const s = seen[seen.length - 1 - back], dx = s.x - a.x, dz = s.z - a.z;
        m.queueInput(0, {seq: seq++, fwd: 0, side: 0, buttons: BTN_FIRE, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(HEAD_Y - EYE, Math.hypot(dx, dz)), ping: aimLagMs(m.tick, s.tick, 60)});
      }
      m.step(); seen.push({x: b.x, z: b.z, tick: m.tick});
      ev = m.snapshotFor(-1).events.find(e => e.kind === EV_KILL) || ev;
    }
    assert(ev && ev.extra.t & 1, 'headshot on a moving player seen ' + back + ' ticks late');
  }
}

function testPay() {
  assert(html.includes('addXP(25 + player.score * 10 + Math.floor(player.style / 20) + (won ? 50 : 0) + effDiff() * 10)'), 'offline XP sum did not change');
  assert(mpMatchXp({mode: 0, score: 15, style: 4000, won: true}) === 25 + 150 + 200 + 50 + 10, 'XP');
  const E = (id, score, deaths, team = 0) => ({id, score, deaths, team}), time = {a: 255, extra: {}};
  assert(mpWon([E(0, 5, 2), E(1, 5, 3)], 0, 0, time) && !mpWon([E(0, 5, 2), E(1, 5, 3)], 1, 0, time), 'same score: fewer deaths wins');
  assert(mpWon([E(0, 1, 0), E(1, 9, 3)], 0, 3, {a: 0}) && mpWon([E(0, 1, 1), E(1, 9, 2)], 0, 3, time), 'last standing: lives first');
  const t = [E(0, 1, 0, 1), E(1, 9, 0, 2), E(2, 9, 0, 1)];
  assert(mpWon(t, 0, 1, time) && !mpWon(t, 1, 1, time), 'team battle: the team wins, not the best player');
  assert(mpWon(t, 0, 2, {a: 2, extra: {w: 1}}) && mpWon(t, 0, 2, {a: 2}) && !mpWon(t, 0, 2, {a: 255, extra: {w: 0}}), 'flags');
}

for (const t of [testPay, testAimLag, testSameAsOffline, testTricks, testTouchHead, testTotals, testRevengeEveryTime, testDoubleStyleShows, testFlagAndHill]) { t(); console.log('ok', t.name); }
