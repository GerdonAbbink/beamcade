// Angled jump-pad launch dir, halo orientation, chevron yaw, and bob-along-ld.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sim = fs.readFileSync(path.join(root, 'sim.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

function assert(cond, msg) { if (!cond) throw new Error(msg); }
function nearly(a, b, eps = 1e-6) { return Math.abs(a - b) <= eps; }
function vNear(a, b, eps = 1e-6) { return nearly(a.x, b.x, eps) && nearly(a.y, b.y, eps) && nearly(a.z, b.z, eps); }

function sliceFn(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = src.indexOf(endMarker, a + startMarker.length);
  if (a < 0 || b < 0) throw new Error('missing slice: ' + startMarker);
  return src.slice(a, b);
}

// same launch dir as addPad: (dx*push, vy, dz*push), fallback +Y if no horizontal push
function padLaunchDir(dx, dz, vy, push) {
  const hx = dx * push, hz = dz * push;
  const ld = {x: hx, y: vy, z: hz};
  const h = Math.hypot(hx, hz), len = Math.hypot(hx, vy, hz);
  if (!(h > 0) || len < 1e-12) return {x: 0, y: 1, z: 0};
  return {x: hx / len, y: vy / len, z: hz / len};
}

// Three.js Quaternion.setFromUnitVectors (r128): rotate +Z onto ld
function setFromUnitVectors(from, to) {
  let r = from.x * to.x + from.y * to.y + from.z * to.z + 1;
  let q;
  if (r < Number.EPSILON) {
    r = 0;
    if (Math.abs(from.x) > Math.abs(from.z)) q = {x: -from.y, y: from.x, z: 0, w: r};
    else q = {x: 0, y: -from.z, z: from.y, w: r};
  } else {
    q = {
      x: from.y * to.z - from.z * to.y,
      y: from.z * to.x - from.x * to.z,
      z: from.x * to.y - from.y * to.x,
      w: r
    };
  }
  const n = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return {x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n};
}

function applyQuat(q, v) {
  const ix = q.w * v.x + q.y * v.z - q.z * v.y;
  const iy = q.w * v.y + q.z * v.x - q.x * v.z;
  const iz = q.w * v.z + q.x * v.y - q.y * v.x;
  const iw = -q.x * v.x - q.y * v.y - q.z * v.z;
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x
  };
}

function testLaunchDir() {
  const corner = padLaunchDir(.7071, .7071, 18, 9);
  const expect = (() => {
    const x = .7071 * 9, y = 18, z = .7071 * 9, len = Math.hypot(x, y, z);
    return {x: x / len, y: y / len, z: z / len};
  })();
  assert(vNear(corner, expect), 'corner pad ld matches normalized (dx*push, vy, dz*push)');
  assert(corner.x > 0 && corner.z > 0 && corner.y > 0, 'corner pad launches up and toward +X+Z');

  const mid = padLaunchDir(0, -1, 15, 7);
  assert(mid.x === 0 && mid.z < 0 && mid.y > 0, 'mid pad ld points toward -Z');
  assert(nearly(Math.hypot(mid.x, mid.y, mid.z), 1), 'mid pad ld is unit length');

  const up = padLaunchDir(0, 0, 18, 0);
  assert(vNear(up, {x: 0, y: 1, z: 0}), 'zero horizontal push falls back to (0,1,0)');
  const dead = padLaunchDir(1, 0, 0, 0);
  assert(vNear(dead, {x: 0, y: 1, z: 0}), 'zero push and vy falls back to (0,1,0)');
}

function testHaloOrient() {
  const zAxis = {x: 0, y: 0, z: 1};
  for (const [dx, dz, vy, push] of [[.7071, .7071, 18, 9], [0, -1, 15, 7], [-.7071, .7071, 18, 7], [0, 0, 18, 0]]) {
    const ld = padLaunchDir(dx, dz, vy, push);
    const q = setFromUnitVectors(zAxis, ld);
    const n = applyQuat(q, zAxis);
    assert(vNear(n, ld, 1e-5), 'halo +Z aligns with ld for pad ' + [dx, dz, vy, push]);
  }
}

