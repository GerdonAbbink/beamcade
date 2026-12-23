// Day matches show no flashlights and no lamp light, offline and online. Lamps and cones are for night only.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert(i >= 0 && j > i, 'missing ' + a); return html.slice(i, j); };

// sim() returns early online, so flashlight cones must be switched in frame(), or cones of an earlier night match stay on
const sim = cut('function sim(dt) {', 'function frame(now) {'), frame = cut('function frame(now) {', 'torch.intensity = ');
assert(/__mpSim\(dt\); return;/.test(sim), 'online still leaves sim() early');
assert(/for \(const b of bots\) b\.cone\.visible = isDark\(\);/.test(frame), 'cones follow day and night in every frame');
assert(/torch\.intensity = isDark\(\) && /.test(html), 'own flashlight only in the dark');
assert(html.includes('const isDark = () => night !== evFlip > .5;'), 'dark = a night match, the other way round during the lights event');
assert(/function buildArenaFromSim[\s\S]*?night = !!dark;[\s\S]*?buildModels\(th\)/.test(html), 'online maps are built as the room says: day, or night by the host or the lights event');

const lamp = night => new Function('night', cut('const LAMP_OFF', '\n') + '\nreturn [LAMP_OFF, lampCol(0xffb040)];')(night);
assert(lamp(true)[1] === 0xffb040, 'lamps are lit at night');
assert(lamp(false)[1] === lamp(false)[0], 'lamps are off by day');

// lamp glows, one per map part
for (const [name, a, b] of [
  ['Battlefield watchtower', 'function warWatch(', '\n}'],
  ['Rooftops radio mast', 'const blink = new THREE.Sprite', '\n'],
  ['Orbital Dock beacons', 'const beacons = new THREE.Points', 'world.add(beacons)'],
  ['Orbital Dock pillars', 'const lamp = new THREE.Sprite', '\n'],
  ['Skatepark light poles', 'const halo = new THREE.Sprite(new THREE.SpriteMaterial({map: glowTex, color: 0xffe9a8', '\n']
]) assert(/\.visible = night;/.test(cut(a, b)), name + ' glow is night only');
console.log('ok  day-lights');
