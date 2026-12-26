// BeamCade player-hosted WebRTC P2P. Host runs sim.js; guests predict/reconcile.
import {createMatch, MAX_PLAYERS, TICK_HZ, SNAP_HZ, TICK_DT, BOT_NAMES, MATCH, clampRoundLen, clampMaxScore, cleanRules, mulberry32} from './sim.js';
import {
  encodeSnapshotShared, patchSnapshotClient, encodeInput, decode, toArrayBuffer,
  C_INPUT, C_PING
} from './protocol.js';

export const DC_WAIT_MS = 5000;
export const SNAP_DROP_BYTES = 65536;
export const HB_MS = 1000;
export const HB_TIMEOUT_MS = 8000;
export const SIG_PING_MS = 20000;
export const PUBLIC_STUN = [
  {urls: 'stun:stun.cloudflare.com:3478'},
  {urls: 'stun:stun.l.google.com:19302'}
];

const CODE_ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeRoomCode(code) {
  return String(code || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16).replace(/^(?:BEAM-?)?([A-Z0-9]{4})$/, 'BEAM-$1');
}
// Players see and type only the 4 characters. Between the games the code keeps its BEAM- in front
export const roomId = code => String(code || '').replace(/^BEAM-(?=[A-Z0-9]{4}$)/, '');

export function makeRoomCode(rnd = Math.random) {
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_ALPH[Math.floor(rnd() * CODE_ALPH.length)];
  return 'BEAM-' + s;
}

export function roomCodeAlphabet() { return CODE_ALPH; }

// Most people (and bots) in a room: 2 to 8
export const clampPlayers = n => Number.isFinite(n) ? Math.max(2, Math.min(MAX_PLAYERS, n | 0)) : MAX_PLAYERS;
export const NEXT_MAPS = ['same', 'random', 'list'];

// The map of the next round, as the host set it: the same one, any other one, or the next in the list
export function nextArena(arena, how, count, rnd = Math.random) {
  if (how === 'list') return (arena + 1) % count;
  if (how === 'random') return (arena + 1 + Math.floor(rnd() * (count - 1))) % count;
  return arena;
}

export const PUBLIC_ROOM_CODE = 'PUBLIC-1';
export const MAP_NAMES = ['Neon', 'Playroom', 'Battlefield', 'Rooftops', 'Orbital Dock', 'Skatepark', 'Pinball', 'Kitchen', 'Factory'];
export const RECENT_ROOMS_KEY = 'beamcade-recent-rooms';
export const MP_STATS_KEY = 'beamcade-mp-stats';
export const RECENT_ROOMS_MAX = 3;

function lsOf(store) {
  if (store) return store;
  try { return localStorage; } catch (e) { return null; }
}

export function isNoHostError(msg) {
  return /no host/i.test(String(msg || ''));
}

export function isRoomHasHostError(msg) {
  return /room has a host/i.test(String(msg || ''));
}

export function nextQuickPlayAction(phase, err) {
  if (!err) return 'done';
  if (phase === 'join' && isNoHostError(err)) return 'host';
  if (phase === 'host' && isRoomHasHostError(err)) return 'rejoin';
  return 'fail';
}

export function mapNameOf(arena) {
  return MAP_NAMES[Math.max(0, Math.min(MAP_NAMES.length - 1, arena | 0))] || 'Neon';
}

export function pickOpenLobby(list) {
  const rows = Array.isArray(list) ? list : [];
  return rows.filter(hasSeat).sort((a, b) => (b.players | 0) - (a.players | 0))[0] || null; // the room with the most people
}
const hasSeat = r => !!(r && r.code && r.isPublic === true && (r.players | 0) < (r.maxPlayers == null ? 8 : r.maxPlayers | 0));

// Always-open rooms: rows in the public list that become a real room when someone presses one.
// Always one Free-for-all, one Team battle and one Capture flag. Everybody gets the same rows, so who presses the same one meets:
// the room IDs are random and new every day (UTC), the maps are random and new every 10 minutes. Nothing runs until someone presses.
export const OPEN_ROOMS = 3;
export const OPEN_WAIT = 15; // seconds between two rounds
const OPEN_MODES = [0, 1, 2];
export function openRooms(now = Date.now()) {
  const id = mulberry32(Math.floor(now / 86400000)), rnd = mulberry32(Math.floor(now / 600000)), maps = MAP_NAMES.map((n, i) => i);
  return OPEN_MODES.map(mode => {
    const arena = maps.splice(Math.floor(rnd() * maps.length), 1)[0];
    return {code: makeRoomCode(id), arena, mode, map: mapNameOf(arena)};
  });
}

// The open rows that fill the list up to three. Not the ones that are a real room already
export function fillRooms(lobbies, rooms = openRooms()) {
  const rows = Array.isArray(lobbies) ? lobbies : [];
  return rooms.filter(o => !rows.some(r => r.code === o.code || hasSeat(r) && r.map === o.map && (r.mode | 0) === o.mode))
    .slice(0, Math.max(0, OPEN_ROOMS - rows.filter(hasSeat).length));
}

// How such a room is played: full of Easy bots, a player takes a bot's seat. auto = the next round starts by itself, on a random map
export function openRoomOpts(room) {
  const team = room.mode === 1 || room.mode === 2, auto = room.auto !== false;
  return {code: room.code, arena: room.arena, mode: room.mode, botCount: MAX_PLAYERS - 1, isPublic: true, auto, nextMap: auto ? 'random' : 'same', matchLen: room.matchLen, maxScore: room.maxScore,
    rules: {diff: 0, ...(team ? {teams: 2, size: MAX_PLAYERS / 2} : {}), ...room.rules}};
}

