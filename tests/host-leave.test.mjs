// Host leave/disconnect immediately destroys the room. No host transfer.
import {RoomHub, HOST_LEFT_CODE, HOST_LEFT_REASON} from '../cf-worker/src/signal.js';
import {RoomDO, LobbyDO} from '../cf-worker/src/index.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function peer(id, role, name) {
  return {id, role: role || '', name: name || 'Player'};
}

function fakeWs(id, role, name) {
  let att = {id, role: role || '', name: name || 'Player'};
  return {
    sent: [],
    closed: [],
    serializeAttachment(a) { att = a; },
    deserializeAttachment() { return att; },
    send(s) { this.sent.push(typeof s === 'string' ? JSON.parse(s) : s); },
    close(code, reason) { this.closed.push({code, reason}); }
  };
}

function fakeRoomState(init = {}) {
  const store = {...init};
  const sockets = [];
  let chain = Promise.resolve();
  return {
    store,
    sockets,
    storage: {
      get: async k => store[k],
      put: async (k, v) => { store[k] = v; },
      delete: async k => { delete store[k]; },
      deleteAll: async () => { for (const k of Object.keys(store)) delete store[k]; }
    },
    blockConcurrencyWhile(fn) {
      const run = chain.then(() => fn());
      chain = run.catch(() => {});
      return run;
    },
    getWebSockets: () => sockets.slice(),
    acceptWebSocket(ws) { sockets.push(ws); }
  };
}

function fakeLobbyEnv() {
  const calls = [];
  const lobbyState = fakeRoomState();
  let lobby;
  const env = {
    calls,
    LOBBY: {
      idFromName: () => 'global',
      get: () => ({
        fetch: async (url, init) => {
          if (!lobby) {
            lobby = new LobbyDO(lobbyState, {});
            await lobbyState.blockConcurrencyWhile(async () => {});
          }
          const body = init && init.body;
          calls.push({url: String(url), body: body ? JSON.parse(body) : null});
          return lobby.fetch(new Request(url, init));
        }
      })
    }
  };
  return env;
}

async function readyRoom(env, init) {
  const state = fakeRoomState(init);
  const room = new RoomDO(state, env || {});
  await state.blockConcurrencyWhile(async () => {});
  return {room, state};
}

async function join(room, state, id, hello) {
  const ws = fakeWs(id, '', 'Player');
  ws.serializeAttachment({id, role: '', name: 'Player'});
  state.acceptWebSocket(ws);
  room.hub.attach({id, role: '', name: 'Player', ws});
  await room.webSocketMessage(ws, JSON.stringify(hello));
  return ws;
}

function testHubDestroyNoTransfer() {
  const hub = new RoomHub();
  hub.hello(peer('h1'), {role: 'host', name: 'Ada', code: 'BEAM-PUB1', isPublic: true});
  hub.hello(peer('g1'), {role: 'guest', name: 'Bea'});
  hub.hello(peer('g2'), {role: 'guest', name: 'Cy'});
  const out = hub.leave('h1');
  assert(out.filter(a => a.msg && a.msg.t === 'host-left').length === 2, 'notify both guests');
  assert(out.every(a => a.to !== 'h1'), 'host not notified as guest');
  assert(out.some(a => a.to === 'g1' && a.close === HOST_LEFT_CODE && a.reason === HOST_LEFT_REASON), 'close g1 4000');
  assert(out.some(a => a.to === 'g2' && a.close === HOST_LEFT_CODE), 'close g2 4000');
  assert(hub.hostId == null, 'hostId cleared');
  assert(hub.peers.size === 0, 'peers cleared');
  assert(Object.keys(hub.meta).length === 0, 'meta cleared');
  assert(hub.destroyed, 'destroyed flag');
  assert(![...hub.peers.values()].some(p => p.role === 'host'), 'guest never becomes host');
  const steal = hub.hello(peer('g1'), {role: 'host', name: 'Bea', code: 'BEAM-PUB1'});
  assert(steal[0].msg.t === 'welcome' && steal[0].msg.role === 'host', 'new host may open a fresh room');
  assert(hub.hostId === 'g1', 'fresh room host is the new hello, not a transfer of the old match');
}

