// BeamCade binary multiplayer codec. Pure JS, no DOM / Three.js / Audio.
// Shared by index.html (ES module) and the Node.js game server.

export const PROTO_VER = 2;

export const C_HELLO = 1;
export const C_INPUT = 2;
export const C_PING = 3;
export const C_LEAVE = 4;
export const C_RESYNC = 5;

export const S_WELCOME = 16;
export const S_SNAPSHOT = 17;
export const S_PONG = 18;
export const S_EVENT = 19;
export const S_ROOM = 20;
export const S_ERROR = 21;
export const S_MATCH = 22;

export const BTN_JUMP = 1;
export const BTN_DASH = 2;
export const BTN_FIRE = 4;
export const BTN_TOUCH = 8; // playing on a touch screen: a slightly bigger head to hit, same as offline. Old servers skip it

export const FL_ALIVE = 1;
export const FL_GROUND = 2;
export const FL_BOT = 4;
export const FL_PROT = 8;
export const FL_STYLE = 16; // has Double style
export const FL_OUT = 32;
export const FL_GHOST = 64;
export const FL_SHIELD = 128;

export const EV_SHOT = 1;
export const EV_KILL = 2;
export const EV_SPAWN = 3;
export const EV_HIT = 4;
export const EV_END = 5;
export const EV_JOIN = 6;
export const EV_LEAVE = 7;
export const EV_STYLE = 8; // style that is not from a kill: flags and the hill. Old clients skip it
export const EV_ITEM = 9; // a took the power-up on spot b. Old clients skip it
export const EV_RARE = 10; // b: 1 = a took the rare power-up, 2 = a fired a Nuke pulse. Old clients skip it

const POS_SCALE = 100; // 1 cm
const ANG_SCALE = 10000;

export function qPos(v) {
  const n = Math.round(v * POS_SCALE);
  return n < -32768 ? -32768 : n > 32767 ? 32767 : n;
}
export function uPos(n) { return n / POS_SCALE; }
export function qAng(v) {
  let a = v;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  const n = Math.round(a * ANG_SCALE);
  return n < -32768 ? -32768 : n > 32767 ? 32767 : n;
}
export function uAng(n) { return n / ANG_SCALE; }
export function qAxis(v) {
  const n = Math.round(Math.max(-1, Math.min(1, v)) * 127);
  return n;
}

function encStr(s) {
  const t = new TextEncoder().encode(String(s || ''));
  const n = Math.min(255, t.length);
  const out = new Uint8Array(1 + n);
  out[0] = n;
  out.set(t.subarray(0, n), 1);
  return out;
}
function decStr(view, o) {
  const n = view.getUint8(o.i); o.i += 1;
  const bytes = new Uint8Array(view.buffer, view.byteOffset + o.i, n);
  o.i += n;
  return new TextDecoder().decode(bytes);
}

function cat(parts) {
  let n = 0;
  for (const p of parts) n += p.byteLength;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p instanceof Uint8Array ? p : new Uint8Array(p), o); o += p.byteLength; }
  return out.buffer;
}

export function encodeHello({name, playerId, token, room, mode, bots, privateRoom, rfx} = {}) {
  const a = encStr(name || 'Player');
  const b = encStr(playerId || '');
  const c = encStr(token || '');
  const d = encStr(room || '');
  const buf = new ArrayBuffer(4);
  const v = new DataView(buf);
  v.setUint8(0, C_HELLO);
  v.setUint8(1, PROTO_VER);
  v.setUint8(2, mode == null ? 255 : mode & 255);
  // bit0: no bots, bit1: create private room. 0 keeps legacy Quick Play / bots-on.
  v.setUint8(3, (bots === false ? 1 : 0) | (privateRoom ? 2 : 0));
  // shop respawn look, last so old servers skip it
  return cat([new Uint8Array(buf), a, b, c, d, new Uint8Array([Math.max(0, Math.min(3, rfx | 0))])]);
}

