// Rooftops fan wind: soft lift over the AC fans, a steady bob at the top, same rule offline and online.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMap, physics, TICK_DT} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const ent = (x, y, z, o = {}) => ({x, y, z, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, ground: false, dashCd: 0, pw: {}, inp: {fwd: 0, side: 0, jump: false, dash: false}, ...o});
const run = (map, e, secs, each) => { for (let i = 0; i < secs * 60; i++) { physics(map, e, TICK_DT); if (each) each(e, i / 60); } };
const roof = seed => buildMap({seed, arena: 3, mode: 0});

function testOnlyRooftops() {
  for (let a = 0; a < 9; a++) assert(buildMap({seed: 1, arena: a}).vents.length === (a === 3 ? 8 : a === 7 ? 2 : 0), 'fan count on arena ' + a);
}
function testLiftAndBob() {
  const map = roof(5);
  for (const v of map.vents) {
    const e = ent(v.x, v.y, v.z);
    let maxV = 0, lo = 99, hi = 0, turns = 0, last = 0;
    run(map, e, 20, (q, t) => {
      maxV = Math.max(maxV, q.vy);
      if (t < 8) return;
      lo = Math.min(lo, q.y); hi = Math.max(hi, q.y);
      if (Math.sign(q.vy) !== last) { turns++; last = Math.sign(q.vy); }
    });
    assert(maxV < 5, 'lift must be softer than a jump, got ' + maxV);
    assert(lo > v.y + 2.4 && hi < v.y + 3.6, 'hover band ' + lo + '..' + hi);
    assert(hi - lo > .6 && turns >= 6, 'must keep bobbing, range ' + (hi - lo) + ' turns ' + turns);
  }
}
function testRunOnStaysAndLeaves() {
  const map = roof(5), v = map.vents[0];
  const e = ent(v.x, v.y, v.z, {vx: 2});
  run(map, e, 10);
  assert(e.y > v.y + 2, 'a slow walk onto the fan, hands off, must hold you there');
  e.inp.fwd = 1;
  run(map, e, 4);
  assert(e.y < v.y + .1, 'walking away must drop you out of the wind');
}
function testFallIn() {
  const map = roof(5), v = map.vents[0], e = ent(v.x, 14, v.z);
  run(map, e, 12);
  assert(e.y > v.y + 2.4 && e.y < v.y + 3.6, 'falling in must settle at the top, got ' + e.y);
}
function testSameRule() {
  const cut = f => { const s = fs.readFileSync(path.join(root, f), 'utf8'), a = s.indexOf('const VENT_R'); return s.slice(a, s.indexOf('\n}\n', a)); };
  assert(cut('index.html').length > 200 && cut('index.html') === cut('sim.js'), 'ventAcc must be the same in index.html and sim.js');
}

let failed = 0;
for (const [name, fn] of [['only-rooftops', testOnlyRooftops], ['lift-bob', testLiftAndBob], ['stay-leave', testRunOnStaysAndLeaves], ['fall-in', testFallIn], ['same-rule', testSameRule]]) {
  try { fn(); console.log('ok  ' + name); } catch (e) { failed++; console.error('fail  ' + name + ': ' + e.message); }
}
if (failed) process.exit(1);
