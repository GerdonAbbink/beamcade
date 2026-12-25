// Pixel gun: own cube shape, same tip and length as the normal gun, old gun skins keep their numbers.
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
assert(guns.findIndex(g => g[0] === 'Pixel') === 15 && guns[14][0] === 'Galaxy', 'Pixel is added at the end, owned skins are saved by number');
assert(guns[15][1] > 0 && guns[15][4] === 'pixel', 'sold in the shop');

const {PIXART, PIXWIDE, PIXPAL, PIXCOIL, geo} = new Function('THREE', part('const PIXART', '// swap between') + 'return {PIXART, PIXWIDE, PIXPAL, PIXCOIL, geo: gpxGeo()};')(THREE);
assert(PIXART.length === PIXWIDE.length, 'every row has a width');
PIXART.forEach((r, i) => {
  assert(r.length === 32 && PIXWIDE[i].length === 32, 'row ' + i + ' is 32 long');
  for (const k of r) assert(k === '.' || k in PIXPAL, 'known color ' + k);
});
geo.computeBoundingBox(); const b = geo.boundingBox;
assert(Math.abs(b.min.z + .66) < 1e-6 && b.max.z < .31, 'muzzle ends just behind the tip, where the beam starts');
assert(b.max.x <= .0751 && b.min.x >= -.0751, 'not wider than the normal gun, so the charm still fits');
assert(PIXCOIL.length === 4 && PIXCOIL.every(c => PIXART[4][c] === 'm'), 'charge blocks sit on the barrel');
// every face must look outward, or it is see-through
const P = geo.attributes.position, N = geo.attributes.normal, I = geo.index.array, v = i => new THREE.Vector3().fromBufferAttribute(P, i);
for (let i = 0; i < I.length; i += 3) { const a = v(I[i]); assert(v(I[i + 1]).sub(a).cross(v(I[i + 2]).sub(a)).dot(new THREE.Vector3().fromBufferAttribute(N, I[i])) > 0, 'face ' + i / 3 + ' looks outward'); }
assert(I.length / 3 < 2500, 'light enough for phones');
console.log('pixel gun ok');