function testHubLeaveMessage() {
  const hub = new RoomHub();
  hub.hello(peer('h1'), {role: 'host', name: 'Ada'});
  hub.hello(peer('g1'), {role: 'guest', name: 'Bea'});
  const out = hub.route('h1', {t: 'leave'});
  assert(out.some(a => a.to === 'g1' && a.msg && a.msg.t === 'host-left'), 'leave msg destroys');
  assert(hub.hostId == null && hub.destroyed, 'leave msg clears host');
}

async function testRoomDoHostClose() {
  const env = fakeLobbyEnv();
  const {room, state} = await readyRoom(env);
  const host = await join(room, state, 'h1', {
    t: 'hello', role: 'host', name: 'Ada', code: 'BEAM-PUB1', isPublic: true, map: 'Neon', bots: true
  });
  const g1 = await join(room, state, 'g1', {t: 'hello', role: 'guest', name: 'Bea'});
  const g2 = await join(room, state, 'g2', {t: 'hello', role: 'guest', name: 'Cy'});
  assert(state.store.hostId === 'h1', 'host persisted');
  assert(state.store.meta && state.store.meta.code === 'BEAM-PUB1', 'meta persisted');
  assert(env.calls.some(c => /\/register/.test(c.url) && c.body && c.body.code === 'BEAM-PUB1'), 'public room listed');

  await room.webSocketClose(host);

  assert(g1.sent.some(m => m.t === 'host-left'), 'g1 host-left');
  assert(g2.sent.some(m => m.t === 'host-left'), 'g2 host-left');
  assert(g1.closed.some(c => c.code === 4000 && c.reason === 'Host left'), 'g1 closed 4000');
  assert(g2.closed.some(c => c.code === 4000 && c.reason === 'Host left'), 'g2 closed 4000');
  assert(!state.store.hostId && !state.store.meta, 'storage cleared');
  assert(room.hub.hostId == null && room.hub.destroyed && room.hub.peers.size === 0, 'hub destroyed');
  assert(env.calls.some(c => /\/unregister/.test(c.url) && c.body && c.body.code === 'BEAM-PUB1'), 'lobby unregistered');

  const listed = await env.LOBBY.get().fetch('https://lobby/list');
  const data = await listed.json();
  assert(!(data.lobbies || []).some(r => r.code === 'BEAM-PUB1'), 'public room gone from LobbyDO');

  const late = await join(room, state, 'g9', {t: 'hello', role: 'guest', name: 'Late'});
  assert(late.sent.some(m => m.t === 'error' && /no host/.test(m.msg)), 'join after destroy sees no host');
  assert(room.hub.hostId == null, 'late guest did not become host');
}

async function testRoomDoHostLeaveMessage() {
  const env = fakeLobbyEnv();
  const {room, state} = await readyRoom(env);
  const host = await join(room, state, 'h1', {
    t: 'hello', role: 'host', name: 'Ada', code: 'BEAM-PRIV', isPublic: false
  });
  const guest = await join(room, state, 'g1', {t: 'hello', role: 'guest', name: 'Bea'});
  await room.webSocketMessage(host, JSON.stringify({t: 'leave'}));
  assert(guest.sent.some(m => m.t === 'host-left'), 'leave signal notifies guest');
  assert(guest.closed.some(c => c.code === 4000), 'leave signal closes guest');
  assert(!state.store.hostId && !state.store.meta, 'leave signal clears storage');
  assert(room.hub.hostId == null, 'no host after leave signal');
}

