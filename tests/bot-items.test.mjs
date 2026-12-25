// Bots go for power-ups like a player, online and offline by the same rule
import fs from 'node:fs';
import {createMatch, BOT_NAMES, MATCH} from '../sim.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const block = src => src.match(/\/\/ Power-ups for bots, like a player[\s\S]*?\n}\n/)[0];
const html = read('index.html');

// one rule, twice the same text
assert(block(html) === block(read('sim.js')), 'pickItem is the same in index.html and sim.js');
console.log('ok same-rule');

// which one a bot picks
{
  const pick = new Function(block(html) + 'return pickItem;')();
  const it = (kind, x, t = 0) => ({kind, x, z: 0, y: 0, t}), over = it('over', 10), speed = it('speed', 20), far = it('ghost', 38);
  assert(pick([speed, over, far], 0, 0, {}, false, 999) === over, 'the nearest');
  assert(pick([it('over', 10, 5), speed], 0, 0, {}, false, 999) === speed, 'not one that is taken');
  assert(pick([over, speed], 0, 0, {over: 3}, false, 999) === speed && pick([it('shield', 5)], 0, 0, {shield: true}, false, 999) === null, 'not one the bot still has');
  assert(pick([speed], 0, 0, {}, true, 999) === null && pick([over], 0, 0, {}, true, 999) === over, 'in a fight only close by');
  assert(pick([far], 0, 0, {}, false, 999) === null && pick([speed], 0, 0, {}, false, 20) === null, 'not across the map, not outside the zone');
  console.log('ok which-one');
}

// whole matches with 6 bots: all five spots of Neon and Factory get used, but bots do not empty the map
for (const arena of [0, 8]) {
  const N = 12, got = {};
  let all = 0;
  for (let s = 1; s <= N; s++) {
    const m = createMatch({seed: s * 101, arena, mode: 0}), was = m.map.items.map(() => 0);
    for (let i = 0; i < 6; i++) m.addPlayer({id: i, name: BOT_NAMES[i], bot: true});
    for (let t = 0; t < MATCH * 60 && !m.ended; t++) {
      m.step(); m.snapshotFor(-1);
      m.map.items.forEach((it, k) => { if (it.t > was[k]) { got[k] = (got[k] || 0) + 1; all++; } was[k] = it.t; });
    }
  }
  assert(Object.keys(got).length === 5, `arena ${arena}: bots take all five power-ups: ${JSON.stringify(got)}`);
  assert(all / N > 3 && all / N < 15, `arena ${arena}: ${(all / N).toFixed(1)} power-ups per match`);
}
console.log('ok matches');
