// Thin binary WebSocket transport for BeamCade multiplayer.
import {
  encodeHello, encodeInput, encodePing, encodeLeave, encodeResync, decode, toArrayBuffer,
  S_WELCOME, S_SNAPSHOT, S_PONG, S_EVENT, S_ROOM, S_ERROR, S_MATCH, C_HELLO
} from './protocol.js';

export class NetTransport {
  constructor() {
    this.ws = null;
    this.url = '';
    this.playerId = '';
    this.slot = 0;
    this.seq = 1;
    this.pingMs = 0;
    this.lastPong = 0;
    this.connected = false;
    this.reconnecting = false;
    this.handlers = {};
    this._hb = 0;
    this._retry = 0;
    this._hello = null;
    this._want = false;
    this._vis = null;
  }

  on(ev, fn) { this.handlers[ev] = fn; return this; }
  emit(ev, data) { const fn = this.handlers[ev]; if (fn) fn(data); }

  connect(httpBase, hello) {
    this._hello = hello || {};
    this._want = true;
    const base = String(httpBase || '').replace(/\/$/, '');
    this.httpBase = base;
    const wsBase = base.replace(/^http/, 'ws');
    this.url = wsBase + '/ws';
    this._open();
  }

  _open() {
    if (!this._want) return;
    try { if (this.ws) { this.ws.onclose = null; this.ws.close(); } } catch (e) {}
    const ws = new WebSocket(this.url);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.reconnecting = this._retry > 0;
    this.emit('status', this.reconnecting ? 'reconnecting' : 'connecting');
    ws.onopen = () => {
      this.connected = true;
      this.reconnecting = false;
      this._retry = 0;
      const h = this._hello || {};
      ws.send(encodeHello({
        name: h.name, playerId: this.playerId || h.playerId || '',
        token: h.token || '', room: h.room || '', mode: h.mode,
        bots: h.bots, privateRoom: h.privateRoom
      }));
      this.emit('status', 'connected');
      this._heartbeat();
    };
    ws.onmessage = ev => {
      try {
        const msg = decode(toArrayBuffer(ev.data));
        if (msg.type === S_WELCOME) {
          this.playerId = msg.playerId;
          this.slot = msg.slot;
          try { localStorage.setItem('beamcade-mp-id', this.playerId); } catch (e) {}
          this.emit('welcome', msg);
        } else if (msg.type === S_SNAPSHOT) this.emit('snapshot', msg);
        else if (msg.type === S_PONG) {
          this.pingMs = Math.max(0, Date.now() - (msg.t >>> 0));
          this.lastPong = Date.now();
          this.emit('ping', this.pingMs);
        } else if (msg.type === S_EVENT) this.emit('event', msg);
        else if (msg.type === S_ROOM) this.emit('room', msg.info);
        else if (msg.type === S_MATCH) this.emit('match', msg.info);
        else if (msg.type === S_ERROR) this.emit('error', msg.msg);
      } catch (e) {
        this.emit('error', e.message);
      }
    };
    ws.onclose = () => {
      this.connected = false;
      this.emit('status', 'disconnected');
      if (this._want) this._scheduleReconnect();
    };
    ws.onerror = () => {};
    if (!this._vis) {
      this._vis = () => {
        if (document.visibilityState === 'visible' && this.connected) this.resync();
      };
      document.addEventListener('visibilitychange', this._vis);
    }
  }

  _heartbeat() {
    clearInterval(this._hb);
    this._hb = setInterval(() => {
      if (this.ws && this.ws.readyState === 1) this.ws.send(encodePing(Date.now() >>> 0));
    }, 1000);
  }

  _scheduleReconnect() {
    this.reconnecting = true;
    this._retry++;
    const wait = Math.min(8000, 400 * Math.pow(1.6, this._retry));
    this.emit('status', 'reconnecting');
    setTimeout(() => { if (this._want && !this.connected) this._open(); }, wait);
  }

  sendInput(inp) {
    if (!this.ws || this.ws.readyState !== 1) return 0;
    const seq = this.seq++;
    this.ws.send(encodeInput({...inp, seq, ping: inp.lag == null ? this.pingMs | 0 : inp.lag}));
    return seq;
  }

  resync() {
    if (this.ws && this.ws.readyState === 1) this.ws.send(encodeResync());
  }

  leave() {
    this._want = false;
    clearInterval(this._hb);
    try { if (this.ws && this.ws.readyState === 1) this.ws.send(encodeLeave()); } catch (e) {}
    try { if (this.ws) this.ws.close(); } catch (e) {}
    this.connected = false;
    this.emit('status', 'left');
  }
}

export async function httpJson(base, path, opt = {}) {
  const url = String(base).replace(/\/$/, '') + path;
  const res = await fetch(url, {
    method: opt.method || 'GET',
    headers: {'Content-Type': 'application/json', ...(opt.headers || {})},
    body: opt.body ? JSON.stringify(opt.body) : undefined,
    signal: opt.signal
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
  return data;
}

export function defaultServerUrl() {
  try {
    const q = new URLSearchParams(location.search).get('server');
    if (q) return q.replace(/\/$/, '');
  } catch (e) {}
  try {
    const s = localStorage.getItem('beamcade-server');
    if (s) return s.replace(/\/$/, '');
  } catch (e) {}
  return 'https://server.gerdonabbink.nl';
}
