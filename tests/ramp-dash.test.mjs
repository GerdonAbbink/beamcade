// Dashing or jumping up a ramp must keep your speed, same rule offline and online.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMap, physics, TICK_DT} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
// start a little way up a ramp at speed v, looking up it (turned by off), and return the lowest speed along the ramp on the way up
function climb(map, r, v, off, btn) {
  const up = Math.sign(r.a1 - r.a0), t0 = .1, a = r.a0 + (r.a1 - r.a0) * t0, c = (r.c0 + r.c1) / 2, onX = r.axis === 'x';
  const yaw = Math.atan2(onX ? -up : 0, onX ? 0 : -up) + off;
  const e = {x: onX ? a : c, y: r.h * t0, z: onX ? c : a, vx: -Math.sin(yaw) * v, vy: 0, vz: -Math.cos(yaw) * v, yaw, pitch: 0, ground: true, dashCd: 0, pw: {}, inp: {fwd: 1, side: 0, jump: false, dash: false}};
  if (btn) e.inp[btn] = true;
  let low = Infinity;
  for (let i = 0; i < 60; i++) {
    physics(map, e, TICK_DT); e.inp.jump = false;
    const t = ((onX ? e.x : e.z) - r.a0) / (r.a1 - r.a0), side = onX ? e.z : e.x;
    if (t > .8 || side < r.c0 || side > r.c1) break;
    low = Math.min(low, (onX ? e.vx : e.vz) * up);
  }
  return low;
}
function onEveryRamp(btn, v, min) {
  let n = 0;
  for (let arena = 0; arena < 8; arena++) for (let seed = 1; seed <= 4; seed++) {
    const map = buildMap({seed, arena, mode: 0});
    for (const r of map.ramps) for (const off of [0, .4, -.4]) {
      if (climb(map, r, v, off, null) < 1) continue; // something else stands on this ramp: you can't even run up it
      const low = climb(map, r, v, off, btn); n++;
      assert(low > min, `${btn} at ${v} on arena ${arena} seed ${seed}, turned ${off}: speed fell to ${low.toFixed(2)}`);
    }
  }
  assert(n > 300, 'too few ramps tried: ' + n);
}
// run straight at every ramp from the floor: you must reach the top, with nothing standing in the way
function testReachTop() {
  for (let arena = 0; arena < 8; arena++) for (let seed = 1; seed <= 12; seed++) {
    const map = buildMap({seed, arena, mode: 0});
    for (const r of map.ramps) for (const side of [.2, .5, .8]) {
      const up = Math.sign(r.a1 - r.a0), a = r.a0 - up, c = r.c0 + (r.c1 - r.c0) * side, onX = r.axis === 'x';
      const e = {x: onX ? a : c, y: 0, z: onX ? c : a, vx: 0, vy: 0, vz: 0, yaw: Math.atan2(onX ? -up : 0, onX ? 0 : -up), pitch: 0, ground: true, dashCd: 0, pw: {}, inp: {fwd: 1, side: 0, jump: false, dash: false}};
      let top = 0;
      for (let i = 0; i < 150; i++) { physics(map, e, TICK_DT); top = Math.max(top, e.y); }
      assert(top > r.h - .05, `arena ${arena} seed ${seed}: stuck at ${top.toFixed(2)} on a ${r.h} high ramp along ${r.axis}`);
    }
  }
}
function testSameRule() {
  const cut = f => { const s = fs.readFileSync(path.join(root, f), 'utf8'), a = s.indexOf('function collide('); return s.slice(s.indexOf('rampTop(r, ', s.indexOf('RAD * .5', a) - 60), s.indexOf('\n}\n', a)); };
  const norm = s => s.replace(/map\.(ramps|boxes)/g, '$1').replace(/\be\.pos\.([xyz])/g, 'e.$1').replace(/\be\.vel\.([xyz])/g, 'e.v$1');
  const html = norm(cut('index.html')), sim = norm(cut('sim.js'));
  assert(html.length > 300 && html === sim, 'ramp landing in collide() must be the same in index.html and sim.js');
}

let failed = 0;
for (const [name, fn] of [['dash-from-run', () => onEveryRamp('dash', 9.5, 8)], ['fast-jump', () => onEveryRamp('jump', 18, 8)], ['reach-top', testReachTop], ['same-rule', testSameRule]]) {
  try { fn(); console.log('ok  ' + name); } catch (e) { failed++; console.error('fail  ' + name + ': ' + e.message); }
}
if (failed) process.exit(1);
