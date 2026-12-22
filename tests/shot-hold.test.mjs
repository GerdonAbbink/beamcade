// Early shots are kept, a press that does nothing tells you so, and phone aim help online.
import {createMatch, dirOf, rayEnt, FIRE_HOLD, HIT_RAD, SPAWNLOCK, RECHARGE, TICK_DT, BTN_FIRE} from '../sim.js';
import {holdShot, aimHelp} from '../mp-sync.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const IDLE = {fwd: 0, side: 0, yaw: 0, pitch: 1.2};

// ticks on which the server shoots when you press on the given ticks
function serverShots(presses, n, bot) {
  const m = createMatch({seed: 5, arena: 0, mode: 0}), p = m.addPlayer({id: 0, name: 'A'}), out = [];
  if (bot) p.human = false;
  for (let i = 1; i <= n; i++) {
    if (bot) p.inp.fire = presses.includes(i);
    else m.queueInput(0, {...IDLE, seq: i, buttons: presses.includes(i) ? BTN_FIRE : 0});
    m.step();
    if (m.snapshotFor(-1).events.some(e => e.kind === 1 && e.a === 0)) out.push(i);
  }
  return out;
}

function testServer() {
  const lock = Math.ceil(SPAWNLOCK / TICK_DT), re = Math.ceil(RECHARGE / TICK_DT);
  let s = serverShots([lock - 6], 90);
  assert(s.length === 1 && s[0] >= lock - 1 && s[0] <= lock + 1, 'press 0.1 s before the spawn wait ends still shoots: ' + s);
  assert(serverShots([lock - 20], 90).length === 0, 'press far too early is lost');
  s = serverShots([60, 60 + re - 6], 200);
  assert(s.length === 2 && Math.abs(s[1] - 60 - re) <= 1, 'press 0.1 s before the gun is ready still shoots: ' + s);
  assert(serverShots([60, 60 + re - 20], 200).length === 1, 'press far before ready is lost');
  assert(serverShots([60, 61, 62], 200).length === 1, 'fast clicks give one shot');
  assert(serverShots([60, 60 + re - 6], 200, true).length === 1, 'bots get no extra help');
}

function testHold() {
  const h = {t: 0}, dt = TICK_DT;
  assert(holdShot(h, true, true, 1, 0, dt) === 'fire', 'ready gun shoots at once');
  assert(holdShot(h, false, true, 1, 0, dt) === '', 'one press is one shot');
  assert(holdShot(h, true, true, 1, .5, dt) === 'locked', 'just spawned: tells you');
  assert(holdShot(h, true, true, .4, 0, dt) === 'empty', 'charging: tells you');
  let lock = .1, n = 0, r = holdShot(h, true, true, 1, lock, dt);
  assert(r === '', 'almost ready: no sound, the shot is coming');
  while (r !== 'fire' && n++ < 30) r = holdShot(h, false, true, 1, lock -= dt, dt);
  assert(r === 'fire' && n <= 7, 'then it shoots, after ' + n);
  holdShot(h, true, true, .9, 0, dt); n = 0;
  while (h.t > 0) { n++; assert(holdShot(h, false, true, .9, 0, dt) !== 'fire', 'not ready'); }
  assert(n <= Math.ceil(FIRE_HOLD / dt), 'kept only a moment');
  holdShot(h, true, true, .9, 0, dt); holdShot(h, false, false, 1, 0, dt);
  assert(holdShot(h, false, true, 1, 0, dt) === '', 'dying drops the kept shot');
}

function testAim() {
  const open = {boxes: [], ramps: []}, o = {x: 0, y: 1.6, z: 0}, foe = {x: 0, y: 0, z: -20};
  const hits = (a, f) => rayEnt(o, dirOf(a.yaw, a.pitch), f, 250, HIT_RAD) < 250;
  const miss = {yaw: .04, pitch: -.02};
  assert(!hits(miss, foe), 'would miss');
  const a = aimHelp(open, o, miss.yaw, miss.pitch, [foe]);
  assert(a && hits(a, foe), 'near miss is turned to the body');
  assert(!aimHelp(open, o, .2, 0, [foe]), 'far miss gets no help');
  assert(!aimHelp(open, o, 0, -.004, [foe]), 'a shot on the head stays there');
  assert(!aimHelp(open, o, .04, -.02, []), 'nobody there');
  const wall = {boxes: [{min: [-5, 0, -11], max: [5, 5, -10]}], ramps: []};
  assert(!aimHelp(wall, o, miss.yaw, miss.pitch, [foe]), 'no help through walls');
  for (let i = 0; i < 40; i++) {
    const yaw = i * .157 - 3.1, d = dirOf(yaw, -.05), f = {x: d.x * 15, y: .2, z: d.z * 15};
    const r = aimHelp(open, o, yaw + .042, -.05, [f]);
    assert(!r || hits(r, f), 'right in every direction, yaw ' + yaw);
  }
}

testServer(); testHold(); testAim();
console.log('shot-hold ok');
