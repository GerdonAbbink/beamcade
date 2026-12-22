// Pinball low-poly models: Rail race course is unchanged, and the moving target bank lies on its hitbox both ways.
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
  return {world, boxes, towers, movers, updMovers, setTime(t) { gt = t; }, build(m) {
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

let failed = 0;
for (const [name, fn] of [['race-course', testRaceCourse], ['target-bank', testBank]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
