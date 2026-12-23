// Rail jumps from the ground always push equally hard; in the air a shot is only a small recoil (vault: Rail jump plan).
import {readFileSync} from 'node:fs';
import {createMatch, TICK_DT, BTN_JUMP, BTN_FIRE, BTN_DASH} from '../sim.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }

const FLOOR = {min: [-50, -1, -50], max: [50, 0, 50]};
// jump = tick of the jump key (null = no jump), the shot is at tick 0. Returns the speed right after the shot and the top height
function run({jump = null, pitch = -1.5, boxes = [], ramps = [], hold = 4, yaw = 0, fwd = 0, dash = null} = {}) {
  const m = createMatch({seed: 7, arena: 0, mode: 0});
  m.addPlayer({id: 0, name: 'A', bot: false});
  const e = m.ents[0], map = m.map;
  for (const k of ['boxes', 'ramps', 'pads', 'portals', 'items', 'movers']) map[k].length = 0;
  map.boxes.push(FLOOR, ...boxes); map.ramps.push(...ramps);
  Object.assign(e, {x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, lock: 0, charge: 1, ground: true});
  let peak = 0, shot = null;
  for (let i = -60; i < 90; i++) {
    const buttons = (jump !== null && i >= jump && i < jump + hold ? BTN_JUMP : 0) | (i === 0 ? BTN_FIRE : 0) | (i === dash ? BTN_DASH : 0);
    m.applyInput(0, {seq: i + 61, fwd, side: 0, buttons, yaw, pitch, ping: 0});
    const was = {x: e.vx, y: e.vy, z: e.vz};
    m.step();
    if (i === 0) shot = {up: e.vy, flat: Math.hypot(e.vx, e.vz), speed: Math.hypot(e.vx, e.vy, e.vz), ahead: -e.vz, before: -was.z, dy: e.vy - was.y};
    if (i >= 0) peak = Math.max(peak, e.y);
  }
  return {...shot, peak};
}
const near = (a, b, part) => Math.abs(a - b) <= b * part;

// 1. a jump makes it about 1.8 times as high, like in Quake 3, in any order: jump up to 0.18 s after the shot, or just before it (under 0.1 s)
for (const pitch of [-1.5, -1.3, -1.1]) {
  const both = run({pitch, jump: 0}).peak, want = (5 + 15.2 * Math.sin(-pitch)) ** 2 / 48;
  assert(near(both, want, .03), `jump and shot, look down ${-pitch}: ${both.toFixed(2)} high, not ${want.toFixed(2)}`);
  for (let j = -5; j <= 11; j++) {
    const r = run({jump: j, pitch});
    assert(near(r.peak, both, .04), `jump ${Math.round(j * TICK_DT * 1000)} ms from the shot, look down ${-pitch}: ${r.peak.toFixed(2)} high, not ${both.toFixed(2)}`);
  }
}
assert(near(run().peak, 4.7, .03), 'a shot alone is about 4.7 high, got ' + run().peak.toFixed(2));
assert(Math.abs(run({jump: 0}).peak / run().peak - 1.8) < .06, 'with a jump 1.8 times as high as without');
assert(run({jump: -2, pitch: -.55}).peak > 1.3, 'a flat shot does not take your jump away');

// 2. from the ground: always the same push, exactly opposite to the aim, down to 45 degrees
const straight = run(), PUSH = 15.2;
for (let deg = 45; deg <= 85; deg += 5) for (const yaw of [0, 1, 2.5, 4]) {
  const p = deg * Math.PI / 180, r = run({pitch: -p, yaw});
  assert(near(r.up, PUSH * Math.sin(p), .01) && near(r.flat, PUSH * Math.cos(p), .03), `look down ${deg}: up ${r.up.toFixed(2)}, sideways ${r.flat.toFixed(2)}`);
}
assert(run({pitch: -.5}).speed < straight.speed * .6, 'a flat shot far away still pushes less');

// 3. in the air: a small nudge opposite to the aim, however near the floor is
const G = 24 * TICK_DT;
for (const j of [-8, -12, -25, -37]) {
  const r = run({jump: j, hold: 2});
  assert(Math.abs(r.dy + G - 1.5) < .05 && r.flat < .2, `shot ${-j} ticks after the jump is only recoil, got ${(r.dy + G).toFixed(2)}`);
}
assert(near(run({jump: -45, hold: 2}).peak, straight.peak, .05), 'back on the ground: a full push again, no old jump added');
// moving fast: a shot ahead takes a nudge and never stops you
const fast = run({jump: -14, dash: -10, fwd: 1, pitch: -.3}), soon = run({jump: -3, dash: -2, fwd: 1, pitch: -.9}), feet = run({fwd: 1, pitch: -.9});
for (const [name, r] of [['jump and dash', fast], ['jump, dash and shot at once', soon], ['running', feet]]) assert(r.before > 5 && r.ahead > r.before - 1.8, `${name}: ${r.before.toFixed(1)} ahead, ${r.ahead.toFixed(1)} after the shot`);
assert(near(feet.up, PUSH * Math.sin(.9), .01), 'running does not change the push up');

// standing on a ramp, for a short or a long time: the same push
const slope = {axis: 'x', a0: -6, a1: 6, c0: -4, c1: 4, h: 4};
for (const jump of [null, 0, 3]) { const r = run({ramps: [slope], jump}); assert(near(r.up, run({jump}).up, .05), 'same push on a ramp, got ' + r.up.toFixed(1)); }

// 4. walls push as before: the closer, the harder
const wall = {min: [-5, 0, -3], max: [5, 6, -2]}; // hit 2 m away, .7 above your middle
const w = run({pitch: 0, boxes: [wall]}), want = 12 * (1 - Math.hypot(2, .7) / 3.5);
assert(w.up <= 0 && near(w.flat, want * 2 / Math.hypot(2, .7), .02), 'wall push unchanged, got ' + w.flat.toFixed(2));

// 5. both games hold the same rule
const part = (src, a, b) => { const i = src.indexOf(a); assert(i > 0, 'found ' + a); return src.slice(i, src.indexOf(b, i)); };
const [page, sim] = ['../index.html', '../sim.js'].map(f => readFileSync(new URL(f, import.meta.url), 'utf8'));
assert(part(page, 'const RAIL_R =', 'function physics(') === part(sim, 'const RAIL_R =', 'export function physics('), 'rail jump rule is the same offline and online');
assert(/railPush\(ax, ay, az, floor, dir\)/.test(page) && /railPush\(ax, ay, az, floor, dir\)/.test(sim), 'both use it');
assert(/y = p\[1\] \* RAILMUL, .*p\[0\] \* RAILMUL, p\[2\] \* RAILMUL/.test(page), 'the Mega rail jumps mutator still works');

console.log('rail-jump: all tests passed');
