import {createMatch, MAX_PLAYERS, TICK_HZ, SNAP_HZ, BOT_NAMES} from '../sim.js';
import {encodeSnapshotShared, patchSnapshotClient} from '../protocol.js';
import {writeWorldScores} from './firebase.js';

const EMPTY_CLOSE_MS = 30000;
const CODE_ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const FIXED_DT = 1000 / TICK_HZ;
const MAX_STEPS = 5;

function rid() {
  return Math.random().toString(36).slice(2, 10);
}
function roomCode() {
  let s = '';
  for (let i = 0; i < 3; i++) s += CODE_ALPH[Math.floor(Math.random() * CODE_ALPH.length)];
  return 'BEAM-' + s;
}

// Same modes as offline: not Rail race (5) or Training range (6)
export const countsForWorld = room => !room.private && room.mode >= 0 && room.mode <= 4;

export class RoomManager {
  constructor({saveScores = writeWorldScores} = {}) {
    this.saveScores = saveScores;
    this.rooms = new Map();
    this.byCode = new Map();
    this.snapEvery = Math.max(1, Math.round(TICK_HZ / SNAP_HZ));
    this._acc = 0;
    this._last = performance.now();
    this._timer = null;
    this._wake = () => this.loop();
    this.loop();
  }

  stop() {
    if (this._timer) clearTimeout(this._timer);
    this._timer = null;
  }

  loop() {
    const now = performance.now();
    this._acc += now - this._last;
    this._last = now;
    let n = 0;
    while (this._acc >= FIXED_DT && n < MAX_STEPS) {
      this.tickAll();
      this._acc -= FIXED_DT;
      n++;
    }
    if (n >= MAX_STEPS) this._acc = 0;
    const wait = Math.max(0, FIXED_DT - this._acc);
    this._timer = setTimeout(this._wake, wait);
  }

  humanCount(room) {
    let n = 0;
    for (const s of room.seats) if (s && s.human) n++;
    return n;
  }

  publicInfo(room) {
    return {
      id: room.id,
      code: room.code,
      mode: room.mode,
      arena: room.arena,
      private: room.private,
      bots: room.bots !== false,
      humans: this.humanCount(room),
      seats: room.seats.filter(Boolean).length,
      max: MAX_PLAYERS
    };
  }

  findOpen(mode) {
    for (const room of this.rooms.values()) {
      if (room.private || room.match.ended) continue;
      if (mode != null && room.mode !== mode) continue;
      if (this.humanCount(room) < MAX_PLAYERS) return room;
    }
    return null;
  }

  createRoom({mode = 0, arena, privateRoom = false, bots = true} = {}) {
    const id = rid();
    let code = null;
    if (privateRoom) {
      for (let i = 0; i < 20; i++) {
        const c = roomCode();
        if (!this.byCode.has(c)) { code = c; break; }
      }
      if (!code) code = 'BEAM-' + rid().slice(0, 3).toUpperCase();
    }
    const seed = (Math.random() * 0xffffffff) >>> 0;
    const room = {
      id, code, mode: mode | 0, arena: arena == null ? (Math.random() * 7) | 0 : Math.max(0, Math.min(6, arena | 0)),
      private: !!privateRoom, seed, bots: bots !== false,
      match: null,
      seats: Array(MAX_PLAYERS).fill(null),
      emptyAt: 0, snapI: 0, scored: false
    };
    room.match = createMatch({seed, arena: room.arena, mode: room.mode});
    this.rooms.set(id, room);
    if (code) this.byCode.set(code, room);
    this.backfill(room);
    return room;
  }

  getByCode(code) {
    return this.byCode.get(String(code || '').toUpperCase()) || null;
  }

  backfill(room) {
    if (room.bots === false) return;
    const humans = this.humanCount(room);
    if (humans <= 0) return;
    // fill every empty seat so one human can start immediately
    for (let i = 0; i < MAX_PLAYERS; i++) {
      if (room.seats[i]) continue;
      const name = BOT_NAMES[i % BOT_NAMES.length];
      const ent = room.match.addPlayer({id: i, name, bot: true});
      if (ent) room.seats[i] = {id: i, human: false, name, bot: true, ws: null, playerId: 'bot-' + i};
    }
  }

  allocSeat(room) {
    // prefer replacing a bot
    for (let i = 0; i < MAX_PLAYERS; i++) {
      if (room.seats[i] && !room.seats[i].human) {
        room.match.removePlayer(i);
        room.seats[i] = null;
        return i;
      }
    }
    for (let i = 0; i < MAX_PLAYERS; i++) if (!room.seats[i]) return i;
    return -1;
  }

