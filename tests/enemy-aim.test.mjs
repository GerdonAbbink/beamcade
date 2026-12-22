// Enemies show where they aim: visor, gun, flashlight and spawn outline tilt up and down. Looks only.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createMatch, EYE, dirOf} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const THREE = createRequire(import.meta.url)('three');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const part = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert(i >= 0 && j > i, 'missing ' + a); return html.slice(i, j); };

const {botMesh, tiltEnt} = new Function('THREE', 'scene', 'glowTex', 'hex', 'textSprite', part('function botMesh(', 'function ent(name') + 'return {botMesh, tiltEnt};')(
  THREE, new THREE.Scene(), new THREE.Texture(), () => '#fff', () => new THREE.Sprite());
const e = {mesh: botMesh('Hex', 0xff2bd6), cone: new THREE.Object3D(), sp: {tilt: {value: 0}}};
const [, head, visor, gun] = e.mesh.children;

for (const yaw of [0, 1.1, -2.5]) for (const pitch of [0, .7, -.7, 1.5, -1.5]) {
  e.mesh.rotation.y = yaw; tiltEnt(e, pitch); e.mesh.updateMatrixWorld(true);
  const d = dirOf(yaw, pitch), aim = new THREE.Vector3(d.x, d.y, d.z);
  // shotFx() starts the beam here: the tip of the gun must be at the same spot
  const muzzle = new THREE.Vector3(Math.cos(yaw) * .4, EYE - .55, -Math.sin(yaw) * .4).addScaledVector(aim, .7);
  const tip = gun.localToWorld(new THREE.Vector3(0, 0, -.725));
  assert(tip.distanceTo(muzzle) < .05, `beam leaves the gun tip (yaw ${yaw}, pitch ${pitch})`);
  const eyes = visor.localToWorld(new THREE.Vector3(0, 0, -.26)).sub(head.getWorldPosition(new THREE.Vector3())).normalize();
  assert(eyes.dot(aim) > .999, 'visor looks where the enemy aims');
  assert(e.cone.rotation.x === pitch && e.sp.tilt.value === pitch, 'flashlight and spawn outline follow');
}

// the spawn outline moves its gun, and nothing else
const spawnHull = new Function('THREE', 'V', part('function spawnHull(big)', 'const spHulls') + 'return spawnHull;')(THREE, THREE.Vector3);
const h = spawnHull(false), P = h.attributes.position, G = h.attributes.aGun, box = new THREE.BoxGeometry(1, 1, 1).attributes.position.count;
let n = 0;
for (let i = 0; i < P.count; i++) if (G.getX(i)) { n++; assert(P.getX(i) > .3, 'only the gun tilts'); }
assert(n === box, 'the whole gun tilts');

// online bots level their gun when there is nobody to aim at
const m = createMatch({seed: 7, arena: 0, mode: 0});
const b = m.addPlayer({id: 1, name: 'Bot', bot: true});
for (let i = 0; i < 10; i++) m.step();
b.pitch = -.9;
for (let i = 0; i < 60; i++) m.step();
assert(Math.abs(b.pitch) < 1e-6, 'gun is level again, got ' + b.pitch);
console.log('ok  enemy-aim');
