// The rules of an online room (night, bot skill, teams, theme) go from the host to every guest, and the match plays by them.
import fs from 'node:fs';
import {MUTATORS, TUNE, tuneOf, dirOf, EYE, HEAD_Y, cleanRules, clampRoundLen, buildMap, hillAt, ROOM_RULES, TICK_DT, SPAWNLOCK, createMatch, matchEvent, EVENTS, ROOM_THEMES, SK, CTF_BOTS} from '../sim.js';
import {aimHelp} from '../mp-sync.js';
import {HostMatch, P2PHost, mpMatchXp} from '../p2p.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const same = (a, b, msg) => assert(JSON.stringify(a) === JSON.stringify(b), msg + ': ' + JSON.stringify(a));
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), html = read('index.html');

// wrong or missing values give the normal game
const normal = {night: null, diff: 1, theme: null, teams: 2, size: 0, beam: 1.1, resp: 1.4, shield: 3, lives: 3, back: 20, hill: true, mut: 'none', heads: false, dash: 2.2, power: 'all', event: 'chance', zone: true, press: 'normal'};
for (const junk of [undefined, null, 5, 'x', [], {night: 1, diff: 3, theme: '__proto__', teams: 9, size: -1}, {diff: '2', teams: NaN}]) same(cleanRules(0, junk), normal, 'junk');
assert(cleanRules(1, {teams: 4, size: 4}).size === 2 && cleanRules(1, {teams: 3, size: 4}).size === 2 && cleanRules(1, {teams: 2, size: 4}).size === 4, 'never more than 8 seats');
assert(cleanRules(2, {teams: 4, size: 3}).teams === 2, 'capture the flag has 2 teams');
assert(cleanRules(0, {size: 3}).size === 0, 'no team size without teams');

// team sizes: bots fill every seat, friends take a bot's seat, and a seat that comes free gets a bot again
const count = h => { const n = {}; for (const e of h.match.ents) n[e.team] = (n[e.team] || 0) + 1; return n; };
for (const [mode, teams, size] of [[1, 2, 1], [1, 2, 3], [1, 2, 4], [1, 3, 2], [1, 4, 2], [1, 4, 1], [2, 2, 2]]) {
  const h = new HostMatch({seed: 3, mode, bots: false, maxBots: 0, rules: {teams, size}}), want = {};
  for (let t = 1; t <= teams; t++) want[t] = size;
  same(count(h), want, `${teams} teams of ${size}`);
  h.addGuest('a', 'A'); same(count(h), want, 'with a friend');
  h.removeGuest('a'); same(count(h), want, 'friend left');
}
const full = new HostMatch({seed: 3, mode: 1, rules: {teams: 2, size: 1}});
for (let i = 0; i < 7; i++) assert(full.addGuest('g' + i, 'G'), 'friend ' + i + ' fits');
assert(!full.addGuest('g8', 'G') && !full.match.ents.some(e => e.bot), '8 people, no bots');
same(count(full), {1: 4, 2: 4}, 'more friends than seats: even teams');
assert(new HostMatch({seed: 1, mode: 0, maxBots: 3, rules: {size: 4}}).match.ents.length === 4, 'other modes: the number of bots');
assert(new HostMatch({seed: 1, mode: 1, maxBots: 3}).match.ents.length === 4, 'no rules: the number of bots');

// what the host picks is what a guest gets, also in the next round
{
  const host = new P2PHost({code: 'BEAM-TEST', name: 'Ada', mode: 1, arena: 0, maxBots: 0, bots: false, rules: {night: true, diff: 2, theme: 'lava', teams: 4, size: 2}}), sent = [];
  host.ws = {readyState: 1, send: s => sent.push(JSON.parse(s)), close() {}}; host.connected = true;
  assert(host.bots, 'the room list says there are bots');
  await host._onGuest({id: 'g', name: 'G'});
  const last = () => sent.filter(m => m.t === 'relay' && m.json.t === 'welcome').pop().json.rules;
  same(cleanRules(1, last()), {...normal, night: true, diff: 2, theme: 'lava', teams: 4, size: 2}, 'guest gets the rules');
  host.nextRound({mode: 0, arena: 1, maxBots: 0, rules: {night: false, diff: 0}});
  assert(last().night === false && last().diff === 0, 'new rules in the next round');
  assert(!host.game.match.ents.some(e => e.bot), 'and no bots');
}

