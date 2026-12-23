// Rail jumps from the ground: jump and shot close together always go equally high, whichever comes first (vault: Rail jump plan).
import {readFileSync} from 'node:fs';
import {createMatch, TICK_DT, BTN_JUMP, BTN_FIRE} from '../sim.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }

const FLOOR = {min: [-50, -1, -50], max: [50, 0, 50]};
// jump = tick of the jump key (null = no jump), the shot is at tick 0. Returns the speed right after the shot and the top height
function run({jump = null, pitch = -1.5, boxes = [], ramps = [], hold = 4, yaw = 0} = {}) {
  const m = createMatch({seed: 7, arena: 0, mode: 0});
  m.addPlayer({id: 0, name: 'A', bot: false});
  const e = m.ents[0], map = m.map;
  for (const k of ['boxes', 'ramps', 'pads', 'portals', 'items', 'movers']) map[k].length = 0;
  map.boxes.push(FLOOR, ...boxes); map.ramps.push(...ramps);
  Object.assign(e, {x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, lock: 0, charge: 1, ground: true});
  let peak = 0, shot = null;
  for (let i = -60; i < 90; i++) {
    const buttons = (jump !== null && i >= jump && i < jump + hold ? BTN_JUMP : 0) | (i === 0 ? BTN_FIRE : 0);
    m.applyInput(0, {seq: i + 61, fwd: 0, side: 0, buttons, yaw, pitch, ping: 0});
    m.step();
    if (i === 0) shot = {up: e.vy, flat: Math.hypot(e.vx, e.vz), speed: Math.hypot(e.vx, e.vy, e.vz)};
    if (i >= 0) peak = Math.max(peak, e.y);
  }
  return {...shot, peak};
}
const near = (a, b, part) => Math.abs(a - b) <= b * part;

// 1. one move, in any order, up to 0.18 s apart
for (const pitch of [-1.5, -1.3, -1.1]) {
  const same = run({jump: 0, pitch}).peak;
  for (let j = -11; j <= 11; j++) {
    const r = run({jump: j, pitch});
    assert(near(r.peak, same, .05), `jump ${Math.round(j * TICK_DT * 1000)} ms from the shot, look down ${-pitch}: ${r.peak.toFixed(2)} high, not ${same.toFixed(2)}`);
  }
}
const best = run({jump: 0}).peak;
assert(near(best, 5.7, .05), 'full rail jump is about 5.7 high, got ' + best.toFixed(2));

// 2. from the ground: always the same push, exactly opposite to the aim, down to 45 degrees
const straight = run(), PUSH = 12 * (1 - .9 / 3.5);
for (let deg = 45; deg <= 85; deg += 5) for (const yaw of [0, 1, 2.5, 4]) {
  const p = deg * Math.PI / 180, r = run({pitch: -p, yaw});
  assert(near(r.up, PUSH * Math.sin(p), .01) && near(r.flat, PUSH * Math.cos(p), .03), `look down ${deg}: up ${r.up.toFixed(2)}, sideways ${r.flat.toFixed(2)}`);
}
assert(run({pitch: -.5}).speed < straight.speed * .6, 'a flat shot far away still pushes less');
assert(near(straight.peak, 1.55, .05), 'shot without a jump stays a small hop, got ' + straight.peak.toFixed(2));

// 3. falling does not eat the push (the jump lands after 41 ticks)
const fall = run({jump: -39, hold: 2});
assert(near(fall.up, straight.up, .05), 'shot just before landing pushes as hard, got ' + fall.up.toFixed(1));
// ... and a landing in between ends the first jump: no free full jump
assert(near(run({jump: -45, hold: 2}).peak, straight.peak, .05), 'old jump does not count after landing');

// 4. walls push as before: the closer, the harder
const wall = {min: [-5, 0, -3], max: [5, 6, -2]}; // hit 2 m away, .7 above your middle
const w = run({pitch: 0, boxes: [wall]}), want = 12 * (1 - Math.hypot(2, .7) / 3.5);
assert(w.up <= 0 && near(w.flat, want * 2 / Math.hypot(2, .7), .02), 'wall push unchanged, got ' + w.flat.toFixed(2));

// 5. both games hold the same rule
const part = (src, a, b) => { const i = src.indexOf(a); assert(i > 0, 'found ' + a); return src.slice(i, src.indexOf(b, i)); };
const [page, sim] = ['../index.html', '../sim.js'].map(f => readFileSync(new URL(f, import.meta.url), 'utf8'));
assert(part(page, 'const RAIL_R =', 'function physics(') === part(sim, 'const RAIL_R =', 'export function physics('), 'rail jump rule is the same offline and online');
assert(/railPush\(ax, ay, az, floor, dir\)/.test(page) && /railPush\(ax, ay, az, floor, dir\)/.test(sim), 'both use it');
assert(/p\.map\(v => v \* RAILMUL\)/.test(page), 'the Mega rail jumps mutator still works');

console.log('rail-jump: all tests passed');
