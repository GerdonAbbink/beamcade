// Mobile HUD: pause top-right (#197), hide style/meters (#198), dash recharge ring on #bDash.
import {readFileSync} from 'node:fs';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = html.slice(html.indexOf('<style>'), html.lastIndexOf('</style>'));

function rule(sel) {
  const re = new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\{([^}]*)\\}');
  const m = css.match(re);
  assert(m, 'missing rule ' + sel);
  return m[1];
}

// #197: pause sits top-right, no lefty flip
const pause = rule('#bPause');
assert(/top:\s*calc\(10px \+ env\(safe-area-inset-top\)\)/.test(pause), '#bPause top');
assert(/right:\s*calc\(12px \+ env\(safe-area-inset-right\)\)/.test(pause), '#bPause right');
assert(/left:\s*auto/.test(pause) && /bottom:\s*auto/.test(pause), '#bPause left/bottom auto');
assert(!/body\.lefty[^{]*#bPause/.test(css), 'no body.lefty #bPause flip');
assert(/if \(id === 'bPause'\) \{ pause\(\); continue; \}/.test(html), 'pause touch handler');

assert(/:is\(body\.touch,body\.pads\) #board\{right:calc\(68px \+ env\(safe-area-inset-right\)\)\}/.test(css), 'touch board clears pause');
assert(/:where\(\.tap\) #bPause\{width:48px;height:48px\}[\s\S]*?:where\(\.tap\) :is\(body\.touch,body\.pads\) #board\{right:calc\(72px \+ env\(safe-area-inset-right\)\)\}/.test(css), 'coarse board clears 48px pause');

function overlap(vw, pauseW, boardRight, boardW = 140) {
  const pauseLeft = vw - 12 - pauseW, pauseRight = vw - 12;
  const bRight = vw - boardRight, bLeft = bRight - boardW;
  return !(bRight <= pauseLeft || bLeft >= pauseRight);
}
for (const vw of [1280, 844, 932]) {
  assert(!overlap(vw, 44, 68), 'no board/pause overlap at ' + vw);
  assert(!overlap(vw, 48, 72), 'no board/pause overlap coarse at ' + vw);
}

// #198: hide style + meters on mobile play; keep desktop and pixels
assert(/body\.touch:not\(\.pixels\) #sty,body\.touch:not\(\.pixels\) #meters\{display:none\}/.test(css), 'hide #sty and #meters on touch play');
assert(/id="styv"/.test(html), '#styv stays in DOM');
assert(/#meters\{position:absolute;bottom:calc\(14px \+ env\(safe-area-inset-bottom\)\);left:50%/.test(css), 'desktop #meters unchanged');
assert(/#sty b\{/.test(css), 'desktop #sty unchanged');
assert(/body\.pixels #sty\{font-size:0\}/.test(css), 'pixels still uses #sty');
assert(/body\.touch\.pixels #meters\{bottom:calc\(16px \+ env\(safe-area-inset-bottom\)\)\}/.test(css), 'pixels meters sit in corner');
assert(!/body\.touch\.pixels #sty\{[^}]*display:\s*none/.test(css), '#sty visible in touch pixels');
assert(!/body\.touch\.pixels #meters\{[^}]*display:\s*none/.test(css), '#meters visible in touch pixels');

// dash ring on #bDash, desktop dashbar + #dring kept
assert(/body\.touch #bDash\{[^}]*border-radius|body\.touch #bDash\{--d:1/.test(css) || /#touch button\{[^}]*border-radius:50%/.test(css), '#bDash stays circular');
assert(/body\.touch #bDash::before\{[^}]*conic-gradient\(var\(--p\) calc\(var\(--d,1\)\*360deg\)/.test(css), '#bDash ring uses --d conic-gradient');
assert(/body\.touch #bDash\.full::before\{background:var\(--p\)/.test(css), '#bDash.full bright ring');
assert(/#touch button\.on\{/.test(css), '.on press feedback kept');
assert(/id="dashbar"/.test(html) && /id="dring"/.test(html), 'desktop dashbar and #dring stay');
assert(/body\.dring #dring\{display:block\}/.test(css), 'crosshair dash ring setting kept');

const DASHCD = 2.2, window = {}, bodyCls = new Set(), document = {body: {classList: {toggle(c, on) { on ? bodyCls.add(c) : bodyCls.delete(c); }}}};
let roomRules = null;
const dash = {style: {props: {}, setProperty(k, v) { this.props[k] = v; }}, cls: new Set(['full']), classList: {toggle(c, on) { on ? dash.cls.add(c) : dash.cls.delete(c); }}};
const dashb = {style: {}};
const dring = {style: {props: {}, setProperty(k, v) { this.props[k] = v; }}, classList: {toggle() {}}};
const $ = id => id === 'bDash' ? dash : id === 'dashb' ? dashb : id === 'dring' ? dring : null;
function tick(dashCd) {
  const player = {dashCd};
  eval(html.match(/const dashMax = [^\n]*?dk = 1 - player\.dashCd [\s\S]*?\$\('bDash'\)\.classList\.toggle\('full', dk >= 1\);/)[0]);
}
tick(0);
assert(dash.style.props['--d'] === '1.000' && dash.cls.has('full'), 'ready: --d 1 and .full');
tick(DASHCD / 2);
assert(dash.style.props['--d'] === '0.500' && !dash.cls.has('full'), 'half recharge: --d .5, not full');
tick(DASHCD);
assert(dash.style.props['--d'] === '0.000' && !dash.cls.has('full'), 'just dashed: --d 0');
tick(0);
assert(dash.cls.has('full'), 'ready again');

// a room can have a faster dash, or none
window.__mpOn = true; roomRules = {dash: 1};
tick(.5);
assert(dash.style.props['--d'] === '0.500' && !bodyCls.has('nodash'), 'fast dash: half of 1 s');
roomRules = {dash: 0}; tick(0);
assert(bodyCls.has('nodash') && /body\.nodash #bDash/.test(css), 'no dash: no button');
window.__mpOn = false; tick(0);
assert(!bodyCls.has('nodash'), 'offline the button is back');

console.log('mobile-hud: all passed');