// night: the pick of the host wins over the dice of the lights event, and the event itself still comes
for (let s = 1; s < 300; s++) for (const night of [true, false]) {
  const e = matchEvent(1, 0, s, night);
  assert(e.night === night && e.live === matchEvent(1, 0, s).live, 'host pick wins');
  assert(matchEvent(3, 0, s, night).night === night && !matchEvent(3, 0, s).night, 'other maps: day without a pick');
}

// bot skill: hard bots beat easy ones, over the same matches. 24 matches: with 6, normal and hard were only 2 kills apart, so any map change could flip it
const kills = diff => { let n = 0; for (let seed = 1; seed <= 24; seed++) { const m = createMatch({seed, mode: 0, matchLen: 90, rules: {diff}}); for (let i = 0; i < 6; i++) m.addPlayer({id: i, bot: true}); for (let i = 0; i < 60 * 60; i++) m.step(); n += m.ents.reduce((a, e) => a + e.score, 0); } return n; };
const [easy, mid, hard] = [0, 1, 2].map(kills);
assert(easy < mid && mid < hard, `kills per skill: ${easy}, ${mid}, ${hard}`);
assert(SK.length === 3 && CTF_BOTS.length === 3, '3 skills');
const ctf = html.match(/const CTF = (\[[\s\S]*?\]);/)[1];
same(CTF_BOTS, new Function('return ' + ctf)(), 'flag bots the same as offline');
for (const [d, xp] of [[0, 75], [1, 85], [2, 95]]) assert(mpMatchXp({mode: 0, score: 0, style: 0, won: true, diff: d}) === xp, 'XP per skill');

// Advanced: each choice does what it says
const near = (a, b, msg) => assert(Math.abs(a - b) < .05, `${msg}: ${a}, not ${b}`);
const secs = (m, until) => { let n = 0; while (!until() && n < 9000) { m.step(); n++; } return n * TICK_DT; };
const duel = (mode, rules, opt) => { const m = createMatch({seed: 5, mode, matchLen: 300, ...opt, rules}); m.addPlayer({id: 0}); m.addPlayer({id: 1}); return m; };
for (const beam of ROOM_RULES.beam) { const m = duel(0, {beam}), e = m.ents[0]; secs(m, () => e.lock <= 0); e.pitch = 1.5; m.fire(e, {x: 0, y: 1, z: 0}); near(secs(m, () => e.charge >= 1), beam, 'recharge'); }
for (const shield of ROOM_RULES.shield) { const m = duel(0, {shield}), e = m.ents[0]; near(secs(m, () => e.prot <= 0), SPAWNLOCK + shield, 'spawn shield'); }
const shoot = (m, k, v) => { v.prot = 0; k.lock = 0; k.charge = 1; k.x = 0; k.z = 30; k.y = v.y = 60; v.x = 0; v.z = 25; m.fire(k, {x: 0, y: -.03, z: -1}); assert(!v.alive, 'hit'); };
for (const resp of ROOM_RULES.resp) { const m = duel(0, {resp}), [k, v] = m.ents; shoot(m, k, v); near(secs(m, () => v.alive), resp, 'respawn'); }
for (const lives of ROOM_RULES.lives) { const m = duel(3, {lives}), [k, v] = m.ents; for (let i = 1; i <= lives; i++) { assert(!v.out && v.lives === lives - i + 1, 'lives left'); shoot(m, k, v); if (i < lives) secs(m, () => v.alive); } assert(v.out, lives + ' lives, then out'); }
for (const back of ROOM_RULES.back) { const m = duel(0, {back}), e = m.ents[0], it = m.map.items[0]; e.x = it.x; e.y = it.y; e.z = it.z; m.step(); assert(it.t > 0, 'taken'); e.x = e.z = 0; e.y = 50; near(secs(m, () => { e.y = 50; return it.t <= 0; }), back, 'power-up back'); }
for (const hill of [true, false]) {
  const m = createMatch({seed: 9, mode: 4, matchLen: 300, rules: {hill}}), seen = [];
  for (let i = 0; i < 60 * 110; i++) { m.step(); if (m.hill !== seen[seen.length - 1]) seen.push(m.hill); }
  assert(hill ? seen.length === 6 : seen.length === 1, (hill ? 'hill moves every 20 s' : 'hill stays') + ': ' + seen.length);
  // a guest works out the same spots from the seed alone
  if (hill) { const hills = buildMap({seed: 9, arena: 0, mode: 4}).hills; seen.forEach((h, n) => { const g = hills[hillAt(9, n, hills.length)]; assert(g.x === h.x && g.z === h.z, 'guest knows hill ' + n); }); }
}
assert([90, 180, 300].every(n => clampRoundLen(n) === n) && clampRoundLen(299) === 180, 'round lengths');