  join(room, client) {
    // reclaim
    if (client.playerId) {
      for (let i = 0; i < MAX_PLAYERS; i++) {
        const s = room.seats[i];
        if (s && s.human && s.playerId === client.playerId) {
          s.ws = client.ws;
          s.disconnectedAt = 0;
          client.slot = i;
          client.room = room;
          return s;
        }
      }
    }
    const slot = this.allocSeat(room);
    if (slot < 0) return null;
    const playerId = client.playerId || rid();
    client.playerId = playerId;
    client.slot = slot;
    client.room = room;
    const name = client.name || 'Player';
    room.match.addPlayer({id: slot, name, bot: false, uid: client.uid || null});
    const seat = {id: slot, human: true, name, bot: false, ws: client.ws, playerId, uid: client.uid || null, boardName: client.boardName || 'Player', lastSeq: 0};
    room.seats[slot] = seat;
    room.emptyAt = 0;
    this.backfill(room);
    return seat;
  }

  leave(client, dropSeat) {
    const room = client.room;
    if (!room) return;
    const slot = client.slot;
    const seat = slot != null ? room.seats[slot] : null;
    if (seat && seat.ws === client.ws) {
      if (dropSeat) {
        room.match.removePlayer(slot);
        room.seats[slot] = null;
      } else {
        seat.ws = null;
        seat.disconnectedAt = Date.now();
      }
    }
    client.room = null;
    if (this.humanCount(room) === 0 && !room.seats.some(s => s && s.human && s.ws)) {
      // keep seat reclaim window; empty timer starts when no connected humans
      const anyHuman = room.seats.some(s => s && s.human);
      if (!anyHuman) room.emptyAt = Date.now();
      else if (!room.seats.some(s => s && s.human && s.ws)) room.emptyAt = Date.now();
    }
    this.backfill(room);
  }

  closeRoom(room) {
    for (const s of room.seats) {
      if (s && s.ws) try { s.ws.close(); } catch (e) {}
    }
    this.rooms.delete(room.id);
    if (room.code) this.byCode.delete(room.code);
  }

  // The match is over: send the style this server counted to the world board, once.
  // Private rooms do not count, or friends could farm there.
  finish(room) {
    if (room.scored) return;
    room.scored = true;
    if (!countsForWorld(room)) return;
    const players = room.seats.filter(s => s && s.human && s.uid).map(s => {
      const e = room.match.ents.find(x => x.id === s.id) || {};
      return {uid: s.uid, name: s.boardName, style: e.style || 0};
    });
    if (players.length) Promise.resolve(this.saveScores({mode: room.mode, arena: room.arena, players})).catch(e => console.warn('[scores]', e.message));
  }

  tickAll() {
    const now = Date.now();
    for (const room of [...this.rooms.values()]) {
      // drop stale disconnected humans after 15s
      for (let i = 0; i < MAX_PLAYERS; i++) {
        const s = room.seats[i];
        if (s && s.human && !s.ws && s.disconnectedAt && now - s.disconnectedAt > 15000) {
          room.match.removePlayer(i);
          room.seats[i] = null;
        }
      }
      if (this.humanCount(room) === 0) {
        if (!room.emptyAt) room.emptyAt = now;
        if (now - room.emptyAt >= EMPTY_CLOSE_MS) { this.closeRoom(room); continue; }
      } else room.emptyAt = 0;

      room.match.step();
      room.snapI++;
      if (room.match.ended) this.finish(room);
      if (room.snapI % this.snapEvery !== 0) continue;
      const shared = room.match.snapshotFor(-1);
      const body = encodeSnapshotShared(shared);
      for (const s of room.seats) {
        if (!s || !s.human || !s.ws || s.ws.readyState !== 1) continue;
        const loc = room.match.localPhysics(s.id);
        const buf = patchSnapshotClient(body, {lastProcessedSeq: loc.lastSeq, local: loc});
        if (s.ws._sendSnapBuf) s.ws._sendSnapBuf(buf);
        else if (s.ws._sendSnap) s.ws._sendSnap({
          tick: shared.tick,
          lastProcessedSeq: loc.lastSeq,
          timeLeft: shared.timeLeft,
          local: loc,
          ents: shared.ents,
          events: shared.events
        });
      }
    }
  }
}
