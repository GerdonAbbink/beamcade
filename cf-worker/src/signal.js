// Pure RoomDO signaling hub. No Cloudflare APIs — unit-testable in Node.

export const MAX_PEERS = 8;
export const HOST_LEFT_CODE = 4000;
export const HOST_LEFT_REASON = 'Host left';

export function normalizeCode(code) {
  return String(code || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16);
}

export function rid() {
  return Math.random().toString(36).slice(2, 10);
}

function asObj(msg) {
  if (!msg) return null;
  if (typeof msg === 'string') {
    try { return JSON.parse(msg); } catch (e) { return null; }
  }
  if (typeof msg === 'object') return msg;
  return null;
}

export class RoomHub {
  constructor() {
    this.peers = new Map();
    this.meta = {};
    this.hostId = null;
    this.destroyed = false;
  }

  list() {
    return [...this.peers.values()].map(p => ({id: p.id, role: p.role, name: p.name}));
  }

  humanCount() {
    let n = 0;
    for (const p of this.peers.values()) if (p.role === 'host' || p.role === 'guest') n++;
    return n;
  }

  attach(peer) {
    this.peers.set(peer.id, peer);
    if (peer.role === 'host') this.hostId = peer.id;
  }

  get(id) { return this.peers.get(id) || null; }

  hello(from, raw) {
    const msg = asObj(raw) || {};
    const role = msg.role === 'host' ? 'host' : 'guest';
    const name = String(msg.name || 'Player').slice(0, 20);
    const rfx = Math.max(0, Math.min(3, msg.rfx | 0));
    const out = [];

    if (role === 'host') {
      if (this.hostId && this.hostId !== from.id && this.peers.has(this.hostId)) {
        out.push({to: from.id, msg: {t: 'error', msg: 'room has a host'}});
        return out;
      }
      from.role = 'host';
      from.name = name;
      this.hostId = from.id;
      this.destroyed = false;
      this.peers.set(from.id, from);
      this.meta = {
        code: msg.code || this.meta.code || '',
        mode: msg.mode == null ? 0 : msg.mode | 0,
        arena: msg.arena == null ? 0 : Math.max(0, Math.min(6, msg.arena | 0)),
        bots: msg.bots !== false,
        seed: msg.seed == null ? ((Math.random() * 0xffffffff) >>> 0) : (msg.seed >>> 0),
        isPublic: msg.isPublic === true,
        map: String(msg.map || '').slice(0, 24),
        maxPlayers: MAX_PEERS,
        name
      };
      out.push({to: from.id, msg: {t: 'welcome', id: from.id, role: 'host', peers: this.list(), meta: this.meta}});
      return out;
    }

    if (this.destroyed || !this.hostId || !this.peers.has(this.hostId)) {
      out.push({to: from.id, msg: {t: 'error', msg: 'no host'}});
      return out;
    }
    if (this.peers.size >= MAX_PEERS) {
      out.push({to: from.id, msg: {t: 'error', msg: 'room full'}});
      return out;
    }
    from.role = 'guest';
    from.name = name;
    from.rfx = rfx;
    this.peers.set(from.id, from);
    out.push({to: from.id, msg: {t: 'welcome', id: from.id, role: 'guest', peers: this.list(), meta: this.meta, hostId: this.hostId}});
    out.push({to: this.hostId, msg: {t: 'peer-joined', id: from.id, name, role: 'guest', rfx}});
    return out;
  }

  route(fromId, raw) {
    const from = this.peers.get(fromId);
    const msg = asObj(raw);
    const out = [];
    if (!from || !msg || !msg.t) return out;
    const t = msg.t;

    if (t === 'hello') return this.hello(from, msg);
    if (t === 'leave') return this.leave(fromId);
    if (this.destroyed || !this.hostId) return out;
    if (t === 'ping') {
      out.push({to: fromId, msg: {t: 'pong', ts: msg.ts || 0}});
      return out;
    }
    if (t === 'meta' && from.role === 'host') {
      const patch = msg.meta && typeof msg.meta === 'object' ? msg.meta : {};
      const next = {...this.meta, ...patch, name: this.meta.name};
      next.isPublic = Object.prototype.hasOwnProperty.call(patch, 'isPublic')
        ? patch.isPublic === true
        : this.meta.isPublic === true;
      this.meta = next;
      for (const p of this.peers.values()) {
        if (p.id !== fromId) out.push({to: p.id, msg: {t: 'meta', meta: this.meta}});
      }
      return out;
    }

    if (t === 'offer' || t === 'answer' || t === 'ice' || t === 'relay' || t === 'ice-restart') {
      let to = msg.to;
      if (from.role === 'guest') to = this.hostId;
      if (!to || to === fromId || !this.peers.has(to)) return out;
      if (from.role === 'guest' && to !== this.hostId) return out;
      const fwd = {...msg, from: fromId, to};
      out.push({to, msg: fwd});
      return out;
    }
    return out;
  }

  leave(id) {
    const peer = this.peers.get(id);
    const out = [];
    if (!peer) return out;
    this.peers.delete(id);
    if (peer.role === 'host' || id === this.hostId) {
      return this.destroy(id);
    }
    if (this.hostId && this.peers.has(this.hostId)) {
      out.push({to: this.hostId, msg: {t: 'peer-left', id, name: peer.name}});
    }
    return out;
  }

  destroy(hostId) {
    const guests = [...this.peers.values()].filter(p => p.id !== hostId && p.role !== 'host');
    this.peers.clear();
    this.hostId = null;
    this.meta = {};
    this.destroyed = true;
    const out = [];
    for (const p of guests) {
      out.push({to: p.id, msg: {t: 'host-left', id: hostId || '', reason: HOST_LEFT_REASON, closed: true}});
      out.push({to: p.id, close: HOST_LEFT_CODE, reason: HOST_LEFT_REASON});
    }
    return out;
  }
}
