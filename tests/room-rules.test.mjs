// The rules of an online room (night, bot skill, teams, theme) go from the host to every guest, and the match plays by them.
import fs from 'node:fs';
import {cleanRules, createMatch, matchEvent, ROOM_THEMES, SK, CTF_BOTS} from '../sim.js';
import {HostMatch, P2PHost, mpMatchXp} from '../p2p.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const same = (a, b, msg) => assert(JSON.stringify(a) === JSON.stringify(b), msg + ': ' + JSON.stringify(a));
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), html = read('index.html');

// wrong or missing values give the normal game
const normal = {night: null, diff: 1, theme: null, teams: 2, size: 0};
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
  same(cleanRules(1, last()), {night: true, diff: 2, theme: 'lava', teams: 4, size: 2}, 'guest gets the rules');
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

// bot skill: hard bots beat easy ones, over the same matches
const kills = diff => { let n = 0; for (let seed = 1; seed <= 6; seed++) { const m = createMatch({seed, mode: 0, matchLen: 90, rules: {diff}}); for (let i = 0; i < 6; i++) m.addPlayer({id: i, bot: true}); for (let i = 0; i < 60 * 60; i++) m.step(); n += m.ents.reduce((a, e) => a + e.score, 0); } return n; };
const [easy, mid, hard] = [0, 1, 2].map(kills);
assert(easy < mid && mid < hard, `kills per skill: ${easy}, ${mid}, ${hard}`);
assert(SK.length === 3 && CTF_BOTS.length === 3, '3 skills');
const ctf = html.match(/const CTF = (\[[\s\S]*?\]);/)[1];
same(CTF_BOTS, new Function('return ' + ctf)(), 'flag bots the same as offline');
for (const [d, xp] of [[0, 75], [1, 85], [2, 95]]) assert(mpMatchXp({mode: 0, score: 0, style: 0, won: true, diff: d}) === xp, 'XP per skill');

// the page: every host button goes along
const opts = html.match(/function hostCustOpts\(\)[^\n]*/)[0], again = html.match(/window\.__mpNext\(\{[^\n]*/)[0];
for (const k of ['night: rollNight(', 'diff', 'theme', 'teams', 'size']) assert(opts.includes(k) && again.includes(k), k + ' must be sent, first round and next round');
assert(/const rnd = window\.__mpOn && roomRules \? seededRnd\(roomRules\.seed/.test(html), 'team colors come from the match seed online, the same on every screen');
same(ROOM_THEMES, Object.keys(new Function('return ' + html.match(/const THEMES = (\{[\s\S]*?\n\});/)[1])()), 'themes');
console.log('room rules ok', {easy, mid, hard});