function testChevronYaw() {
  assert(nearly(Math.atan2(0, -1), Math.PI) || nearly(Math.atan2(0, -1), -Math.PI), 'atan2(0,-1) faces -Z');
  const yaw = Math.atan2(.7071, .7071);
  // rotation.y = yaw maps +Z to (sin yaw, 0, cos yaw)
  assert(nearly(Math.sin(yaw), Math.SQRT1_2, 1e-4) && nearly(Math.cos(yaw), Math.SQRT1_2, 1e-4), 'chevron yaw points along (dx, dz)');
  assert(!(Math.hypot(0, 0) > 0.01), 'vertical pad skips chevron');
  assert(Math.hypot(.7071 * 9, .7071 * 9) > 0.01, 'angled pad gets chevron');
}

function testBobAlongLd() {
  const ld = padLaunchDir(.7071, -.7071, 18, 9);
  const offset = .9 + Math.sin(0) * .7;
  const pos = {x: ld.x * offset, y: ld.y * offset, z: ld.z * offset};
  assert(vNear(pos, {x: ld.x * .9, y: ld.y * .9, z: ld.z * .9}), 'bob rest pose sits on ld');
  const hi = .9 + .7, lo = .9 - .7;
  assert(nearly(Math.hypot(ld.x * hi, ld.y * hi, ld.z * hi), hi), 'bob stays on the launch ray');
  assert(lo > 0, 'halo stays above the pad');
  const up = padLaunchDir(0, 0, 12, 0);
  const yOnly = {x: up.x * 1.2, y: up.y * 1.2, z: up.z * 1.2};
  assert(vNear(yOnly, {x: 0, y: 1.2, z: 0}), 'vertical pad still bobs straight up');
}

function testSourceHooks() {
  const add = sliceFn(html, 'function addPad(', 'function floorPlane(');
  assert(/new THREE\.Vector3\(dx \* push, vy, dz \* push\)/.test(add), 'addPad builds ld from dx*push, vy, dz*push');
  assert(/ld\.set\(0, 1, 0\)/.test(add), 'addPad falls back to (0,1,0)');
  assert(/ld\.normalize\(\)/.test(add), 'addPad normalizes ld');
  assert(/cone\.quaternion\.setFromUnitVectors\(new THREE\.Vector3\(0, 0, 1\), ld\)/.test(add), 'halo +Z aligns with ld');
  assert(/Math\.hypot\(dx \* push, dz \* push\) > 0\.01/.test(add), 'chevron only on angled pads');
  assert(/Math\.atan2\(dx, dz\)/.test(add), 'chevron yaw is atan2(dx, dz)');
  assert(/pads\.push\(\{x, z, dx, dz, vy, push, cone, disc: tramp \? \{material: \{\}\} : disc, ld\}\)/.test(add), 'pads.push stores ld');
  assert(!/cone\.rotation\.x = Math\.PI \/ 2/.test(add), 'halo is no longer locked flat');

  assert(/p\.cone\.position\.copy\(p\.ld\)\.multiplyScalar\(/.test(html), 'animation bobs halo along ld');
  assert(!/p\.cone\.position\.y = \.9 \+ Math\.sin/.test(html), 'animation no longer bobs only Y');

  assert(/e\.vy = p\.vy; e\.vx = p\.dx \* p\.push \+ e\.vx \* \.3; e\.vz = p\.dz \* p\.push \+ e\.vz \* \.3/.test(sim), 'sim.js pad launch stays directional');
  assert(/e\.vel\.y = p\.vy \* PADMUL; e\.vel\.x = p\.dx \* p\.push \* PADMUL/.test(html), 'index.html pad launch stays directional');
  const cacheVer = +(sw.match(/beamcade-v(\d+)/) || [])[1];
  assert(cacheVer >= 16, 'sw cache bumped for menu html change');
}

const tests = [
  ['launch-dir', testLaunchDir],
  ['halo-orient', testHaloOrient],
  ['chevron-yaw', testChevronYaw],
  ['bob-along-ld', testBobAlongLd],
  ['source-hooks', testSourceHooks]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