// dash: off, normal or fast, for the host and for a guest who guesses ahead
for (const dash of ROOM_RULES.dash) {
  const m = duel(0, {dash}), guest = duel(0, {dash}), e = m.ents[0], g = guest.ents[0]; const at = []; let was = 0;
  secs(m, () => e.alive && e.lock <= 0 && m.tick > 60); e.vx = e.vz = 0; Object.assign(g, {x: e.x, y: e.y, z: e.z, vx: 0, vy: e.vy, vz: 0, yaw: e.yaw, ground: e.ground});
  guest.syncToTick(m.tick);
  for (let i = 0; i < 60 * 9; i++) {
    m.queueInput(0, {seq: i + 1, fwd: 0, side: 0, buttons: 2, yaw: e.yaw, pitch: 0}); g.inp.dash = true; m.step(); guest.predictLocal(g);
    assert(Math.hypot(e.x - g.x, e.y - g.y, e.z - g.z) < .01, 'guest guesses the dash');
    if (e.dashCd > was + .5) at.push(i); was = e.dashCd;
  }
  if (!dash) assert(!at.length, 'no dash'); else near((at.at(-1) - at[0]) / (at.length - 1) * TICK_DT, dash, 'time between two dashes');
}

// headshots only: a body stops the beam and nobody is hurt, a shield stays whole, a head counts. The nuke still kills
{
  const shot = (rules, y, prep) => {
    const m = duel(0, rules), [k, v] = m.ents; v.prot = 0; k.lock = 0; k.charge = 1; k.x = v.x = 0; k.y = v.y = 60; k.z = 30; v.z = 15; if (prep) prep(k, v);
    const d = [0, y - EYE, -15], l = Math.hypot(...d), r = m.fire(k, {x: 0, y: d[1] / l, z: d[2] / l}); return {m, k, v, r};
  };
  assert(!shot({}, .9).v.alive && !shot({}, HEAD_Y).v.alive, 'normal: body and head');
  const body = shot({heads: true}, .9, (k, v) => { v.pw.shield = true; });
  assert(body.v.alive && body.v.pw.shield && body.r.hit === null && Math.abs(body.r.end.z - 15) < 1, 'a body stops the beam, no more');
  assert(!shot({heads: true}, HEAD_Y).v.alive, 'head');
  assert(shot({heads: true}, .9, k => { k.rare = {k: 'rail', t: 9}; }).v.alive && !shot({heads: true}, HEAD_Y, k => { k.rare = {k: 'rail', t: 9}; }).v.alive, 'Railstorm needs a head too');
  assert(!shot({heads: true}, .9, (k, v) => { k.rare = {k: 'nuke', n: 1}; v.z = 25; }).v.alive, 'nuke');
  // big heads: a bigger body and a bigger head
  const edge = HEAD_Y + .55;
  assert(shot({heads: true}, edge).v.alive && !shot({heads: true, mut: 'heads'}, edge).v.alive, 'big heads');
  // bots aim at the head
  const n = heads => { let n = 0; for (let seed = 1; seed <= 4; seed++) { const m = createMatch({seed, mode: 0, matchLen: 90, rules: {heads}}); for (let i = 0; i < 6; i++) m.addPlayer({id: i, bot: true}); for (let i = 0; i < 3600; i++) m.step(); n += m.ents.reduce((a, e) => a + e.score, 0); } return n; }, all = n(false), only = n(true);
  assert(only > all * .3 && only < all, `bot kills ${all}, headshots only ${only}`);
  // phone aim help turns to the head, only from close by
  const map = {boxes: [], ramps: []}, o = {x: 0, y: EYE, z: 0}, foe = [{x: 0, y: 0, z: -30}], tune = tuneOf(cleanRules(0, {heads: true})), help = yaw => aimHelp(map, o, yaw, Math.atan2(HEAD_Y - EYE, 30), foe, tune);
  assert(!help(0) && help(.018) && Math.abs(help(.018).yaw) < .001 && !help(.03), 'aim help');
}

