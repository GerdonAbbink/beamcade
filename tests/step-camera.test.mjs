// Stairs: the feet go up in one tick, the camera climbs softly, and a shot still hits what the crosshair is on.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMap, physics, dirOf, rayWorld, rayEnt, TICK_DT, EYE, HIT_RAD} from '../sim.js';
import {stepPitch} from '../mp-sync.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const flat = {ramps: [], vents: [], jets: [], pads: [], portals: []};
const body = o => ({x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, ground: true, dashCd: 0, pw: {}, inp: {fwd: 0, side: 0, jump: false, dash: false}, ...o});

function testStepsCounted() {
  // four steps of .5, one metre deep, ahead of you (-z)
  const boxes = [{min: [-20, -1, -20], max: [20, 0, 20]}];
  for (let i = 0; i < 4; i++) boxes.push({min: [-2, 0, -12], max: [2, .5 * (i + 1), -2 - i]});
  const e = body({inp: {fwd: 1, side: 0, jump: false, dash: false}});
  for (let i = 0; i < 45; i++) physics({...flat, boxes}, e, TICK_DT);
  assert(Math.abs(e.y - 2) < .01, 'walked up, y ' + e.y);
  assert(Math.abs(e.stepUp - 2) < .05, 'every step counted, got ' + e.stepUp);
}

function testJumpAndLandingNotCounted() {
  const e = body({inp: {fwd: 1, side: 0, jump: true, dash: false}});
  for (let i = 0; i < 200; i++) physics({...flat, boxes: [{min: [-90, -1, -90], max: [90, 0, 90]}]}, e, TICK_DT);
  assert(!e.stepUp, 'jumps and landings leave the camera alone, got ' + e.stepUp);
}

function testRampsNotCounted() {
  // running, dashing and landing on a slope is smooth by itself
  let n = 0;
  for (let arena = 0; arena < 9; arena++) {
    const map = buildMap({seed: 1, arena, mode: 0});
    for (const r of map.ramps) for (const btn of [null, 'dash', 'jump']) {
      const up = Math.sign(r.a1 - r.a0), a = r.a0 + (r.a1 - r.a0) * .1, c = (r.c0 + r.c1) / 2, onX = r.axis === 'x';
      const yaw = Math.atan2(onX ? -up : 0, onX ? 0 : -up);
      const e = body({x: onX ? a : c, y: r.h * .1, z: onX ? c : a, vx: -Math.sin(yaw) * 9.5, vz: -Math.cos(yaw) * 9.5, yaw});
      e.inp.fwd = 1; if (btn) e.inp[btn] = true;
      physics(map, e, TICK_DT); e.stepUp = 0; e.inp.jump = false; // the start spot can sit a bit inside the slope
      for (let i = 0; i < 60; i++) {
        const t = ((onX ? e.x : e.z) - r.a0) / (r.a1 - r.a0); if (t > .85) break;
        const by = e.stepUp; physics(map, e, TICK_DT);
        if (map.boxes.some(b => e.y === b.max[1])) break; // a box stands on this ramp
        assert(e.stepUp === by, `${btn || 'run'} up a ramp on arena ${arena} counted as a step of ${e.stepUp}`); n++;
      }
    }
  }
  assert(n > 500, 'too few ramp ticks: ' + n);
}

function testAim() {
  // camera is lag below the eyes: the shot must meet the crosshair line at the target
  for (const lag of [.05, .3, .6, .9]) for (const pitch of [-1.4, -.5, 0, .3, 1.2]) for (const far of [2, 10, 60]) {
    const c = dirOf(.7, pitch), s = dirOf(.7, stepPitch(pitch, lag, far));
    const px = c.x * far, py = c.y * far - lag, pz = c.z * far, k = Math.hypot(px, py, pz);
    assert(Math.hypot(s.x * k - px, s.y * k - py, s.z * k - pz) < 1e-6, `misses at lag ${lag} pitch ${pitch} far ${far}`);
  }
  assert(stepPitch(.4, 0, 10) === .4, 'no step, aim untouched');
  // a crosshair just on a player's feet, camera .5 low: hits with the turned pitch, misses without it
  const foe = {x: 0, y: 0, z: -12}, eye = {x: 0, y: EYE, z: 0}, cam = {...eye, y: EYE - .5}, pitch = Math.atan2(-.05 - cam.y, 12) + .005;
  const far = rayEnt(cam, dirOf(0, pitch), foe, 250, HIT_RAD);
  assert(far < 250, 'crosshair is on the player');
  assert(rayEnt(eye, dirOf(0, stepPitch(pitch, .5, far)), foe, 250, HIT_RAD) < 250, 'shot hits the player');
  assert(rayWorld({boxes: [], ramps: []}, eye, dirOf(0, 0), 250) === 250, 'nothing in the way');
}

function testBothUseIt() {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), sim = fs.readFileSync(path.join(root, 'sim.js'), 'utf8'), mp = fs.readFileSync(path.join(root, 'mp-client.js'), 'utf8');
  const line = s => s.match(/const stepped = .*/)[0];
  assert(line(html) === line(sim), 'stepped() must be the same offline and online');
  assert((html.match(/stepped\(e, /g) || []).length === (sim.match(/stepped\(e, /g) || []).length, 'same places in collide()');
  assert(/fire\(player, stepAim\(d\)\)/.test(html), 'offline shots follow the crosshair');
  assert(/bc\.stepCam\(e\)/.test(mp) && /aimShot\(inp\)/.test(mp) && /inp\.pitch = stepPitch\(/.test(mp), 'online uses the soft camera and the turned shot');
}

let failed = 0;
for (const [name, fn] of [['steps-counted', testStepsCounted], ['jump-and-landing', testJumpAndLandingNotCounted], ['ramps', testRampsNotCounted], ['aim', testAim], ['both-use-it', testBothUseIt]]) {
  try { fn(); console.log('ok  ' + name); } catch (e) { failed++; console.error('fail  ' + name + ': ' + e.message); }
}
if (failed) process.exit(1);
