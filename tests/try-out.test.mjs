// Shop try-out: the box is playable, only things you see yourself can be tried, and nothing you try is saved. Reads the real code from index.html.
import {readFileSync} from 'node:fs';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert(i >= 0 && j > i, 'found ' + a); return html.slice(i, j); };
const MERGE = new Function('return ' + html.match(/const MERGE = (\{.*?\})/)[1])();
const env = {state: 'menu', window: {}, MERGE};
const {FITR, FIT_BLOCKS, FIT_BOTS, FIT_BALLS, fitCan} = new Function('env', `with (env) { ${cut('const FIT_TEXT', 'function fitStart(')} return {FITR, FIT_BLOCKS, FIT_BOTS, FIT_BALLS, fitCan}; }`)(env);

// which items have a Try button
for (const k of ['beam', 'bfx', 'hfx', 'xhair', 'xcol', 'gun', 'charm', 'kfx', 'rfx']) assert(fitCan(k), k + ' can be tried');
for (const k of ['trail', 'tcol', 'dfx', 'title', 'ncol']) assert(!fitCan(k), k + ' is not visible to yourself, so no Try');
for (const w of [{__mpWait: 'host'}, {__mpOn: true}]) { env.window = w; assert(!fitCan('beam'), 'no Try while you are in a room'); }
env.window = {}; env.state = 'paused'; assert(!fitCan('beam'), 'no Try during a match');

// the box: targets and the start are free, and inside the walls
const free = (x, y, z, r, what) => {
  assert(Math.abs(x) + r < FITR && Math.abs(z) + r < FITR, what + ' is inside the box');
  for (const [bx, bz, w, d, h] of FIT_BLOCKS) assert(y - (y ? r : 0) >= h || Math.abs(x - bx) > w / 2 + r || Math.abs(z - bz) > d / 2 + r, what + ' stands clear of the blocks');
};
const start = html.slice(html.indexOf('function fitRoom()')).match(/spawns\.push\(\[(-?\d+), (-?\d+), 0\]\)/);
free(+start[1], 0, +start[2], 1, 'start');
for (const [x, y, z, w = 0] of FIT_BOTS) for (let s = -w; s <= w; s++) free(x + s, y, z, .5, 'target');
for (const [x, y, z] of FIT_BALLS) free(x, y, z, .8, 'ball');

// saving while you try something writes your own look
const store = {}, own = {beam: 0}, tried = {beam: 3};
const save = new Function('localStorage', 'owned', 'bank', 'lk', 'fit', cut('const saveShop = ', '\nconst RBG') + '\nreturn saveShop;');
save({setItem: (k, v) => { store[k] = v; }}, {}, 5, tried, {look: own})();
assert(store['beamcade-look'] === JSON.stringify(own), 'the tried item is not saved');
save({setItem: (k, v) => { store[k] = v; }}, {}, 5, tried, {look: null})();
assert(store['beamcade-look'] === JSON.stringify(tried), 'outside the try-out your pick is saved');
assert(/Object\.assign\(lk, fit\.look\); fit\.look = null;/.test(html) && html.includes('tutClear(); fitClear();'), 'your own look comes back when you leave');
console.log('try-out: all passed');
