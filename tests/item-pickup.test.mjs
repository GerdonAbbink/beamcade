// Power-up pick-up area: a cylinder as wide as the floor ring and as tall as a player, offline (index.html) and online (sim.js)
import fs from 'node:fs';
import {createMatch, buildMap, touchItem, ITEM_R, RAD, HGT} from '../sim.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

// the page uses the same numbers and the same rule as sim.js
const nums = html.match(/const ITEM_R = ([\d.]+), RARE_R = ([\d.]+);/);
assert(nums && +nums[1] === ITEM_R, 'ITEM_R is the same in index.html and sim.js');
const RARE_R = +nums[2];
const src = html.match(/const touchItem = (\(p, it, r\) => .*);/);
assert(src, 'touchItem in index.html');
const pageTouch = new Function('RAD', 'HGT', 'return ' + src[1])(RAD, HGT);
assert(/RingGeometry\(1\.0, ITEM_R, 32\)/.test(html) && /RingGeometry\(1\.1, RARE_R, 40\)/.test(html), 'the rings you see use the same sizes');
assert(/touchItem\(e\.pos, it, ITEM_R\)/.test(html) && /touchItem\(e\.pos, rare, RARE_R\)/.test(html), 'normal and rare power-ups use the cylinder');

const it = {x: 3, y: 2, z: -5};
for (const r of [ITEM_R, RARE_R]) for (const [out, up, want] of [
  [0, 0, true], [r, 0, true], [r + RAD - .01, 0, true], [r + RAD + .01, 0, false],
  [r + RAD - .01, HGT - .01, true], [0, HGT + .01, false], [0, .01 - HGT, true], [0, -HGT - .01, false]
]) for (const a of [0, 1, 2.5, 4]) {
  const p = {x: it.x + Math.cos(a) * out, y: it.y + up, z: it.z + Math.sin(a) * out};
  assert(touchItem(p.x, p.y, p.z, it, r) === want, `sim: ring ${r}, ${out} out, ${up} up`);
  assert(pageTouch(p, it, r) === want, `page: ring ${r}, ${out} out, ${up} up`);
}

// a real match: a player on the edge of the ring gets the item, one just outside does not
for (const [out, got] of [[ITEM_R + RAD - .1, true], [ITEM_R + RAD + .1, false]]) {
  const m = createMatch({seed: 7, arena: 0, mode: 0});
  m.addPlayer({id: 0, name: 'A', bot: false});
  m.step();
  const e = m.ents.find(o => o.id === 0), spot = m.map.items.find(i => i.y === 0);
  spot.t = 0; spot.kind = 'shield'; e.pw = {};
  Object.assign(e, {x: spot.x + out, y: spot.y, z: spot.z, vx: 0, vy: 0, vz: 0, alive: true, inMatch: true});
  m.step();
  assert(!!e.pw.shield === got && (spot.t > 0) === got, `match: ${out.toFixed(2)} m from the item`);
}

// no item can be taken from the floor beside the deck it sits on
for (let arena = 0; arena < 7; arena++) for (let seed = 1; seed <= 20; seed++) {
  const map = buildMap({seed, arena, mode: 0});
  for (const i of map.items) if (i.y > .5) for (const b of map.boxes) {
    if (Math.abs(b.max[1] - i.y) > .05 || i.x < b.min[0] || i.x > b.max[0] || i.z < b.min[2] || i.z > b.max[2]) continue;
    const edge = Math.min(i.x - b.min[0], b.max[0] - i.x, i.z - b.min[2], b.max[2] - i.z);
    assert(edge > ITEM_R || i.y > HGT, `arena ${arena} seed ${seed}: item at ${i.x},${i.z} can be taken from below`);
  }
}
console.log('item-pickup.test.mjs ok');
