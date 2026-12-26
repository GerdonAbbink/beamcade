// Viewport sync: MP join must resync camera/renderer; drift self-heals next frame.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const mp = fs.readFileSync(path.join(root, 'mp-client.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

function sliceFn(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = src.indexOf(endMarker, a + startMarker.length);
  if (a < 0 || b < 0) throw new Error('missing slice: ' + startMarker);
  return src.slice(a, b);
}

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function loadVp(w, h) {
  const ctx = {
    console,
    innerWidth: w,
    innerHeight: h,
    devicePixelRatio: 2,
    small: false, touch: false,
    canvas: {style: {}},
    renderer: {
      pixelRatio: 1, width: 0, height: 0, updateStyle: null,
      setPixelRatio(p) { this.pixelRatio = p; },
      setSize(nw, nh, updateStyle) {
        this.width = nw; this.height = nh;
        this.updateStyle = updateStyle !== false;
      }
    },
    camera: {
      aspect: 1, fov: 80, proj: 0,
      updateProjectionMatrix() { this.proj++; }
    },
    window: {},
    Math, isFinite
  };
  vm.createContext(ctx);
  vm.runInContext(sliceFn(html, 'let lastW = 0, lastH = 0;', 'function resize()'), ctx);
  return ctx;
}

function testDimsAndDrift() {
  const ctx = loadVp(1280, 720);
  const d = ctx.viewportDims(0, -4);
  assert(d.w === 1 && d.h === 1, 'dims clamp to >= 1');
  const wide = ctx.viewportDims(1920, 1080);
  assert(Math.abs(wide.aspect - 1920 / 1080) < 1e-9, 'aspect from live size');
  assert(ctx.viewportDrift(0, 0, 1, 1280, 720), 'boot lastW/H is drift');
  assert(!ctx.viewportDrift(1280, 720, 1280 / 720, 1280, 720), 'stable viewport is not drift');
  assert(ctx.viewportDrift(1280, 720, 1, 1280, 720), 'stale cam.aspect is drift');
  assert(ctx.viewportDrift(1280, 720, 1280 / 720, 800, 720), 'size change is drift');
  assert(ctx.viewportDrift(1280, 720, NaN, 1280, 720), 'NaN aspect is drift');
}

function testFovClamp() {
  const ctx = loadVp(1280, 720);
  const base = ctx.baseCamFov(1280 / 720);
  assert(base > 40 && base <= 100, 'base fov in range');
  assert(ctx.clampCamFov(NaN, 1280 / 720) === base, 'NaN fov resets');
  assert(ctx.clampCamFov(Infinity, 1280 / 720) === base, 'Inf fov resets');
  assert(ctx.clampCamFov(5, 1280 / 720) === base, 'tiny fov resets');
  assert(ctx.clampCamFov(179, 1280 / 720) === base, 'extreme fov resets');
  assert(ctx.clampCamFov(82, 1280 / 720) === 82, 'in-range fov kept');
  assert(ctx.baseCamFov(0) === ctx.baseCamFov(1), 'bad aspect falls back');
}

function testSyncViewport() {
  const ctx = loadVp(1280, 720);
  ctx.camera.aspect = 1;
  ctx.camera.fov = 80;
  ctx.syncViewport({resetFov: true});
  assert(ctx.renderer.width === 1280 && ctx.renderer.height === 720, 'setSize live dims');
  assert(ctx.renderer.updateStyle === true, 'setSize keeps CSS in sync');
  assert(ctx.canvas.style.width === '1280px' && ctx.canvas.style.height === '720px', 'canvas CSS px match buffer');
  assert(Math.abs(ctx.camera.aspect - 1280 / 720) < 1e-9, 'cam.aspect live');
  assert(Math.abs(ctx.camera.fov - ctx.baseCamFov(1280 / 720)) < 1e-6, 'match start resets fov');
  assert(ctx.camera.proj >= 1, 'projection updated');
  assert(vm.runInContext('lastW', ctx) === 1280 && vm.runInContext('lastH', ctx) === 720, 'last size stored');
  assert(ctx.renderer.pixelRatio === 1.5, 'desktop pixel ratio cap');

  ctx.innerWidth = 900;
  ctx.innerHeight = 500;
  ctx.camera.aspect = 1;
  ctx.camera.fov = NaN;
  const lw = vm.runInContext('lastW', ctx), lh = vm.runInContext('lastH', ctx);
  assert(lw !== ctx.innerWidth || lh !== ctx.innerHeight || Math.abs(ctx.camera.aspect - ctx.innerWidth / ctx.innerHeight) > 0.001, 'guard sees drift');
  ctx.syncViewport();
  assert(ctx.renderer.width === 900 && ctx.renderer.height === 500, 'self-heal resizes buffer');
  assert(Math.abs(ctx.camera.aspect - 900 / 500) < 1e-9, 'self-heal aspect');
  assert(isFinite(ctx.camera.fov) && ctx.camera.fov >= 20 && ctx.camera.fov <= 140, 'self-heal clamps fov');
  assert(ctx.canvas.style.width === '900px' && ctx.canvas.style.height === '500px', 'self-heal CSS');
}

