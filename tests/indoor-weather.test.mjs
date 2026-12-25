// Indoor maps lock Customize weather; outdoor maps keep it selectable.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function sliceFn(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = src.indexOf(endMarker, a + startMarker.length);
  if (a < 0 || b < 0) throw new Error('missing slice: ' + startMarker);
  return src.slice(a, b);
}

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function btn(dataset, text) {
  const el = {
    dataset: {...dataset},
    textContent: text,
    disabled: false,
    classList: {
      _on: false,
      toggle(name, force) {
        if (name !== 'on') return;
        this._on = force == null ? !this._on : !!force;
      },
      contains(name) { return name === 'on' && this._on; }
    },
    closest(sel) { return sel === 'button' ? el : null; }
  };
  return el;
}

function makeSeg(items) {
  const children = items.map(([k, v, t]) => btn({[k]: String(v)}, t));
  const listeners = [];
  return {
    children,
    attrs: {},
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k] ?? null; },
    addEventListener(type, fn) { if (type === 'click') listeners.push(fn); },
    click(child) {
      const e = {target: child};
      listeners.forEach(fn => fn(e));
    },
    _listeners: listeners
  };
}

function loadHarness() {
  const arena = makeSeg([['a', 0, 'Neon'], ['a', 1, 'Playroom'], ['a', 2, 'Battlefield'], ['a', 3, 'Rooftops']]);
  const theme = makeSeg([['t', 'neon', 'Neon'], ['t', 'sunset', 'Sunset'], ['t', 'ice', 'Ice'], ['t', 'lava', 'Lava']]);
  const nightPickEl = makeSeg([['v', 'random', 'Random'], ['v', 'day', 'Day'], ['v', 'night', 'Night']]);
  const wxPickEl = makeSeg([
    ['v', 'random', 'Random'], ['v', 'clear', 'Clear'], ['v', 'rain', 'Rain'],
    ['v', 'fog', 'Fog'], ['v', 'storm', 'Storm'], ['v', 'snow', 'Snow'], ['v', 'wind', 'Wind']
  ]);
  const wxRow = {
    hidden: false,
    classList: {
      _locked: false,
      toggle(name, force) {
        if (name !== 'locked') return;
        this._locked = force == null ? !this._locked : !!force;
      },
      contains(name) { return name === 'locked' && this._locked; }
    }
  };
  const wxNote = {hidden: true, textContent: ''};
  const themeRow = {hidden: false};
  const els = {arena, theme, nightPick: nightPickEl, wxPick: wxPickEl, wxRow, wxNote, themeRow};

  const added = [];
  const ctx = {
    console, Math, JSON, Object, Array, String, Number,
    arena: 0,
    theme: 'neon',
    night: false,
    nightPick: 'day',
    wxPick: 'rain',
    weather: 'clear',
    wx: null,
    ents: [],
    scene: {
      fog: {near: 35, far: 125, color: {copy() {}, set() {}}},
      background: {lerp() {}, multiplyScalar() {}, copy() {}, set() {}}
    },
    world: {add(o) { added.push(o); }, traverse() {}},
    glowTex: {},
    V: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    THREE: {
      BufferGeometry: class { setAttribute() {} },
      BufferAttribute: class {},
      LineSegments: class { constructor() { this.frustumCulled = true; this.geometry = {attributes: {position: {array: [], needsUpdate: false}}}; } },
      LineBasicMaterial: class {},
      Points: class { constructor() { this.frustumCulled = true; } },
      PointsMaterial: class {},
      Color: class {},
      HemisphereLight: class { constructor() { this.intensity = 0; } }
    },
    announce() {},
    setTimeout(fn) { return 0; },
    buildArena() {},
    save() {},
    spawn() {},
    $(id) { return els[id]; },
    _added: added,
    _els: els
  };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);

  const mapsSrc = sliceFn(html, 'const MAPS = ', 'function updWeather');
  const drawSrc = 'function mapTiles() {}\n' + sliceFn(html, 'function drawArena()', "$('theme').addEventListener");
  vm.runInContext(mapsSrc + '\n' + drawSrc, ctx);
  vm.runInContext("nightPick = 'day'; wxPick = 'rain';", ctx);
  return ctx;
}

function setPick(ctx, {arena, wxPick, nightPick} = {}) {
  if (arena != null) ctx.arena = arena;
  if (wxPick != null) vm.runInContext('wxPick = ' + JSON.stringify(wxPick), ctx);
  if (nightPick != null) vm.runInContext('nightPick = ' + JSON.stringify(nightPick), ctx);
}