// mutators: each changes one thing, for the host and in the guess of a guest
{
  const tune = mut => tuneOf(cleanRules(0, {mut}));
  same(tuneOf(cleanRules(0, null)), TUNE, 'none');
  for (const k in MUTATORS) assert(JSON.stringify(tune(k)) !== JSON.stringify(TUNE), k);
  assert(duel(0, {mut: 'charge', beam: 1.6}).recharge === .45 && duel(5, {mut: 'charge', dash: 0}).tune.dash === 2.2, 'quick charge wins, a race stays normal');
  const run = (mut, act) => { const m = duel(0, {mut}), g = duel(0, {mut}), e = m.ents[0], q = g.ents[0]; secs(m, () => m.tick > 60); for (const w of [m.map, g.map]) { w.boxes = w.boxes.filter(b => b.max[1] <= 0); w.ramps.length = w.movers.length = w.portals.length = 0; } // only the floor and the pads
    for (const x of [e, q]) { x.x = x.z = 0; x.y = 0; x.vx = x.vy = x.vz = 0; x.ground = true; x.yaw = 0; } g.syncToTick(m.tick); let top = 0, fast = 0;
    for (let i = 0; i < 150; i++) { act(m, e, i); act(g, q, i, true); m.step(); g.predictLocal(q); top = Math.max(top, e.y); fast = Math.max(fast, Math.hypot(e.vx, e.vz)); if (act.guess !== false) assert(Math.hypot(e.x - q.x, e.y - q.y, e.z - q.z) < .01, mut + ': guest guesses right'); }
    return {top, fast}; };
  const jump = (m, e, i) => { e.inp.jump = i === 5; }, walk = (m, e) => { e.inp.fwd = 1; if (e.z < -30) e.z += 40; };
  assert(run('gravity', jump).top > run('none', jump).top * 1.8, 'low gravity');
  assert(run('speed', walk).fast > 14 && run('none', walk).fast < 10, 'double speed');
  const pad = (m, e, i) => { if (!i) { const p = m.map.pads[0]; e.x = p.x; e.z = p.z; } };
  assert(run('pads', pad).top > run('none', pad).top * 1.6, 'super pads');
  const rail = (m, e, i, guest) => { if (i === 5 && !guest) m.fire(e, dirOf(0, -1.5)); }; rail.guess = false;
  assert(run('rails', rail).top > run('none', rail).top * 1.8, 'mega rail jumps');
}

