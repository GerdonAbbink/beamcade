// Settings crosshair preview: the drawing gets the shape of its box first, so a round crosshair stays round on every screen.
import {readFileSync} from 'node:fs';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert(i >= 0 && j > i, 'found ' + a); return html.slice(i, j); };

const run = new Function('cv', `
  const nodes = {menu: {hidden: false}, pSettings: {hidden: false}, xhPrevCv: cv}, $ = id => nodes[id];
  const lk = {}, xs = 1, shopLandscape = () => false;
  let frames = 0, drawn = null;
  const requestAnimationFrame = f => { if (frames++ < 1) f(); };
  const drawPrev = c => { drawn = [c.width, c.height]; };
  ${cut('function fitCv(cv)', '\n')}
  ${cut('(function hookPrev()', '})();')}})();
  return drawn;
`);
for (const [w, h] of [[862, 118], [791, 118], [238, 119], [300, 132]]) {
  const d = run({clientWidth: w, clientHeight: h, width: 240, height: 120, closest: () => null});
  assert(d, 'preview is drawn');
  const stretch = (w / d[0]) / (h / d[1]);
  assert(Math.abs(stretch - 1) < .01, `${w}x${h}: not stretched, got ${stretch.toFixed(2)}`);
}
console.log('crosshair preview ok');
