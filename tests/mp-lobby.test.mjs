// Multiplayer lobby: recent rooms, online record, Quick Play host-or-join.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  PUBLIC_ROOM_CODE, RECENT_ROOMS_KEY, MP_STATS_KEY,
  loadRecentRooms, rememberRecentRoom, maskRoomKey,
  loadMpStats, saveMpStats, kdRatio, applyMpKill, applyMpMatchEnd, mpWonFromScores,
  nextQuickPlayAction, isNoHostError, isRoomHasHostError, normalizeRoomCode,
  pickOpenLobby
} from '../p2p.js';
import {RoomHub} from '../cf-worker/src/signal.js';
import {HostMatch} from '../p2p.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const mp = fs.readFileSync(path.join(root, 'mp-client.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'cf-worker/src/index.js'), 'utf8');
const signal = fs.readFileSync(path.join(root, 'cf-worker/src/signal.js'), 'utf8');

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function memStore(init = {}) {
  const s = {...init};
  return {
    data: s,
    getItem: k => (k in s ? s[k] : null),
    setItem: (k, v) => { s[k] = String(v); }
  };
}

function testRecentRooms() {
  const store = memStore();
  assert(loadRecentRooms(store).length === 0, 'empty recent');
  rememberRecentRoom('beam-aa11', 'host', store, 10, {isPublic: true});
  rememberRecentRoom('BEAM-BB22', 'guest', store, 20, {isPublic: true});
  rememberRecentRoom('BEAM-CC33', 'host', store, 30, {isPublic: true});
  rememberRecentRoom('BEAM-DD44', 'guest', store, 40, {isPublic: true});
  let list = loadRecentRooms(store);
  assert(list.length === 3, 'keeps last 3');
  assert(list[0].code === 'BEAM-DD44' && list[1].code === 'BEAM-CC33' && list[2].code === 'BEAM-BB22', 'newest first');
  rememberRecentRoom('beam-bb22', 'host', store, 50, {isPublic: true});
  list = loadRecentRooms(store);
  assert(list.length === 3, 'dedup keeps 3');
  assert(list[0].code === 'BEAM-BB22' && list[0].role === 'host', 'dedup moves to front');
  assert(list.filter(r => r.code === 'BEAM-BB22').length === 1, 'dedup unique');
  assert(JSON.parse(store.getItem(RECENT_ROOMS_KEY)).length === 3, 'persisted');
  assert(maskRoomKey('BEAM-BB22', false) === 'BEAM-BB22', 'unmasked');
  assert(maskRoomKey('BEAM-BB22', true) === 'HIDDEN', 'streamer mask');
  assert(maskRoomKey('', true) === '', 'empty mask');
  assert(list.every(r => r.isPublic === true), 'recent rows are public');
}

function testPrivateRecentExcluded() {
  const store = memStore();
  rememberRecentRoom('BEAM-PUB1', 'host', store, 10, {isPublic: true});
  rememberRecentRoom('BEAM-PRIV', 'host', store, 20, {isPublic: false});
  rememberRecentRoom('BEAM-OMIT', 'guest', store, 30);
  let list = loadRecentRooms(store);
  assert(list.length === 1 && list[0].code === 'BEAM-PUB1', 'private and omitted stay out of recent');
  assert(!JSON.parse(store.getItem(RECENT_ROOMS_KEY)).some(r => r.code === 'BEAM-PRIV' || r.code === 'BEAM-OMIT'), 'private not persisted');
  store.setItem(RECENT_ROOMS_KEY, JSON.stringify([
    {code: 'BEAM-OLDPRIV', role: 'host', ts: 5, isPublic: false},
    {code: 'BEAM-OLDPUB', role: 'guest', ts: 6, isPublic: true},
    {code: 'BEAM-UNTAGGED', role: 'host', ts: 7}
  ]));
  list = loadRecentRooms(store);
  assert(list.length === 1 && list[0].code === 'BEAM-OLDPUB', 'load drops private and untagged');
  const saved = JSON.parse(store.getItem(RECENT_ROOMS_KEY));
  assert(saved.length === 1 && saved[0].code === 'BEAM-OLDPUB' && saved[0].isPublic === true, 'storage scrubbed');
  assert(pickOpenLobby([
    {code: 'BEAM-PRIV', isPublic: false, players: 1, maxPlayers: 8},
    {code: 'BEAM-OPEN', isPublic: true, players: 2, maxPlayers: 8}
  ]).code === 'BEAM-OPEN', 'quick play skips private');
  assert(pickOpenLobby([{code: 'BEAM-PRIV', players: 1, maxPlayers: 8}]) == null, 'missing isPublic is not public');
}

