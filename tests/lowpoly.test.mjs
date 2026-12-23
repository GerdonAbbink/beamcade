// Low-poly foundation: flat facets, merge, instancing, AABB-safe primitives.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.THREE = THREE;
await import('../lowpoly.js');
const LP = globalThis.LowPoly;

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function bbox(geo) {
  geo.computeBoundingBox();
  return geo.boundingBox;
}

function withinAABB(geo, w, h, d, label) {
  const b = bbox(geo);
  const eps = 1e-5;
  assert(b.min.x >= -w / 2 - eps && b.max.x <= w / 2 + eps, label + ' X exceeds AABB ' + b.min.x + '..' + b.max.x);
  assert(b.min.y >= -h / 2 - eps && b.max.y <= h / 2 + eps, label + ' Y exceeds AABB ' + b.min.y + '..' + b.max.y);
  assert(b.min.z >= -d / 2 - eps && b.max.z <= d / 2 + eps, label + ' Z exceeds AABB ' + b.min.z + '..' + b.max.z);
}

function unitNormals(geo, label) {
  const n = geo.attributes.normal;
  assert(n, label + ' missing normals');
  for (let i = 0; i < n.count; i++) {
    const x = n.getX(i), y = n.getY(i), z = n.getZ(i);
    const len = Math.hypot(x, y, z);
    assert(Math.abs(len - 1) < 1e-4 || len < 1e-6, label + ' normal length ' + len + ' at ' + i);
  }
}

function faceFlat(geo, label) {
  const n = geo.attributes.normal;
  assert(!geo.index, label + ' must be non-indexed');
  assert(n.count === geo.attributes.position.count, label + ' normal count');
  for (let i = 0; i < n.count; i += 3) {
    assert(Math.abs(n.getX(i) - n.getX(i + 1)) < 1e-5 && Math.abs(n.getX(i) - n.getX(i + 2)) < 1e-5, label + ' face nx');
    assert(Math.abs(n.getY(i) - n.getY(i + 1)) < 1e-5 && Math.abs(n.getY(i) - n.getY(i + 2)) < 1e-5, label + ' face ny');
    assert(Math.abs(n.getZ(i) - n.getZ(i + 1)) < 1e-5 && Math.abs(n.getZ(i) - n.getZ(i + 2)) < 1e-5, label + ' face nz');
  }
}

function testWire() {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert(/<script src="lowpoly\.js"><\/script>/.test(html), 'index.html must load lowpoly.js');
  const threeAt = html.indexOf('three.js/r128/three.min.js');
  const lpAt = html.indexOf('src="lowpoly.js"');
  assert(threeAt >= 0 && lpAt > threeAt, 'lowpoly.js must load after three.js r128');
  assert(/\.\/lowpoly\.js/.test(sw), 'sw.js must precache lowpoly.js');
<<<<<<< HEAD
  assert(/beamcade-v71/.test(sw), 'sw.js cache version must bump to v71');
=======
  assert(/beamcade-v71/.test(sw), 'sw.js cache version must bump to v69');
>>>>>>> aad544d5e4e29050d866c7ef0a113d0de183e2c0
  assert(LP && typeof LP.toFlatFaceted === 'function', 'window/global LowPoly API');
}

function testFlatFaceted() {
  const box = new THREE.BoxGeometry(2, 2, 2);
  assert(box.index, 'BoxGeometry starts indexed');
  const flat = LP.toFlatFaceted(box, 0xff0000);
  assert(box.index, 'toFlatFaceted must not mutate source index');
  faceFlat(flat, 'toFlatFaceted');
  unitNormals(flat, 'toFlatFaceted');
  const col = flat.attributes.color;
  assert(col && col.count === flat.attributes.position.count, 'color attribute per vertex');
  assert(Math.abs(col.getX(0) - 1) < 1e-5 && col.getY(0) < 1e-5 && col.getZ(0) < 1e-5, 'constant red vertex color');
  const plain = LP.toFlatFaceted(box);
  assert(!plain.attributes.color, 'color omitted when not requested');
  flat.dispose(); plain.dispose(); box.dispose();
}

