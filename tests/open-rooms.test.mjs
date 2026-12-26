// Always-open rooms: the public list is never empty, and people who press the same row meet in one room.
import {openRooms, fillRooms, openRoomOpts, pickOpenLobby, normalizeRoomCode, mapNameOf, HostMatch, P2PHost, MAP_NAMES, OPEN_ROOMS} from '../p2p.js';
import {RoomHub} from '../cf-worker/src/signal.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const DAY = 86400000;
const real = (o, x) => ({code: 'BEAM-' + o.code, map: o.map, mode: o.mode, players: 1, maxPlayers: 8, isPublic: true, ...x});

function testRows() {
  const maps = new Set();
  for (let d = 20000; d < 20040; d++) {
    const rows = openRooms(d * DAY);
    assert(rows.length === OPEN_ROOMS && rows[0].mode === 0, 'three rows, the first is Free-for-all');
    assert(new Set(rows.map(r => r.arena)).size === 3 && new Set(rows.map(r => r.mode)).size === 3, 'all different');
    assert(rows.every(r => r.mode >= 0 && r.mode <= 4 && r.map === mapNameOf(r.arena) && normalizeRoomCode(r.code) === r.code), 'modes, names and codes');
    assert(JSON.stringify(rows) === JSON.stringify(openRooms(d * DAY + DAY - 1)), 'the same all day');
    assert(rows[0].code !== openRooms((d + 1) * DAY)[0].code, 'new ones the next day');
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
  const team = openRoomOpts({code: 'OPEN-7-2', arena: 7, mode: 2, rules: {night: true}}), ffa = openRoomOpts({code: 'OPEN-0-0', arena: 0, mode: 0});
  const m = o => new HostMatch({...o, maxBots: o.botCount});
  const g = m(team);
  assert(g.names().filter(Boolean).length === 6 && g.rules.night === true, '3 against 3');
  g.addGuest('x', 'Bea');
  assert(g.names().filter(Boolean).length === 6 && g.humanCount() === 2, 'a new player takes a bot seat');
  assert(m(ffa).names().filter(n => n && n.bot).length === 5, '5 bots in Free-for-all');
  assert(new P2PHost({...team, maxBots: 5}).auto && team.isPublic && !new P2PHost({code: 'BEAM-A'}).auto, 'only these rooms go on by themselves');
}

function testSamePress() {
  const hub = new RoomHub(), code = 'OPEN-7-2', msg = (id, role) => hub.hello(hub.get(id), {role, code, name: id})[0].msg;
  hub.attach({id: 'a'}); hub.attach({id: 'b'});
  assert(msg('a', 'host').t === 'welcome' && msg('b', 'host').msg === 'room has a host', 'the second press hears it is taken');
  hub.leave('b');
  assert(!hub.destroyed && hub.hostId === 'a', 'and does not close the room');
  hub.attach({id: 'b2'});
  assert(msg('b2', 'guest').t === 'welcome', 'then joins');
  hub.leave('a'); hub.attach({id: 'c'});
  assert(msg('c', 'host').t === 'welcome', 'after the host left the code works again');
}

let failed = 0;
const tests = [['rows', testRows], ['fill', testFill], ['opts', testOpts], ['same-press', testSamePress]];
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
console.log(failed ? failed + ' failed' : tests.length + ' passed');
process.exit(failed ? 1 : 0);
