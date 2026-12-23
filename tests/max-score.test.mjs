// Max score in Customize: same table offline and online, 15 frags stays the default, a match ends at the picked score.
import {readFileSync} from 'node:fs';
import {MAX_SCORES, clampMaxScore, createMatch} from '../sim.js';
import {HostMatch} from '../p2p.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const table = s => s.match(/const MAX_SCORES = (.*);/)[1];
assert(table(html) === table(readFileSync(new URL('../sim.js', import.meta.url), 'utf8')), 'same table in index.html and sim.js');

assert(clampMaxScore(0) === 15 && clampMaxScore(1) === 20 && clampMaxScore(2) === 3 && clampMaxScore(4) === 60, 'defaults as before');
for (const m in MAX_SCORES) {
  const [def, ...picks] = MAX_SCORES[m];
  assert(picks.length === 4 && picks.includes(def), 'four choices, the default is one of them');
  for (const n of picks) assert(clampMaxScore(m, n) === n, 'a choice is kept');
  for (const bad of [0, -1, 7, 999, 'x', null]) assert(clampMaxScore(m, bad) === def, 'anything else is the default');
}
for (const m of [3, 5, 6]) assert(clampMaxScore(m, 10) === 0, 'no max score in this mode');

// one player beams the other, high above the map, until the match ends
for (const [maxScore, end] of [[undefined, 15], [10, 10], [30, 30]]) {
  const m = createMatch({seed: 3, mode: 0, maxScore});
  m.addPlayer({id: 0, name: 'A'}); m.addPlayer({id: 1, name: 'B'});
  const [a, b] = m.ents;
  let n = 0;
  while (n < 40 && !m.ended) {
    Object.assign(a, {x: 0, y: 40, z: 0, alive: true, charge: 1, lock: 0}); Object.assign(b, {x: 0, y: 40, z: -5, alive: true, prot: 0, pw: {}});
    m.fire(a, {x: 0, y: 0, z: -1}, null); n++;
  }
  assert(m.ended && n === end && a.score === end, `max ${maxScore}: ends at ${end}, got ${n} shots, ${a.score} frags`);
}

// the host's pick reaches everyone in the room
const host = new HostMatch({seed: 2, mode: 2, bots: false, maxScore: 5});
assert(host.welcomeFor(host.seats[0], {}).maxScore === 5, 'welcome carries the max score');
assert(new HostMatch({seed: 2, mode: 2, bots: false}).welcomeFor(host.seats[0], {}).maxScore === 3, 'default without a pick');
console.log('max-score: all passed');
