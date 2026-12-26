// Squared ray gun with soft edges: the shape of every gun but Pixel. Same tip and size as before, faces outward, light enough for phones, and see-through guns show only their outside.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const THREE = createRequire(import.meta.url)('three');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const part = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert(i >= 0 && j > i, 'missing ' + a); return html.slice(i, j); };

const guns = new Function(part('const GUNS = ', 'const CHARMS') + 'return GUNS;')();
const {geos, GUNTONE, gunRows, GUNSHAPE} = new Function('THREE', 'V', part('const GUNBODY', 'const gunSkin') + 'return {geos: gunGeos(), GUNTONE, gunRows, GUNSHAPE};')(THREE, THREE.Vector3);
for (const g of guns) if (g[4] !== 'pixel') assert(GUNTONE[g[0]] && GUNTONE[g[0]].length === 3, g[0] + ' has colors for its dark parts, bright parts and grip');
assert(['trim', 'accent', 'grip', 'shell', 'light'].every(k => geos[k]), 'all parts are there');

const box = new THREE.Box3(); let tris = 0;
for (const k in geos) {
  const g = geos[k], P = g.attributes.position, N = g.attributes.normal, I = g.index.array, v = i => new THREE.Vector3().fromBufferAttribute(P, i), n = i => new THREE.Vector3().fromBufferAttribute(N, i);
  assert([...P.array, ...N.array].every(Number.isFinite), k + ' has no broken corners');
  g.computeBoundingBox(); box.union(g.boundingBox); tris += I.length / 3;
  let bad = 0, vol = 0;
  for (let i = 0; i < I.length; i += 3) {
    const a = v(I[i]), f = v(I[i + 1]).sub(a).cross(v(I[i + 2]).sub(a)); vol += a.dot(v(I[i + 1]).cross(v(I[i + 2])));
    if (f.length() > 1e-9 && f.normalize().dot(n(I[i]).add(n(I[i + 1])).add(n(I[i + 2])).normalize()) < .1) bad++;
  }
  assert(!bad, k + ': ' + bad + ' faces look the wrong way');
  if (k === 'shell' || k === 'grip') assert(vol > 0, k + ' is closed and faces outward');
}
assert(Math.abs(box.min.z + .66) < .002 && box.max.z < .31, 'muzzle ends just behind the tip, where the beam starts');
assert(box.max.x <= .085 && box.min.x >= -.085, 'as slim as the old gun');
assert(tris < 6500, 'light enough for phones: ' + tris);
for (const [, , , st] of GUNSHAPE) for (const r of gunRows(st)) assert(r[1] >= r[2] - 1e-9 && r[3] > 0, 'no piece turns inside out');

// see-through guns, with stand-ins for the real parts
const {mk, run} = new Function(part('function gunClear', 'const PIXS') + `
  const mk = (tr = false) => ({visible: true, renderOrder: 0, isMesh: true, material: {transparent: tr, userData: {}}});
  const gunMat = {transparent: true, userData: {}}, gunSkin = {grip: {transparent: false, userData: {}}}, gunPre = [mk(), mk()], coils = [mk(), mk()], vmCore = mk(), tipGlow = mk(true), glow = mk(true);
  const gunMesh = {trim: mk(), accent: mk(), light: mk(), shell: mk(), grip: mk()}, charmPivot = {traverse: f => f(glow)};
  return {mk, run: on => { gunClear(on); return {gunMat, gunSkin, gunPre, coils, vmCore, tipGlow, glow, gunMesh}; }};`)();
assert(mk, 'stand-ins');
let r = run(true);
const solid = [r.gunMesh.trim, r.gunMesh.accent, r.gunMesh.light, ...r.coils, r.vmCore, r.glow];
assert(r.gunPre.every(m => m.visible) && r.gunMesh.grip.material === r.gunMat, 'the grip is clear too and both write their depth');
assert(solid.every(o => o.material.transparent && o.renderOrder > r.gunPre[0].renderOrder && o.renderOrder < r.gunMesh.shell.renderOrder), 'depth first, then solid parts, then the clear color');
r = run(false);
assert(r.gunPre.every(m => !m.visible) && r.gunMesh.grip.material === r.gunSkin.grip && !r.gunMesh.trim.material.transparent && r.glow.material.transparent, 'other guns go back to normal');
console.log('smooth gun ok');
