// Pinball low-poly models: Rail race course is unchanged, the moving target bank lies on its hitbox both ways,
// floor arrows stay away from jump pads and models, the map keeps to its triangle and draw call budget, and the scoreboards glow at night only.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.THREE = THREE;
await import('../lowpoly.js');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
function assert(cond, msg) { if (!cond) throw new Error(msg); }

// run the real world section of index.html, with the browser parts stubbed out
const from = html.indexOf('// ---------- world ----------'), to = html.indexOf('// ---------- ray tests ----------');
assert(from >= 0 && to > from, 'index.html world section not found');
const env = {
  THREE, LowPoly: globalThis.LowPoly, window: {LowPoly: globalThis.LowPoly}, V: THREE.Vector3, document: {}, canvasTex: () => new THREE.Texture(), glowTex: new THREE.Texture(), hex: () => '#fff',
  scene: {background: new THREE.Color(), fog: {color: new THREE.Color(), near: 0, far: 0}, add() {}}, ents: [], RAD: .4
};
const game = new Function(...Object.keys(env), `let mode = 0, gt = 0;\n${html.slice(from, to)}
  return {world, boxes, ramps, pads, towers, movers, updMovers, setTime(t) { gt = t; }, setNight(n) { night = n; }, build(m) {
    world.clear(); [towers, boxes, ramps, floaters, spawns, movers, pads, portals].forEach(a => { a.length = 0; });
    mode = m; const real = Math.random; if (m === 5) Math.random = seededRnd(0x9e3779b9 ^ (6 * 7919 + 17));
    try { arenaPin(); } finally { Math.random = real; }
  }};`)(...Object.values(env));

// three.js r128 takes object ids from Math.random. Rail race seeds it, so another count before or in layout() moves the towers and breaks saved ghosts.
function testRaceCourse() {
  game.build(5);
  const got = game.towers.map(t => [t.i, t.x.toFixed(3), t.z.toFixed(3), t.h, t.S].join(' ')).join(' | ');
  const want = '0 34.500 34.500 5 11 | 1 -28.649 -35.000 5 10 | 3 -32.385 31.029 5 8';
  assert(got === want, 'towers moved: ' + got);
}

function testBank() {
  game.build(0);
  const m = game.movers[0], span = new THREE.Box3();
  // sin(.35 t) goes right at t = 1 and left at t = 10
  for (const t of [1, 10]) {
    game.setTime(t); game.updMovers(); game.setTime(t + .02); game.updMovers();
    m.mesh.updateMatrixWorld(true); span.setFromObject(m.mesh);
    for (const [a, i] of [['x', 0], ['z', 2]]) assert(Math.abs(span.min[a] - m.b.min[i]) < .06 && Math.abs(span.max[a] - m.b.max[i]) < .06, `target bank is off its hitbox on ${a} at ${t} s`);
    assert(Math.abs(span.max.y - m.b.max[1]) < .06, 'target bank top is not where players stand');
  }
}

// G wants no arrows at jump pads. Cover moves every round, so look at many rounds. Arrows are the triangles of their frame colour in the floor mesh.
function testArrows() {
  for (let n = 0; n < 40; n++) {
    game.build(0);
    const g = game.world.children.find(o => o.renderOrder === -2).geometry, p = g.attributes.position, c = g.attributes.color, frame = new THREE.Color(0x0c0414);
    let seen = 0;
    for (let i = 0; i < p.count; i += 3) {
      if (Math.abs(c.getX(i) - frame.r) + Math.abs(c.getY(i) - frame.g) + Math.abs(c.getZ(i) - frame.b) > 1e-4) continue;
      const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
      seen++;
      assert(game.pads.every(q => Math.hypot(q.x - x, q.z - z) > 2.9), `arrow at ${x}, ${z} is at a jump pad`);
      assert(!game.boxes.some(b => b.min[1] < 1 && b.max[1] > .1 && x > b.min[0] - .9 && x < b.max[0] + .9 && z > b.min[2] - .9 && z < b.max[2] + .9), `arrow at ${x}, ${z} is under a model`);
    }
    assert(seen > 10, 'only ' + seen + ' floor arrows');
  }
}

// the arena alone, without items, players and effects
function testBudget() {
  for (let n = 0; n < 40; n++) {
    game.build(0);
    let tris = 0, calls = 0;
    game.world.traverse(o => { if (!o.isMesh && !o.isLine && !o.isSprite) return; calls++; if (o.isMesh) tris += (o.geometry.index || o.geometry.attributes.position).count / 3; });
    assert(tris < 20000, 'arena has ' + tris + ' triangles');
    assert(calls < 60, 'arena has ' + calls + ' draw calls');
  }
}

// the scoreboards light up by themselves at night only: no lamp light by day (G)
function testBoards() {
  for (const n of [false, true]) {
    game.setNight(n); game.build(0);
    const mats = game.world.children.filter(o => o.isMesh && o.material.map && o.geometry.parameters && o.geometry.parameters.height === 14).map(o => o.material);
    assert(mats.length === 2, 'expected 2 scoreboards, got ' + mats.length);
    assert(mats.every(m => (m.emissive.getHex() > 0) === n && !!m.emissiveMap === n), 'scoreboards are wrong ' + (n ? 'at night' : 'by day'));
    const lamps = []; game.world.traverse(o => { if (o.isPointLight) lamps.push(o); });
    assert(lamps.length === 5, lamps.length + ' point lights instead of 5');
  }
  game.setNight(false);
}

let failed = 0;
for (const [name, fn] of [['race-course', testRaceCourse], ['target-bank', testBank], ['floor-arrows', testArrows], ['budget', testBudget], ['boards', testBoards]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
