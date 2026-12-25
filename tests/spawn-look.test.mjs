// Spawn look: glowing outline while the spawn shield is up, hidden behind walls, offline and online. Visual only.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createMatch, TICK_DT, SPAWNLOCK, SPAWNPROT} from '../sim.js';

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

const spawnHull = new Function('THREE', 'V', part('const HIPY', 'const newPose') + part('function spawnHull(big)', 'const spHulls') + 'return spawnHull;')(THREE, THREE.Vector3);
for (const big of [false, true]) {
  const g = spawnHull(big), P = g.attributes.position, O = g.attributes.aOut, seen = new Map();
  assert(P.count === O.count && g.index.count % 3 === 0, 'hull is complete');
  for (let i = 0; i < P.count; i++) {
    const o = [O.getX(i), O.getY(i), O.getZ(i)];
    assert(Math.abs(Math.hypot(...o) - 1) < 1e-3, 'every corner has a direction');
  }
  // corners on the same spot of the same body part move together, or the outline tears open
  const R = g.attributes.aRig;
  for (let i = 0; i < P.count; i++) {
    const k = [P.getX(i), P.getY(i), P.getZ(i)].map(v => Math.round(v * 1e3) + 0).join() + [R.getX(i), R.getY(i)], o = [O.getX(i), O.getY(i), O.getZ(i)];
    if (seen.has(k)) assert(seen.get(k).every((v, n) => Math.abs(v - o[n]) < 1e-3), 'outline has no gaps');
    else seen.set(k, o);
  }
  g.computeBoundingBox();
  assert(big ? g.boundingBox.max.y > 2.2 : g.boundingBox.max.y < 1.9, 'big heads get a big outline');
}

// the body stretches while it builds and always ends at its normal size
const spawnCode = part('const SPFILL', 'spClock').replace(/,\s*$/, ';') + 'const selfBody = {mesh: own};' + part('const bodyScale', 'function spawnFx(e)') + 'return spawnShape;';
const mesh = o => ({scale: {set: (x, y, z) => Object.assign(o, {x, y, z})}});
const shape = t => { const o = {}; new Function('own', 'lefty', spawnCode)(null, true)(mesh(o), t); return o; };
{ // left hand: only your own body is mirrored
  const o = {}, own = mesh(o);
  new Function('own', 'lefty', spawnCode)(own, true)(own, 9); assert(o.x === -1 && o.y === 1 && o.z === 1, 'left hand: own body mirrored');
  new Function('own', 'lefty', spawnCode)(own, false)(own, 9); assert(o.x === 1, 'right hand: own body normal');
}
assert(shape(0).y > 1.1 && shape(0).x < .9 && shape(.66).y < .95, 'tall first, then a short squash');
assert(shape(1).x === 1 && shape(1).y === 1 && shape(1).z === 1, 'normal size after the spawn');
// the crosshair closes while you can not shoot yet
const aim = new Function('player', 'sfx', part('const XHCLOSE', '// ---------- movement ----------') + 'return aimClose;');
const me = {alive: true, lock: .8}; let ticks = 0, sc = 1;
const close = aim(me, {armed: () => ticks++}), el = {style: {setProperty: (k, v) => { sc = +v; }}};
close(el, .016); const wide = sc; me.lock = .15; close(el, .016); const mid = sc; me.lock = 0; close(el, .016);
assert(wide > 1.7 && mid < wide && mid > 1 && ticks === 1, 'crosshair closes, one tick sound when you can shoot');
for (let i = 0; i < 30; i++) close(el, .016);
assert(sc === 1 && ticks === 1, 'crosshair back to its normal size');

assert(!/reduced-motion/.test(look), 'the outside camera also shows when Windows has animation effects off');
// out of body camera: back in your head before you can shoot, never inside a wall
const num = k => +html.match(new RegExp('\\b' + k + ' = (\\.\\d+)'))[1];
assert(num('SPBACK') < num('SPAWNLOCK') && num('SPHOLD') < num('SPIN') && num('SPIN') < num('SPBACK'), 'camera is back before you can shoot');
const camSrc = part('const SPHOLD', 'function bodyFx(e, dt)'), pl = {yaw: 0, pitch: 0, sp: {t: 0, side: null}};
const mkCam = wall => { const camera = new THREE.PerspectiveCamera(), body = {mesh: new THREE.Group()}; camera.rotation.order = 'YXZ';
  const f = new Function('THREE', 'V', 'player', 'camera', 'selfBody', 'rayWorld', 'tiltEnt', 'EYE', camSrc + 'return spawnCam;')(THREE, THREE.Vector3, pl, camera, body, wall, () => {}, 1.6);
  return t => { pl.sp.t = t; camera.position.set(1, 1.6, 2); camera.rotation.set(0, pl.yaw, 0); f(pl); return {d: camera.position.distanceTo(new THREE.Vector3(1, 1.1, 2)), eye: camera.position.distanceTo(new THREE.Vector3(1, 1.6, 2)), p: camera.position.clone(), body: body.mesh.visible}; }; };