export async function fetchLobbies(httpBase) {
  const base = String(httpBase || '').replace(/\/$/, '');
  if (!base) return [];
  try {
    const res = await fetch(base + '/lobbies');
    const data = await res.json();
    const rows = data && Array.isArray(data.lobbies) ? data.lobbies : [];
    return rows.filter(r => r && r.isPublic === true);
  } catch (e) { return []; }
}

export function maskRoomKey(code, hide) {
  if (!code) return '';
  return hide ? 'HIDDEN' : String(code);
}

function recentRow(r) {
  return {
    code: normalizeRoomCode(r && r.code),
    role: r && r.role === 'host' ? 'host' : 'guest',
    ts: r && r.ts ? +r.ts : 0,
    isPublic: !!(r && r.isPublic === true)
  };
}

export function loadRecentRooms(store) {
  const ls = lsOf(store);
  try {
    const raw = ls && ls.getItem(RECENT_ROOMS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    const rows = list.map(recentRow).filter(r => r.code);
    const pub = rows.filter(r => r.isPublic === true).sort((a, b) => b.ts - a.ts).slice(0, RECENT_ROOMS_MAX);
    if (ls && rows.some(r => r.isPublic !== true)) {
      try { ls.setItem(RECENT_ROOMS_KEY, JSON.stringify(pub)); } catch (e) {}
    }
    return pub;
  } catch (e) { return []; }
}

export function rememberRecentRoom(code, role, store, ts, opt) {
  const ls = lsOf(store);
  const key = normalizeRoomCode(code);
  const pub = !!(opt && opt.isPublic === true);
  if (!key || !ls) return loadRecentRooms(ls);
  const prev = loadRecentRooms(ls).filter(r => r.code !== key);
  if (!pub) {
    try { ls.setItem(RECENT_ROOMS_KEY, JSON.stringify(prev)); } catch (e) {}
    return prev;
  }
  const next = [{code: key, role: role === 'host' ? 'host' : 'guest', ts: ts == null ? Date.now() : +ts, isPublic: true}]
    .concat(prev)
    .slice(0, RECENT_ROOMS_MAX);
  try { ls.setItem(RECENT_ROOMS_KEY, JSON.stringify(next)); } catch (e) {}
  return next;
}

export function defaultMpStats() {
  return {wins: 0, kills: 0, deaths: 0, bestStreak: 0};
}

export function loadMpStats(store) {
  const ls = lsOf(store);
  const base = defaultMpStats();
  try {
    const raw = ls && ls.getItem(MP_STATS_KEY);
    const s = raw ? JSON.parse(raw) : null;
    if (!s || typeof s !== 'object') return base;
    return {
      wins: Math.max(0, s.wins | 0),
      kills: Math.max(0, s.kills | 0),
      deaths: Math.max(0, s.deaths | 0),
      bestStreak: Math.max(0, s.bestStreak | 0)
    };
  } catch (e) { return base; }
}

export function saveMpStats(stats, store) {
  const ls = lsOf(store);
  const next = {
    wins: Math.max(0, (stats && stats.wins) | 0),
    kills: Math.max(0, (stats && stats.kills) | 0),
    deaths: Math.max(0, (stats && stats.deaths) | 0),
    bestStreak: Math.max(0, (stats && stats.bestStreak) | 0)
  };
  try { if (ls) ls.setItem(MP_STATS_KEY, JSON.stringify(next)); } catch (e) {}
  return next;
}

export function kdRatio(kills, deaths) {
  const k = Math.max(0, kills | 0), d = Math.max(0, deaths | 0);
  if (!d) return k.toFixed(2);
  return (k / d).toFixed(2);
}

export function applyMpKill(stats, ev, slot) {
  const next = {...defaultMpStats(), ...(stats || {})};
  const me = slot | 0;
  if ((ev && ev.a) === me) {
    next.kills = (next.kills | 0) + 1;
    next._streak = (next._streak | 0) + 1;
    if (next._streak > (next.bestStreak | 0)) next.bestStreak = next._streak;
  }
  if ((ev && ev.b) === me) {
    next.deaths = (next.deaths | 0) + 1;
    next._streak = 0;
  }
  return next;
}

export function applyMpMatchEnd(stats, won) {
  const next = {...defaultMpStats(), ...(stats || {})};
  if (won) next.wins = (next.wins | 0) + 1;
  next._streak = 0;
  return next;
}

export function mpWonFromScores(ents, slot) {
  const list = (Array.isArray(ents) ? ents : []).filter(Boolean);
  const me = list.find(e => (e.id | 0) === (slot | 0));
  if (!me) return false;
  const my = me.score | 0;
  return list.every(e => (e.score | 0) <= my);
}

// Did you win? ev = the match end event (a = winner, 255 = time ran out). Same rules as offline.
export function mpWon(ents, slot, mode, ev = {}) {
  const list = (Array.isArray(ents) ? ents : []).filter(Boolean), me = list.find(e => e.id === slot), x = ev.extra || {};
  if (!me) return false;
  if (mode === 2) {
    if (x.w != null) return x.w === me.team;
    const by = list.find(e => e.id === ev.a);
    return !!by && by.team === me.team;
  }
  if (mode === 1) {
    const tot = {};
    for (const e of list) tot[e.team] = (tot[e.team] | 0) + (e.score | 0);
    return Object.keys(tot).every(t => +t === me.team || tot[t] < tot[me.team]);
  }
  if (ev.a != null && ev.a !== 255) return ev.a === slot;
  if (mode === 5 || mode === 6) return false;
  const best = mode === 3 ? (a, b) => a.deaths - b.deaths || b.score - a.score : (a, b) => b.score - a.score || a.deaths - b.deaths;
  return list.every(e => e === me || best(me, e) <= 0);
}

// A team match where your team shares the top place. ev as in mpWon
export function mpDraw(ents, slot, mode, ev = {}) {
  if (mode === 2) return !!ev.extra && ev.extra.w === 0;
  if (mode !== 1) return false;
  const me = ents.find(e => e.id === slot), tot = {};
  for (const e of ents) tot[e.team] = (tot[e.team] | 0) + (e.score | 0);
  return !!me && Object.keys(tot).some(t => +t !== me.team && tot[t] === tot[me.team]) && Object.values(tot).every(v => v <= tot[me.team]);
}

// XP for an online match, same sums as endMatch() in index.html. diff = bot skill of the room
export function mpMatchXp({mode, score, style, won, diff = 1}) {
  if (mode === 5) return won ? 40 : 0;
  if (mode >= 6) return 0; // training
  return 25 + score * 10 + Math.floor(style / 20) + (won ? 50 : 0) + diff * 10;
}

export function shouldDropSnapshot(bufferedAmount) {
  return (bufferedAmount || 0) > SNAP_DROP_BYTES;
}

export function shouldFallback(elapsedMs, dcOpen) {
  return !dcOpen && elapsedMs >= DC_WAIT_MS;
}

export function defaultP2pUrl() {
  try {
    const q = new URLSearchParams(location.search).get('p2p');
    if (q) return q.replace(/\/$/, '');
  } catch (e) {}
  try {
    const s = localStorage.getItem('beamcade-p2p-url');
    if (s) return s.replace(/\/$/, '');
  } catch (e) {}
  return 'https://beamcade-p2p.gerdon262.workers.dev';
}

export function wsRoomUrl(httpBase, code) {
  const base = String(httpBase || '').replace(/\/$/, '');
  const ws = base.replace(/^http/, 'ws');
  return ws + '/room/' + encodeURIComponent(normalizeRoomCode(code));
}

export function b64enc(buf) {
  const u8 = buf instanceof ArrayBuffer ? new Uint8Array(buf) : buf instanceof Uint8Array ? buf : new Uint8Array(toArrayBuffer(buf));
  let s = '';
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s);
}