export function encodeInput({seq, tick, fwd, side, buttons, yaw, pitch, ping} = {}) {
  const buf = new ArrayBuffer(18);
  const v = new DataView(buf);
  v.setUint8(0, C_INPUT);
  v.setUint32(1, seq >>> 0, true);
  v.setUint32(5, tick >>> 0, true);
  v.setInt8(9, qAxis(fwd || 0));
  v.setInt8(10, qAxis(side || 0));
  v.setUint8(11, buttons & 255);
  v.setInt16(12, qAng(yaw || 0), true);
  v.setInt16(14, qAng(pitch || 0), true);
  v.setUint16(16, Math.max(0, Math.min(65535, ping | 0)), true);
  return buf;
}

export function encodePing(t) {
  const buf = new ArrayBuffer(5);
  const v = new DataView(buf);
  v.setUint8(0, C_PING);
  v.setUint32(1, t >>> 0, true);
  return buf;
}

export function encodeLeave() {
  const buf = new ArrayBuffer(1);
  new DataView(buf).setUint8(0, C_LEAVE);
  return buf;
}

export function encodeResync() {
  const buf = new ArrayBuffer(1);
  new DataView(buf).setUint8(0, C_RESYNC);
  return buf;
}

export function encodeWelcome({playerId, slot, room, code, mode, arena, seed, tickHz, snapHz} = {}) {
  const a = encStr(playerId || '');
  const b = encStr(room || '');
  const c = encStr(code || '');
  const buf = new ArrayBuffer(16);
  const v = new DataView(buf);
  v.setUint8(0, S_WELCOME);
  v.setUint8(1, PROTO_VER);
  v.setUint8(2, slot & 255);
  v.setUint8(3, mode & 255);
  v.setUint8(4, arena & 255);
  v.setUint8(5, tickHz || 60);
  v.setUint8(6, snapHz || 30);
  v.setUint8(7, 0);
  v.setUint32(8, seed >>> 0, true);
  v.setUint32(12, 0, true);
  return cat([new Uint8Array(buf), a, b, c]);
}

export function encodePong(t, ping) {
  const buf = new ArrayBuffer(7);
  const v = new DataView(buf);
  v.setUint8(0, S_PONG);
  v.setUint32(1, t >>> 0, true);
  v.setUint16(5, Math.max(0, Math.min(65535, ping | 0)), true);
  return buf;
}

export function encodeError(msg) {
  return cat([new Uint8Array([S_ERROR]), encStr(msg || 'error')]);
}

export function encodeRoom(info) {
  const json = encStr(JSON.stringify(info || {}));
  return cat([new Uint8Array([S_ROOM]), json]);
}

export function encodeMatch(info) {
  // A full room does not fit in 255 bytes, so the text runs to the end of the packet. The length byte stays for old clients.
  const json = new TextEncoder().encode(JSON.stringify(info || {}));
  return cat([new Uint8Array([S_MATCH, Math.min(255, json.length)]), json]);
}

export function encodeEvent(ev) {
  const extra = encStr(JSON.stringify(ev.extra || {}));
  const buf = new ArrayBuffer(8);
  const v = new DataView(buf);
  v.setUint8(0, S_EVENT);
  v.setUint8(1, ev.kind & 255);
  v.setUint8(2, ev.a == null ? 255 : ev.a & 255);
  v.setUint8(3, ev.b == null ? 255 : ev.b & 255);
  v.setUint32(4, ev.tick >>> 0, true);
  return cat([new Uint8Array(buf), extra]);
}

// Snapshot header: type, tick, ack, timeLeft, nEnts, then local-player physics
// (vx, vy, vz, dashCd ms, onGround, boost). Shared entity/event bytes follow.
export const SNAP_HEAD = 22;
export const SNAP_ENT = 16;

// Capture the flag, after the events: this mark, captures of both teams, then per flag the carrier (255 = nobody) and x, y, z.
// Old clients stop reading after the events, and from an old server it is simply not there.
const CTF_MARK = 70, CTF_BYTES = 17;

// Power-ups, last in the packet, so old clients never get to it and an old host simply leaves it out: this mark, number of spots, per spot what lies there (255 = taken),
// then the rare one: state, kind, holder (255 = nobody), and what the holder has left (tenths of a second, or kills)
const POW_MARK = 80;
// Shop respawn look, after power-ups: this mark, n, then per player id and rfx. Old clients stop before it
const LOOK_MARK = 90;
const ITEM_IDS = ['ghost', 'over', 'shield', 'speed', 'style'], RARE_IDS = ['rail', 'hunt', 'gold', 'nuke']; // only add at the end
const inKills = k => k === 'gold' || k === 'nuke';
const idOf = (list, k) => { const i = list.indexOf(k); return i < 0 ? 255 : i; };

