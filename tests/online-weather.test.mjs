// Online: everyone in a room gets the same weather, drawn from the match seed; the host's Customize pick is carried by the seed.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const mp = fs.readFileSync(path.join(root, 'mp-client.js'), 'utf8');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function slice(a, b) {
  const i = html.indexOf(a), j = html.indexOf(b, i);
  assert(i >= 0 && j > i, 'missing ' + a);
  return html.slice(i, j);
}

const KINDS = ['clear', 'rain', 'fog', 'storm', 'snow', 'wind'];
// one player's browser: own Customize pick, own Math.random
function client(arena, pick) {
  const any = () => new Proxy(function () {}, {get: (t, k) => k === Symbol.toPrimitive ? () => 0 : any(), set: () => true, apply: any, construct: () => ({})});
  class Mesh { constructor() { this.frustumCulled = true; } }
  const ctx = vm.createContext({
    arena, night: false, scene: {fog: {near: 35, far: 125, color: any()}, background: any()}, world: {add() {}, traverse() {}}, glowTex: {}, announce() {}, setTimeout() {},
    V: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    THREE: {BufferGeometry: class { setAttribute() {} }, BufferAttribute: Mesh, LineSegments: Mesh, LineBasicMaterial: Mesh, Points: Mesh, PointsMaterial: Mesh, Color: Mesh, HemisphereLight: Mesh}
  });
  vm.runInContext(slice('function seededRnd(', 'function buildModels') + slice('const MAPS = ', 'function updWeather'), ctx);
  vm.runInContext('wxPick = ' + JSON.stringify(pick), ctx);
  return {
    online(seed) { vm.runInContext(`setWeather(false, ${seed})`, ctx); return vm.runInContext('weather + (wx && wx.dir ? "@" + wx.dir.x + "," + wx.dir.z : "")', ctx); },
    run: code => vm.runInContext(code, ctx)
  };
}

const tests = {
  'same-seed-same-weather'() {
    const seen = {};
    for (const arena of [2, 3, 5]) {
      const host = client(arena, 'fog'), guest = client(arena, 'random'), other = client(arena, 'clear');
      for (let i = 0; i < 400; i++) {
        const seed = Math.random() * 0xffffffff >>> 0, w = host.online(seed);
        assert(guest.online(seed) === w && other.online(seed) === w, 'players differ on map ' + arena + ' seed ' + seed);
        seen[w.split('@')[0]] = 1;
      }
    }
    assert(KINDS.every(k => seen[k]), 'every weather must still show up online');
  },
  'indoor-stays-clear'() {
    for (const arena of [0, 1, 4, 6]) for (let s = 1; s < 50; s++) assert(client(arena, 'storm').online(s) === 'clear', 'indoor map ' + arena);
  },
  'host-pick-reaches-guests'() {
    for (const pick of KINDS) for (let i = 0; i < 10; i++) {
      const seed = client(2, pick).run(`seedForWeather('${pick}')`);
      assert(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'seed must fit 32 bits');
      assert(client(2, 'random').online(seed).split('@')[0] === pick, 'guest must see the host pick ' + pick);
    }
  },
  'offline-pick-still-works'() {
    const c = client(3, 'snow');
    c.run('setWeather()');
    assert(c.run('weather') === 'snow', 'offline Customize pick');
  },
  'wired-up'() {
    assert(/bc\.applyMatchLook\(w\.seed\)/.test(mp), 'welcome must pass the match seed');
    assert(/function applyMatchLook\(seed\) \{[^}]*setWeather\(false, seed\)/.test(html), 'applyMatchLook must use the seed');
    assert(/new P2PHost\(\{[\s\S]{0,200}seed: opt\.seed/.test(mp), 'host options must carry the seed');
    assert(/function hostCustOpts\(\)[^\n]*roomSeed\(wxPick, arena\)/.test(html) && /function roomSeed\([^\n]*seedForWeather\(wx\)/.test(html), 'Host Match must use the weather pick');
    assert(/__mpNext\(\{[^\n]*roomSeed\(rnd\.wx, rnd\.arena\)/.test(html), 'and the next round too');
  }
};

for (const [name, fn] of Object.entries(tests)) { fn(); console.log('ok  ' + name); }
