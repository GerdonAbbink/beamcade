// RoomDO signaling hub: host/guest join, relay routing, leave events.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {RoomHub, normalizeCode} from '../cf-worker/src/signal.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wrangler = fs.readFileSync(path.join(root, 'cf-worker/wrangler.toml'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'cf-worker/src/index.js'), 'utf8');

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function peer(id, role, name) {
  return {id, role: role || '', name: name || 'Player'};
}

function testNormalize() {
  assert(normalizeCode(' beam-7k2 ') === 'BEAM-7K2', 'normalize BEAM code');
  assert(normalizeCode('Custom_Room!') === 'CUSTOMROOM', 'strip junk');
}

function testHostGuestRoute() {
  const hub = new RoomHub();
  const host = peer('h1');
  let out = hub.hello(host, {t: 'hello', role: 'host', name: 'Ada', mode: 2, arena: 4, bots: false, seed: 99, code: 'BEAM-7K2'});
  assert(out.some(a => a.to === 'h1' && a.msg.t === 'welcome' && a.msg.role === 'host'), 'host welcome');
  assert(hub.meta.arena === 4 && hub.meta.bots === false && hub.meta.seed === 99 && hub.meta.mode === 2, 'host meta');

  const guest = peer('g1');
  out = hub.hello(guest, {t: 'hello', role: 'guest', name: 'Bea', rfx: 3});
  assert(out.some(a => a.to === 'g1' && a.msg.t === 'welcome' && a.msg.hostId === 'h1'), 'guest welcome');
  assert(out.some(a => a.to === 'h1' && a.msg.t === 'peer-joined' && a.msg.id === 'g1' && a.msg.rfx === 3), 'peer-joined to host');

  out = hub.route('h1', {t: 'offer', to: 'g1', sdp: {type: 'offer', sdp: 'x'}});
  assert(out.length === 1 && out[0].to === 'g1' && out[0].msg.from === 'h1' && out[0].msg.t === 'offer', 'offer host->guest');

  out = hub.route('g1', {t: 'answer', to: 'h1', sdp: {type: 'answer', sdp: 'y'}});
  assert(out.length === 1 && out[0].to === 'h1' && out[0].msg.t === 'answer', 'answer guest->host');

  out = hub.route('g1', {t: 'ice', to: 'someone-else', candidate: {candidate: 'c'}});
  assert(out.length === 1 && out[0].to === 'h1', 'guest ice forced to host');

  out = hub.route('h1', {t: 'relay', to: 'g1', ch: 'state', data: 'abc'});
  assert(out.length === 1 && out[0].to === 'g1' && out[0].msg.t === 'relay', 'relay host->guest');

  out = hub.route('g1', {t: 'relay', ch: 'events', json: {t: 'ping'}});
  assert(out.length === 1 && out[0].to === 'h1', 'guest relay to host');
}

function testLeave() {
  const hub = new RoomHub();
  hub.hello(peer('h1'), {role: 'host', name: 'Ada'});
  hub.hello(peer('g1'), {role: 'guest', name: 'Bea'});
  hub.hello(peer('g2'), {role: 'guest', name: 'Cy'});
  let out = hub.leave('g1');
  assert(out.length === 1 && out[0].to === 'h1' && out[0].msg.t === 'peer-left' && out[0].msg.id === 'g1', 'peer-left');
  out = hub.leave('h1');
  assert(out.some(a => a.to === 'g2' && a.msg && a.msg.t === 'host-left'), 'host-left to remaining guest');
  assert(out.some(a => a.to === 'g2' && a.close === 4000 && a.reason === 'Host left'), 'close remaining guest');
  assert(hub.hostId == null && hub.peers.size === 0 && hub.destroyed, 'host leave destroys room');
  assert(!hub.list().some(p => p.role === 'host'), 'no host transfer');
  out = hub.hello(peer('g2'), {role: 'guest', name: 'Cy'});
  assert(out[0].msg.t === 'error' && /no host/.test(out[0].msg.msg), 'destroyed room has no host');
}

function testNoHostAndSecondHost() {
  const hub = new RoomHub();
  let out = hub.hello(peer('g1'), {role: 'guest', name: 'Bea'});
  assert(out[0].msg.t === 'error' && /no host/.test(out[0].msg.msg), 'guest needs host');
  hub.hello(peer('h1'), {role: 'host', name: 'Ada'});
  out = hub.hello(peer('h2'), {role: 'host', name: 'Other'});
  assert(out[0].msg.t === 'error' && /host/.test(out[0].msg.msg), 'second host rejected');
}

function testWorkerFiles() {
  assert(/new_sqlite_classes\s*=\s*\["RoomDO"\]/.test(wrangler), 'sqlite RoomDO migration');
  assert(/new_sqlite_classes\s*=\s*\["LobbyDO"\]/.test(wrangler), 'sqlite LobbyDO migration');
  assert(/ALLOWED_ORIGINS\s*=\s*"https:\/\/gerdonabbink.github.io"/.test(wrangler), 'CORS origin');
  assert(/compatibility_date/.test(wrangler), 'compatibility_date');
  assert(/class RoomDO/.test(worker), 'RoomDO class');
  assert(/acceptWebSocket/.test(worker), 'hibernatable acceptWebSocket');
  assert(/webSocketMessage/.test(worker) && /webSocketClose/.test(worker) && /webSocketError/.test(worker), 'WS hibernation handlers');
  assert(/\/health/.test(worker) && /p2p-signaling/.test(worker), 'health route');
  assert(/\/ice/.test(worker), 'ice route');
  assert(/destroyRoom/.test(worker) && /HOST_LEFT_CODE/.test(worker) && /HOST_LEFT_REASON/.test(worker), 'RoomDO closes guests on host leave');
  assert(/clearRoomStorage/.test(worker) && /deleteAll/.test(worker), 'RoomDO clears storage');
  assert(/unregister/.test(worker), 'host leave unregisters lobby');
}

const tests = [
  ['normalize', testNormalize],
  ['route', testHostGuestRoute],
  ['leave', testLeave],
  ['guards', testNoHostAndSecondHost],
  ['worker-files', testWorkerFiles]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
