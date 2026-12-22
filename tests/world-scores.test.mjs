// World high scores: the game server counts the style itself and only real, finished, public matches count.
import fs from 'node:fs';
import {encodeHello, decode} from '../protocol.js';
import {RoomManager} from '../server/rooms.js';
import {worldWeek} from '../server/firebase.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const ws = () => ({readyState: 1, _sendSnapBuf() {}, close() {}});

function setup() {
  const sent = [], rooms = new RoomManager({saveScores: async r => { sent.push(r); }});
  rooms.stop();
  const play = (opt, players) => {
    const room = rooms.createRoom({arena: 2, ...opt});
    players.forEach(p => { const c = {ws: ws(), name: 'x', ...p}; rooms.join(room, c); p.slot = c.slot; p.client = c; });
    return room;
  };
  const end = room => { for (const s of room.seats) if (s) { const e = room.match.ents.find(x => x.id === s.id); e.score = 0; } let n = 0; while (!room.match.ended && n++ < 60 * 200) rooms.tickAll(); rooms.tickAll(); rooms.tickAll(); assert(room.match.ended, 'match ends'); };
  return {sent, rooms, play, end};
}
const styleOf = (room, slot, v) => { room.match.ents.find(e => e.id === slot).style = v; };

function testLongToken() {
  const token = 'a.b-c_'.repeat(190), h = {name: 'Zoë', playerId: 'p1', room: 'BEAM-ABC', mode: 2, bots: false};
  const d = decode(encodeHello({...h, token}));
  assert(d.token === token && d.name === 'Zoë' && d.playerId === 'p1' && d.room === 'BEAM-ABC' && d.mode === 2 && d.bots === false, 'whole token arrives');
  assert(decode(encodeHello({...h, token: 'short'})).token === 'short' && decode(encodeHello(h)).token === '', 'short and none');
  // an old server reads the same first bytes and sees a guest
  const a = new Uint8Array(encodeHello({...h, token})), b = new Uint8Array(encodeHello(h));
  assert(b.every((x, i) => a[i] === x), 'nothing moved for old servers');
}

function testServerCounts() {
  const {sent, play, end} = setup(), me = {uid: 'u1', boardName: 'Ann'}, guest = {}, room = play({mode: 4, bots: false}, [me, guest]);
  styleOf(room, me.slot, 1234); styleOf(room, guest.slot, 9999);
  end(room);
  assert(sent.length === 1, 'sent once: ' + sent.length);
  assert(JSON.stringify(sent[0]) === JSON.stringify({mode: 4, arena: 2, players: [{uid: 'u1', name: 'Ann', style: 1234}]}), JSON.stringify(sent[0]));
}

function testNotCounted() {
  for (const opt of [{mode: 0, privateRoom: true}, {mode: 6}]) {
    const {sent, play, end} = setup(), me = {uid: 'u1'}, room = play({bots: false, ...opt}, [me]);
    styleOf(room, me.slot, 500); end(room);
    assert(!sent.length, 'does not count: ' + JSON.stringify(opt));
  }
  const {sent, rooms, play, end} = setup(), me = {uid: 'u1'}, other = {}, room = play({mode: 0, bots: false}, [me, other]);
  styleOf(room, me.slot, 500); rooms.leave(me.client, true); end(room);
  assert(!sent.length, 'left early');
}

function testNoJoinAfterEnd() {
  const {rooms, play, end} = setup(), room = play({mode: 0, bots: false}, [{}]);
  assert(rooms.findOpen(0) === room, 'open while it runs'); end(room);
  assert(rooms.findOpen(0) === null, 'a finished match is not offered');
}

function testWeek() {
  const src = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/const AMS = [\s\S]*?\nfunction worldWeek[\s\S]*?\n}\n/);
  assert(src, 'the page has worldWeek too');
  const page = new Function(src[0] + 'return worldWeek;')();
  const is = (a, b) => { const t = Date.parse(a); assert(worldWeek(t) === Date.parse(b) && page(t) === Date.parse(b), a + ' > ' + new Date(worldWeek(t)).toISOString()); };
  is('2026-12-22T17:00:00Z', '2026-12-20T23:00:00Z');
  is('2026-12-20T22:59:59Z', '2026-12-13T23:00:00Z');
  is('2026-07-08T12:00:00Z', '2026-07-05T22:00:00Z');
  is('2026-03-29T12:00:00Z', '2026-03-22T23:00:00Z'); // the clock changes this Sunday
  is('2026-10-25T23:30:00Z', '2026-10-25T23:00:00Z');
}

for (const t of [testLongToken, testServerCounts, testNotCounted, testNoJoinAfterEnd, testWeek]) { t(); console.log('ok', t.name); }
process.exit(0);