export function b64dec(s) {
  const bin = atob(String(s || ''));
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8.buffer;
}

export async function fetchIce(httpBase) {
  const base = String(httpBase || '').replace(/\/$/, '');
  try {
    const res = await fetch(base + '/ice');
    const data = await res.json();
    if (data && Array.isArray(data.iceServers) && data.iceServers.length) return data.iceServers;
  } catch (e) {}
  return PUBLIC_STUN.slice();
}

function rtcOk() {
  return typeof RTCPeerConnection === 'function';
}

export class HostMatch {
  constructor({seed, arena = 0, mode = 0, bots = true, maxBots, hostName = 'Host', hostRfx = 0, matchLen, maxScore, rules, maxPlayers} = {}) {
    this.maxPlayers = clampPlayers(maxPlayers);
    this.seed = (seed == null ? (Math.random() * 0xffffffff) : seed) >>> 0;
    this.arena = arena | 0;
    this.mode = mode | 0;
    this.bots = bots !== false;
    this.maxBots = this.bots ? Math.max(0, Math.min(MAX_PLAYERS - 1, maxBots == null ? MAX_PLAYERS - 1 : maxBots | 0)) : 0;
    if (this.maxBots <= 0) this.bots = false;
    this.matchLen = clampRoundLen(matchLen == null ? MATCH : matchLen);
    this.maxScore = clampMaxScore(this.mode, maxScore);
    this.rules = cleanRules(this.mode, rules);
    // team modes with a team size: bots keep these seats filled, whatever the number of bots says. More friends than seats still fit in
    this.fill = this.rules.teams * this.rules.size;
    this.match = createMatch({seed: this.seed, arena: this.arena, mode: this.mode, matchLen: this.matchLen, maxScore: this.maxScore, rules: this.rules});
    this.seats = Array(MAX_PLAYERS).fill(null);
    this.snapEvery = Math.max(1, Math.round(TICK_HZ / SNAP_HZ));
    this.snapI = 0;
    this.hostSlot = 0;
    this.match.addPlayer({id: 0, name: hostName || 'Host', bot: false, rfx: hostRfx | 0});
    this.seats[0] = {id: 0, human: true, name: hostName || 'Host', bot: false, peerId: 'host', lastSeq: 0, rfx: hostRfx | 0};
    this.backfill();
  }

  names() {
    return this.seats.map(s => s ? {id: s.id, name: s.name, bot: !s.human, rfx: s.rfx | 0} : null);
  }

  humanCount() {
    let n = 0;
    for (const s of this.seats) if (s && s.human) n++;
    return n;
  }

  backfill() {
    if (!this.bots && !this.fill) return;
    if (this.humanCount() <= 0) return;
    let nBot = 0, n = 0;
    for (const s of this.seats) if (s) { n++; if (s.bot) nBot++; }
    for (let i = 0; i < (this.fill || MAX_PLAYERS); i++) {
      if (!this.fill && (nBot >= this.maxBots || n >= this.maxPlayers)) break;
      if (this.seats[i]) continue;
      const name = BOT_NAMES[i % BOT_NAMES.length];
      const ent = this.match.addPlayer({id: i, name, bot: true});
      if (ent) { this.seats[i] = {id: i, human: false, name, bot: true, peerId: 'bot-' + i}; nBot++; n++; }
    }
  }