export function qDashCd(v) {
  return Math.max(0, Math.min(65535, Math.round((v || 0) * 1000)));
}
export function uDashCd(n) { return (n || 0) / 1000; }

// One byte: speed boost time left (7 bits, 1/15 s steps, rounded up) and overcharge on/off (top bit).
// It was always 0 before, so old and new clients and servers still understand each other.
export function qBoost(loc) {
  return Math.max(0, Math.min(127, Math.ceil((loc.speed || 0) * 15))) | (loc.over ? 128 : 0);
}

export function encodeSnapshot(snap) {
  const ents = snap.ents || [];
  const evs = snap.events || [];
  const loc = snap.local || {};
  const head = SNAP_HEAD;
  const per = SNAP_ENT;
  let evBytes = 0;
  const evParts = [];
  for (const ev of evs) {
    const extra = new TextEncoder().encode(JSON.stringify(ev.extra || {}));
    const n = Math.min(255, extra.byteLength);
    const b = new Uint8Array(4 + n);
    b[0] = ev.kind & 255;
    b[1] = ev.a == null ? 255 : ev.a & 255;
    b[2] = ev.b == null ? 255 : ev.b & 255;
    b[3] = n;
    b.set(extra.subarray(0, n), 4);
    evParts.push(b);
    evBytes += b.byteLength;
  }
  const ctf = snap.ctf, pow = snap.power;
  const lookN = ents.length;
  const buf = new ArrayBuffer(head + ents.length * per + 1 + evBytes + (ctf ? CTF_BYTES : 0) + (pow ? 6 + pow.items.length : 0) + 2 + lookN * 2);
  const v = new DataView(buf);
  v.setUint8(0, S_SNAPSHOT);
  v.setUint32(1, snap.tick >>> 0, true);
  v.setUint32(5, snap.lastProcessedSeq >>> 0, true);
  v.setUint16(9, Math.max(0, Math.min(65535, Math.round((snap.timeLeft || 0) * 10))), true);
  v.setUint8(11, ents.length & 255);
  v.setInt16(12, qPos(loc.vx || 0), true);
  v.setInt16(14, qPos(loc.vy || 0), true);
  v.setInt16(16, qPos(loc.vz || 0), true);
  v.setUint16(18, qDashCd(loc.dashCd), true);
  v.setUint8(20, loc.onGround ? 1 : 0);
  v.setUint8(21, qBoost(loc));
  let o = head;
  for (const e of ents) {
    v.setUint8(o, e.id & 255);
    v.setInt16(o + 1, qPos(e.x), true);
    v.setInt16(o + 3, qPos(e.y), true);
    v.setInt16(o + 5, qPos(e.z), true);
    v.setInt16(o + 7, qAng(e.yaw), true);
    v.setInt16(o + 9, qAng(e.pitch), true);
    v.setUint8(o + 11, e.flags & 255);
    v.setUint8(o + 12, Math.max(0, Math.min(255, Math.round((e.charge == null ? 1 : e.charge) * 255))));
    v.setUint8(o + 13, e.score & 255);
    v.setUint8(o + 14, e.team & 255);
    v.setUint8(o + 15, e.deaths & 255);
    o += per;
  }
  v.setUint8(o, evs.length & 255); o += 1;
  const out = new Uint8Array(buf);
  for (const p of evParts) { out.set(p, o); o += p.byteLength; }
  if (ctf) {
    v.setUint8(o, CTF_MARK); v.setUint8(o + 1, ctf.caps[0]); v.setUint8(o + 2, ctf.caps[1]); o += 3;
    for (const f of ctf.flags) {
      v.setUint8(o, f.carrier == null ? 255 : f.carrier);
      v.setInt16(o + 1, qPos(f.x), true); v.setInt16(o + 3, qPos(f.y), true); v.setInt16(o + 5, qPos(f.z), true);
      o += 7;
    }
  }
  if (pow) {
    const left = Math.max(0, Math.min(255, Math.ceil(inKills(pow.kind) ? pow.left : pow.left * 10)));
    out.set([POW_MARK, pow.items.length, ...pow.items.map(k => idOf(ITEM_IDS, k)), pow.state, idOf(RARE_IDS, pow.kind), pow.holder == null ? 255 : pow.holder, left], o);
    o += 6 + pow.items.length;
  }
  out[o] = LOOK_MARK; out[o + 1] = lookN; o += 2;
  for (const e of ents) { out[o] = e.id & 255; out[o + 1] = Math.max(0, Math.min(3, e.rfx | 0)); o += 2; }
  return buf;
}

