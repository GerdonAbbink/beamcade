// BeamCade P2P signaling Worker. SQLite Durable Object RoomDO, hibernatable WS.
import {iceServers} from './ice.js';
import {normalizeCode, rid, RoomHub, HOST_LEFT_CODE, HOST_LEFT_REASON} from './signal.js';
import {LobbyDirectory} from './lobby.js';

function allowedOrigins(env) {
  return String((env && env.ALLOWED_ORIGINS) || 'https://gerdonabbink.github.io')
    .split(',').map(s => s.trim()).filter(Boolean);
}

function originOk(origin, env) {
  if (!origin) return true;
  const allowed = allowedOrigins(env);
  if (allowed.includes('*') || allowed.includes(origin)) return true;
  try {
    const u = new URL(origin);
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') return true;
  } catch (e) {}
  return false;
}

function corsHeaders(req, env) {
  const origin = req.headers.get('Origin') || '';
  const h = {
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin',
    'Cache-Control': 'no-store'
  };
  if (origin && originOk(origin, env)) h['Access-Control-Allow-Origin'] = origin;
  else if (!origin) h['Access-Control-Allow-Origin'] = allowedOrigins(env)[0] || '*';
  return h;
}

function json(req, env, code, body) {
  return new Response(JSON.stringify(body), {
    status: code,
    headers: {'Content-Type': 'application/json', ...corsHeaders(req, env)}
  });
}

async function lobbyCall(env, path, body) {
  if (!env || !env.LOBBY) return null;
  const id = env.LOBBY.idFromName('global');
  const res = await env.LOBBY.get(id).fetch('https://lobby' + path, {
    method: body ? 'POST' : 'GET',
    headers: {'Content-Type': 'application/json'},
    body: body ? JSON.stringify(body) : undefined
  });
  try { return await res.json(); } catch (e) { return null; }
}

export class LobbyDO {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.dir = new LobbyDirectory();
    this.state.blockConcurrencyWhile(async () => {
      const rows = await this.state.storage.get('rooms');
      this.dir = new LobbyDirectory(Array.isArray(rows) ? rows : []);
    });
  }

  async persist() {
    await this.state.storage.put('rooms', this.dir.snapshot());
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === 'GET' && (url.pathname === '/list' || url.pathname === '/lobbies' || url.pathname === '/')) {
      const lobbies = this.dir.list();
      await this.persist();
      return new Response(JSON.stringify({ok: true, lobbies}), {
        status: 200,
        headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store'}
      });
    }
    if (request.method === 'POST' && url.pathname === '/register') {
      let body = {};
      try { body = await request.json(); } catch (e) {}
      if (!body || body.isPublic !== true) {
        if (body && body.code) this.dir.unregister(body.code);
        await this.persist();
        return new Response(JSON.stringify({ok: true, listed: false}), {
          status: 200, headers: {'Content-Type': 'application/json'}
        });
      }
      const entry = this.dir.register(body);
      await this.persist();
      return new Response(JSON.stringify({ok: true, listed: !!entry, entry}), {
        status: 200, headers: {'Content-Type': 'application/json'}
      });
    }
    if (request.method === 'POST' && url.pathname === '/unregister') {
      let body = {};
      try { body = await request.json(); } catch (e) {}
      this.dir.unregister(body && body.code);
      await this.persist();
      return new Response(JSON.stringify({ok: true}), {
        status: 200, headers: {'Content-Type': 'application/json'}
      });
    }
    return new Response('not found', {status: 404});
  }
}