  allocSeat() {
    for (let i = 0; i < MAX_PLAYERS; i++) {
      if (this.seats[i] && !this.seats[i].human) {
        this.match.removePlayer(i);
        this.seats[i] = null;
        return i;
      }
    }
    for (let i = 0; i < MAX_PLAYERS; i++) if (!this.seats[i]) return i;
    return -1;
  }

  addGuest(peerId, name, rfx) {
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const s = this.seats[i];
      if (s && s.human && s.peerId === peerId) { if (rfx != null) this.setRfx(s.id, rfx); return s; }
    }
    const slot = this.allocSeat();
    if (slot < 0) return null;
    const nm = String(name || 'Player').slice(0, 20);
    this.match.addPlayer({id: slot, name: nm, bot: false, rfx: rfx | 0});
    const seat = {id: slot, human: true, name: nm, bot: false, peerId, lastSeq: 0, rfx: rfx | 0};
    this.seats[slot] = seat;
    this.backfill();
    return seat;
  }

  setRfx(id, rfx) {
    const n = Math.max(0, Math.min(3, rfx | 0));
    const s = this.seats[id]; if (s) s.rfx = n;
    this.match.setRfx(id, n);
  }

  removeGuest(peerId) {
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const s = this.seats[i];
      if (s && s.human && s.peerId === peerId) {
        this.match.removePlayer(i);
        this.seats[i] = null;
        this.backfill();
        return i;
      }
    }
    return -1;
  }

  seatByPeer(peerId) {
    return this.seats.find(s => s && s.peerId === peerId) || null;
  }

  queueHostInput(inp) {
    this.match.queueInput(0, {...inp, ping: 0});
  }

  queueGuestInput(peerId, msg) {
    const seat = this.seatByPeer(peerId);
    if (!seat) return false;
    return this.match.queueInput(seat.id, msg);
  }

  handleBinary(peerId, buf) {
    let msg;
    try { msg = decode(toArrayBuffer(buf)); } catch (e) { return null; }
    if (msg.type === C_INPUT) this.queueGuestInput(peerId, msg);
    return msg;
  }

  step() {
    this.match.step();
    this.snapI++;
    return this.snapI % this.snapEvery === 0;
  }

  takeSnapshot() {
    const shared = this.match.snapshotFor(-1);
    const body = encodeSnapshotShared(shared);
    return {shared, body};
  }

  packetFor(slot, shared, body) {
    const loc = this.match.localPhysics(slot);
    return patchSnapshotClient(body, {lastProcessedSeq: loc.lastSeq, local: loc});
  }

  welcomeFor(seat, extra = {}) {
    return {
      t: 'welcome',
      playerId: extra.playerId || seat.peerId,
      slot: seat.id,
      room: extra.room || '',
      code: extra.code || '',
      mode: this.mode,
      arena: this.arena,
      seed: this.seed,
      tickHz: TICK_HZ,
      snapHz: SNAP_HZ,
      matchLen: this.matchLen,
      maxScore: this.maxScore,
      rules: this.rules,
      isPublic: extra.isPublic === true,
      auto: extra.auto === true
    };
  }
}

class Emitter {
  constructor() { this.handlers = {}; }
  on(ev, fn) { this.handlers[ev] = fn; return this; }
  emit(ev, data) { const fn = this.handlers[ev]; if (fn) fn(data); }
}

function openSignal(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const t = setTimeout(() => { try { ws.close(); } catch (e) {} reject(new Error('signaling timeout')); }, 8000);
    ws.onopen = () => { clearTimeout(t); resolve(ws); };
    ws.onerror = () => { clearTimeout(t); reject(new Error('signaling failed')); };
  });
}

export class P2PHost extends Emitter {
  constructor(opt = {}) {
    super();
    this.workerUrl = String(opt.workerUrl || '').replace(/\/$/, '');
    this.code = normalizeRoomCode(opt.code || makeRoomCode());
    this.name = opt.name || 'Host';
    this.rfx = opt.rfx | 0;
    this._setRound(opt);
    this.closed = opt.closed === true; // nobody new while a round is on
    this.ws = null;
    this.ice = PUBLIC_STUN.slice();
    this.peers = new Map();
    this.seq = 1;
    this.pingMs = 0;
    this.connected = false;
    this.slot = 0;
    this.playerId = 'host';
    this._acc = 0;
    this._last = 0;
    this._hb = 0;
    this._sigPing = 0;
    this._want = false;
    this.deferWelcome = !!opt.deferWelcome;
    this._gameWelcomed = false;
    this.isPublic = opt.isPublic === true;
    this.auto = opt.auto === true; // always-open room: the next round starts by itself
    this.resting = false; // between two rounds
  }

  // the match settings and a fresh game with only the host and bots in it
  _setRound(opt) {
    this.mode = opt.mode | 0;
    this.arena = opt.arena == null ? 0 : opt.arena | 0;
    this.map = opt.map || mapNameOf(this.arena);
    this.bots = opt.bots !== false;
    this.maxBots = opt.maxBots == null ? (this.bots ? MAX_PLAYERS - 1 : 0) : Math.max(0, opt.maxBots | 0);
    if (this.maxBots <= 0) this.bots = false;
    this.seed = (opt.seed == null ? (Math.random() * 0xffffffff) : opt.seed) >>> 0;
    this.matchLen = clampRoundLen(opt.matchLen == null ? MATCH : opt.matchLen);
    this.maxScore = clampMaxScore(this.mode, opt.maxScore);
    if (opt.maxPlayers != null || !this.maxPlayers) this.maxPlayers = clampPlayers(opt.maxPlayers);
    if (opt.nextMap != null || !this.nextMap) this.nextMap = NEXT_MAPS.includes(opt.nextMap) ? opt.nextMap : 'same';
    this.game = new HostMatch({maxPlayers: this.maxPlayers, seed: this.seed, arena: this.arena, mode: this.mode, bots: this.bots, maxBots: this.maxBots, hostName: this.name, hostRfx: this.rfx, matchLen: this.matchLen, maxScore: this.maxScore, rules: opt.rules});
    this.rules = this.game.rules;
    if (this.game.fill) this.bots = this.game.fill > 1; // for the room list
  }