function testOnlineRecord() {
  const store = memStore();
  let stats = loadMpStats(store);
  assert(stats.wins === 0 && stats.kills === 0 && stats.deaths === 0 && stats.bestStreak === 0, 'defaults');
  assert(kdRatio(0, 0) === '0.00', 'kd default');
  assert(kdRatio(3, 0) === '3.00', 'kd no deaths');
  assert(kdRatio(3, 2) === '1.50', 'kd ratio');
  stats = applyMpKill(stats, {a: 0, b: 1}, 0);
  stats = applyMpKill(stats, {a: 0, b: 2}, 0);
  stats = applyMpKill(stats, {a: 1, b: 0}, 0);
  assert(stats.kills === 2 && stats.deaths === 1 && stats.bestStreak === 2, 'kill/death/streak');
  stats = applyMpKill(stats, {a: 0, b: 3}, 0);
  assert(stats.bestStreak === 2, 'best streak holds');
  stats = applyMpMatchEnd(stats, true);
  assert(stats.wins === 1, 'win recorded');
  saveMpStats(stats, store);
  const again = loadMpStats(store);
  assert(again.wins === 1 && again.kills === 3 && again.deaths === 1 && again.bestStreak === 2, 'stats persist');
  assert(store.getItem(MP_STATS_KEY), 'stats key');
  assert(mpWonFromScores([{id: 0, score: 5}, {id: 1, score: 3}], 0), 'win by score');
  assert(!mpWonFromScores([{id: 0, score: 2}, {id: 1, score: 4}], 0), 'loss by score');
}

function testQuickPlayFlow() {
  assert(PUBLIC_ROOM_CODE === 'PUBLIC-1', 'public room');
  assert(pickOpenLobby([{code: 'BEAM-FULL', isPublic: true, players: 8, maxPlayers: 8}, {code: 'BEAM-OPEN', isPublic: true, players: 2, maxPlayers: 8}]).code === 'BEAM-OPEN', 'pick open lobby');
  assert(pickOpenLobby([]) == null, 'no open lobby');
  assert(normalizeRoomCode('public-1') === 'PUBLIC-1', 'public normalize');
  assert(nextQuickPlayAction('join', null) === 'done', 'join ok');
  assert(nextQuickPlayAction('join', 'no host') === 'host', 'no host -> host');
  assert(nextQuickPlayAction('host', 'room has a host') === 'rejoin', 'race -> rejoin');
  assert(nextQuickPlayAction('join', 'room full') === 'fail', 'other join error');
  assert(isNoHostError('no host') && isRoomHasHostError('room has a host'), 'error matchers');

  const hub = new RoomHub();
  const guestFirst = {id: 'g0', role: '', name: 'Bea'};
  let out = hub.hello(guestFirst, {t: 'hello', role: 'guest', name: 'Bea'});
  assert(out[0].msg.t === 'error' && /no host/.test(out[0].msg.msg), 'quick play sees empty public room');

  const host = {id: 'h1', role: '', name: 'Ada'};
  out = hub.hello(host, {t: 'hello', role: 'host', name: 'Ada', mode: 0, arena: 0, bots: true, code: PUBLIC_ROOM_CODE});
  assert(out[0].msg.t === 'welcome' && out[0].msg.role === 'host', 'auto-host public');
  assert(hub.meta.arena === 0 && hub.meta.bots === true && hub.meta.code === 'PUBLIC-1', 'default map + bots');

  const guest = {id: 'g1', role: '', name: 'Cy'};
  out = hub.hello(guest, {t: 'hello', role: 'guest', name: 'Cy'});
  assert(out.some(a => a.to === 'g1' && a.msg.t === 'welcome' && a.msg.role === 'guest'), 'join existing public host');

  const host2 = {id: 'h2', role: '', name: 'Other'};
  out = hub.hello(host2, {t: 'hello', role: 'host', name: 'Other', code: PUBLIC_ROOM_CODE});
  assert(out[0].msg.t === 'error' && /host/.test(out[0].msg.msg), 'second public host rejected');

  const match = new HostMatch({seed: 1, arena: 0, mode: 0, bots: true, hostName: 'Ada'});
  assert(match.arena === 0 && match.bots === true && match.match.ents.some(e => e.bot), 'quick play host defaults');
}

