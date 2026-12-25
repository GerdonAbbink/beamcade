// Power-ups up high: every one has a way up for online bots, and a bot that wants one gets there
import {buildMap, buildNav, createMatch} from '../sim.js';

const NAMES = ['Neon', 'Playroom', 'Battlefield', 'Rooftops', 'Orbital Dock', 'Skatepark', 'Pinball', 'Kitchen', 'Factory'];
function assert(cond, msg) { if (!cond) throw new Error(msg); }

function testWayToEveryItem() {
  for (let arena = 0; arena < 9; arena++) for (const seed of [7919, 15838, 23757]) {
    const map = buildMap({seed, arena, mode: 0}), nav = buildNav(map), from = map.spawns.map(s => nav.nodeAt(s[0], s[2] || 0, s[1]));
    for (const it of [...map.items, {...map.rareSpot, kind: 'rare'}]) {
      const f = nav.field(it), lost = from.filter(n => !(f.dist[n.i] < Infinity));
      assert(!lost.length, `${NAMES[arena]} seed ${seed}: no way to ${it.kind} at ${it.x}, ${it.z} from ${lost.length} of ${from.length} start spots`);
    }
  }
}

// 10 matches per power-up; now and then a bot falls off and needs longer
function testBotGetsThere() {
  for (const arena of [0, 4, 8]) buildMap({seed: 1, arena, mode: 0}).items.forEach((spot, k) => {
    if (spot.y <= 2) return;
    let got = 0;
    for (let i = 1; i <= 10; i++) {
      const m = createMatch({seed: i * 7, arena, mode: 0}), it = m.map.items[k];
      m.addPlayer({id: 0, name: 'Hex', bot: true});
      const ai = m.ents[0].ai;
      for (let t = 0; t < 30 * 60 && !it.t; t++) { ai.top = null; ai.wp = {x: it.x, y: it.y, z: it.z}; ai.wpT = 9; m.step(); }
      if (it.t) got++;
    }
    assert(got >= 8, `${NAMES[arena]}: a bot got to ${spot.x}, ${spot.z} in only ${got} of 10 matches`);
  });
}

// the ramps to Neon's side decks are not in rail race, so saved ghosts still fit
function testRaceKeepsOldRamps() {
  const side = mode => buildMap({seed: 7919, arena: 0, mode}).ramps.filter(r => r.axis === 'z' && r.h === 3.5 && Math.min(Math.abs(r.c0), Math.abs(r.c1)) === 30 && Math.abs(r.a1) === 2.5).length;
  assert(side(0) === 2 && side(5) === 0, `side ramps: ${side(0)} in a match, ${side(5)} in rail race`);
}

testWayToEveryItem(); console.log('ok way-to-every-item');
testBotGetsThere(); console.log('ok bot-gets-there');
testRaceKeepsOldRamps(); console.log('ok race-ramps');
