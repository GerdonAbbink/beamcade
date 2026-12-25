// Makes the test lab: a copy of the game with the draft maps from lab-maps.js and its own start page. The real game is not changed.
// node lab/build.mjs [out folder]   (default lab/out, not in git)
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {applyPhoneMenu} from './phone-menu.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..'), out = path.resolve(process.argv[2] || path.join(here, 'out'));
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
// every change must fit exactly once, so a change in the game that breaks the lab stops here and not on the page
function swap(from, to, what) { const n = html.split(from).length - 1; if (n !== 1) throw new Error(`lab: "${what}" found ${n} times in index.html, expected 1`); html = html.replace(from, () => to); }
const before = (mark, add, what) => swap(mark, add + mark, what), after = (mark, add, what) => swap(mark, mark + add, what);

html = html.replace(/<title>[^<]*<\/title>/, '<title>BeamCade test lab</title>').replace(/<link rel="manifest"[^>]*>/, '');
html = html.replace(/<meta name="claude:search" content="[^"]*">/, '<meta name="claude:search" content="Test page of the BeamCade arena shooter with draft maps: a theme park, a haunted house and two pirate ships, plus the newest version of the real maps and the new player body. Pick a map, bots, mode and sky, then play it in first person with touch, or mouse and keyboard. Nothing here is final.">');
after('<script src="lowpoly.js"></script>', '\n<script src="lab-maps.js"></script>', 'lowpoly script');
swap('<script type="module" src="./mp-client.js"></script>', '', 'online script'); // the lab is offline only
before('const ANAMES = MAPS.map(m => m.name);', 'const LAB0 = MAPS.length; MAPS.push(...LabMaps);\nconst labMap = () => LabMaps[arena - LAB0];\n', 'map names');
before('const portalSpots = (arena, race) =>', 'LabMaps.forEach((m, i) => { PORTALS[LAB0 + i] = m.portals || PORTAL_ENDS; });\n', 'portal table');
before('// map = {boxes, ramps, pads, portals, spawns, plan} as layout() left them.', 'LabMaps.forEach((m, i) => { COVER[LAB0 + i] = m.cover || {}; });\n', 'cover table');
before('function buildModels(th) {', `// slippery spots {x, z, r, y} or {ramp}, and turning floors {x, z, r, y, speed in radians per second}
const labIce = [], labGears = [], ICE_FRIC = .07, ICE_GRIP = .16, ICE_PULL = 9;
const labIceAt = e => labIce.find(i => i.ramp ? Math.abs((rampY(i.ramp, e.pos.x, e.pos.z) ?? 99) - e.pos.y) < .3 : Math.abs(e.pos.y - i.y) < .1 && (e.pos.x - i.x) ** 2 + (e.pos.z - i.z) ** 2 < i.r ** 2) || null;
function labGearAt(e) { // same shape as a belt, so physics() can carry you
  const g = labGears.find(g => Math.abs(e.pos.y - g.y) < .1 && (e.pos.x - g.x) ** 2 + (e.pos.z - g.z) ** 2 < g.r ** 2);
  return g ? {dx: (e.pos.z - g.z) * g.speed / BELT_V, dz: -(e.pos.x - g.x) * g.speed / BELT_V} : null;
}
// what a draft map may use
const labKit = () => ({world, scene, solid, layout, shuffled, addMover, wallSign, towers, floaters, spawns, waypoints, portals, ramps, movers, pads, ice: i => labIce.push(i), gear: g => labGears.push(g), floor: floorPlane, clock: pwClock, rnd: () => (layoutRnd || Math.random)(),
  ramp: (...a) => bareRamp(...a), portal: addPortal, rare: (x, z) => { rareXZ = [x, z]; }, hill: h => { hill = h; }, signs: fn => { signFn = fn; },
  pad: (x, z, dx, dz, vy, push, col, y) => { addPad(x, z, dx, dz, vy, push, col); const p = pads[pads.length - 1]; p.y = y; p.cone.parent.position.y = y + .03; }});
`, 'buildModels');
swap('\n  if (arena === 1) arenaPlay();', '\n  if (labMap()) { solidMat = new THREE.MeshLambertMaterial({color: 0xffffff}); labMap().build(labKit()); } else if (arena === 1) arenaPlay();', 'map choice');
after('function buildArena() {\n', '  labIce.length = labGears.length = 0;\n  if (labMap() && labMap().dark) night = true;\n', 'buildArena');
// turning floors and ice
swap('const belt = e.ground && !inp.jump && belts.length ? beltAt(belts, e.pos.x, e.pos.y, e.pos.z) : null;', 'const belt = !e.ground || inp.jump ? null : belts.length ? beltAt(belts, e.pos.x, e.pos.y, e.pos.z) : labGears.length ? labGearAt(e) : null;\n  const ice = e.ground && labIce.length ? labIceAt(e) : null;', 'belt rule');
swap('Math.max(sp, STOP) * FRIC * dt', 'Math.max(sp, STOP) * FRIC * (ice ? ICE_FRIC : 1) * dt', 'friction');
swap('  if (e.ground) accelerate(e, wx, wz, wish, GACC, wish, dt);', `  if (ice && ice.ramp) { const r = ice.ramp; e.vel[r.axis] += Math.sign(r.a0 - r.a1) * ICE_PULL * dt; }
  if (e.ground) accelerate(e, wx, wz, wish, GACC * (ice ? ICE_GRIP : 1), wish, dt);`, 'grip');