export class RoomDO {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.hub = new RoomHub();
    this.state.blockConcurrencyWhile(async () => {
      const meta = await this.state.storage.get('meta');
      if (meta) this.hub.meta = meta;
      const hostId = await this.state.storage.get('hostId');
      if (hostId) this.hub.hostId = hostId;
      for (const ws of this.state.getWebSockets()) {
        const att = ws.deserializeAttachment() || {};
        if (!att.id) continue;
        this.hub.attach({id: att.id, role: att.role || 'guest', name: att.name || 'Player', ws});
      }
    });
  }

  sockets() {
    const map = new Map();
    for (const ws of this.state.getWebSockets()) {
      const att = ws.deserializeAttachment() || {};
      if (att.id) map.set(att.id, ws);
    }
    return map;
  }

  sendTo(id, msg) {
    const ws = this.sockets().get(id);
    if (!ws) return;
    try { ws.send(JSON.stringify(msg)); } catch (e) {}
  }

  flush(actions) {
    for (const a of actions || []) {
      if (a.msg) this.sendTo(a.to, a.msg);
      if (a.close != null) this.closePeer(a.to, a.close, a.reason || HOST_LEFT_REASON);
    }
  }

  closePeer(id, code, reason) {
    const ws = this.sockets().get(id);
    if (!ws) return;
    try { ws.close(code == null ? HOST_LEFT_CODE : code, reason || HOST_LEFT_REASON); } catch (e) {}
  }

  async persist() {
    if (this.hub.destroyed || !this.hub.hostId) {
      await this.clearRoomStorage();
      return;
    }
    await this.state.storage.put('meta', this.hub.meta || {});
    await this.state.storage.put('hostId', this.hub.hostId || '');
  }

  async clearRoomStorage() {
    try {
      if (this.state.storage.deleteAll) await this.state.storage.deleteAll();
      else {
        await this.state.storage.delete('meta');
        await this.state.storage.delete('hostId');
      }
    } catch (e) {
      try { await this.state.storage.delete('meta'); } catch (er) {}
      try { await this.state.storage.delete('hostId'); } catch (er) {}
    }
  }

  async destroyRoom(hostId) {
    const code = (this.hub.meta && this.hub.meta.code) || '';
    const actions = this.hub.leave(hostId);
    this.flush(actions);
    if (!this.hub.destroyed) this.flush(this.hub.destroy(hostId));
    await this.clearRoomStorage();
    if (code) {
      try { await lobbyCall(this.env, '/unregister', {code}); } catch (e) {}
    } else {
      await this.syncLobby();
    }
  }

  lobbyPayload() {
    const meta = this.hub.meta || {};
    return {
      code: meta.code || '',
      hostName: meta.name || 'Player',
      map: meta.map || '',
      mode: meta.mode == null ? 0 : meta.mode | 0,
      players: this.hub.humanCount(),
      maxPlayers: meta.maxPlayers || 8,
      bots: meta.bots !== false,
      isPublic: meta.isPublic === true,
      updatedAt: Date.now()
    };
  }

  async syncLobby() {
    const payload = this.lobbyPayload();
    if (!payload.code) return;
    try {
      if (payload.isPublic === true && this.hub.hostId && this.hub.humanCount() > 0) {
        await lobbyCall(this.env, '/register', payload);
      } else {
        await lobbyCall(this.env, '/unregister', {code: payload.code});
      }
    } catch (e) {}
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('expected websocket', {status: 426});
    }
    const pair = new WebSocketPair();
    const client = pair[0], server = pair[1];
    const id = rid();
    server.serializeAttachment({id, role: '', name: 'Player'});
    this.state.acceptWebSocket(server);
    this.hub.attach({id, role: '', name: 'Player', ws: server});
    return new Response(null, {status: 101, webSocket: client});
  }

  async webSocketMessage(ws, message) {
    const att = ws.deserializeAttachment() || {};
    const id = att.id;
    if (!id) return;
    if (!this.hub.get(id)) this.hub.attach({id, role: att.role || '', name: att.name || 'Player', ws});
    let raw = message;
    if (typeof raw !== 'string') {
      try { raw = new TextDecoder().decode(raw); } catch (e) { return; }
    }
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    if (msg && msg.t === 'hello') {
      const peer = this.hub.get(id) || {id, ws};
      const actions = this.hub.hello(peer, msg);
      const live = this.hub.get(id);
      if (live && live.role) {
        ws.serializeAttachment({id, role: live.role, name: live.name});
        await this.persist();
        await this.syncLobby();
      }
      this.flush(actions);
      return;
    }
    if (msg && msg.t === 'leave') {
      const hostGone = att.role === 'host' || id === this.hub.hostId;
      if (hostGone) await this.destroyRoom(id);
      else {
        this.flush(this.hub.leave(id));
        await this.persist();
        await this.syncLobby();
      }
      try { ws.close(1000, 'left'); } catch (e) {}
      return;
    }
    this.flush(this.hub.route(id, msg));
    // meta can flip a public room to private; always sync so LobbyDO drops it
    if (msg && (msg.t === 'ping' || msg.t === 'meta')) {
      await this.syncLobby();
    }
  }

  async webSocketClose(ws) {
    const att = ws.deserializeAttachment() || {};
    if (!att.id) return;
    const hostGone = att.role === 'host' || att.id === this.hub.hostId;
    if (hostGone) await this.destroyRoom(att.id);
    else if (!this.hub.destroyed) {
      this.flush(this.hub.leave(att.id));
      await this.persist();
      await this.syncLobby();
    }
    try { ws.close(); } catch (e) {}
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, {status: 204, headers: corsHeaders(request, env)});
    }

    if (request.method === 'GET' && url.pathname === '/health') {
      return json(request, env, 200, {ok: true, mode: 'p2p-signaling'});
    }

    if (request.method === 'GET' && url.pathname === '/ice') {
      const ice = await iceServers(env, fetch);
      return json(request, env, 200, {iceServers: ice.iceServers});
    }

    if (request.method === 'GET' && url.pathname === '/lobbies') {
      if (!env.LOBBY) return json(request, env, 500, {ok: false, error: 'no lobby binding'});
      const data = await lobbyCall(env, '/list');
      const lobbies = ((data && data.lobbies) || []).filter(r => r && r.isPublic === true);
      return json(request, env, 200, {ok: true, lobbies});
    }

    const m = url.pathname.match(/^\/room\/([^/]+)$/);
    if (m) {
      const origin = request.headers.get('Origin');
      if (origin && !originOk(origin, env)) {
        return new Response('forbidden', {status: 403, headers: corsHeaders(request, env)});
      }
      const code = normalizeCode(decodeURIComponent(m[1]));
      if (!code) return json(request, env, 400, {ok: false, error: 'bad room code'});
      if (!env.ROOMS) return json(request, env, 500, {ok: false, error: 'no rooms binding'});
      const id = env.ROOMS.idFromName(code);
      return env.ROOMS.get(id).fetch(request);
    }

    return json(request, env, 404, {ok: false, error: 'not found'});
  }
};
