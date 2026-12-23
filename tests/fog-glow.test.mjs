// Fog hides glows: an additive glow must fade to nothing in fog, not to the fog color (that shines through the fog).
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const THREE = createRequire(import.meta.url)('three');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const i = html.indexOf('THREE.Material.prototype.onBeforeCompile'), j = html.indexOf("const canvas = $('c')", i);
assert(i >= 0 && j > i, 'glow fog rule is set before anything is drawn');
new Function('THREE', html.slice(i, j))(THREE);

const compiled = (mat, lib) => { const s = {fragmentShader: THREE.ShaderLib[lib].fragmentShader}; mat.onBeforeCompile(s); return s.fragmentShader; };
const add = {blending: THREE.AdditiveBlending, transparent: true};
for (const [M, lib] of [[THREE.SpriteMaterial, 'sprite'], [THREE.MeshBasicMaterial, 'basic'], [THREE.PointsMaterial, 'points']]) {
  const glow = compiled(new M(add), lib), plain = compiled(new M({transparent: true}), lib);
  assert(/mix\( gl_FragColor\.rgb, vec3\(0\.\), fogFactor \)/.test(glow), lib + ' glow fades to nothing');
  assert(plain === THREE.ShaderLib[lib].fragmentShader, lib + ' without glow keeps normal fog');
  // same key = same compiled program, so the two kinds may never share one
  assert(new M(add).customProgramCacheKey() !== new M().customProgramCacheKey(), lib + ' glow has its own program');
}
console.log('ok  fog-glow');