function testLobbyUi() {
  const multi = (html.match(/id="pMulti"[\s\S]*?id="pScore"/) || [''])[0];
  assert(multi, 'pMulti block');
  assert(/grid-template-columns:\s*2fr 1fr 1fr/.test(html), '1/2 + 1/4 + 1/4 grid');
  assert(/id="mpHost"/.test(multi) && /Host Room/.test(multi), 'host');
  assert(/id="lobbyCode"/.test(multi) && /placeholder="XXXX"/.test(multi), 'room key');
  assert(/id="mpJoin"/.test(multi) && /Join Room/.test(multi), 'join');
  assert(!/id="mpRecent/.test(html), 'no recent rooms row');
  assert(/id="mpPlayer"/.test(multi) && /id="mpLoadout"/.test(multi) && /Loadout/.test(multi), 'player/loadout');
  const card = (multi.match(/id="mpPlayer"[\s\S]*?<\/div>\s*<\/div>/) || [''])[0];
  assert(card && !/mpLoadout/.test(card), 'loadout button sits beside the player card, not inside');
  assert(/id="mpQuick"/.test(multi) && /Quick Play/.test(multi) && /id="mpRefresh"/.test(multi), 'quick play + refresh');
  assert(/id="mpLobbies"/.test(multi) && /No public lobbies open/.test(multi), 'public lobby list');
  assert(/id="roomVisRow"/.test(html) && /<span>Room<\/span>/.test(html) && /Private/.test(html) && /Public/.test(html), 'host visibility');
  assert(/id="mpWins"/.test(multi) && /id="mpKills"/.test(multi) && /K\/D/.test(multi) && /BEST STREAK/.test(multi), 'record strip');
  assert(!/P2P|Cloudflare|Signaling Worker URL/.test(multi), 'no technical labels');
  assert(/beamcade-recent-rooms/.test(mp) || /rememberRecentRoom/.test(mp), 'recent persist wired');
  assert(/fetchLobbies/.test(mp) && /pickOpenLobby/.test(mp) && /playOpen\(openRooms\(\)\[0\]\)/.test(mp), 'quick play lobby flow');
  assert(/saveMpStats/.test(mp) && /loadMpStats/.test(mp), 'stats wired');
  assert(/r\.isPublic === true/.test(html), 'lobby list hides private');
  assert(/isPublic: pub/.test(mp) && /isPublic === true/.test(mp), 'client sends public only when selected');
  assert(/beamcade-v121/.test(sw), 'sw bumped');
  assert(/class RoomDO/.test(worker) && /no host/.test(signal) && /\/lobbies/.test(worker), 'worker handshake + lobbies');
}

const tests = [
  ['recent-rooms', testRecentRooms],
  ['private-recent', testPrivateRecentExcluded],
  ['online-record', testOnlineRecord],
  ['quick-play', testQuickPlayFlow],
  ['lobby-ui', testLobbyUi]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
