// Map and phone UI fixes: skate banks stay solid, kitchen corners have one pad, rooftop poles stand on the floor,
// pinball pads sit clear of the bumper ramps, phone Customize keeps night beside the map type, and wall signs fit.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMap, physics, TICK_DT, RAD} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sim = fs.readFileSync(path.join(root, 'sim.js'), 'utf8');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const ent = o => ({y: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, ground: true, dashCd: 0, pw: {}, prtCd: 0, inp: {fwd: 0, side: 0, jump: false, dash: false}, ...o});

function testSkateBanks() {
  for (let i = 1; i <= 8; i++) {
    const map = buildMap({seed: i * 7919, arena: 5, mode: 0}), label = `seed ${i * 7919}`;
    const fills = map.boxes.filter(b => b.min[1] === 0 && ((Math.abs(b.z) > 36 && Math.abs(b.z) < 39 && b.w > 70 && b.d < 4 && b.max[1] > 3) || (Math.abs(b.x) > 36 && Math.abs(b.x) < 38 && b.d > 14 && b.d < 20 && b.w > 3 && b.w < 5 && b.max[1] > 1.5)));
    assert(fills.length === 4, `${label}: skate banks need a solid fill under each deck, got ${fills.length}`);
    const ramp = map.ramps.find(r => r.axis === 'z' && r.h >= 3.5 && r.a1 > 0);
    const inside = ent({x: 0, y: .2, z: (ramp.a0 + ramp.a1) / 2});
    physics(map, inside, TICK_DT);
    assert(inside.z < ramp.a0 - RAD + .05 || inside.z > ramp.a1 + RAD - .05 || inside.y > 1, `${label}: still inside the long ramp at ${inside.x.toFixed(2)}, ${inside.y.toFixed(2)}, ${inside.z.toFixed(2)}`);
    const side = ent({x: 33.5, z: 31});
    for (let n = 0; n < 180; n++) { side.yaw = Math.atan2(side.x, side.z - 31); side.inp.fwd = 1; physics(map, side, TICK_DT); }
    assert(side.x > 32.4 && side.y < .2, `${label}: walked into the ramp side, ended at ${side.x.toFixed(2)}, ${side.y.toFixed(2)}, ${side.z.toFixed(2)}`);
  }
  assert(/solid bank under a coping deck/.test(html) && /long - \(f % 2 \? \.08 : 0\)/.test(html), 'skatepark draws solid banks and inset walls');
}

function testKitchenPads() {
  for (let i = 1; i <= 8; i++) {
    const map = buildMap({seed: i * 7919, arena: 7, mode: 0}), corners = map.pads.filter(p => Math.abs(p.x) > 20);
    assert(map.pads.length === 4 && corners.length === 2, `seed ${i * 7919}: kitchen should have one pad in each worktop corner`);
    for (const p of corners) {
      assert(Math.abs(p.dx) === 1 && p.dz === 0, `seed ${i * 7919}: corner pad at ${p.x}, ${p.z} must aim at the side worktop`);
      const e = ent({x: p.x, z: p.z}); let flew = false, n = 0;
      while (n++ < 220) { physics(map, e, TICK_DT); if (!e.ground) flew = true; else if (flew) break; }
      assert(flew && Math.abs(e.y - 5) < .1, `seed ${i * 7919}: corner pad drops you at height ${e.y.toFixed(1)}`);
    }
    for (let a = 0; a < corners.length; a++) for (let b = a + 1; b < corners.length; b++) {
      assert(Math.hypot(corners[a].x - corners[b].x, corners[a].z - corners[b].z) > 4, 'kitchen corner pads overlap');
    }
  }
}