  // The match is over, the room stays. Until the next round a public room is not in the list, so nobody lands in an empty wait
  endRound() {
    this.resting = true;
    this._sendMeta();
    if (!this.auto) return;
    this.nextAt = Date.now() + OPEN_WAIT * 1000;
    for (const peer of this.peers.values()) if (peer.welcomed) this._sendEvents(peer, {t: 'next', left: OPEN_WAIT});
  }

  // Same room, same players, new match
  nextRound(opt = {}) {
    this._setRound(opt);
    for (const peer of this.peers.values()) peer.seat = this.game.addGuest(peer.id, peer.seat.name);
    this._acc = 0;
    this.resting = false;
    this._sendMeta();
    for (const peer of this.peers.values()) {
      if (!peer.welcomed) continue; // still connecting: gets its welcome when the line is open
      peer.welcomed = false;
      this._welcomeGuest(peer);
    }
    this._gameWelcomed = false;
    this._emitHostWelcome();
  }

  _sendMeta() {
    this._sendSig({t: 'meta', meta: {mode: this.mode, arena: this.arena, map: this.map, bots: this.bots, seed: this.seed, maxPlayers: this.maxPlayers, isPublic: this.isPublic && !this.resting && !this.closed}});
  }

  // Close or open the door. A closed room lets people in only between two rounds, and is not in the public list
  setClosed(on) {
    this.closed = !!on;
    this._sendMeta();
  }

  // Why a new player can't come in now, or ''
  refuse() {
    if (this.game.humanCount() >= this.maxPlayers) return 'room full';
    return this.closed && !this.resting ? 'the host takes nobody new during a round. Try again when it is over' : '';
  }

  // Send a player out of the room. The line stays open a moment, so the message gets there
  kick(id) {
    const peer = this.peers.get(id);
    if (!peer) return false;
    this._sendEvents(peer, {t: 'removed'});
    const pc = peer.pc;
    peer.pc = null;
    if (pc) setTimeout(() => { try { pc.close(); } catch (e) {} }, 1000);
    this._dropGuest(id);
    return true;
  }

  _emitHostWelcome() {
    if (this._gameWelcomed) return;
    this._gameWelcomed = true;
    this.emit('welcome', this.game.welcomeFor(this.game.seats[0], {code: this.code, playerId: 'host', isPublic: this.isPublic === true, auto: this.auto}));
    this.emit('match', {seed: this.seed, arena: this.arena, mode: this.mode, code: this.code, slot: 0, names: this.game.names()});
  }

  async start() {
    this._want = true;
    this.ice = await fetchIce(this.workerUrl);
    this.ws = await openSignal(wsRoomUrl(this.workerUrl, this.code));
    this.ws.onmessage = ev => this._onSignal(ev.data);
    this.ws.onclose = () => { this.connected = false; this.emit('status', 'disconnected'); };
    this.ws.onerror = () => { try { this.leave(); } catch (e) {} };
    this._sendSig({
      t: 'hello', role: 'host', name: this.name, code: this.code,
      mode: this.mode, arena: this.arena, bots: this.bots, seed: this.seed,
      isPublic: this.isPublic === true && !this.closed, map: this.map, rfx: this.rfx | 0
    });
    this._sendMeta(); // the Worker takes the number of players from here, not from the hello
    this.connected = true;
    this.emit('status', 'connected');
    this._sigPing = setInterval(() => this._sendSig({t: 'ping', ts: Date.now()}), SIG_PING_MS);
    this._hb = setInterval(() => this._heartbeat(), HB_MS);
    this._last = performance.now();
    if (!this.deferWelcome) this._emitHostWelcome();
  }

  _sendSig(msg) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  _onSignal(raw) {
    let msg;
    try { msg = typeof raw === 'string' ? JSON.parse(raw) : JSON.parse(new TextDecoder().decode(raw)); } catch (e) { return; }
    if (!msg || !msg.t) return;
    if (msg.t === 'welcome') { if (this.deferWelcome) this._emitHostWelcome(); return; }
    if (msg.t === 'error') { this.emit('error', msg.msg); if (this.deferWelcome) this.leave(); return; }
    if (msg.t === 'peer-joined') { this._onGuest(msg); return; }
    if (msg.t === 'peer-left') { this._dropGuest(msg.id); return; }
    if (msg.t === 'answer') { this._onAnswer(msg); return; }
    if (msg.t === 'ice') { this._onIce(msg); return; }
    if (msg.t === 'ice-restart') { this._restart(msg.from); return; }
    if (msg.t === 'relay') { this._onRelay(msg); return; }
  }

