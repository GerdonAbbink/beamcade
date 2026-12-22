// Touch: a quick press shoots, a drag only turns. Runs the real handlers from index.html with fake touches.
import {readFileSync} from 'node:fs';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert(i >= 0 && j > i, 'found ' + a); return html.slice(i, j); };
const code = cut('let lookId = null, lx', 'function look(') + cut('function lookStart(', "tl.addEventListener('touchstart'");

function game() {
  return new Function(`
    let fireHeld = false, firePressed = false, jumpHeld = false, dashReq = false, state = 'play', turned = 0;
    const joy = {id: null}, player = {out: false}, innerWidth = 800, el = {classList: {add() {}, remove() {}}};
    const stick = {style: {}, firstChild: {style: {}}}, $ = () => el;
    const initAudio = () => {}, pause = () => {}, specNext = () => {}, look = dx => { turned += dx; };
    ${code}
    const ev = (type, id, x, y, at, target = 'touch') => {
      const e = {type, timeStamp: at, preventDefault() {}, changedTouches: [{identifier: id, clientX: x, clientY: y, target: {id: target}}]};
      (type === 'touchstart' ? tStart : type === 'touchmove' ? tMove : tEnd)(e);
    };
    return {ev, shot() { const f = firePressed; firePressed = false; return f; }, get turned() { return turned; }};
  `)();
}

for (const on of ['touch', 'bFire']) {
  let g = game();
  g.ev('touchstart', 1, 600, 200, 0, on);
  assert(!g.shot(), on + ': finger down alone does not shoot');
  g.ev('touchmove', 1, 603, 202, 40); g.ev('touchend', 1, 603, 202, 90);
  assert(g.shot(), on + ': quick press shoots, a little shake is fine');

  g = game();
  g.ev('touchstart', 1, 600, 200, 0, on); g.ev('touchmove', 1, 612, 200, 40); g.ev('touchend', 1, 612, 200, 80);
  assert(!g.shot() && g.turned === 12, on + ': short fast drag only turns');

  g = game();
  g.ev('touchstart', 1, 600, 200, 0, on); g.ev('touchmove', 1, 640, 200, 40); g.ev('touchmove', 1, 600, 200, 80); g.ev('touchend', 1, 600, 200, 100);
  assert(!g.shot(), on + ': drag out and back does not shoot');

  g = game();
  g.ev('touchstart', 1, 600, 200, 0, on); g.ev('touchend', 1, 600, 200, 400);
  assert(!g.shot(), on + ': long press does not shoot');

  g = game();
  g.ev('touchstart', 1, 600, 200, 0, on); g.ev('touchcancel', 1, 600, 200, 50);
  assert(!g.shot(), on + ': a touch the phone cancels does not shoot');
}

const g = game();
g.ev('touchstart', 1, 500, 200, 0); g.ev('touchmove', 1, 560, 200, 50);
g.ev('touchstart', 2, 700, 300, 60, 'bFire');
assert(g.shot(), 'FIRE shoots at once while another finger aims');
g.ev('touchend', 2, 700, 300, 120); g.ev('touchend', 1, 560, 200, 200);
assert(!g.shot(), 'and only once');
console.log('touch-fire: all passed');
