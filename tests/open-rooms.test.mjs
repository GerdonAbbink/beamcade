// Always-open rooms: the public list is never empty, and people who press the same row meet in one room.
import {openRooms, fillRooms, openRoomOpts, pickOpenLobby, normalizeRoomCode, mapNameOf, HostMatch, P2PHost, MAP_NAMES, OPEN_ROOMS, OPEN_WAIT, roomId} from '../p2p.js';
import {RoomHub} from '../cf-worker/src/signal.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const DAY = 86400000;
const real = (o, x) => ({code: 'BEAM-' + o.code, map: o.map, mode: o.mode, players: 1, maxPlayers: 8, isPublic: true, ...x});

function testRows() {
  const maps = new Set();
  for (let d = 20000; d < 20040; d++) {
    const rows = openRooms(d * DAY);
    assert(rows.length === OPEN_ROOMS && rows.map(r => r.mode).join() === '0,1,2', 'always Free-for-all, Team battle and Capture flag');
    assert(new Set(rows.map(r => r.arena)).size === 3 && new Set(rows.map(r => r.code)).size === 3, 'all different');
    assert(rows.every(r => /^BEAM-[A-HJ-NP-Z2-9]{4}$/.test(r.code) && r.map === mapNameOf(r.arena) && normalizeRoomCode(r.code) === r.code), 'modes, names and codes');
    assert(JSON.stringify(rows) === JSON.stringify(openRooms(d * DAY + 599999)), 'the same for everybody');
    const later = openRooms(d * DAY + DAY - 1);
    assert(later.every((r, i) => r.code === rows[i].code && r.mode === rows[i].mode), 'the code stays all day, whatever the map');
    assert(openRooms((d + 1) * DAY)[0].code !== rows[0].code, 'new IDs the next day');
    rows.forEach(r => maps.add(r.arena));
  }
  assert(maps.size === MAP_NAMES.length, 'every map gets its turn');
}

function testFill() {
  const rows = openRooms(20000 * DAY), other = {code: 'BEAM-X', map: 'Nowhere', mode: 0, players: 1, maxPlayers: 8, isPublic: true};
  assert(fillRooms([], rows).length === 3 && fillRooms(null, rows).length === 3, 'an empty list gets three');
  assert(fillRooms([other], rows).length === 2 && fillRooms([other, other, other], rows).length === 0, 'real rooms push them out');
  assert(fillRooms([real(rows[0])], rows).every(r => r !== rows[0]), 'not twice the same map and mode');
  assert(fillRooms([{...real(rows[0]), code: rows[0].code, players: 8}], rows).every(r => r !== rows[0]), 'a pressed room is a real room, also when full');
  assert(fillRooms([other, other, other].map(r => ({...r, players: 8})), rows).length === 3, 'full rooms do not count');
  assert(pickOpenLobby([{...other, players: 2}, {...other, code: 'BEAM-Y', players: 5}, {...other, players: 8}]).code === 'BEAM-Y', 'Quick Play takes the room with the most people');
}

function testOpts() {
  const team = openRoomOpts({code: 'OPEN-2', arena: 7, mode: 2, rules: {night: true}}), ffa = openRoomOpts({code: 'OPEN-0-0', arena: 0, mode: 0});
  const m = o => new HostMatch({...o, maxBots: o.botCount});
  const g = m(team);
  const bots = x => x.names().filter(n => n && n.bot).length;
  assert(bots(g) === 7 && g.rules.size === 4 && g.rules.diff === 0 && g.rules.night === true, 'full: 4 against 4');
  g.addGuest('x', 'Bea');
  assert(bots(g) === 6 && g.humanCount() === 2, 'a new player takes a bot seat');
  const f = m(ffa);
  assert(bots(f) === 7, '7 bots in Free-for-all');
  f.addGuest('x', 'Bea'); assert(bots(f) === 6 && f.humanCount() === 2, 'there too');
  f.removeGuest('x'); assert(bots(f) === 7, 'and the bot comes back when the player leaves');
  assert(team.nextMap === 'random' && openRoomOpts({...team, auto: false}).nextMap === 'same', 'a random map every round, not in a normal room');
  assert(new P2PHost({...team, maxBots: 5}).auto && team.isPublic && !new P2PHost({code: 'BEAM-A'}).auto, 'only these rooms go on by themselves');
}

function testSamePress() {
  const hub = new RoomHub(), code = 'OPEN-2', msg = (id, role) => hub.hello(hub.get(id), {role, code, name: id})[0].msg;
  hub.attach({id: 'a'}); hub.attach({id: 'b'});
  assert(msg('a', 'host').t === 'welcome' && msg('b', 'host').msg === 'room has a host', 'the second press hears it is taken');
  hub.leave('b');
  assert(!hub.destroyed && hub.hostId === 'a', 'and does not close the room');
  hub.attach({id: 'b2'});
  assert(msg('b2', 'guest').t === 'welcome', 'then joins');
  hub.leave('a'); hub.attach({id: 'c'});
  assert(msg('c', 'host').t === 'welcome', 'after the host left the code works again');
}

function testShortCode() {
  for (const c of ['7k2p', ' 7K2P ', 'beam-7k2p', 'BEAM7K2P']) assert(normalizeRoomCode(c) === 'BEAM-7K2P', 'join with ' + c);
  assert(normalizeRoomCode('PUBLIC-1') === 'PUBLIC-1' && normalizeRoomCode('BEAM-7K2') === 'BEAM-7K2' && normalizeRoomCode('') === '', 'other codes stay');
  assert(roomId('BEAM-7K2P') === '7K2P' && roomId('BEAM-7K2') === 'BEAM-7K2' && roomId('') === '', 'players see 4 characters');
}

async function testCountdown() {
  const make = auto => {
    const h = new P2PHost({code: 'OPEN-0', isPublic: true, auto}), sent = [];
    h.ws = {readyState: 1, send: s => sent.push(JSON.parse(s)), close() {}}; h.connected = true;
    return {h, got: id => sent.filter(m => m.t === 'relay' && m.to === id && m.ch === 'events').map(m => m.json)};
  };
  const {h, got} = make(true);
  await h._onGuest({id: 'g1', name: 'Bea'});
  assert(got('g1').find(m => m.t === 'welcome').auto === true, 'guests know what room it is');
  h.endRound();
  assert(got('g1').find(m => m.t === 'next').left === OPEN_WAIT && h.nextAt > Date.now(), 'everyone gets the seconds');
  h.nextAt -= 5000;
  await h._onGuest({id: 'g2', name: 'Cy'});
  const w = got('g2').find(m => m.t === 'wait');
  assert(w.left > 9 && w.left <= 10, 'who comes later gets what is left');
  const n = make(false);
  await n.h._onGuest({id: 'g1', name: 'Bea'}); n.h.endRound(); await n.h._onGuest({id: 'g2', name: 'Cy'});
  assert(!n.got('g1').some(m => m.t === 'next') && n.got('g2').find(m => m.t === 'wait').left === undefined, 'a normal room waits for its host');
}

let failed = 0;
const tests = [['rows', testRows], ['fill', testFill], ['opts', testOpts], ['same-press', testSamePress], ['countdown', testCountdown], ['short-code', testShortCode]];
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
console.log(failed ? failed + ' failed' : tests.length + ' passed');
process.exit(failed ? 1 : 0);
