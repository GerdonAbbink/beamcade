// Online bots play like the offline ones: rushers, rail jumpers, snipers and a tower camper.
import fs from 'node:fs';
import {createMatch, PERS, BOT_NAMES, TICK_DT} from '../sim.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function testSameNumbers() {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const src = html.match(/const PERS = (\{[\s\S]*?\n\});/);
  assert(src, 'PERS in index.html');
  assert(JSON.stringify(new Function('return ' + src[1])()) === JSON.stringify(PERS), 'PERS is the same in index.html and sim.js');
  assert(BOT_NAMES.every(n => PERS[n]), 'every bot has a personality');
}

// bot-only matches on every map; what each bot did per minute alive
function testStyles() {
  const st = Object.fromEntries(BOT_NAMES.map(n => [n, {min: 0, dash: 0, rail: 0, shots: 0, hits: 0}]));
  for (let arena = 0; arena < 9; arena++) for (const seed of [1, 2]) {
    const m = createMatch({seed: seed * 31 + arena, arena, mode: 0}), was = {};
    BOT_NAMES.forEach((name, id) => m.addPlayer({id, name, bot: true}));
    while (!m.ended) {
      m.step();
      for (const ev of m.snapshotFor(-1).events) if (ev.kind === 1) { const s = st[m.ents[ev.a].name]; s.shots++; if (ev.b !== 255) s.hits++; }
      for (const e of m.ents) {
        const s = st[e.name], w = was[e.id] || {cd: 0, rail: e.lastRail};
        if (e.alive) s.min += TICK_DT / 60;
        if (e.dashCd > w.cd) s.dash++;
        if (e.lastRail !== w.rail) s.rail++;
        was[e.id] = {cd: e.dashCd, rail: e.lastRail};
      }
    }
  }
  const per = (n, k) => st[n][k] / st[n].min, acc = n => st[n].hits / st[n].shots;
  for (const r of ['Hex', 'Zap']) for (const s of ['Nova', 'Ion']) {
    assert(per(r, 'dash') > per(s, 'dash') * 1.5, `${r} dashes more than ${s}: ${per(r, 'dash').toFixed(1)} and ${per(s, 'dash').toFixed(1)}`);
    assert(acc(s) > acc(r), `${s} aims better than ${r}: ${acc(s).toFixed(2)} and ${acc(r).toFixed(2)}`);
  }
  for (const n of ['Volt', 'Flux']) assert(per(n, 'rail') > .5 && per(n, 'rail') > per('Hex', 'rail') * 3, `${n} rail jumps: ${per(n, 'rail').toFixed(2)} per minute`);
}

// with nobody to shoot, Rook climbs a tower and stands there; others and players named Rook do not
function testCamper() {
  const up = (arena, name, mode = 0, seed = 5) => {
    const m = createMatch({seed, arena, mode}), e = m.addPlayer({id: 0, name, bot: true});
    let n = 0;
    for (let i = 0; i < 120 / TICK_DT; i++) {
      m.step();
      if (m.map.towerTops.some(t => Math.abs(e.y - t.y) < 1 && Math.hypot(e.x - t.x, e.z - t.z) < 3) && Math.hypot(e.vx, e.vz) < .5) n++;
    }
    return n * TICK_DT;
  };
  for (let arena = 0; arena < 9; arena++) {
    const s = [5, 6, 7, 8].reduce((n, seed) => n + up(arena, 'Rook', 0, seed), 0) / 4;
    assert(s > 8, `map ${arena}: Rook sits on towers, only ${s.toFixed(1)} of 120 s`);
  }
  assert(up(0, 'Hex') < 2, 'Hex does not camp');
  assert(up(0, 'Rook', 4) < 2, 'King of the hill: Rook goes for the hill');
}

for (const [name, fn] of [['same-numbers', testSameNumbers], ['camper', testCamper], ['styles', testStyles]]) { fn(); console.log('ok', name); }