function weatherButtons(ctx) { return [...ctx._els.wxPick.children]; }
function nightButtons(ctx) { return [...ctx._els.nightPick.children]; }

function testMapFlags() {
  const ctx = loadHarness();
  const maps = vm.runInContext('MAPS', ctx);
  assert(Array.isArray(maps) && maps.length >= 7, 'MAPS must list arenas');
  assert(maps[0].name === 'Neon' && maps[0].indoor === true, 'Neon must be indoor');
  assert(maps[1].name === 'Playroom' && maps[1].indoor === true, 'Playroom must be indoor');
  assert(maps[2].name === 'Battlefield' && maps[2].indoor === false, 'Battlefield must be outdoor');
  assert(maps[3].name === 'Rooftops' && maps[3].indoor === false, 'Rooftops must be outdoor');
  assert(maps[4].name === 'Orbital Dock' && maps[4].indoor === true, 'Orbital Dock must be indoor');
  assert(maps[5].name === 'Skatepark' && maps[5].indoor === false, 'Skatepark must be outdoor');
  assert(maps[6].name === 'Pinball' && maps[6].indoor === true, 'Pinball must be indoor');
  assert(ctx.mapIndoor(0) && ctx.mapIndoor(1) && ctx.mapIndoor(4) && ctx.mapIndoor(6) && ctx.mapIndoor(maps.findIndex(m => m.name === 'Factory')), 'indoor flag must lock Neon, Playroom, Orbital Dock, Pinball, Factory');
  assert(!ctx.mapIndoor(2) && !ctx.mapIndoor(3) && !ctx.mapIndoor(5), 'outdoor flag must leave Battlefield, Rooftops, Skatepark open');
  assert(maps[7].name === 'Kitchen' && maps[7].indoor === true && ctx.mapIndoor(7), 'Kitchen must be indoor');
  const next = maps.length;
  maps.push({name: 'Future Indoor', indoor: true});
  maps.push({name: 'Future Outdoor', indoor: false});
  assert(ctx.mapIndoor(next) && !ctx.mapIndoor(next + 1), 'future maps must inherit the indoor/outdoor weather lock');
  assert(ctx.mapIndoor(99), 'unknown maps default indoor so weather stays locked');
  assert(/id="wxNote"[^>]*>INDOOR</.test(html), 'Customize must show INDOOR badge when weather is locked');
  assert(/#wxRow\.locked #wxPick button:disabled/.test(html), 'disabled weather buttons need locked styling');
}

function testIndoorDisablesWeather() {
  const ctx = loadHarness();
  setPick(ctx, {arena: 0, wxPick: 'rain'});
  ctx.drawArena();
  assert(weatherButtons(ctx).every(b => b.disabled), 'Neon must disable every weather button');
  assert(ctx._els.wxPick.getAttribute('aria-disabled') === 'true', 'wxPick must be aria-disabled indoors');
  assert(ctx._els.wxRow.classList.contains('locked'), 'wxRow must use locked styling indoors');
  assert(ctx._els.wxNote.hidden === false, 'indoor note must be visible');
  assert(ctx._els.wxNote.textContent === 'INDOOR', 'indoor badge text');
  assert(nightButtons(ctx).every(b => !b.disabled), 'Night must stay selectable on indoor maps');

  ctx.arena = 1;
  ctx.drawArena();
  assert(weatherButtons(ctx).every(b => b.disabled), 'Playroom must disable every weather button');
  assert(nightButtons(ctx).every(b => !b.disabled), 'Night must stay selectable on Playroom');

  ctx.arena = 4;
  ctx.drawArena();
  assert(weatherButtons(ctx).every(b => b.disabled), 'Orbital Dock must disable every weather button');
  assert(nightButtons(ctx).every(b => !b.disabled), 'Night must stay selectable on Orbital Dock');

  ctx.arena = 6;
  ctx.drawArena();
  assert(weatherButtons(ctx).every(b => b.disabled), 'Pinball must disable every weather button');
  assert(nightButtons(ctx).every(b => !b.disabled), 'Night must stay selectable on Pinball');
}

function testIndoorClicksDoNothing() {
  const ctx = loadHarness();
  setPick(ctx, {arena: 0, wxPick: 'rain'});
  ctx.drawArena();
  const rain = weatherButtons(ctx).find(b => b.dataset.v === 'storm');
  ctx._els.wxPick.click(rain);
  assert(vm.runInContext('wxPick', ctx) === 'rain', 'clicking a disabled indoor weather button must not change wxPick');

  rain.disabled = false; // even if the disabled flag is stripped, indoor maps still ignore weather clicks
  ctx._els.wxPick.click(rain);
  assert(vm.runInContext('wxPick', ctx) === 'rain', 'indoor weather clicks must do nothing');

  const nightBtn = nightButtons(ctx).find(b => b.dataset.v === 'night');
  ctx._els.nightPick.click(nightBtn);
  assert(vm.runInContext('nightPick', ctx) === 'night', 'Night must remain selectable indoors');
}

function testIndoorMatchClearWeather() {
  const ctx = loadHarness();
  setPick(ctx, {arena: 0, wxPick: 'storm'});
  ctx.setWeather();
  assert(vm.runInContext('weather', ctx) === 'clear', 'indoor match must run clear weather');
  assert(vm.runInContext('wx', ctx) == null, 'indoor match must not spawn weather effects');
  assert(ctx._added.length === 0, 'indoor match must not add weather meshes');

  setPick(ctx, {arena: 1, wxPick: 'snow'});
  ctx.setWeather();
  assert(vm.runInContext('weather', ctx) === 'clear' && vm.runInContext('wx', ctx) == null, 'Playroom match must stay clear');

  setPick(ctx, {arena: 4, wxPick: 'storm'});
  ctx.setWeather();
  assert(vm.runInContext('weather', ctx) === 'clear' && vm.runInContext('wx', ctx) == null, 'Orbital Dock match must stay clear');

  setPick(ctx, {arena: 6, wxPick: 'fog'});
  ctx.setWeather();
  assert(vm.runInContext('weather', ctx) === 'clear' && vm.runInContext('wx', ctx) == null, 'Pinball match must stay clear');

  setPick(ctx, {arena: 2, wxPick: 'rain'});
  ctx.setWeather();
  assert(vm.runInContext('weather', ctx) === 'rain', 'outdoor match must still apply chosen weather');
  assert(vm.runInContext('wx', ctx) != null, 'outdoor rain must spawn weather');

  setPick(ctx, {arena: 5, wxPick: 'snow'});
  ctx.setWeather();
  assert(vm.runInContext('weather', ctx) === 'snow', 'Skatepark must take chosen weather');
}

function testOutdoorReenable() {
  const ctx = loadHarness();
  setPick(ctx, {arena: 2, wxPick: 'fog'});
  ctx.drawArena();
  assert(weatherButtons(ctx).every(b => !b.disabled), 'Battlefield must enable weather buttons');
  assert(ctx._els.wxPick.getAttribute('aria-disabled') === 'false', 'wxPick must be enabled outdoors');
  assert(!ctx._els.wxRow.classList.contains('locked'), 'outdoor wxRow must not stay locked');
  assert(ctx._els.wxNote.hidden === true, 'outdoor maps hide the indoor weather note');

  const snow = weatherButtons(ctx).find(b => b.dataset.v === 'snow');
  ctx._els.wxPick.click(snow);
  assert(vm.runInContext('wxPick', ctx) === 'snow', 'outdoor weather buttons must be selectable');

  ctx.arena = 0;
  ctx.drawArena();
  assert(weatherButtons(ctx).every(b => b.disabled), 'switching to indoor must lock weather again');
  ctx.arena = 3;
  ctx.drawArena();
  assert(weatherButtons(ctx).every(b => !b.disabled), 'switching back to Rooftops must re-enable weather');
  const fog = weatherButtons(ctx).find(b => b.dataset.v === 'fog');
  ctx._els.wxPick.click(fog);
  assert(vm.runInContext('wxPick', ctx) === 'fog', 're-enabled outdoor weather must accept a new pick');

  ctx.arena = 5;
  ctx.drawArena();
  assert(weatherButtons(ctx).every(b => !b.disabled), 'Skatepark must enable weather buttons');
  ctx.arena = 4;
  ctx.drawArena();
  assert(weatherButtons(ctx).every(b => b.disabled), 'switching to Orbital Dock must lock weather again');
}

function testStartMatchUsesSetWeather() {
  assert(/function startMatch\(\)[\s\S]{0,600}setWeather\(\)/.test(html), 'startMatch must call setWeather');
  assert(/function setWeather\(preview, seed\) \{\s*weather = 'clear'; wx = null;\s*if \(mapIndoor\(\)\) return;/.test(html), 'setWeather must bail out on indoor maps');
}

const tests = [
  ['map-flags', testMapFlags],
  ['indoor-disables-weather', testIndoorDisablesWeather],
  ['indoor-clicks-do-nothing', testIndoorClicksDoNothing],
  ['indoor-match-clear-weather', testIndoorMatchClearWeather],
  ['outdoor-reenable', testOutdoorReenable],
  ['start-match-setweather', testStartMatchUsesSetWeather]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
