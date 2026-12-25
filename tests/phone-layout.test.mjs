// Phone layout: side bar, one tap to play, quick play tiles, map pictures. Runs the real quick play code from index.html.
import {readFileSync, existsSync} from 'node:fs';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const root = new URL('../', import.meta.url);
const html = readFileSync(new URL('index.html', root), 'utf8');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert(i >= 0 && j > i, 'found ' + a); return html.slice(i, j); };

// CSS and script must agree on what a phone is
const css = cut('/* phone layout (G', '</style>'), query = '(max-height:519px) and (min-width:680px)';
assert(css.includes('@media ' + query) && html.includes(`const PHONE = matchMedia('${query}')`), 'same query in CSS and script');
for (const side of ['left', 'right', 'bottom']) assert(css.includes(`env(safe-area-inset-${side})`), 'menu stays clear of the ' + side + ' edge');

// every map has a button in the map picker and a picture (or a plain tile, so a missing picture is only a warning)
const names = [...cut('const MAPS = [', '];').matchAll(/name: '([^']+)'/g)].map(m => m[1]);
for (const id of ['arena']) {
  const n = [...cut(`id="${id}">`, '</div>').matchAll(/data-a="(\d+)"/g)].map(m => +m[1]);
  assert(n.length === names.length && n.every((v, i) => v === i), `#${id} has a button for each map`);
}
assert(!html.includes('parena'), 'no map picker in the pause menu');
const mapPic = new Function('ANAMES', cut('const mapPic =', '\n') + 'return mapPic;')(names);
names.forEach((n, i) => { if (!existsSync(new URL(mapPic(i), root))) console.warn('no picture for ' + n + ': ' + mapPic(i)); });
assert(existsSync(new URL(mapPic(4), root)), 'picture names match, orbital-dock.jpg');

// quick play
function game(phone, saved) {
  return new Function('phone', 'saved', `
    const nodes = {}, node = () => ({hidden: false, innerHTML: '', on: {}, children: [], addEventListener(t, f) { this.on[t] = f; }, closest() { return this; }});
    const $ = id => nodes[id] = nodes[id] || node(), started = [], window = {};
    const matchMedia = () => ({matches: phone}), save = () => {}, initAudio = () => {}, panel = () => {}, quickStart = m => started.push(m), trainAsk = go => { asked++; startTrain = go; };
    let asked = 0, startTrain = null;
    const TRAIN_DIFFN = ['Easy', 'Medium', 'Hard'], DIFFN = ['Easy', 'Normal', 'Hard', 'Auto'], MATCH_SHORT = 90, clampRoundLen = v => v, lenName = String;
    let trainDiff = 1, qdiff = 1, qRoundLen = 180;
    ${cut("const MODES = [['Free-for-all'", '\n')}
    ${cut('// Phone layout (sideways phones)', '// quick play: random map')}
    if (saved !== undefined) qmode = okQmode(saved);
    drawModePick();
    const pick = m => nodes.modePick.on.click({target: {closest: () => ({dataset: {mode: String(m)}})}});
    return {nodes, started, pick, go: () => nodes.modeGo.on.click(), quickGo, get asked() { return asked; }, train: t => startTrain(t), get qmode() { return qmode; }};
  `)(phone, saved);
}
let g = game(true);
assert((g.nodes.modePick.innerHTML.match(/data-mode/g) || []).length === 8, 'phone: 7 modes and Surprise');
g.pick(2); assert(!g.started.length && g.qmode === 2 && /Capture flag/.test(g.nodes.homeMode.innerHTML), 'phone: a tile only picks');
g.go(); assert(g.started[0] === 2, 'phone: Play starts the picked mode');
g.pick(6); assert(g.nodes.qdiff.hidden && g.nodes.qroundRow.hidden, 'Training has no bot or round choice');
g.go(); assert(g.asked === 1 && g.started.length === 1, 'Training: Play asks first');
g.train(7); assert(g.started.pop() === 7, 'then it starts the picked training');
g.pick(5); assert(g.nodes.qdiff.hidden && g.nodes.qroundRow.hidden, 'Rail race has no bot or round choice');
g.pick(-1); for (let i = 0; i < 200; i++) g.quickGo();
assert(g.started.slice(1).every(m => m >= 0 && m <= 5) && g.asked === 1 && new Set(g.started).size === 6, 'Surprise starts any mode but training');
g = game(false); assert((g.nodes.modePick.innerHTML.match(/data-mode/g) || []).length === 8, 'other screens: Surprise too');
g.pick(3); assert(!g.started.length && g.qmode === 3, 'other screens: a tile only picks'); g.go(); assert(g.started[0] === 3, 'other screens: Play starts it');
for (const bad of [99, -5, 'x', 1.5, 7]) assert(game(true, bad).qmode === 0, 'bad saved mode falls back');

// shop: a category with more parts gets one tab and one group per part, the rest gets none; every merged part has a tab
const shop = new Function(`
  const RB_I = -1, BEAMS = [], GUNS = [], GSW = {}, lk = {}, owned = {};
  const keys = ['beam','bfx','hfx','trail','tcol','xhair','xcol','gun','charm','kfx','dfx','rfx','title','ncol'], CATS = keys.map(k => [k, k, [[k + ' one', 0], [k + ' two', 120000]]]);
  keys.forEach(k => { lk[k] = 0; owned[k] = [0]; });
  const swatch = () => '';
  ${cut('const shortN = ', 'function drawBuy(k)')}
  const all = (k, l) => l.map((x, i) => i);
  return {MERGE, shopSub, html: (k, s) => catHTML(k, k, CATS.find(c => c[0] === k)[2], [0, 1], s, all)};
`)();
for (const [k, n] of [['beam', 3], ['gun', 2], ['xhair', 2], ['trail', 2], ['title', 2], ['kfx', 0]]) {
  const h = shop.html(k, true);
  assert((h.match(/data-sub=/g) || []).length === n && (h.match(/class="grp/g) || []).length === (n || 1), k + ': shop tabs and groups');
  assert((h.match(/class="grp on"/g) || []).length === 1, k + ': one group open');
  assert(!/data-sub|class="grp/.test(shop.html(k, false)), k + ': Looks page has no shop tabs');
}
for (const [part, k] of Object.entries(shop.MERGE)) assert(shop.html(k, true).includes(`data-sub="${part}"`), part + ' has a tab');
shop.shopSub.gun = 'charm'; assert(/class="grp on" data-g="charm"/.test(shop.html('gun', true)), 'the open tab stays open');
assert(shop.html('kfx', true).includes('120,000'), 'prices are easy to read');
console.log('phone-layout: all passed');