function testZeroViewport() {
  const ctx = loadVp(0, 0);
  ctx.syncViewport({resetFov: true});
  assert(ctx.renderer.width === 1 && ctx.renderer.height === 1, 'zero viewport uses 1x1');
  assert(ctx.camera.aspect === 1, 'zero viewport aspect 1');
  assert(isFinite(ctx.camera.fov), 'zero viewport fov finite');
}

function testMatchAndMpPaths() {
  assert(/function syncViewport\(/.test(html), 'shared syncViewport');
  assert(/renderer\.setPixelRatio\(/.test(html), 'pixel ratio on sync');
  assert(/renderer\.setSize\(w, h\)/.test(html), 'setSize without false');
  assert(!/renderer\.setSize\(w, h, false\)/.test(html), 'no CSS/buffer mismatch setSize');
  assert(/camera\.aspect = aspect/.test(html), 'aspect from live dims');
  assert(/camera\.updateProjectionMatrix\(\)/.test(html), 'projection update');
  assert(/Math\.max\(1, iw \| 0\)/.test(html), 'live dims clamped');
  assert(/function startMatch\(\)[\s\S]{0,1000}syncViewport\(\{resetFov: true\}\)/.test(html), 'local startMatch syncs');
  assert(/function rematchNow\(\)[\s\S]{0,200}syncViewport\(\{resetFov: true\}\)/.test(html), 'rematch syncs');
  assert(/function buildArenaFromSim\([\s\S]{0,500}syncViewport\(\{resetFov: true\}\)/.test(html), 'MP arena rebuild syncs');
  assert(/startMatch, syncViewport, sim/.test(html), 'syncViewport exported on __bc');
  assert(/if \(lastW !== innerWidth \|\| lastH !== innerHeight \|\| Math\.abs\(camera\.aspect - innerWidth \/ innerHeight\) > 0\.001/.test(html), 'render loop drift guard');
  assert(/canvas\.clientWidth !== lastW \|\| canvas\.clientHeight !== lastH/.test(html), 'render loop CSS/client drift guard');
  assert(/addEventListener\('resize', resize\)/.test(html), 'resize listener');
  assert(/addEventListener\('orientationchange', resize\)/.test(html), 'orientation listener');
  assert(/fullscreenchange', resize\)/.test(html), 'fullscreen listener');
  assert(/visibilitychange[\s\S]{0,80}syncViewport/.test(html), 'visibility sync');
  assert(/visualViewport/.test(html) && /visualViewport\.addEventListener\('resize', resize\)/.test(html), 'visualViewport resize');
  assert(/function startMpPlay\(\)[\s\S]{0,80}bc\.syncViewport/.test(mp), 'MP play start syncs');
  assert(/bc\.buildArenaFromSim\(map, event\.night, rules\.theme\);\s*if \(bc\.syncViewport\) bc\.syncViewport\(\{resetFov: true\}\)/.test(mp), 'welcome/join syncs');
  assert(/bc\.hideMenu\(\);\s*if \(bc\.syncViewport\) bc\.syncViewport\(\{resetFov: true\}\)/.test(mp), 'MP after HUD hide syncs');
  assert(/t\.on\('welcome'/.test(mp) && /startMpPlay\(\)/.test(mp), 'host+guest welcome path');
  assert(/hostP2p/.test(mp) && /joinP2p/.test(mp) && /connectWith/.test(mp), 'P2P and dedicated join paths');
  assert(/beamcade-v122/.test(sw), 'sw bumped');
}

const tests = [
  ['dims-drift', testDimsAndDrift],
  ['fov-clamp', testFovClamp],
  ['sync-viewport', testSyncViewport],
  ['zero-viewport', testZeroViewport],
  ['match-mp-paths', testMatchAndMpPaths]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
