// Footsteps and landings: heard from where players are, offline and online, and never from standing on a platform.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {createMatch, physics, TICK_DT} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const client = fs.readFileSync(path.join(root, 'mp-client.js'), 'utf8');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const src = html.match(/const STRIDE = [\s\S]*?\n}\n/)[0];
const {stepTick} = vm.runInNewContext(src + '({stepTick})');

const floor = {ramps: [], vents: [], jets: [], pads: [], portals: [], boxes: [{min: [-500, -1, -500], max: [500, 0, 500]}]};
const body = o => ({x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, ground: true, dashCd: 0, pw: {}, inp: {fwd: 0, side: 0, jump: false, dash: false}, ...o});

// run the real movement for some seconds; every = the listener only gets a new position each so many ticks (online = 2)
function listen(e, sec, map = floor, each = () => {}, every = 1, dt = TICK_DT) {
  const s = {on: false}, out = {steps: 0, lands: 0, fell: 0};
  let seen = {...e};
  for (let i = 0; i < sec / dt; i++) {
    each(i, e); physics(map, e, dt);
    if (i % every === 0) seen = {x: e.x, y: e.y, z: e.z, ground: e.ground};
    const r = stepTick(s, seen.x, seen.y, seen.z, seen.ground, () => seen.y < .6, 0, 0, dt);
    if (r === 1) out.steps++; else if (r > 1) { out.lands++; out.fell = Math.max(out.fell, r - 1); }
  }
  return out;
}

function testRun() {
  for (const every of [1, 2, 3]) {
    const r = listen(body({inp: {fwd: 1, side: 0, jump: false, dash: false}}), 4, floor, () => {}, every);
    assert(r.steps >= 13 && r.steps <= 16 && r.lands === 0, `4 s of running = about 15 steps, got ${JSON.stringify(r)} at ${every}`);
  }
}
function testStandStill() {
  const r = listen(body({}), 3);
  assert(!r.steps && !r.lands, 'standing is silent');
}
function testBunnyHop() {
  const want = listen(body({inp: {fwd: 1, side: 0, jump: true, dash: false}}), 6).lands;
  assert(want >= 8 && want <= 9, 'a landing per hop, got ' + want);
  for (const every of [2, 3]) {
    const r = listen(body({inp: {fwd: 1, side: 0, jump: true, dash: false}}), 6, floor, () => {}, every);
    assert(Math.abs(r.lands - want) <= 1 && r.steps <= 1, `online hops are all heard, got ${JSON.stringify(r)} of ${want} at ${every}`);
  }
}
function testStairs() {
  const boxes = [...floor.boxes];
  for (let i = 0; i < 4; i++) boxes.push({min: [-2, 0, -30], max: [2, .5 * (i + 1), -4 - i]});
  const up = listen(body({inp: {fwd: 1, side: 0, jump: false, dash: false}}), 2, {...floor, boxes});
  assert(up.lands === 0 && up.steps >= 5, 'stairs up are steps, got ' + JSON.stringify(up));
}
function testFall() {
  const low = listen(body({y: 1.5, ground: false}), 2), high = listen(body({y: 7, ground: false}), 2);
  assert(low.lands === 1 && high.lands === 1 && high.fell > low.fell + 4, 'higher fall = harder landing');
}
function testPlatformAndPortal() {
  const s = {on: false}; let n = 0;
  for (let i = 0; i < 600; i++) { const x = Math.sin(i / 60 * .25) * 28, p = Math.sin((i - 1) / 60 * .25) * 28; n += stepTick(s, x, 6, 0, true, () => true, x - p, 0, 1 / 60); }
  assert(n === 0, 'riding a platform is silent, got ' + n);
  assert(stepTick(s, -40, 0, 10, true, () => true, 0, 0, 1 / 60) === 0, 'a portal is no step');
}
function testWired() {
  assert(/updSteps\(FIXED_DT, state !== 'play'\)/.test(html) && /if \(r && !quiet\) stepSound/.test(html), 'runs in every match, offline and online, and silent behind the menu');
  assert((client.match(/meshEnt\.ground = /g) || []).length === 2, 'host and guest both know who is on the floor');
  const m = createMatch({seed: 1, arena: 0, mode: 0}); m.addPlayer({id: 0, name: 'A'}); m.step();
  assert('ground' in m.ents[0], 'sim tells who is on the floor');
}

testRun(); testStandStill(); testBunnyHop(); testStairs(); testFall(); testPlatformAndPortal(); testWired();
console.log('footsteps ok');
