// One more round online: the room stays after a match, the host picks the next round and everyone goes along.
import {P2PHost, P2PGuest} from '../p2p.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function room(opt = {}) {
  const host = new P2PHost({code: 'BEAM-TEST', name: 'Ada', mode: 0, arena: 0, maxBots: 7, isPublic: true, matchLen: 90, ...opt});
  const sent = [], welcomes = [];
  host.ws = {readyState: 1, send: s => sent.push(JSON.parse(s)), close() {}};
  host.connected = true;
  host.on('welcome', w => welcomes.push(w));
  const join = async id => { await host._onGuest({id, name: 'P-' + id}); }; // Node has no WebRTC, so this goes over the relay
  const got = id => sent.filter(m => m.t === 'relay' && m.to === id && m.ch === 'events').map(m => m.json);
  return {host, sent, welcomes, join, got};
}

async function testNextRound() {
  const {host, sent, welcomes, join, got} = room();
  host._emitHostWelcome();
  await join('g1'); await join('g2');
  const old = host.game;
  host.endRound();
  let meta = sent.filter(m => m.t === 'meta').pop().meta;
  assert(meta.isPublic === false, 'not in the public list between rounds');
  host.nextRound({mode: 1, arena: 5, maxBots: 2, matchLen: 180, maxScore: 30, seed: 77});
  assert(host.game !== old && host.game.match.tick === 0, 'fresh game');
  assert(host.game.humanCount() === 3 && host.game.match.ents.filter(e => e.bot).length === 2, 'same people, new bot count');
  assert(host.peers.size === 2 && [...host.peers.values()].every(p => host.game.seats[p.seat.id] === p.seat), 'seats belong to the new game');
  for (const id of ['g1', 'g2']) {
    const w = got(id).filter(m => m.t === 'welcome');
    assert(w.length === 2, id + ' hears about both rounds');
    assert(w[1].mode === 1 && w[1].arena === 5 && w[1].matchLen === 180 && w[1].maxScore === 30 && w[1].seed === 77, id + ' gets the new settings');
    assert(w[1].slot === host.peers.get(id).seat.id, id + ' gets the right seat');
  }
  assert(welcomes.length === 2 && welcomes[1].slot === 0 && welcomes[1].arena === 5, 'the host starts too');
  meta = sent.filter(m => m.t === 'meta').pop().meta;
  assert(meta.isPublic === true && meta.map === 'Skatepark' && meta.mode === 1, 'back in the public list with the new map');
  assert(host.game.queueGuestInput('g1', {seq: 900, fwd: 1, side: 0, buttons: 0, yaw: 0, pitch: 0}), 'moves keep counting on');
}

async function testFullRoom() {
  const {host, join} = room();
  for (let i = 0; i < 7; i++) await join('g' + i);
  host.endRound();
  host.nextRound({mode: 0, arena: 0, maxBots: 7});
  assert(host.game.humanCount() === 8 && host.game.match.ents.length === 8, '8 people fit again, no bots left');
  assert(new Set([...host.peers.values()].map(p => p.seat.id)).size === 7, 'everyone has an own seat');
}

async function testJoinBetween() {
  const {host, join, got} = room();
  host.endRound();
  await join('late');
  assert(got('late').some(m => m.t === 'wait') && !got('late').some(m => m.t === 'welcome'), 'joining between rounds waits');
  host.nextRound({mode: 0, arena: 0, maxBots: 0});
  assert(got('late').filter(m => m.t === 'welcome').length === 1, 'and comes in with the next round');
}

async function testLeftBetween() {
  const {host, join} = room({maxBots: 0});
  await join('g1'); await join('g2');
  host.endRound(); host._dropGuest('g1');
  host.nextRound({mode: 0, arena: 0, maxBots: 0});
  assert(host.game.humanCount() === 2 && !host.game.seatByPeer('g1'), 'who left is not in the next round');
}

function testPrivateStays() {
  const {host, sent} = room({isPublic: false});
  host.endRound(); host.nextRound({mode: 0, arena: 0});
  assert(sent.filter(m => m.t === 'meta').every(m => m.meta.isPublic === false), 'a private room is never listed');
}

function testGuestSide() {
  const g = new P2PGuest({code: 'BEAM-TEST'}), log = [];
  for (const k of ['wait', 'welcome', 'error']) g.on(k, () => log.push(k));
  g._onEvents(JSON.stringify({t: 'wait'}));
  assert(g.connected && log.join() === 'wait', 'in the room, waiting');
  g._onEvents(JSON.stringify({t: 'welcome', slot: 3})); g._onEvents(JSON.stringify({t: 'welcome', slot: 1}));
  assert(g.slot === 1, 'a new round can give another seat');
  g._dropHost();
  assert(log.join() === 'wait,welcome,welcome,error' && !g.connected, 'told when the host leaves');
}

const tests = [
  ['next-round', testNextRound],
  ['full-room', testFullRoom],
  ['join-between', testJoinBetween],
  ['left-between', testLeftBetween],
  ['private-stays', testPrivateStays],
  ['guest-side', testGuestSide]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
console.log(failed ? failed + ' failed' : tests.length + ' passed');
process.exit(failed ? 1 : 0); // the relay fallback leaves timers behind
