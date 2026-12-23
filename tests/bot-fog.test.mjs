// Bots see no further into fog, rain, storm or night than the player does, offline and online.
import fs from 'node:fs';
import {createMatch, matchWeather, fogSight, TICK_DT} from '../sim.js';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8'), sim = fs.readFileSync(new URL('../sim.js', import.meta.url), 'utf8');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const line = (src, a) => { const i = src.indexOf(a); assert(i >= 0, 'missing ' + a); return src.slice(i, src.indexOf('\n', i)).trim(); };
const seedFor = (arena, w) => { for (let s = 1; ; s++) if (matchWeather(arena, s) === w) return s; };

const tests = {
  'same-rules-online-and-offline'() {
    assert(line(html, 'function rollWeather(') === line(sim, 'function rollWeather('), 'rollWeather is the same');
    assert(line(html, 'const FOGSEE').match(/[.\d]+/)[0] === line(sim, 'const OUTDOOR').match(/FOGSEE = ([.\d]+)/)[1], 'FOGSEE is the same');
    assert(/seedWeatherRnd\(seed\) \{ return seededRnd\(\(seed \^ 0x57ea7e12\) >>> 0\)/.test(html), 'weather seed is mixed the same way');
    const names = [...html.matchAll(/\{name: '[^']+', indoor: (true|false)\}/g)].map(m => m[1] === 'false');
    names.forEach((out, a) => assert(out === [2, 3, 5].includes(a), 'outdoor map ' + a));
    assert(html.includes("if (weather === 'fog') { scene.fog.near = 4; scene.fog.far = Math.min(scene.fog.far, 48); }"), 'fog is 4 to 48');
    assert(html.includes('scene.fog.far = Math.min(scene.fog.far, 95); scene.fog.near = Math.min(scene.fog.near, 18);'), 'rain and storm are 18 to 95');
  },
  'how-far'() {
    const see = (a, w) => fogSight(a, seedFor(a, w));
    for (const a of [2, 3, 5]) {
      assert(Math.abs(see(a, 'fog') - 39.2) < .01, 'fog on map ' + a);
      for (const w of ['rain', 'storm']) assert(Math.abs(see(a, w) - 79.6) < .01, w + ' on map ' + a);
      for (const w of ['clear', 'snow', 'wind']) assert(see(a, w) === Infinity, w + ' on map ' + a);
    }
    for (const a of [0, 1, 4, 6, 7, 8]) for (let s = 1; s < 40; s++) assert(fogSight(a, s) === Infinity, 'indoor map ' + a);
  },
  // whole matches: nobody aims at someone beyond the fog, and in clear weather they still do
  'online-matches'() {
    const longest = (arena, w) => {
      const m = createMatch({seed: seedFor(arena, w), arena, mode: 0});
      let far = 0, kills = 0;
      ['Hex', 'Volt', 'Nova', 'Rook', 'Zap'].forEach((name, id) => m.addPlayer({id, name, bot: true}));
      for (let i = 0; i < 90 / TICK_DT; i++) {
        const was = m.ents.map(e => [e.x, e.y, e.z]);
        m.step(); // everyone may have moved a little since the bots looked
        // someone who just went through a portal is far away at once: the bots only see that in the next tick
        const hop = m.ents.filter((e, i) => Math.hypot(e.x - was[i][0], e.y - was[i][1], e.z - was[i][2]) > 5);
        for (const b of m.ents) if (b.alive && b.ai.tgt && b.ai.tgt.alive && !hop.includes(b) && !hop.includes(b.ai.tgt)) far = Math.max(far, Math.hypot(b.x - b.ai.tgt.x, b.y - b.ai.tgt.y, b.z - b.ai.tgt.z));
        kills += m.snapshotFor(-1).events.filter(e => e.kind === 1 && e.b !== 255).length;
      }
      return {far, kills};
    };
    for (const a of [2, 3, 5]) {
      const f = longest(a, 'fog'), c = longest(a, 'clear');
      assert(f.far < 41, `map ${a}: aimed ${f.far.toFixed(1)} m into the fog`);
      assert(f.kills > 0, `map ${a}: bots still fight in fog`);
      assert(c.far > 45, `map ${a}: clear weather sees far, ${c.far.toFixed(1)} m`);
    }
  },
  'hunter-sight'() {
    const huntSee = src => src.match(/HUNTSEE = (\d+)/)[1];
    assert(huntSee(html) === huntSee(sim), 'HUNTSEE is the same');
    assert(/map: huntTex[^}]*fog: false/.test(html), 'the outlines you see do not fade in fog');
    // online: two bots in fog, 45 m apart in a fixed spot
    const arena = 2, look = rare => {
      const m = createMatch({seed: seedFor(arena, 'fog'), arena, mode: 0});
      const b = m.addPlayer({id: 0, name: 'Nova', bot: true}), e = m.addPlayer({id: 1, name: 'Guest'});
      m.step(); m.map.boxes.length = 1; m.map.ramps.length = 0;
      Object.assign(b, {x: 0, y: 0, z: 0, rare: rare && {k: 'hunt', t: 9, dur: 12}}); Object.assign(e, {x: 32, y: 0, z: 32});
      b.ai.think = 0; b.ai.tgt = null; m.step();
      return b.ai.tgt === e;
    };
    assert(look(true), 'online: hunter sight finds a foe in the fog');
    assert(!look(false), 'online: without it the fog hides that foe');
  },
  // the offline bot code itself, with a fog of 4 to 48
  'offline'() {
    const a = html.indexOf('const GHOSTNEAR = 3.5;'), b = html.indexOf('  if (mode === 2 && b.team) ctfMust(b, dt);', a);
    assert(a > 0 && b > a, 'offline bot code');
    const run = new Function('ents', 'scene', `const skill = () => ({}), PERS = {}, foe = () => true, visible = () => true, mode = 0, evPhase = '', EVENTS = {}, arena = 2;\n${html.slice(a, b)}}\nreturn botThink;`);
    const ent = z => ({alive: true, pw: {}, inp: {}, ai: {think: 0, tgt: null}, pos: {z, distanceTo(o) { return Math.abs(this.z - o.z); }}});
    const scene = {fog: {near: 4, far: 48}}, me = ent(0), foe = ent(38), think = run([me, foe], scene);
    const look = z => { foe.pos.z = z; me.ai.think = 0; think(me, .016); return me.ai.tgt === foe; };
    assert(look(38), 'sees someone at 38 m');
    foe.pos.z = 41; me.ai.think = 9; think(me, .016);
    assert(me.ai.tgt === null, 'loses someone who runs into the fog at once');
    assert(!look(41), 'does not see someone at 41 m');
    me.rare = {k: 'hunt'};
    assert(look(41) && look(49), 'hunter sight sees through the fog');
    foe.pos.z = 49; me.ai.think = 9; think(me, .016);
    assert(me.ai.tgt === foe, 'and keeps that target');
    assert(!look(51), 'up to 50 m');
    me.rare = null;
    scene.fog.near = 35; scene.fog.far = 125;
    assert(look(80), 'clear weather: sees someone at 80 m');
  }
};
for (const [name, fn] of Object.entries(tests)) { fn(); console.log('ok  ' + name); }
