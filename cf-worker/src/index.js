// BeamCade P2P signaling Worker. SQLite Durable Object RoomDO, hibernatable WS.
import {iceServers} from './ice.js';
import {normalizeCode, rid, RoomHub} from './signal.js';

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
    for (const a of actions || []) this.sendTo(a.to, a.msg);
  }

  async persist() {
    await this.state.storage.put('meta', this.hub.meta || {});
    await this.state.storage.put('hostId', this.hub.hostId || '');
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
      }
      this.flush(actions);
      return;
    }
    this.flush(this.hub.route(id, msg));
  }

  async webSocketClose(ws) {
    const att = ws.deserializeAttachment() || {};
    if (!att.id) return;
    this.flush(this.hub.leave(att.id));
    await this.persist();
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