  async _onGuest(msg) {
    const no = this.refuse(), seat = no ? null : this.game.addGuest(msg.id, msg.name, msg.rfx);
    if (!seat) { this._sendSig({t: 'relay', to: msg.id, ch: 'events', json: {t: 'error', msg: no || 'room full'}}); return; }
    const peer = {id: msg.id, seat, pc: null, state: null, events: null, fallback: false, openedAt: Date.now(), lastPong: Date.now(), pendingIce: []};
    this.peers.set(msg.id, peer);
    this.emit('match', {seed: this.seed, arena: this.arena, mode: this.mode, code: this.code, slot: 0, names: this.game.names()});
    if (!rtcOk()) { peer.fallback = true; this._welcomeGuest(peer); return; }
    try {
      const pc = new RTCPeerConnection({iceServers: this.ice});
      peer.pc = pc;
      const state = pc.createDataChannel('state', {ordered: false, maxRetransmits: 0});
      const events = pc.createDataChannel('events', {ordered: true});
      state.binaryType = 'arraybuffer';
      events.binaryType = 'arraybuffer';
      peer.state = state;
      peer.events = events;
      state.onopen = () => this._dcOpen(peer);
      events.onopen = () => this._dcOpen(peer);
      state.onmessage = ev => this.game.handleBinary(peer.id, ev.data);
      events.onmessage = ev => this._onGuestEvent(peer, ev.data);
      pc.onicecandidate = e => { if (e.candidate) this._sendSig({t: 'ice', to: peer.id, candidate: e.candidate}); };
      pc.oniceconnectionstatechange = () => {
        const st = pc.iceConnectionState;
        if (st === 'disconnected' || st === 'failed') this._restart(peer.id);
      };
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this._sendSig({t: 'offer', to: peer.id, sdp: pc.localDescription});
    } catch (e) {
      peer.fallback = true;
      this._welcomeGuest(peer);
    }
    setTimeout(() => {
      if (!this.peers.has(peer.id)) return;
      if (!this._dcReady(peer)) { peer.fallback = true; this._welcomeGuest(peer); }
    }, DC_WAIT_MS);
  }

  _dcReady(peer) {
    return peer.state && peer.state.readyState === 'open' && peer.events && peer.events.readyState === 'open';
  }

  _dcOpen(peer) {
    if (this._dcReady(peer)) {
      peer.fallback = false;
      peer.lastPong = Date.now();
      this._welcomeGuest(peer);
    }
  }

  _welcomeGuest(peer) {
    if (peer.welcomed || !this.peers.has(peer.id)) return;
    peer.welcomed = true;
    peer.lastPong = Date.now();
    if (this.resting) { this._sendEvents(peer, {t: 'wait', code: this.code, ...(this.auto ? {left: Math.max(0, (this.nextAt - Date.now()) / 1000)} : {})}); return; }
    const w = this.game.welcomeFor(peer.seat, {code: this.code, playerId: peer.id, isPublic: this.isPublic === true, auto: this.auto});
    this._sendEvents(peer, w);
    this._sendEvents(peer, {t: 'match', seed: this.seed, arena: this.arena, mode: this.mode, code: this.code, slot: peer.seat.id, names: this.game.names()});
  }

  _sendEvents(peer, obj) {
    const raw = JSON.stringify(obj);
    if (peer.events && peer.events.readyState === 'open') {
      try { peer.events.send(raw); return; } catch (e) {}
    }
    this._sendSig({t: 'relay', to: peer.id, ch: 'events', json: obj});
  }

  _sendState(peer, buf) {
    if (peer.state && peer.state.readyState === 'open') {
      if (shouldDropSnapshot(peer.state.bufferedAmount)) return;
      try { peer.state.send(buf); return; } catch (e) {}
    }
    if (peer.fallback) this._sendSig({t: 'relay', to: peer.id, ch: 'state', data: b64enc(buf)});
  }

  async _onAnswer(msg) {
    const peer = this.peers.get(msg.from);
    if (!peer || !peer.pc || !msg.sdp) return;
    try {
      await peer.pc.setRemoteDescription(msg.sdp);
      for (const c of peer.pendingIce) { try { await peer.pc.addIceCandidate(c); } catch (e) {} }
      peer.pendingIce = [];
    } catch (e) {}
  }

  async _onIce(msg) {
    const peer = this.peers.get(msg.from);
    if (!peer || !msg.candidate) return;
    if (!peer.pc || !peer.pc.remoteDescription) { peer.pendingIce.push(msg.candidate); return; }
    try { await peer.pc.addIceCandidate(msg.candidate); } catch (e) {}
  }

  async _restart(id) {
    const peer = this.peers.get(id);
    if (!peer || !peer.pc) return;
    try {
      const offer = await peer.pc.createOffer({iceRestart: true});
      await peer.pc.setLocalDescription(offer);
      this._sendSig({t: 'offer', to: peer.id, sdp: peer.pc.localDescription});
    } catch (e) {}
  }

  _onRelay(msg) {
    const peer = this.peers.get(msg.from);
    if (!peer) return;
    peer.fallback = true;
    if (msg.ch === 'state' && msg.data) this.game.handleBinary(peer.id, b64dec(msg.data));
    else if (msg.ch === 'events') this._onGuestEvent(peer, msg.json || msg.data);
  }

  _onGuestEvent(peer, data) {
    let msg = data;
    if (typeof data === 'string') { try { msg = JSON.parse(data); } catch (e) { return; } }
    else if (data && data.t) msg = data;
    else {
      try { msg = JSON.parse(new TextDecoder().decode(data)); } catch (e) { return; }
    }
    if (!msg) return;
    if (msg.t === 'ping') {
      peer.lastPong = Date.now();
      this._sendEvents(peer, {t: 'pong', ts: msg.ts || 0});
    }
    if (msg.t === 'look') this.game.setRfx(peer.seat.id, msg.rfx);
  }