function testMerge() {
  const a = new THREE.BoxGeometry(1, 1, 1);
  const b = new THREE.BoxGeometry(1, 1, 1);
  const merged = LP.mergeGeos([
    {geo: a, pos: [-2, 0, 0], color: 0xff0000},
    {geo: b, pos: [2, 0, 0], rot: [0, Math.PI / 2, 0], scale: [1, 2, 1], color: [0, 1, 0]}
  ]);
  assert(!merged.index, 'merged geo is non-indexed');
  assert(merged.attributes.position && merged.attributes.normal && merged.attributes.color, 'merged buffers');
  const n = merged.attributes.position.count;
  assert(n === merged.attributes.normal.count && n === merged.attributes.color.count, '1-buffer merge counts match');
  assert(n === a.toNonIndexed().attributes.position.count + b.toNonIndexed().attributes.position.count, 'concatenated vertex count');
  unitNormals(merged, 'mergeGeos');
  faceFlat(merged, 'mergeGeos');
  const box = bbox(merged);
  assert(box.min.x < -1.4 && box.max.x > 1.4, 'part transforms applied, got x ' + box.min.x + '..' + box.max.x);
  assert(box.max.y - box.min.y > 1.9, 'scale applied on second part');
  const half = n / 2;
  assert(merged.attributes.color.getX(0) > 0.9 && merged.attributes.color.getY(0) < 0.1, 'first part red');
  assert(merged.attributes.color.getY(half) > 0.9 && merged.attributes.color.getX(half) < 0.1, 'second part green');
  const white = LP.mergeGeos([{geo: a}]);
  assert(white.attributes.color.getX(0) > 0.99 && white.attributes.color.getY(0) > 0.99, 'default color white');
  merged.dispose(); white.dispose(); a.dispose(); b.dispose();
}

function testInstanced() {
  const geo = new THREE.BoxGeometry(0.4, 1.2, 0.4);
  const mat = LP.flatLambert(0x2c1b5e);
  const mesh = LP.makeInstanced(geo, mat, [
    {pos: [0, 0.6, 0], rot: [0, 0, 0], scale: 1, color: 0x22f0ff},
    {pos: [2, 0.6, 1], rot: [0, 0.4, 0], scale: [1, 1.2, 1], color: 0xff2bd6}
  ]);
  assert(mesh.isInstancedMesh, 'InstancedMesh');
  assert(mesh.count === 2, 'instance count');
  assert(mat.vertexColors === false, 'tint must not turn on vertexColors (no color attribute draws black)');
  assert(mesh.frustumCulled === false, 'spread-out instances must not be culled by the base geometry');
  assert(mesh.instanceMatrix.version > 0, 'instanceMatrix.needsUpdate bumped version');
  assert(mesh.instanceColor && mesh.instanceColor.version > 0, 'instanceColor.needsUpdate bumped version');
  const m = new THREE.Matrix4();
  mesh.getMatrixAt(1, m);
  const p = new THREE.Vector3().setFromMatrixPosition(m);
  assert(Math.abs(p.x - 2) < 1e-5 && Math.abs(p.z - 1) < 1e-5, 'instance transform');
  mesh.geometry = null;
  geo.dispose(); mat.dispose();
}

// Signed volume is positive only when a closed shape has its faces pointing out.
function signedVolume(geo) {
  const p = geo.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let v = 0;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    v += a.dot(b.cross(c)) / 6;
  }
  return v;
}

function testWinding() {
  const shapes = {
    chamferBoxGeo: LP.chamferBoxGeo(2, 2, 2),
    bevelPlinthGeo: LP.bevelPlinthGeo(4, 1, 3, 0.2),
    taperedPillarGeo8: LP.taperedPillarGeo(2, 4, 2, 0.7, 8),
    taperedPillarGeo6: LP.taperedPillarGeo(2, 4, 2, 0.7, 6),
    barricadeGeo: LP.barricadeGeo(4, 1, 1),
    groundPlinth: LP.groundPlinth(4, 4).geometry
  };
  for (const [k, g] of Object.entries(shapes)) {
    const b = bbox(g), full = (b.max.x - b.min.x) * (b.max.y - b.min.y) * (b.max.z - b.min.z);
    const v = signedVolume(g);
    assert(v > full * 0.3 && v <= full + 1e-6, k + ' faces must point out, volume ' + v + ' of ' + full);
    g.dispose();
  }
}

function testPrimitives() {
  const sizes = [[2, 1.5, 1], [4, 3, 2.5], [0.8, 0.2, 0.8]];
  for (const [w, h, d] of sizes) {
    const chamfer = LP.chamferBoxGeo(w, h, d);
    const bevel = LP.bevelPlinthGeo(w, h, d, 0.1);
    const pillar = LP.taperedPillarGeo(w, h, d, 0.7, 8);
    const pillar6 = LP.taperedPillarGeo(w, h, d, 0.65, 6);
    const wall = LP.barricadeGeo(w, h, d);
    withinAABB(chamfer, w, h, d, 'chamferBoxGeo');
    withinAABB(bevel, w, h, d, 'bevelPlinthGeo');
    withinAABB(pillar, w, h, d, 'taperedPillarGeo8');
    withinAABB(pillar6, w, h, d, 'taperedPillarGeo6');
    withinAABB(wall, w, h, d, 'barricadeGeo');
    faceFlat(chamfer, 'chamferBoxGeo');
    faceFlat(pillar, 'taperedPillarGeo');
    faceFlat(wall, 'barricadeGeo');
    chamfer.dispose(); bevel.dispose(); pillar.dispose(); pillar6.dispose(); wall.dispose();
  }
  const p1 = LP.groundPlinth(2, 2);
  const p2 = LP.groundPlinth(2, 2);
  assert(p1.geometry !== p2.geometry, 'plinth geos are per-build instances');
  assert(p1.material !== p2.material, 'plinth mats are per-build instances');
  assert(p1.geometry.attributes.position.array !== p2.geometry.attributes.position.array, 'no shared position buffers');
  withinAABB(p1.geometry, 2, 0.08, 2, 'groundPlinth');
  p1.geometry.dispose(); p1.material.dispose();
  p2.geometry.dispose(); p2.material.dispose();
}