// Encode shared entity/event bytes once; patch per-client ack + local physics.
export function encodeSnapshotShared(snap) {
  return encodeSnapshot({
    tick: snap.tick,
    lastProcessedSeq: 0,
    timeLeft: snap.timeLeft,
    ents: snap.ents,
    events: snap.events,
    ctf: snap.ctf,
    power: snap.power,
    local: {vx: 0, vy: 0, vz: 0, dashCd: 0, onGround: false}
  });
}

export function patchSnapshotClient(shared, {lastProcessedSeq, local} = {}) {
  const src = shared instanceof ArrayBuffer ? new Uint8Array(shared) : shared instanceof Uint8Array ? shared : new Uint8Array(shared);
  const out = src.slice();
  const v = new DataView(out.buffer, out.byteOffset, out.byteLength);
  const loc = local || {};
  v.setUint32(5, (lastProcessedSeq || 0) >>> 0, true);
  v.setInt16(12, qPos(loc.vx || 0), true);
  v.setInt16(14, qPos(loc.vy || 0), true);
  v.setInt16(16, qPos(loc.vz || 0), true);
  v.setUint16(18, qDashCd(loc.dashCd), true);
  v.setUint8(20, loc.onGround ? 1 : 0);
  v.setUint8(21, qBoost(loc));
  return out.buffer;
}