  _dropGuest(id) {
    const peer = this.peers.get(id);
    if (peer && peer.pc) try { peer.pc.close(); } catch (e) {}
    this.peers.delete(id);
    this.game.removeGuest(id);
    this.emit('match', {seed: this.seed, arena: this.arena, mode: this.mode, code: this.code, slot: 0, names: this.game.names()});
  }

  _heartbeat() {
    const now = Date.now();
    for (const peer of [...this.peers.values()]) {
      this._sendEvents(peer, {t: 'ping', ts: now});
      if (peer.welcomed && now - (peer.lastPong || peer.openedAt) > HB_TIMEOUT_MS) this._dropGuest(peer.id);
    }
  }

  sendInput(inp) {
    const seq = this.seq++;
    this.game.queueHostInput({...inp, seq, ping: 0});
    return seq;
  }

  frame(dt, input) {
    this._acc += dt;
    let n = 0;
    while (this._acc >= TICK_DT && n < 5) {
      if (typeof input === 'function') this.sendInput(input());
      else if (input) this.sendInput(input);
      const snap = this.game.step();
      this._acc -= TICK_DT;
      n++;
      if (!snap) continue;
      const {shared, body} = this.game.takeSnapshot();
      this.emit('snapshot-host', shared);
      for (const peer of this.peers.values()) {
        if (!peer.welcomed) continue;
        const buf = this.game.packetFor(peer.seat.id, shared, body);
        this._sendState(peer, buf);
        for (const ev of shared.events || []) this._sendEvents(peer, {t: 'event', kind: ev.kind, a: ev.a, b: ev.b, extra: ev.extra, tick: shared.tick});
      }
    }
    if (n >= 5) this._acc = 0;
  }

  leave() {
    this._want = false;
    clearInterval(this._hb);
    clearInterval(this._sigPing);
    this._hb = 0;
    this._sigPing = 0;
    for (const peer of this.peers.values()) { if (peer.pc) try { peer.pc.close(); } catch (e) {} }
    this.peers.clear();
    this._sendSig({t: 'leave'});
    try { if (this.ws) this.ws.close(1000, 'Host left'); } catch (e) {}
    this.ws = null;
    this.connected = false;
    this.emit('status', 'left');
  }
}

export class P2PGuest extends Emitter {
  constructor(opt = {}) {
    super();
    this.workerUrl = String(opt.workerUrl || '').replace(/\/$/, '');
    this.code = normalizeRoomCode(opt.code);
    this.name = opt.name || 'Player';
    this.rfx = opt.rfx | 0;
    this.ws = null;
    this.pc = null;
    this.state = null;
    this.events = null;
    this.ice = PUBLIC_STUN.slice();
    this.seq = 1;
    this.pingMs = 0;
    this.slot = 0;
    this.playerId = '';
    this.connected = false;
    this.reconnecting = false;
    this.fallback = false;
    this.hostId = null;
    this.myId = null;
    this._want = false;
    this._hb = 0;
    this._sigPing = 0;
    this._lastPong = 0;
    this._dcTimer = 0;
    this._openedAt = 0;
    this.pendingIce = [];
    this._hostGone = false;
  }

  async start() {
    this._want = true;
    this.emit('status', 'connecting');
    this.ice = await fetchIce(this.workerUrl);
    this.ws = await openSignal(wsRoomUrl(this.workerUrl, this.code));
    this.ws.onmessage = ev => this._onSignal(ev.data);
    this.ws.onclose = ev => {
      this.connected = false;
      const code = ev && ev.code;
      const reason = String((ev && ev.reason) || '');
      if (this._want && (code === 4000 || /host left/i.test(reason))) {
        this._dropHost();
        return;
      }
      this.emit('status', 'disconnected');
    };
    this._sendSig({t: 'hello', role: 'guest', name: this.name, code: this.code, rfx: this.rfx | 0});
    this._sigPing = setInterval(() => this._sendSig({t: 'ping', ts: Date.now()}), SIG_PING_MS);
    this._openedAt = Date.now();
    this._dcTimer = setTimeout(() => this._maybeFallback(), DC_WAIT_MS);
  }

  _sendSig(msg) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  _dcReady() {
    return this.state && this.state.readyState === 'open' && this.events && this.events.readyState === 'open';
  }

  _maybeFallback() {
    if (!this._want || this._dcReady()) return;
    this.fallback = true;
    this.emit('status', 'relay');
  }

  async _onSignal(raw) {
    let msg;
    try { msg = typeof raw === 'string' ? JSON.parse(raw) : JSON.parse(new TextDecoder().decode(raw)); } catch (e) { return; }
    if (!msg || !msg.t) return;
    if (msg.t === 'error') { this.emit('error', msg.msg); return; }
    if (msg.t === 'welcome') {
      this.myId = msg.id;
      this.hostId = msg.hostId;
      this.playerId = msg.id;
      return;
    }
    if (msg.t === 'host-left' || msg.t === 'room-destroyed') { this._dropHost(); return; }
    if (msg.t === 'offer') { await this._onOffer(msg); return; }
    if (msg.t === 'ice') { await this._onIce(msg); return; }
    if (msg.t === 'relay') { this._onRelay(msg); return; }
  }