function disposeLikeArena(world) {
  world.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.isInstancedMesh && o.dispose) o.dispose();
    if (o.material) for (const m of [].concat(o.material)) { if (m.map) m.map.dispose(); if (m.dispose) m.dispose(); }
  });
}

function testDispose() {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert(/function disposeWorld\(/.test(html), 'index.html must dispose via disposeWorld');
  assert(/o\.isInstancedMesh && o\.dispose/.test(html), 'disposeWorld must call InstancedMesh.dispose for instanceMatrix/instanceColor GPU buffers');
  assert(/if \(o\.geometry\) o\.geometry\.dispose\(\)/.test(html), 'disposeWorld must dispose BufferGeometry');
  assert(/disposeWorld\(\)/.test(html.slice(html.indexOf('function buildArena('), html.indexOf('function buildArenaFromSim('))), 'buildArena must disposeWorld on map switch');
  assert(/disposeWorld\(\)/.test(html.slice(html.indexOf('function buildArenaFromSim('), html.indexOf('function buildArenaFromSim(') + 400)), 'buildArenaFromSim must disposeWorld on map switch');

  const world = new THREE.Group();
  const src = new THREE.BoxGeometry(1, 1, 1);
  const merged = LP.mergeGeos([{geo: src, pos: [0, 0.5, 0], color: 0x22f0ff}]);
  const vmat = LP.flatVertexMat();
  const mergedMesh = new THREE.Mesh(merged, vmat);
  world.add(mergedMesh);

  const igeo = LP.chamferBoxGeo(0.4, 1.2, 0.4);
  const imat = LP.flatLambert(0x2c1b5e);
  const inst = LP.makeInstanced(igeo, imat, [
    {pos: [0, 0.6, 0], color: 0x22f0ff},
    {pos: [2, 0.6, 1], color: 0xff2bd6}
  ]);
  world.add(inst);

  let mergedGone = 0, instGeoGone = 0, vmatGone = 0, imatGone = 0, instMeshGone = 0;
  merged.addEventListener('dispose', () => { mergedGone++; });
  igeo.addEventListener('dispose', () => { instGeoGone++; });
  vmat.addEventListener('dispose', () => { vmatGone++; });
  imat.addEventListener('dispose', () => { imatGone++; });
  inst.addEventListener('dispose', () => { instMeshGone++; });

  const warns = [];
  const ow = console.warn;
  console.warn = (...a) => { warns.push(a.join(' ')); };
  try { disposeLikeArena(world); }
  finally { console.warn = ow; }

  assert(mergedGone === 1, 'mergeGeos BufferGeometry must dispose under world.traverse');
  assert(instGeoGone === 1, 'makeInstanced BufferGeometry must dispose under world.traverse');
  assert(vmatGone === 1 && imatGone === 1, 'LowPoly materials must dispose under world.traverse');
  assert(instMeshGone === 1, 'InstancedMesh.dispose must fire so instanceMatrix/instanceColor release');
  assert(inst.instanceMatrix && inst.instanceColor, 'instance buffers still referenced after dispose event');
  assert(warns.length === 0, 'dispose must emit zero console warnings, got ' + warns.join(' | '));
  src.dispose();
}

function testMaterials() {
  const v = LP.flatVertexMat();
  const l = LP.flatLambert(0x150c2c);
  const m = LP.flatMetal(0x9aa4b2);
  const n = LP.nightTrimMat(0x22f0ff);
  assert(v.isMeshLambertMaterial && v.vertexColors === true, 'flatVertexMat');
  assert(l.isMeshLambertMaterial && l.flatShading === true, 'flatLambert');
  assert(v.flatShading === true, 'flatVertexMat flatShading stamp');
  assert(m.isMeshPhongMaterial && m.flatShading === true && m.shininess === 28, 'flatMetal');
  assert(n.isMeshBasicMaterial, 'nightTrimMat unlit');
  v.dispose(); l.dispose(); m.dispose(); n.dispose();
}

const tests = [
  ['wire', testWire],
  ['toFlatFaceted', testFlatFaceted],
  ['mergeGeos', testMerge],
  ['makeInstanced', testInstanced],
  ['dispose', testDispose],
  ['winding', testWinding],
  ['primitives', testPrimitives],
  ['materials', testMaterials]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
