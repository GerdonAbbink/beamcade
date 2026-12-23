// After a spawn nobody walks, jumps or dashes until the spawn animation is done (0.8 s, same as shooting), offline and online.
import fs from 'node:fs';
import {createMatch, TICK_DT, SPAWNLOCK, BTN_JUMP, BTN_DASH} from '../sim.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

for (const buttons of [0, BTN_JUMP, BTN_DASH]) {
  const match = createMatch({seed: 5, arena: 0, mode: 0});
  const e = match.addPlayer({id: 0, name: 'A', bot: false}), at = {x: e.x, z: e.z}, wait = Math.ceil(SPAWNLOCK / TICK_DT);
  let seq = 0, top = e.y;
  const go = n => { for (let i = 0; i < n; i++) { match.applyInput(0, {seq: ++seq, fwd: 1, side: 0, buttons, yaw: e.yaw, pitch: 0, ping: 0}); match.step(); top = Math.max(top, e.y); } };
  const y0 = e.y;
  go(wait - 2);
  assert(e.lock > 0 && Math.hypot(e.x - at.x, e.z - at.z) < 1e-6 && top <= y0 + 1e-6 && !e.dashCd, 'stands still after a spawn, buttons ' + buttons);
  go(15);
  assert(buttons === BTN_JUMP ? top > y0 + .5 : Math.hypot(e.x - at.x, e.z - at.z) > .5, 'held keys work right after, buttons ' + buttons);
}

const html = read('index.html'), mp = read('mp-client.js');
assert(/if \(e\.still > 0\) physicsStill\(e, h\); else physics\(e, h\);/.test(html), 'offline: same rule for you and bots');
assert(/e\.lock = e\.still = SPAWNLOCK/.test(html), 'offline: as long as no shooting');
assert(/e\.lock = SPAWNLOCK; e\.still = 0;/.test(html), 'you can run at GO');
assert(/if \(lock > 0\) \{ fwd = side = 0; buttons &= ~\(BTN_JUMP \| BTN_DASH\); \}/.test(mp), 'online: your screen waits too, so nothing jumps back');
console.log('ok  spawn-still');