const open = mkCam((o, d, m) => m);
assert(open(0).d > 3.5 && open(0).body && open(0).p.z > 2, 'you see yourself from behind');
assert(open(.77).eye < .1 && !open(.77).body && open(.9).eye === 0, 'the camera ends in your head and the body is gone');
pl.sp.side = null;
const tight = mkCam((o, d, m) => Math.min(m, d.z > 0 ? 1 / d.z : m)); // wall 1 m behind you
const w = tight(0); assert(w.p.z < 3 && w.d > 2, 'a wall behind you: the camera takes another side');

assert(/meshEnt\.prot = se\.flags & FL_PROT/.test(mp) && /meshEnt\.prot = se\.prot/.test(mp), 'guest and host both know who is protected');
assert(/if \(e\.rfx\) respawnFx\(e\)/.test(html) && /e\.rfx : e\.rfx/.test(html) === false, 'remote spawn uses that player look');
assert(/const mine = e === player, k = \(mine \? lk\.rfx : e\.rfx\)/.test(html), 'respawnFx reads own or remote look');
assert(/if \(mine\) \{ tone/.test(html), 'shop spawn tones stay local');
assert(/e\.pw && e\.pw\.ghost/.test(html.slice(html.indexOf('function respawnFx'), html.indexOf('function respawnFx') + 400)), 'ghost skips spawn look');
assert(/meshEnt\.rfx = se\.rfx/.test(mp), 'guest and host copy remote rfx');
assert(/rfx: playerRfx\(\)/.test(mp), 'join sends equipped respawn look');
assert(/LOOK_MARK/.test(fs.readFileSync(path.join(root, 'protocol.js'), 'utf8')), 'snapshots carry looks');
assert(/bc\.player\.prot = me\.flags & FL_PROT/.test(mp) && /bc\.player\.prot = me\.prot/.test(mp), 'your own shield shows online');
// the shield: 3 s, counted from the end of the spawn animation, offline and online the same
assert(/SPAWNLOCK = \.8, SPAWNSHIELD = 3, SPAWNPROT = SPAWNLOCK \+ SPAWNSHIELD/.test(html), 'offline: 3 s after the animation');
assert(/e\.prot = SPAWNSHIELD; e\.lock = SPAWNLOCK; e\.still = 0;/.test(html), 'match start: 3 s from GO');
const m = createMatch({seed: 3}), me2 = m.addPlayer({id: 0, name: 'A', bot: false}); let locked = 0, open3 = 0;
for (let i = 0; i < 6 / TICK_DT && me2.prot > 0; i++) { if (me2.lock > 0) locked++; else open3++; m.step(); }
assert(Math.abs(locked * TICK_DT - .8) < .05 && Math.abs(open3 * TICK_DT - 3) < .05, `online: 3 s after the animation, was ${open3 * TICK_DT}`);
assert(Math.abs(SPAWNPROT - SPAWNLOCK - 3) < 1e-9, 'online constant');
// the bubble opens when the animation is over and is gone when the shield is
const bub = new Function('SPAWNLOCK', 'const SPBUB = .25;' + part('function bubbleFx(', '// the Shield power-up') + 'return bubbleFx;')(.8);
const bubble = (t, pop) => { const o = {visible: null, scale: {set() {}}, material: {uniforms: {a: {value: 0}}}}; bub(o, t, pop, 1, 1); return o; };
assert(!bubble(.7, 0).visible && bubble(1.1, 0).material.uniforms.a.value === 1 && bubble(3.7, 0).visible && !bubble(3.9, 1).visible, 'bubble shows only after the animation, until the shield ends');
// the Shield power-up has the same bubble: waits for the spawn shield, stays until it breaks
const item = new Function('SPAWNLOCK', 'state', 'SOLO', 'const SPBUB = .25, SPPOP = .22;' + part('function bubbleFx(', '// your own body, only shown') + 'return itemBubble;')(.8, 'play', () => false);
const gold = {visible: null, scale: {set() {}}, material: {uniforms: {a: {value: 0}}}}, who = {alive: true, prot: 1, pw: {shield: true}, sp: {}};
const wait = s => { for (let i = 0; i < s * 50; i++) item(gold, who, .02, 1, 1, 1); return gold.visible; };
assert(!wait(1), 'not while the spawn shield is up'); who.prot = 0;
assert(wait(30) && gold.material.uniforms.a.value === 1, 'then until it breaks'); who.pw.shield = false;
assert(wait(.1) && !wait(.3), 'pops when it breaks'); who.pw.shield = true;
assert(wait(1), 'a new one shows again'); who.alive = false; assert(!wait(.02), 'gone when you die');
{
  const m = createMatch({seed: 4});
  const a = m.addPlayer({id: 0, name: 'A', rfx: 2});
  assert(a.rfx === 2, 'join stores shop respawn look');
  const snap = m.snapshotFor(-1);
  assert(snap.ents[0].rfx === 2, 'snapshot lists shop respawn look');
  const join = snap.events.find(e => e.kind === 6);
  assert(join && join.extra.rfx === 2, 'join event carries shop respawn look');
  a.alive = false; a.respT = 0; m.step();
  const spawn = m.snapshotFor(-1).events.find(e => e.kind === 3);
  assert(spawn && spawn.extra.rfx === 2, 'respawn event carries shop respawn look');
}
// Pixel build: real cubes in the shape of the body, all set before the real body shows, done before you can move
{
  const {geo, big, T} = new Function('THREE', 'V', part('const HIPY', 'const newPose') + part('const PXS', 'const pxGeos') + 'return {geo: pixelGeo(false), big: pixelGeo(true), T: {PXFLY, PXBUILD, PXMELT, PXEND}};')(THREE, THREE.Vector3);
  for (const [g, top] of [[geo, 1.85], [big, 2.33]]) {
    const P = g.attributes.aPos, S = g.attributes.aSeed; let n = 0, hi = 0, wide = 0;
    for (let i = 0; i < P.count; i++) { assert([P.getX(i), P.getY(i), P.getZ(i), S.getX(i)].every(isFinite), 'cube has a place'); if (S.getX(i) < 0) continue; n++; hi = Math.max(hi, P.getY(i)); wide = Math.max(wide, Math.abs(P.getX(i))); assert(S.getX(i) <= 1, 'lands in time'); }
    assert(g.instanceCount === P.count && n > 200 && n < 1200, 'enough cubes to read as a body, not too many for a phone: ' + n);
    assert(Math.abs(hi - top) < .12 && wide > .4 && wide < .8, 'cubes have the shape of the body');
  }
  assert(T.PXFLY < T.PXBUILD && T.PXBUILD < T.PXMELT && T.PXEND + .1 < SPAWNLOCK, 'built, then melts, gone before you can move');
}
// Every respawn effect moves the body its own way, and all end on the same spot, straight up and at normal size
{
  const f = new Function('THREE', 'own', 'lefty', part('const SPFILL', 'spClock').replace(/,\s*$/, ';') + part('const SPDROP', 'const propMat') + part('// lift and turn', '// the spawn shield: a honeycomb') + 'const selfBody = {mesh: own};' + part('const bodyScale', 'function spawnFx(e)') + 'return {liftable, bodyMove, spawnShape, SPDROP, SPRISEN};')(THREE, null, false);
  const at = (kind, t) => { const m = new THREE.Object3D(); m.position.set(3, 2, 4); f.liftable(m); f.bodyMove(m, kind, t); f.spawnShape(m, t, kind); m.updateMatrix(); assert(m.position.y === 2, 'the real position never moves'); return m; };
  const y = (k, t) => at(k, t).matrix.elements[13] - 2;
  assert(y(0, .1) === 0 && y(3, .1) === 0 && y(1, .05) > 2 && y(1, .3) < 1 && y(1, .3) > 0 && y(2, .05) < -2, 'Beam-in comes from above, Portal from below');
  for (const k of [0, 1, 2]) { const e = at(k, .8).matrix.elements; assert([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 2, 4, 1].every((v, i) => Math.abs(v - e[i]) < 1e-9), 'normal body before you can move, effect ' + k); }
  assert(f.SPDROP < num('SPHOLD') && f.SPRISEN <= num('SPHOLD'), 'landed before the camera flies in');
}
// Shop and Profile: the respawn preview is the real body with the real effect
const stage = part('// Respawn previews:', '// keep the previews moving');
assert(/botMesh\(/.test(stage) && /spawnFx\(e\)/.test(stage) && /bodyFx\(e, dt\)/.test(stage), 'preview uses the game body and effect');
assert(/drawRfxStages\(rdt\);\s*renderer\.render\(scene, camera\);/.test(html), 'drawn before the normal picture, which goes over it');
console.log('ok  spawn-look');