async function testRoomDoHostError() {
  const env = fakeLobbyEnv();
  const {room, state} = await readyRoom(env);
  const host = await join(room, state, 'h1', {
    t: 'hello', role: 'host', name: 'Ada', code: 'BEAM-ERR1', isPublic: true
  });
  const guest = await join(room, state, 'g1', {t: 'hello', role: 'guest', name: 'Bea'});
  await room.webSocketError(host);
  assert(guest.sent.some(m => m.t === 'host-left'), 'host error notifies guest');
  assert(guest.closed.some(c => c.code === 4000), 'host error closes guest');
  assert(room.hub.destroyed && !state.store.hostId, 'host error destroys room');
}

async function testGuestLeaveKeepsRoom() {
  const env = fakeLobbyEnv();
  const {room, state} = await readyRoom(env);
  await join(room, state, 'h1', {
    t: 'hello', role: 'host', name: 'Ada', code: 'BEAM-KEEP', isPublic: true
  });
  const guest = await join(room, state, 'g1', {t: 'hello', role: 'guest', name: 'Bea'});
  await room.webSocketClose(guest);
  assert(room.hub.hostId === 'h1', 'guest leave keeps host');
  assert(state.store.hostId === 'h1', 'guest leave keeps storage');
  assert(!room.hub.destroyed, 'guest leave does not destroy');
}

async function testPrivateRoomNeverListed() {
  const env = fakeLobbyEnv();
  const {room, state} = await readyRoom(env);
  await join(room, state, 'h1', {
    t: 'hello', role: 'host', name: 'Ada', code: 'BEAM-PRIV', isPublic: false
  });
  let listed = await env.LOBBY.get().fetch('https://lobby/list');
  let data = await listed.json();
  assert(!(data.lobbies || []).some(r => r.code === 'BEAM-PRIV'), 'private hello stays out of LobbyDO');
  assert(!env.calls.some(c => /\/register/.test(c.url) && c.body && c.body.code === 'BEAM-PRIV' && c.body.isPublic === true), 'private hello does not register');

  const envDef = fakeLobbyEnv();
  const def = await readyRoom(envDef);
  await join(def.room, def.state, 'h1', {t: 'hello', role: 'host', name: 'Ada', code: 'BEAM-DEF1'});
  listed = await envDef.LOBBY.get().fetch('https://lobby/list');
  data = await listed.json();
  assert(def.room.hub.meta.isPublic === false, 'omitted isPublic is private');
  assert(!(data.lobbies || []).some(r => r.code === 'BEAM-DEF1'), 'default private stays out of LobbyDO');

  const envFlip = fakeLobbyEnv();
  const flip = await readyRoom(envFlip);
  const host = await join(flip.room, flip.state, 'h1', {
    t: 'hello', role: 'host', name: 'Ada', code: 'BEAM-FLIP', isPublic: true, map: 'Neon'
  });
  listed = await envFlip.LOBBY.get().fetch('https://lobby/list');
  data = await listed.json();
  assert((data.lobbies || []).some(r => r.code === 'BEAM-FLIP' && r.isPublic === true), 'public room listed');
  await flip.room.webSocketMessage(host, JSON.stringify({t: 'meta', meta: {isPublic: false}}));
  listed = await envFlip.LOBBY.get().fetch('https://lobby/list');
  data = await listed.json();
  assert(flip.room.hub.meta.isPublic === false, 'meta flip is private');
  assert(!(data.lobbies || []).some(r => r.code === 'BEAM-FLIP'), 'public to private removed from LobbyDO');
}

const tests = [
  ['hub-destroy', testHubDestroyNoTransfer],
  ['hub-leave-msg', testHubLeaveMessage],
  ['roomdo-close', testRoomDoHostClose],
  ['roomdo-leave-msg', testRoomDoHostLeaveMessage],
  ['roomdo-error', testRoomDoHostError],
  ['guest-leave-keeps', testGuestLeaveKeepsRoom],
  ['private-not-listed', testPrivateRoomNeverListed]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