// the page has the same choices, and tells the players what changed
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert(i >= 0 && j > i, 'found ' + a); return html.slice(i, j); };
const page = new Function('EVENTS', cut('const PLAYMODES', 'let adv =').replace(/const oddRoom[^\n]*/, '') + cut('const segRow', '// draw again') + 'return {ADV, MUTKEYS, advSend, advChanged, advText, advClean, advTab, advHTML, advTap, PRESETS, presetsFor, presetOn, presetTap};')(EVENTS);
same(page.ADV.map(a => a.k).sort(), Object.keys(ROOM_RULES).sort(), 'same rules');
for (const a of page.ADV) { assert(a.normal === ROOM_RULES[a.k][0], a.k + ' normal'); same(a.list.map(c => c[0]).filter(v => v !== 'today').sort(), [...ROOM_RULES[a.k]].sort(), a.k + ' choices'); assert(a.list.every(c => c[0] === a.normal || c[0] === 'today' || c[2]), a.k + ': players can read it'); }
assert(page.advText(page.advClean(null), 0) === '' && page.advText({beam: .45, lives: 1}, 0) === 'Fast beam' && page.advText({beam: .45, lives: 1}, 3) === 'Fast beam · 1 life', 'text');
assert(page.advTab({beam: 1.6}, 0) === 'Advanced (1)' && page.advTab({beam: 1.6}, 0, 0, true) === 'Advanced', 'count on the tab');
same(page.advClean({beam: 7, hill: 'false', lives: 5}), page.advClean({lives: 5}), 'a bad saved value');
assert(!page.advHTML({}, 0, 0, true).includes('data-k') && !page.advHTML({}, 5).includes('data-k'), 'public room and rail race: nothing to pick');
// rules that only fit some maps, or that another rule switches off: no row, not counted, not told
const rows = (r, m, map) => [...page.advHTML(page.advClean(r), m, map).matchAll(/data-k="(\w+)"/g)].map(q => q[1]), has = (k, r, m, map) => rows(r, m, map).includes(k);
assert(!has('event', {}, 0, 0) && has('event', {}, 0, 1) && has('event', {}, 0, 8) && !has('press', {}, 0, 1) && has('press', {}, 0, 8), 'event and press only on their maps');
assert(!has('event', {press: 'off'}, 0, 8) && has('event', {press: 'off'}, 0, 1), 'no press, no box event to pick');
assert(!has('back', {power: 'off'}, 0, 0) && has('back', {power: 'common'}, 0, 0), 'no power-ups, no time to pick');
assert(!has('zone', {}, 2, 0) && [0, 1, 3, 4].every(m => has('zone', {}, m, 0)), 'no zone in capture the flag');
const all = {power: 'off', back: 10, event: 'always', zone: false, press: 'off'};
assert(page.advText(all, 0, 8) === 'No power-ups · No closing zone · No press, no boxes' && page.advText(all, 2, 1) === 'No power-ups · Big event for sure' && page.advTab(all, 0, 0) === 'Advanced (2)', 'only what counts: ' + page.advText(all, 0, 8));
for (const f of ['chalAdd', 'chalMark', 'trialAdd', 'earn', 'stat']) assert(new RegExp('function ' + f + '\\([^)]*\\) \\{\\s*if \\(oddRoom\\(\\)\\) return;').test(html), f + ' skips rooms with changed rules');

