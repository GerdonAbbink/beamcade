// Spawn look: glowing outline while the spawn shield is up, hidden behind walls, offline and online. Visual only.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const mp = fs.readFileSync(path.join(root, 'mp-client.js'), 'utf8');
const THREE = createRequire(import.meta.url)('three');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const part = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert(i >= 0 && j > i, 'missing ' + a); return html.slice(i, j); };

const look = part('// ---------- spawn look ----------', '// ---------- movement ----------');
assert(!/depthTest: *false/.test(look), 'outline must stay hidden behind walls');
assert(!/\.(prot|lock|alive|vel) *=[^=]/.test(look), 'spawn look must not change the rules');
assert(/if \(state !== 'photo'\) \{ updSpawnFx\(dt\);/.test(html), 'runs every frame');

const spawnHull = new Function('THREE', 'V', part('function spawnHull(big)', 'const spHulls') + 'return spawnHull;')(THREE, THREE.Vector3);
for (const big of [false, true]) {
  const g = spawnHull(big), P = g.attributes.position, O = g.attributes.aOut, seen = new Map();
  assert(P.count === O.count && g.index.count % 3 === 0, 'hull is complete');
  for (let i = 0; i < P.count; i++) {
    const o = [O.getX(i), O.getY(i), O.getZ(i)];
    assert(Math.abs(Math.hypot(...o) - 1) < 1e-3, 'every corner has a direction');
  }
  // body: corners on the same spot move together, or the outline tears open
  for (let i = 0; i < new THREE.CylinderGeometry(.45, .32, 1, 12).attributes.position.count; i++) {
    const k = [P.getX(i), P.getY(i), P.getZ(i)].map(v => Math.round(v * 1e3) + 0).join(), o = [O.getX(i), O.getY(i), O.getZ(i)];
    if (seen.has(k)) assert(seen.get(k).every((v, n) => Math.abs(v - o[n]) < 1e-3), 'outline has no gaps');
    else seen.set(k, o);
  }
  g.computeBoundingBox();
  assert(big ? g.boundingBox.max.y > 2.2 : g.boundingBox.max.y < 1.9, 'big heads get a big outline');
}

assert(/meshEnt\.prot = se\.flags & FL_PROT/.test(mp) && /meshEnt\.prot = se\.prot/.test(mp), 'guest and host both know who is protected');
assert(/bc\.player\.prot = me\.flags & FL_PROT/.test(mp) && /bc\.player\.prot = me\.prot/.test(mp), 'your own shield shows online');
console.log('ok  spawn-look');