export function decode(buf) {
  const u8 = buf instanceof ArrayBuffer ? new Uint8Array(buf) : buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (!u8.byteLength) throw new Error('empty packet');
  const type = view.getUint8(0);
  const o = {i: 1};
  if (type === C_HELLO) {
    const ver = view.getUint8(1), mode = view.getUint8(2), flags = view.getUint8(3);
    o.i = 4;
    return {
      type, ver, mode,
      bots: (flags & 1) === 0,
      privateRoom: !!(flags & 2),
      name: decStr(view, o), playerId: decStr(view, o), token: decStr(view, o), room: decStr(view, o),
      rfx: o.i < u8.byteLength ? Math.max(0, Math.min(3, view.getUint8(o.i))) : 0
    };
  }
  if (type === C_INPUT) {
    return {
      type,
      seq: view.getUint32(1, true),
      tick: view.getUint32(5, true),
      fwd: view.getInt8(9) / 127,
      side: view.getInt8(10) / 127,
      buttons: view.getUint8(11),
      yaw: uAng(view.getInt16(12, true)),
      pitch: uAng(view.getInt16(14, true)),
      ping: view.getUint16(16, true)
    };
  }
  if (type === C_PING) return {type, t: view.getUint32(1, true)};
  if (type === C_LEAVE || type === C_RESYNC) return {type};
  if (type === S_WELCOME) {
    o.i = 16;
    return {
      type,
      ver: view.getUint8(1),
      slot: view.getUint8(2),
      mode: view.getUint8(3),
      arena: view.getUint8(4),
      tickHz: view.getUint8(5),
      snapHz: view.getUint8(6),
      seed: view.getUint32(8, true),
      playerId: decStr(view, o),
      room: decStr(view, o),
      code: decStr(view, o)
    };
  }
  if (type === S_PONG) return {type, t: view.getUint32(1, true), ping: view.getUint16(5, true)};
  if (type === S_ERROR) return {type, msg: decStr(view, o)};
  if (type === S_ROOM || type === S_MATCH) {
    const raw = type === S_MATCH ? new TextDecoder().decode(u8.subarray(2)) : decStr(view, o);
    let info = {};
    try { info = JSON.parse(raw); } catch (e) { info = {}; }
    return {type, info};
  }
  if (type === S_EVENT) {
    o.i = 8;
    let extra = {};
    try { extra = JSON.parse(decStr(view, o) || '{}'); } catch (e) {}
    return {type, kind: view.getUint8(1), a: view.getUint8(2), b: view.getUint8(3), tick: view.getUint32(4, true), extra};
  }
  if (type === S_SNAPSHOT) {
    const tick = view.getUint32(1, true);
    const lastProcessedSeq = view.getUint32(5, true);
    const timeLeft = view.getUint16(9, true) / 10;
    const n = view.getUint8(11);
    const local = {
      vx: uPos(view.getInt16(12, true)),
      vy: uPos(view.getInt16(14, true)),
      vz: uPos(view.getInt16(16, true)),
      dashCd: uDashCd(view.getUint16(18, true)),
      onGround: view.getUint8(20) !== 0,
      speed: (view.getUint8(21) & 127) / 15,
      over: (view.getUint8(21) & 128) !== 0
    };
    const ents = [];
    let i = SNAP_HEAD;
    for (let k = 0; k < n; k++) {
      ents.push({
        id: view.getUint8(i),
        x: uPos(view.getInt16(i + 1, true)),
        y: uPos(view.getInt16(i + 3, true)),
        z: uPos(view.getInt16(i + 5, true)),
        yaw: uAng(view.getInt16(i + 7, true)),
        pitch: uAng(view.getInt16(i + 9, true)),
        flags: view.getUint8(i + 11),
        charge: view.getUint8(i + 12) / 255,
        score: view.getUint8(i + 13),
        team: view.getUint8(i + 14),
        deaths: view.getUint8(i + 15)
      });
      i += SNAP_ENT;
    }
    const ne = view.getUint8(i); i += 1;
    const events = [];
    for (let k = 0; k < ne; k++) {
      const kind = view.getUint8(i), a = view.getUint8(i + 1), b = view.getUint8(i + 2), ln = view.getUint8(i + 3);
      i += 4;
      const bytes = new Uint8Array(view.buffer, view.byteOffset + i, ln);
      i += ln;
      let extra = {};
      try { extra = JSON.parse(new TextDecoder().decode(bytes) || '{}'); } catch (e) {}
      events.push({kind, a, b, extra});
    }
    let ctf = null;
    if (view.byteLength >= i + CTF_BYTES && view.getUint8(i) === CTF_MARK) {
      const flag = p => ({
        carrier: view.getUint8(p) === 255 ? null : view.getUint8(p),
        x: uPos(view.getInt16(p + 1, true)), y: uPos(view.getInt16(p + 3, true)), z: uPos(view.getInt16(p + 5, true))
      });
      ctf = {caps: [view.getUint8(i + 1), view.getUint8(i + 2)], flags: [flag(i + 3), flag(i + 10)]};
      i += CTF_BYTES;
    }
    let power = null;
    if (view.byteLength >= i + 2 && view.getUint8(i) === POW_MARK && view.byteLength >= i + 6 + view.getUint8(i + 1)) {
      const k = view.getUint8(i + 1), p = i + 2 + k, kind = RARE_IDS[view.getUint8(p + 1)] || null, who = view.getUint8(p + 2), left = view.getUint8(p + 3);
      power = {
        items: Array.from(u8.subarray(i + 2, p), id => ITEM_IDS[id] || null),
        state: view.getUint8(p), kind, holder: who === 255 ? null : who, left: inKills(kind) ? left : left / 10
      };
      i = p + 4;
    }
    if (view.byteLength >= i + 2 && view.getUint8(i) === LOOK_MARK) {
      const nL = view.getUint8(i + 1); i += 2;
      if (view.byteLength >= i + nL * 2) {
        const byId = new Map(ents.map(e => [e.id, e]));
        for (let k = 0; k < nL; k++) { const e = byId.get(view.getUint8(i)); if (e) e.rfx = view.getUint8(i + 1) & 3; i += 2; }
      }
    }
    return {type, tick, lastProcessedSeq, timeLeft, local, ents, events, ctf, power};
  }
  throw new Error('unknown packet ' + type);
}

export function toArrayBuffer(data) {
  if (data instanceof ArrayBuffer) return data;
  if (ArrayBuffer.isView(data)) return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  if (typeof Buffer !== 'undefined' && Buffer.isBuffer && Buffer.isBuffer(data)) {
    return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  }
  return data;
}