function testRooftops() {
  assert(/roofBox\(\.18, ROOF_CABLE - \.12, \.18, s \* mx, \.1, gz \+ \.2\)/.test(html), 'gondola poles must stand on the floor');
  assert(/tarTop = h - \.1/.test(html) && /sit above the roof slab/.test(html), 'roof pads must sit off the tar');
  for (let i = 1; i <= 24; i++) {
    const map = buildMap({seed: i * 7919, arena: 3, mode: 0});
    for (const [px, pz] of [[14, 9.2], [-14, 9.2], [17.5, 9.2], [-17.5, 9.2]]) {
      for (const [x, z, w, d] of map.cover.walls) {
        const dx = Math.max(Math.abs(x - px) - w / 2, 0), dz = Math.max(Math.abs(z - pz) - d / 2, 0);
        assert(Math.hypot(dx, dz) >= 1.1, `seed ${i * 7919}: cover at ${x}, ${z} sits on a gondola pole`);
      }
    }
  }
}

function testPinballPads() {
  for (let i = 1; i <= 8; i++) {
    const map = buildMap({seed: i * 7919, arena: 6, mode: 0});
    for (const p of map.pads.filter(q => Math.abs(q.x) > 5)) {
      const covered = map.ramps.some(r => {
        const a = r.axis === 'x' ? p.x : p.z, c = r.axis === 'x' ? p.z : p.x;
        return c >= r.c0 && c <= r.c1 && a >= Math.min(r.a0, r.a1) && a <= Math.max(r.a0, r.a1);
      });
      assert(!covered, `seed ${i * 7919}: ramp covers the pad at ${p.x}, ${p.z}`);
      const e = ent({x: p.x, z: p.z}); let flew = false, n = 0, z0 = p.z;
      while (n++ < 40) { physics(map, e, TICK_DT); if (!e.ground) flew = true; }
      assert(flew && Math.abs(e.z - z0) > 1, `seed ${i * 7919}: pad at ${p.x}, ${p.z} did not launch`);
    }
  }
}

function testPhoneRow() {
  const cssFrom = html.indexOf('/* phone layout (G'), css = html.slice(cssFrom, html.indexOf('</style>', cssFrom));
  assert(/#menu #pCustom #nightRow\{grid-column:1;grid-row:2\}/.test(css), 'phone night row stays on row 2');
  assert(/#menu #pCustom :is\(#themeRow,#wxRow\)\{grid-column:2;grid-row:2\}/.test(css), 'phone map type stays beside night on row 2');
  assert(html.includes(`const PHONE = matchMedia('(max-height:519px) and (min-width:680px)')`), 'phone layout stays landscape-only');
}

function testWallSigns() {
  assert(!/ONE BEAM\. ONE HIT\./.test(html), 'the clipped Neon slogan must be gone');
  assert(/wallSign\('BEAMCADE', -39\.9, 0, T\.s1, true\), wallSign\('NEON', 39\.9, Math\.PI, T\.s2, true\)/.test(html), 'Neon keeps BEAMCADE on one wall and NEON on the other');
  assert(/const fit = \(px, max\)/.test(html) && /measureText\(text\)\.width > max/.test(html), 'wallSign must shrink text that would clip');
  const signs = [...html.matchAll(/wallSign\((['"])(.*?)\1/g)].map(m => m[2]);
  assert(signs.includes('NEON') && signs.includes('BEAMCADE') && signs.includes("NO MAN'S LAND") && signs.includes('ORBITAL DOCK') && signs.includes('PLAY TIME'), 'every map still has its wall signs');
  assert(/g\.fillText\('BEAMCADE', w \* \(i \* 2 \+ 1\) \/ 6/.test(html), 'skatepark banners keep the short BEAMCADE word');
  assert(sim.includes('p.pads.push([sx * 25.5, sz * 25.5, sx, 0, 18, 8, k + 1])'), 'sim.js kitchen pad matches the page');
}

let failed = 0;
for (const [name, fn] of [['skate-banks', testSkateBanks], ['kitchen-pads', testKitchenPads], ['rooftops', testRooftops], ['pinball-pads', testPinballPads], ['phone-row', testPhoneRow], ['wall-signs', testWallSigns]]) {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