// pads can stand on a deck
swap('  if (e.ground && e.pos.y < .1) for (const p of pads) {', '  if (e.ground) for (const p of pads) {\n    if (Math.abs(e.pos.y - (p.y || 0)) > .1) continue;', 'pad rule');
before('<button type="button" class="phonly" data-a="r">Random</button>', '<!--lab-->', 'arena buttons');
const LAB = fs.readFileSync(path.join(here, 'lab-maps.js'), 'utf8'), names = [...LAB.matchAll(/\{name: '([^']+)', indoor/g)].map(m => m[1]), first = (html.match(/const MAPS = \[([\s\S]*?)\];/)[1].match(/name:/g) || []).length;
swap('<!--lab-->', names.map((n, i) => `<button data-a="${first + i}">${n}</button>`).join(''), 'arena buttons 2');
before('window.__bc = {', `window.__lab = {maps: LabMaps, first: LAB0, get state() { return state; }, get arena() { return arena; },
  show(i) { arena = LAB0 + i; rebuild(); },
  go(i, o) { mode = o.mode; arena = LAB0 + i; botCount = o.bots; nightPick = o.sky === 'night' ? 'night' : 'day'; wxPick = o.sky === 'storm' ? 'storm' : 'clear'; wasQuick = false; initAudio(); startMatch(); }};
`, 'lab hook');
before('</body>', fs.readFileSync(path.join(here, 'start.html'), 'utf8'), 'end of body');

fs.rmSync(out, {recursive: true, force: true}); fs.mkdirSync(path.join(out, 'maps'), {recursive: true});
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.writeFileSync(path.join(out, 'phone-menu.html'), applyPhoneMenu(html));
fs.copyFileSync(path.join(root, 'icon-192.png'), path.join(out, 'icon-192.png'));
for (const f of ['lowpoly.js', 'device.js']) fs.copyFileSync(path.join(root, f), path.join(out, f)); fs.copyFileSync(path.join(here, 'lab-maps.js'), path.join(out, 'lab-maps.js')); fs.copyFileSync(path.join(here, 'body.html'), path.join(out, 'body.html'));
for (const dir of [path.join(root, 'maps'), path.join(here, 'maps')]) if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) fs.copyFileSync(path.join(dir, f), path.join(out, 'maps', f));
console.log('test lab made in', out, 'with', names.join(', '));
