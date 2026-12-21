// P2P host/guest session protocol: sim host, binary snapshots/inputs, fallback wiring.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  HostMatch, shouldDropSnapshot, shouldFallback, makeRoomCode, normalizeRoomCode,
  b64enc, b64dec, DC_WAIT_MS, SNAP_DROP_BYTES, wsRoomUrl, defaultP2pUrl
} from '../p2p.js';
import {encodeInput, decode, C_INPUT, S_SNAPSHOT, BTN_FIRE} from '../protocol.js';
import {TICK_HZ, SNAP_HZ} from '../sim.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const mp = fs.readFileSync(path.join(root, 'mp-client.js'), 'utf8');
const p2p = fs.readFileSync(path.join(root, 'p2p.js'), 'utf8');

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function testCodes() {
  const c = makeRoomCode();
  assert(/^BEAM-[A-Z0-9]{3}$/.test(c), 'room code ' + c);
  assert(normalizeRoomCode('beam-7k2') === 'BEAM-7K2', 'normalize');
  assert(wsRoomUrl('https://p2p.example', 'beam-7k2') === 'wss://p2p.example/room/BEAM-7K2', 'ws url');
  assert(defaultP2pUrl() === 'https://beamcade-p2p.gerdon262.workers.dev', 'default p2p url');
}

function testDefaultUrlPriority() {
  const prevLoc = globalThis.location;
  const prevLs = globalThis.localStorage;
  const store = {};
  globalThis.localStorage = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  };
  try {
    globalThis.location = {search: ''};
    assert(defaultP2pUrl() === 'https://beamcade-p2p.gerdon262.workers.dev', 'fallback default');
    store['beamcade-p2p-url'] = 'https://stored.example/';
    assert(defaultP2pUrl() === 'https://stored.example', 'localStorage override');
    globalThis.location = {search: '?p2p=https://query.example/'};
    assert(defaultP2pUrl() === 'https://query.example', 'query override');
  } finally {
    if (prevLoc === undefined) delete globalThis.location; else globalThis.location = prevLoc;
    if (prevLs === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLs;
  }
}

function testDropFallback() {
  assert(!shouldDropSnapshot(0) && !shouldDropSnapshot(SNAP_DROP_BYTES), 'keep at cap');
  assert(shouldDropSnapshot(SNAP_DROP_BYTES + 1), 'drop stale over 65536');
  assert(!shouldFallback(DC_WAIT_MS - 1, false), 'wait before fallback');
  assert(shouldFallback(DC_WAIT_MS, false), 'fallback at ~5s');
  assert(!shouldFallback(DC_WAIT_MS + 100, true), 'no fallback if dc open');
}

function testHostGuestProtocol() {
  const host = new HostMatch({seed: 7, arena: 3, mode: 0, bots: false, hostName: 'Ada'});
  assert(host.game === undefined, 'no nested game');
  assert(host.match.ents.length === 1, 'host alone, no bots');
  const seat = host.addGuest('g1', 'Bea');
  assert(seat && seat.id === 1, 'guest slot 1');
  const welcome = host.welcomeFor(seat, {code: 'BEAM-7K2', playerId: 'g1'});
  assert(welcome.t === 'welcome' && welcome.slot === 1 && welcome.seed === 7 && welcome.arena === 3, 'welcome fields');
  assert(welcome.tickHz === TICK_HZ && welcome.snapHz === SNAP_HZ, '60/30 rates');

  const buf = encodeInput({seq: 1, tick: 1, fwd: 1, side: 0, buttons: 0, yaw: 0, pitch: 0, ping: 12});
  const msg = host.handleBinary('g1', buf);
  assert(msg && msg.type === C_INPUT && msg.seq === 1, 'guest input decoded');
  host.queueHostInput({seq: 1, tick: 1, fwd: 0, side: 0, buttons: BTN_FIRE, yaw: 0, pitch: 0});

  let snapped = false, packet = null, shared = null;
  for (let i = 0; i < 4; i++) {
    if (host.step()) {
      snapped = true;
      const take = host.takeSnapshot();
      shared = take.shared;
      packet = host.packetFor(seat.id, take.shared, take.body);
    }
  }
  assert(snapped && packet, '30Hz snapshot');
  const snap = decode(packet);
  assert(snap.type === S_SNAPSHOT, 'binary snapshot');
  assert(snap.ents.some(e => e.id === 0) && snap.ents.some(e => e.id === 1), 'host+guest in snap');
  assert(snap.lastProcessedSeq === 1, 'guest ack');
  const hostPkt = decode(host.packetFor(0, shared, host.takeSnapshot().body));
  assert(hostPkt.local, 'host local physics patched');

  const round = b64dec(b64enc(packet));
  assert(decode(round).tick === snap.tick, 'relay b64 snapshot');

  host.removeGuest('g1');
  assert(!host.seats[1] || host.seats[1].bot !== false || !host.seats[1].human, 'guest left');
}

function testBotsToggle() {
  const on = new HostMatch({seed: 1, arena: 0, mode: 0, bots: true, hostName: 'Ada'});
  assert(on.match.ents.some(e => e.bot), 'bots fill empty seats');
  const off = new HostMatch({seed: 1, arena: 0, mode: 0, bots: false, hostName: 'Ada'});
  assert(off.match.ents.every(e => !e.bot), 'no-bots custom match');
}

function testUiAndSw() {
  assert(/id="mpNetMode"/.test(html) && /P2P Host \(Cloudflare\)/.test(html) && /Dedicated Server/.test(html), 'mode selector');
  assert(/id="mpP2pUrl"/.test(html) && /beamcade-p2p-url/.test(html), 'p2p url field + storage');
  assert(/https:\/\/beamcade-p2p\.gerdon262\.workers\.dev/.test(html) && /https:\/\/beamcade-p2p\.gerdon262\.workers\.dev/.test(p2p), 'default worker url');
  assert(/id="mpHost"/.test(html) && /Host Room/.test(html), 'host room button');
  assert(/id="mpArena"/.test(html) && /id="mpBots"/.test(html), 'map + bots');
  assert(/id="lobbyCode"/.test(html) && /Join Room/.test(html), 'join room');
  assert(/p2p=/.test(html) || /\?p2p=/.test(fs.readFileSync(path.join(root, 'README.md'), 'utf8')), 'p2p query');
  assert(/beamcade-v18/.test(sw) && /p2p\.js/.test(sw), 'sw cache includes p2p.js');
  assert(/from '\.\/p2p\.js'/.test(mp), 'mp-client imports p2p');
  assert(/ordered:\s*false,\s*maxRetransmits:\s*0/.test(p2p), 'unreliable state dc');
  assert(/createDataChannel\('events',\s*\{ordered:\s*true\}\)/.test(p2p), 'reliable events dc');
  assert(/bufferedAmount/.test(p2p) && /65536/.test(p2p), 'drop stale snapshots');
  assert(/iceRestart/.test(p2p), 'ICE restart');
  assert(/DC_WAIT_MS = 5000/.test(p2p), '5s fallback');
}

const tests = [
  ['codes', testCodes],
  ['default-url-priority', testDefaultUrlPriority],
  ['drop-fallback', testDropFallback],
  ['host-guest-protocol', testHostGuestProtocol],
  ['bots-toggle', testBotsToggle],
  ['ui-sw', testUiAndSw]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
