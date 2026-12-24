// Room tools of the host: max players, send someone out, no new players during a round, next map by itself.
import fs from 'node:fs';
import {P2PHost, P2PGuest, HostMatch, clampPlayers, nextArena, pickOpenLobby, MAP_NAMES} from '../p2p.js';
import {RoomHub} from '../cf-worker/src/signal.js';
import {lobbyEntry} from '../cf-worker/src/lobby.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function room(opt = {}) {
  const host = new P2PHost({code: 'BEAM-TEST', name: 'Ada', mode: 0, arena: 0, maxBots: 7, isPublic: true, ...opt}), sent = [];
  host.ws = {readyState: 1, send: s => sent.push(JSON.parse(s)), close() {}};
  host.connected = true;
  const join = id => host._onGuest({id, name: 'P-' + id});
  const got = (id, t) => sent.filter(m => m.t === 'relay' && m.to === id && m.json && m.json.t === t).map(m => m.json);
  const meta = () => sent.filter(m => m.t === 'meta').pop().meta;
  return {host, join, got, meta, bots: () => host.game.match.ents.filter(e => e.bot).length};
}

async function testMaxPlayers() {
  assert([undefined, null, NaN, 'x', 99].every(n => clampPlayers(n) === 8) && clampPlayers(0) === 2 && clampPlayers(2) === 2, 'always 2 to 8');
  const {host, join, got, bots} = room({maxPlayers: 2});
  assert(bots() === 1, 'a duel: one bot until a friend comes');
  await join('a');
  assert(bots() === 0 && host.game.humanCount() === 2, 'the friend takes the place of the bot');
  await join('b');
  assert(got('b', 'error')[0].msg === 'room full' && !host.peers.has('b') && host.game.humanCount() === 2, 'the third one does not fit');
  host.kick('a');
  await join('b');
  assert(host.peers.has('b'), 'a free place can be taken');
  const four = new HostMatch({seed: 1, maxPlayers: 4, maxBots: 7});
  assert(four.match.ents.length === 4, 'bots count too');
  four.addGuest('a', 'A'); assert(four.match.ents.length === 4, 'still 4');
  assert(new HostMatch({seed: 1, mode: 1, maxPlayers: 2, rules: {teams: 2, size: 3}}).match.ents.length === 6, 'bots still fill the teams');
}

async function testFewerNextRound() {
  const {host, join, bots} = room({maxBots: 0});
  for (const id of ['a', 'b', 'c']) await join(id);
  host.endRound(); host.nextRound({mode: 0, arena: 0, maxBots: 5, maxPlayers: 2});
  assert(host.game.humanCount() === 4 && bots() === 0, 'who is in stays in');
  await join('d');
  assert(!host.peers.has('d'), 'but nobody new');
  host.endRound(); host.nextRound({mode: 0, arena: 0, maxBots: 0});
  assert(host.maxPlayers === 2, 'the number stays when a round does not name it');
}

async function testDoor() {
  const {host, join, got, meta} = room({maxBots: 0});
  await join('a');
  host.setClosed(true);
  assert(meta().isPublic === false, 'a closed room is not in the public list');
  await join('b');
  assert(/nobody new/.test(got('b', 'error')[0].msg) && !host.peers.has('b'), 'no one comes in during a round');
  assert(!/host left|room closed/i.test(got('b', 'error')[0].msg), 'and it does not read as: the host left');
  host.endRound(); await join('c');
  assert(got('c', 'wait').length === 1, 'between rounds they can');
  host.nextRound({mode: 0, arena: 0, maxBots: 0});
  assert(host.closed && got('c', 'welcome').length === 1 && host.game.humanCount() === 3, 'and they play the next round, the door stays closed');
  host.setClosed(false); await join('b');
  assert(host.peers.has('b') && meta().isPublic === true, 'open again');
}

async function testKick() {
  const {host, join, got, bots} = room({maxBots: 1});
  await join('a'); await join('b');
  let closed = 0; host.peers.get('a').pc = {close() { closed++; }};
  assert(host.kick('a') && got('a', 'removed').length === 1, 'the player is told');
  assert(!host.peers.has('a') && !host.game.seatByPeer('a') && host.peers.has('b') && bots() === 1, 'out of the game, the others stay');
  assert(closed === 0, 'the line is open until the message is there');
  await new Promise(r => setTimeout(r, 1100));
  assert(closed === 1 && !host.kick('a') && !host.kick('nobody'), 'then it closes');
  host._welcomeGuest({id: 'a', seat: {id: 1}});
  assert(got('a', 'welcome').length === 1, 'a line that opens late does not bring the player back');

  const g = new P2PGuest({code: 'BEAM-TEST'}), log = [];
  for (const k of ['removed', 'error']) g.on(k, () => log.push(k));
  g.connected = true; g._onEvents(JSON.stringify({t: 'removed'})); g._dropHost();
  assert(log.join() === 'removed' && !g.connected, 'the guest hears it once, and not that the host left');
}

function testNextMap() {
  const n = MAP_NAMES.length;
  assert(nextArena(4, 'same', n) === 4 && nextArena(4, undefined, n) === 4 && nextArena(4, 'list', n) === 5 && nextArena(n - 1, 'list', n) === 0, 'same and next in list');
  const seen = new Set(); for (let i = 0; i < 100; i++) seen.add(nextArena(4, 'random', n, () => i / 100));
  assert(seen.size === n - 1 && !seen.has(4), 'random: every other map');
  const {host} = room({nextMap: 'list'});
  assert(host.nextMap === 'list', 'kept'); host.nextRound({mode: 0, arena: 1});
  assert(host.nextMap === 'list', 'for all rounds'); assert(room({nextMap: 'x'}).host.nextMap === 'same', 'junk');
}

// The Worker as it is now already passes the number on, so no deploy is needed
function testPublicList() {
  const {host, meta} = room({maxPlayers: 3}), hub = new RoomHub();
  hub.hello({id: 'h'}, {role: 'host', name: 'Ada', code: 'BEAM-TEST', isPublic: true});
  host._sendMeta(); hub.route('h', {t: 'meta', meta: meta()});
  const row = players => lobbyEntry({...hub.meta, players});
  assert(row(2).maxPlayers === 3 && pickOpenLobby([row(2)]) && !pickOpenLobby([row(3)]), 'the list knows 3, Quick Play skips a full room');
}

function testPage() {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const opts = html.match(/function hostCustOpts\(\)[^\n]*/)[0], again = html.match(/window\.__mpNext\(\{[^\n]*/)[0];
  for (const k of ['maxPlayers:', 'nextMap:']) assert(opts.includes(k) && again.includes(k), k + ' in the first and the next round');
}

let failed = 0;
for (const fn of [testMaxPlayers, testFewerNextRound, testDoor, testKick, testNextMap, testPublicList, testPage]) {
  try { await fn(); console.log('ok  ' + fn.name); }
  catch (e) { failed++; console.error('fail  ' + fn.name + ': ' + e.stack); }
}
process.exit(failed ? 1 : 0); // the relay fallback leaves timers behind
