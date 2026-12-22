// Bots in online Capture the flag: they know the way up to every flag, and they bring flags home.
import {createMatch, buildMap, buildNav, physics, TICK_DT, BOT_NAMES} from '../sim.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }

// from every spawn a runner who follows the route map reaches both flags, on every map
function testRoutes() {
  for (let arena = 0; arena < 8; arena++) for (const seed of [3, 11]) {
    const map = buildMap({seed, arena, mode: 2}), nav = buildNav(map);
    for (const t of [1, 2]) {
      const f = map.flags[t].home, route = nav.field(f);
      for (const [x, z, y] of map.spawns) {
        const e = {x, y: y || 0, z, vx: 0, vy: 0, vz: 0, yaw: 0, ground: false, dashCd: 9, pw: {}, inp: {fwd: 0, side: 0, jump: false, dash: false}}, way = {};
        let fly = null, n = 0;
        while (n++ < 25 / TICK_DT && !(Math.hypot(e.x - f.x, e.z - f.z) < 1.5 && Math.abs(e.y - f.y) < 1.6)) {
          if (e.ground || !fly) { nav.step(route, e, way); fly = way.fly; } else { way.x = fly.x; way.z = fly.z; way.jump = false; }
          e.yaw = Math.atan2(-(way.x - e.x), -(way.z - e.z)); e.inp.fwd = 1; e.inp.jump = way.jump;
          physics(map, e, TICK_DT);
        }
        assert(n < 25 / TICK_DT, `arena ${arena} seed ${seed}: no way from ${x},${z} to flag ${t}, ended at ${e.x.toFixed(1)},${e.y.toFixed(1)},${e.z.toFixed(1)}`);
      }
    }
  }
}

// full matches with only bots: before this fix 1 capture in 10 matches
function testCaptures() {
  let caps = 0;
  for (let arena = 0; arena < 8; arena++) {
    const m = createMatch({seed: 100 + arena, arena, mode: 2});
    for (let i = 0; i < 8; i++) m.addPlayer({id: i, name: BOT_NAMES[i % 7], bot: true});
    while (!m.ended) { m.step(); m.snapshotFor(-1); }
    caps += m.caps[1] + m.caps[2];
  }
  assert(caps >= 10, 'bots capture flags: ' + caps + ' in 7 matches');
}

// the route maps cost time to make: only when bots play Capture the flag
function testOnlyWhenNeeded() {
  const time = (mode, bot) => { const m = createMatch({seed: 1, arena: 0, mode}); m.addPlayer({id: 0, name: 'a', bot}); m.step(); return m.ents[0].ai.way; };
  assert(time(2, true) && !time(2, false) && !time(1, true), 'routes only for bots in Capture the flag');
}

for (const [name, fn] of [['routes', testRoutes], ['captures', testCaptures], ['only-when-needed', testOnlyWhenNeeded]]) { fn(); console.log('ok', name); }