// presets: one tap sets all the rules, the room takes them, and the button of the rules you have is lit
{
  const tap = (k, r, s, m = 0, map = 1) => page.advTap({target: {closest: () => ({dataset: {k: 'preset', v: k}})}}, r, m, map, s), lit = (r, s, m = 0, map = 1) => (page.presetOn(r, m, map, s) || {}).k;
  same(page.PRESETS.map(p => p.name), ['Classic', 'Duel', 'Sniper', 'Party', 'Moon'], 'names');
  for (const m of [0, 1, 2, 3, 4]) for (let map = 0; map < 9; map++) for (const p of page.presetsFor(m)) {
    const r = page.advClean({lives: 5, dash: 0, zone: false, back: 10, mut: 'pads'}), s = {cap: 6, bots: 3};
    assert(tap(p.k, r, s, m, map) && lit(r, s, m, map) === p.k, `${p.k} is lit, mode ${m} map ${map}`);
    same(r, page.advClean(p.rules), p.k + ' clears the old rules');
    const c = cleanRules(m, r); for (const k in ROOM_RULES) assert(c[k] === r[k], p.k + ': the room takes ' + k);
    assert(page.advHTML(r, m, map, false, s).includes(`data-v="${p.k}" aria-pressed="true"`), p.k + ' button');
  }
  assert(![1, 2].some(m => page.presetsFor(m).some(p => p.k === 'duel')), 'no duel with teams: bots fill the seats');
  const r = page.advClean(null), s = {cap: 6, bots: 3};
  tap('duel', r, s); assert(s.cap === 2 && s.bots === 0 && r.power === 'off' && r.event === 'off', 'a duel is for two');
  tap('duel', r, s); tap('party', r, s); assert(s.cap === 6 && s.bots === 3, 'after the duel the old seats are back');
  const late = {cap: 2, bots: 0}; tap('duel', r, late); late.back = null; tap('moon', r, late); assert(late.cap === 8 && late.bots === 4, 'a duel from before a reload');
  const two = {cap: 2, bots: 0}; tap('classic', r, two); tap('sniper', r, two); assert(two.cap === 2 && two.bots === 0, 'your own two seats stay');
  r.dash = 0; assert(lit(r, two) === undefined, 'your own mix: no preset is lit');
}

// the page knows the same mutators with the same numbers, and today's one goes out as the real one
{
  const nums = new Function('let G = 24, MAXS = 9.5, GACC = 11, RECHARGE = 1.1, HITMUL = 1, PADMUL = 1, RAILMUL = 1;' + cut('const MUTS = [', 'const dayNo') + 'return MUTS.map(m => { G = 24; MAXS = 9.5; GACC = 11; RECHARGE = 1.1; HITMUL = PADMUL = RAILMUL = 1; m[1](); return {g: G, maxs: MAXS, gacc: GACC, beam: RECHARGE, dash: 2.2, hit: HITMUL, pad: PADMUL, rail: RAILMUL, heads: false}; });')();
  same(page.MUTKEYS, Object.keys(MUTATORS), 'same mutators');
  nums.forEach((n, i) => same(n, tuneOf(cleanRules(0, {mut: page.MUTKEYS[i]})), page.MUTKEYS[i]));
  const send = new Function('mutIdx', cut('const MUTKEYS', 'const advFor') + 'return advSend;');
  assert(send(2)({mut: 'today', beam: 1.6}).mut === 'charge' && send(2)({mut: 'none'}).mut === 'none' && send(2)({mut: 'pads'}).mut === 'pads', 'today');
  assert(page.advText({mut: 'gravity', heads: true, dash: 0}, 0) === 'Headshots only · No dash · Low gravity', 'players read it');
}

// the page: every host button goes along
const opts = html.match(/function hostCustOpts\(\)[^\n]*/)[0], again = html.match(/window\.__mpNext\(\{[^\n]*/)[0];
for (const k of ['night: rollNight(', 'diff', 'theme', 'teams', 'size', 'advSend(']) assert(opts.includes(k) && again.includes(k), k + ' must be sent, first round and next round');
assert(/const rnd = window\.__mpOn && roomRules \? seededRnd\(roomRules\.seed/.test(html), 'team colors come from the match seed online, the same on every screen');
same(ROOM_THEMES, Object.keys(new Function('return ' + html.match(/const THEMES = (\{[\s\S]*?\n\});/)[1])()), 'themes');
console.log('room rules ok', {easy, mid, hard});
