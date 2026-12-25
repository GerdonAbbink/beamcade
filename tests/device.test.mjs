// device.js: phone, tablet or PC, and finger or mouse. Runs the real file with faked browsers.
import fs from 'node:fs';
import vm from 'node:vm';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const code = read('device.js'), html = read('index.html');
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) Version/26.0 Mobile/15E148 Safari/604.1';
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0 Safari/537.36';
const DROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 9) Chrome/140.0.0.0 Mobile Safari/537.36';

// main = the first pointer ('f' mouse, 'c' finger), all = every pointer the browser knows
function open({ua, fingers, main, all = main, w, h, saved}) {
  const on = {}, store = saved ? {'beamcade-hand': saved} : {}, cls = new Set();
  const ctx = {
    navigator: {userAgent: ua, maxTouchPoints: fingers}, screen: {width: w, height: h}, clock: 5000,
    matchMedia: q => ({matches: q === '(pointer: coarse)' ? main === 'c' : q === '(pointer: fine)' ? main === 'f' : q === '(any-pointer: fine)' ? all.includes('f') : false}),
    localStorage: {getItem: k => store[k] ?? null, setItem(k, v) { store[k] = v; }},
    document: {documentElement: {classList: {toggle(c, v) { v ? cls.add(c) : cls.delete(c); }}}},
    addEventListener(t, f) { on[t] = f; }
  };
  ctx.performance = {now: () => ctx.clock}; ctx.window = ctx;
  vm.runInNewContext(code, ctx);
  const ev = (t, pointerType, clientX = 0, clientY = 0) => on[t]({pointerType, clientX, clientY});
  return {dev: ctx.BCDev, cls, store, ev, wait(ms) { ctx.clock += ms; }, slide(px) { ev('pointermove', 'mouse', 100); ev('pointermove', 'mouse', 100 + px); }};
}
const iphone = {ua: IPHONE, fingers: 5, main: 'c', w: 402, h: 874}, ipad = {ua: MAC, fingers: 5, main: 'c', w: 834, h: 1194};
const pc = {ua: WIN, fingers: 0, main: 'f', w: 1920, h: 1080}, laptop = {ua: WIN, fingers: 10, main: 'c', all: 'cf', w: 1536, h: 864};

for (const [name, o, want] of [
  ['iPhone', iphone, 'phone ios touch tap'],
  ['iPhone, desktop site', {...iphone, ua: MAC}, 'phone ios touch tap'],
  ['iPad', ipad, 'tablet ios touch tap'],
  ['iPad with mouse', {...ipad, all: 'cf'}, 'tablet ios touch tap'],
  ['Android phone', {ua: DROID, fingers: 5, main: 'c', w: 412, h: 915}, 'phone android touch tap'],
  ['Android phone, desktop site', {ua: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140.0.0.0', fingers: 5, main: 'c', w: 412, h: 915}, 'phone android touch tap'],
  ['Android tablet', {ua: DROID.replace(' Mobile', ''), fingers: 5, main: 'c', w: 800, h: 1280}, 'tablet android touch tap'],
  ['Windows PC', pc, 'pc windows mouse'],
  ['touch laptop, browser says mouse', {...laptop, main: 'f'}, 'pc windows mouse'],
  ['touch laptop, browser says finger', laptop, 'pc windows mouse'],
  ['Windows tablet, no mouse', {...laptop, all: 'c'}, 'pc windows touch tap'],
  ['Mac', {ua: MAC, fingers: 0, main: 'f', w: 1440, h: 900}, 'pc mac mouse'],
  ['Linux PC', {ua: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140.0.0.0', fingers: 0, main: 'f', w: 1920, h: 1080}, 'pc other mouse']
]) {
  const {dev, cls} = open(o), got = [dev.kind, dev.os, dev.hand, ...(dev.tap ? ['tap'] : [])].join(' ');
  assert(got === want, `${name}: ${got}, expected ${want}`);
  assert(cls.has('tap') === dev.tap, name + ': page class');
}

// the hand follows what you use
let g = open(laptop), seen = []; g.dev.onHand(h => seen.push(h));
g.ev('pointerdown', 'touch'); assert(g.dev.hand === 'touch', 'finger down: touch');
g.slide(200); assert(g.dev.hand === 'touch', 'mouse that moves along with a finger does not count');
g.wait(1000); g.slide(5); assert(g.dev.hand === 'touch', 'a small bump of the mouse does not count');
g.slide(30); assert(g.dev.hand === 'mouse', 'real mouse move: mouse');
g.ev('pointerdown', 'pen'); assert(g.dev.hand === 'mouse', 'a pen changes nothing');
assert(seen.join() === 'touch,mouse' && !g.cls.has('tap'), 'told once per change, buttons keep their size');
g = open({...ipad, all: 'c'}); g.ev('pointerdown', 'mouse'); assert(g.dev.hand === 'mouse', 'iPad mouse click: mouse at once');

// the choice in Settings
g = open(laptop); g.dev.set('mouse'); g.ev('pointerdown', 'touch'); assert(g.dev.hand === 'mouse' && g.store['beamcade-hand'] === 'mouse', 'Mouse stays mouse');
g.dev.set('auto'); g.ev('pointerdown', 'touch'); assert(g.dev.hand === 'touch', 'Auto follows again');
g = open({...laptop, saved: 'touch'}); g.slide(100); assert(g.dev.hand === 'touch' && g.dev.pref === 'touch', 'Touch is kept after a restart');
g = open(iphone); g.dev.set('mouse'); assert(g.dev.pref === 'auto' && !g.dev.can('mouse'), 'no mouse on a phone: can not lock yourself out');
g = open({...pc, saved: 'touch'}); assert(g.dev.hand === 'mouse' && !g.dev.can('touch'), 'no touch screen: same');

// one place only
assert(!/pointer: ?coarse|maxTouchPoints|navigator\.userAgent/.test(html), 'index.html asks device.js, not the browser');
assert(html.indexOf('src="device.js"') > 0 && html.indexOf('src="device.js"') < html.indexOf('<style>'), 'loaded before the page is drawn');
assert(/get touch\(\) \{ return touch; \}/.test(html), 'online play sees the change too');
assert(/'\.\/device\.js'/.test(read('sw.js')), 'works offline');
console.log('device: all passed');
