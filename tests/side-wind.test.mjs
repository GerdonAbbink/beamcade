// Orbital Dock side wind: the freight vents push you towards the middle, same rule offline and online.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMap, physics, TICK_DT} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const ent = (x, y, z, o = {}) => ({x, y, z, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, ground: true, dashCd: 0, pw: {}, inp: {fwd: 0, side: 0, jump: false, dash: false}, ...o});
const run = (map, e, secs, each) => { for (let i = 0; i < secs * 60; i++) { physics(map, e, TICK_DT); if (each) each(e); } };
const dock = seed => buildMap({seed, arena: 4, mode: 0});

function testOnlyDock() {
  for (let a = 0; a < 9; a++) assert(buildMap({seed: 1, arena: a}).jets.length === (a === 4 ? 4 : 0), 'side vent count on arena ' + a);
}
function testPushesOut() {
  const map = dock(5);
  for (const j of map.jets) {
    const e = ent(j.x + j.nx, 0, j.z); let top = 0;
    run(map, e, 8, q => { top = Math.max(top, q.vx * j.nx); });
    const gone = (e.x - j.x) * j.nx;
    assert(gone > 4 && gone < 10, 'hands off, the wind must slide you out and let go, went ' + gone);
    assert(top > 2 && top < 6, 'soft push on the floor, top speed ' + top);
    assert(Math.hypot(e.vx, e.vz) < .1, 'must come to rest after the wind');
  }
}
function testWalkAgainst() {
  const map = dock(5), j = map.jets.find(q => q.nx < 0), e = ent(j.x - 8, 0, j.z, {yaw: -Math.PI / 2});
  e.inp.fwd = 1; run(map, e, 2);
  assert(e.x > j.x - 1, 'you must be able to walk up to the vent, got ' + (j.x - e.x) + ' away');
}
function testJumpBoost() {
  const map = dock(5), j = map.jets.find(q => q.nx < 0);
  const jump = jets => { const e = ent(j.x - 1, 0, j.z, {yaw: Math.PI / 2, vx: -9.5}); e.inp.fwd = 1; e.inp.jump = true; run({...map, jets}, e, .1); e.inp.jump = false; run({...map, jets}, e, .5); return -e.vx; };
  assert(jump(map.jets) > jump([]) + 1, 'a jump with the wind must go faster');
  assert(jump(map.jets) < 14, 'but never past the wind speed');
}
function testOutside() {
  const map = dock(5), j = map.jets[0];
  for (const [x, y, z] of [[j.x + j.nx * 2, 0, j.z + 3], [j.x + j.nx * 11, 0, j.z], [-37.5, 3.5, j.z]]) {
    const e = ent(x, y, z); run(map, e, 1);
    assert(Math.hypot(e.x - x, e.z - z) < .01, 'no wind at ' + [x, y, z]);
  }
}
function testSameRule() {
  const read = f => fs.readFileSync(path.join(root, f), 'utf8');
  const cut = s => { const a = s.indexOf('const JET_LEN'); return s.slice(a, s.indexOf('\n}\n', a)); };
  const html = read('index.html'), sim = read('sim.js');
  assert(cut(html).length > 200 && cut(html) === cut(sim), 'jetAcc must be the same in index.html and sim.js');
  const spots = s => s.match(/jets\.push\(.*?\}\)/)[0];
  assert(spots(html) === spots(sim), 'vent spots must be the same in index.html and sim.js');
}

let failed = 0;
for (const [name, fn] of [['only-dock', testOnlyDock], ['pushes-out', testPushesOut], ['walk-against', testWalkAgainst], ['jump-boost', testJumpBoost], ['outside', testOutside], ['same-rule', testSameRule]]) {
  try { fn(); console.log('ok  ' + name); } catch (e) { failed++; console.error('fail  ' + name + ': ' + e.message); }
}
if (failed) process.exit(1);