  async _onOffer(msg) {
    if (!rtcOk()) { this.fallback = true; return; }
    try {
      if (this.pc) try { this.pc.close(); } catch (e) {}
      const pc = new RTCPeerConnection({iceServers: this.ice});
      this.pc = pc;
      pc.ondatachannel = ev => this._bindDc(ev.channel);
      pc.onicecandidate = e => { if (e.candidate) this._sendSig({t: 'ice', to: this.hostId, candidate: e.candidate}); };
      pc.oniceconnectionstatechange = () => {
        if (!this._want || this._hostGone) return;
        const st = pc.iceConnectionState;
        if (st === 'disconnected' || st === 'failed') this._sendSig({t: 'ice-restart', to: this.hostId});
      };
      await pc.setRemoteDescription(msg.sdp);
      for (const c of this.pendingIce) { try { await pc.addIceCandidate(c); } catch (e) {} }
      this.pendingIce = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this._sendSig({t: 'answer', to: this.hostId, sdp: pc.localDescription});
    } catch (e) {
      this.fallback = true;
    }
  }

  _bindDc(ch) {
    ch.binaryType = 'arraybuffer';
    if (ch.label === 'state') {
      this.state = ch;
      ch.onmessage = ev => this._onState(ev.data);
    } else if (ch.label === 'events') {
      this.events = ch;
      ch.onmessage = ev => this._onEvents(ev.data);
    }
    ch.onopen = () => {
      if (this._dcReady()) {
        this.fallback = false;
        this.connected = true;
        this.emit('status', 'connected');
        this._startHb();
      }
    };
  }

  async _onIce(msg) {
    if (!msg.candidate) return;
    if (!this.pc || !this.pc.remoteDescription) { this.pendingIce.push(msg.candidate); return; }
    try { await this.pc.addIceCandidate(msg.candidate); } catch (e) {}
  }

  _onRelay(msg) {
    this.fallback = true;
    if (msg.ch === 'state' && msg.data) this._onState(b64dec(msg.data));
    else if (msg.ch === 'events') this._onEvents(msg.json || msg.data);
  }

  _onState(data) {
    try {
      const snap = decode(toArrayBuffer(data));
      if (snap && snap.type === 17) this.emit('snapshot', snap);
    } catch (e) {}
  }

  _onEvents(data) {
    let msg = data;
    if (typeof data !== 'string') {
      if (data && data.t) msg = data;
      else {
        try { msg = JSON.parse(new TextDecoder().decode(data)); } catch (e) { return; }
      }
    } else {
      try { msg = JSON.parse(data); } catch (e) { return; }
    }
    if (!msg) return;
    if (msg.t === 'welcome') {
      this.slot = msg.slot;
      this.playerId = msg.playerId || this.playerId;
      this.connected = true;
      this._lastPong = Date.now();
      this.emit('status', this.fallback ? 'relay' : 'connected');
      this.emit('welcome', msg);
      this._sendEvents({t: 'look', rfx: this.rfx | 0});
      this._startHb();
      return;
    }
    if (msg.t === 'wait') { // joined between two rounds: the welcome comes when the host starts
      this.connected = true;
      this.emit('status', this.fallback ? 'relay' : 'connected');
      this.emit('wait', msg);
      this._startHb();
      return;
    }
    if (msg.t === 'next') { this.emit('next', msg); return; }
    if (msg.t === 'removed') { this._hostGone = true; this.leave(); this.emit('removed', msg); return; }
    if (msg.t === 'match') { this.emit('match', msg); return; }
    if (msg.t === 'event') { this.emit('event', msg); return; }
    if (msg.t === 'pong') {
      this.pingMs = Math.max(0, Date.now() - (msg.ts >>> 0));
      this._lastPong = Date.now();
      this.emit('ping', this.pingMs);
      return;
    }
    if (msg.t === 'ping') {
      this._sendEvents({t: 'pong', ts: msg.ts || 0});
      return;
    }
    if (msg.t === 'error') this.emit('error', msg.msg);
  }

  _sendEvents(obj) {
    const raw = JSON.stringify(obj);
    if (this.events && this.events.readyState === 'open') {
      try { this.events.send(raw); return; } catch (e) {}
    }
    this._sendSig({t: 'relay', to: this.hostId, ch: 'events', json: obj});
  }

  _startHb() {
    clearInterval(this._hb);
    this._lastPong = Date.now();
    this._hb = setInterval(() => {
      this._sendEvents({t: 'ping', ts: Date.now()});
      if (this._lastPong && Date.now() - this._lastPong > HB_TIMEOUT_MS) {
        this._dropHost();
      }
    }, HB_MS);
  }

  sendInput(inp) {
    const seq = this.seq++;
    const buf = encodeInput({...inp, seq, ping: inp.lag == null ? this.pingMs | 0 : inp.lag});
    if (this.state && this.state.readyState === 'open') {
      try { this.state.send(buf); return seq; } catch (e) {}
    }
    if (this.fallback || !this._dcReady()) {
      this._sendSig({t: 'relay', to: this.hostId, ch: 'state', data: b64enc(buf)});
      return seq;
    }
    return 0;
  }

  resync() {}

  _dropHost() {
    if (this._hostGone) return;
    this._hostGone = true;
    this.emit('error', 'Host left — room closed');
    this.leave();
  }

  leave() {
    this._want = false;
    clearInterval(this._hb);
    clearInterval(this._sigPing);
    clearTimeout(this._dcTimer);
    this._hb = 0;
    this._sigPing = 0;
    this._dcTimer = 0;
    try { if (this.pc) this.pc.close(); } catch (e) {}
    this.pc = null;
    this._sendSig({t: 'leave'});
    try { if (this.ws) this.ws.close(1000, 'left'); } catch (e) {}
    this.ws = null;
    this.connected = false;
    this.emit('status', 'left');
  }
}

export {C_PING};
