// The low-poly body: legs run, jump and lean with how someone really moves. Looks only: head and gun never leave their spot.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const THREE = createRequire(import.meta.url)('three');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const part = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert(i >= 0 && j > i, 'missing ' + a); return html.slice(i, j); };

const {bodyShape, headShape, newPose, poseTick} = new Function('THREE', 'V', 'STRIDE', part('const HIPY', 'function botMesh(') + 'return {bodyShape, headShape, newPose, poseTick};')(THREE, THREE.Vector3, 2.5);
const R = bodyShape.attributes.aRig, P = bodyShape.attributes.position, HR = headShape.attributes.aRig;
assert((P.count + headShape.attributes.position.count) / 3 < 700, 'light enough for 8 players on a phone');
for (let i = 0; i < HR.count; i++) assert(!HR.getX(i) && !HR.getY(i) && !HR.getZ(i) && !HR.getW(i), 'the head never moves, headshots land there');
for (let i = 0; i < P.count; i++) if (P.getY(i) > 1.2) assert(R.getX(i) === 0 && R.getW(i) === 0, 'chest stays upright, only what is below it trails');

const go = (p, s, yaw, ground, t = 1, each = () => {}) => { for (let i = 0; i < t * 60; i++) { poseTick(p, {vx: 0, vz: 0, vy: 0, air: ground ? 0 : 1, ...s}, yaw, ground, 1 / 60); each(p); } return p; };
const still = go(newPose(), {}, 0, true); let min = 9, max = -9;
assert(Math.abs(still.hip.value.x) < .01 && Math.hypot(still.hip.value.z, still.hip.value.w) < .01, 'standing: straight');
go(newPose(), {vz: -9.5}, 0, true, 2, p => { min = Math.min(min, p.leg.value.x); max = Math.max(max, p.leg.value.x); });
assert(max > .3 && min < -.3, 'running: legs swing both ways');
for (const yaw of [0, 1.3, -2.8]) {
  const dir = (f, r, sp) => ({vx: (-Math.sin(yaw) * f + Math.cos(yaw) * r) * sp, vz: (-Math.cos(yaw) * f - Math.sin(yaw) * r) * sp});
  const fwd = go(newPose(), dir(1, 0, 20), yaw, true).hip.value, right = go(newPose(), dir(0, 1, 20), yaw, true).hip.value, back = go(newPose(), dir(-1, 0, 9), yaw, true);
  assert(fwd.w > .15 && Math.abs(fwd.z) < .01, 'dash forward: feet trail behind');
  assert(right.z < -.15 && right.x > .5, 'dash right: feet trail left, hips turn right');
  assert(back.back && Math.abs(back.turn) < .05, 'backwards: same way round, steps reversed');
}
const up = go(newPose(), {vy: 6}, 0, false).leg.value, down = go(newPose(), {vy: -8}, 0, false).leg.value;
assert(up.y > .6 && up.w > 1 && down.y < up.y && down.w < up.w, 'knee up in a jump, legs down again before landing');
console.log('ok  body-pose');
