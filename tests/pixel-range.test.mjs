// Pixel range: squares light up on the grid, shots hit the square you aim at, and you never move. Runs the real code from index.html.
import {readFileSync} from 'node:fs';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert(i >= 0 && j > i, 'found ' + a); return html.slice(i, j); };
const {PIX, PIX_TUNE, pixAt, pixPick, pixHit} = new Function(cut('const PIXTIME', 'const PIX_COLS') + cut('function pixAt(', 'function pixRoom(') + 'return {PIX, PIX_TUNE, pixAt, pixPick, pixHit};')();
const eye = {x: 0, y: PIX.stand + 1.6, z: PIX.from};
assert(Math.abs(eye.y - (PIX.y0 + PIX.h / 2)) < .2, 'eyes are level with the middle of the screen');

for (const {cell, max} of PIX_TUNE) {
  const n = PIX.w / cell, m = PIX.h / cell;
  assert(Number.isInteger(n) && Number.isInteger(m), 'whole squares fit the screen: ' + cell);
  const seen = new Set(); let last = -1;
  for (let k = 0; k < 20000; k++) {
    const lit = []; while (lit.length < max) { const i = pixPick(cell, lit, last); assert(i !== last, 'not the same square twice in a row'); lit.push(last = i); }
    lit.forEach(i => seen.add(i));
    for (const a of lit) for (const b of lit) if (a !== b) assert(Math.max(Math.abs(a % n - b % n), Math.abs(Math.floor(a / n) - Math.floor(b / n))) >= 2, 'lit squares do not touch');
  }
  assert(seen.size === n * m, 'every square can light up: ' + seen.size + ' of ' + n * m);
  for (let i = 0; i < n * m; i++) {
    const [x, y] = pixAt(i, cell), sq = {x, y};
    assert(Math.abs(x) + cell / 2 <= PIX.w / 2 + 1e-9 && y - cell / 2 >= PIX.y0 - 1e-9 && y + cell / 2 <= PIX.y0 + PIX.h + 1e-9, 'square is on the screen');
    const at = (dx, edge) => { const v = [x + dx - eye.x, y - eye.y, PIX.z - eye.z], l = Math.hypot(...v); return pixHit(eye, {x: v[0] / l, y: v[1] / l, z: v[2] / l}, [sq], cell, edge); };
    assert(at(0, .1) === sq && at(cell * .49, .1) === sq, 'a shot on the square hits');
    assert(at(cell, .1) === null && at(-cell, .1) === null, 'a shot on the next square misses');
    assert(at(cell / 2 + .2, .1) === null && at(cell / 2 + .2, .3) === sq, 'thumbs get a wider edge');
  }
}
assert(pixHit(eye, {x: 0, y: 0, z: 1}, [{x: 0, y: eye.y}], 1, .1) === null, 'a shot away from the screen misses');
assert(html.includes("if (hold || mode === 7) { i.fwd = 0; i.side = 0; i.jump = false; i.dash = false; }"), 'no walk, jump or dash');
assert(html.includes('if (mode !== 7) railJump('), 'a shot does not push you');
assert(html.includes("sh === player && state === 'play') pixShot("), 'bots behind the menu do not count as your shots');
console.log('pixel-range: all passed');
