import http from 'node:http';
import {WebSocketServer} from 'ws';
import {RoomManager, countsForWorld} from './rooms.js';
import {initFirebase, verifyIdToken, firebaseReady} from './firebase.js';
import {
  decode, encodeWelcome, encodePong, encodeError, encodeSnapshot, encodeRoom, encodeMatch,
  C_HELLO, C_INPUT, C_PING, C_LEAVE, C_RESYNC, toArrayBuffer
} from '../protocol.js';
import {TICK_HZ, SNAP_HZ} from '../sim.js';

const PORT = +(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const DEFAULT_ORIGINS = [
  'https://gerdonabbink.github.io',
  'http://localhost:8080',
  'http://127.0.0.1:8080',
  'http://localhost:5500',
  'http://127.0.0.1:5500',
  'http://localhost:3000',
  'http://127.0.0.1:3000'
];
const ALLOWED = (process.env.ALLOWED_ORIGINS || DEFAULT_ORIGINS.join(',')).split(',').map(s => s.trim()).filter(Boolean);

function originOk(origin) {
  if (!origin) return true;
  if (ALLOWED.includes('*')) return true;
  if (ALLOWED.includes(origin)) return true;
  try {
    const u = new URL(origin);
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') return true;
  } catch (e) {}
  return false;
}

function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && originOk(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  else if (!origin) res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function json(res, code, body) {
  const s = JSON.stringify(body);
  res.writeHead(code, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
  res.end(s);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let n = 0;
    req.on('data', c => { n += c.length; if (n > 1e6) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { resolve({}); }
    });
    req.on('error', reject);
  });
}

export function parseBotsFlag(src = {}) {
  if (src.maxBots === 0 || src.maxBots === '0') return false;
  if (src.bots === false || src.bots === 0 || src.bots === '0' || src.bots === 'false') return false;
  if (src.botFill === false || src.botFill === 0 || src.botFill === '0' || src.botFill === 'false') return false;
  return true;
}

function wsUrl(req) {
  const xf = req.headers['x-forwarded-proto'];
  const proto = (xf ? String(xf).split(',')[0].trim() : '') === 'https' ? 'wss' : 'ws';
  const host = req.headers['x-forwarded-host'] || req.headers.host || ('127.0.0.1:' + PORT);
  return proto + '://' + host;
}

const rooms = new RoomManager();

function attachSend(ws) {
  ws._sendSnap = snap => {
    if (ws.readyState !== 1) return;
    try { ws.send(encodeSnapshot(snap)); } catch (e) {}
  };
  ws._sendSnapBuf = buf => {
    if (ws.readyState !== 1) return;
    try { ws.send(buf); } catch (e) {}
  };
  ws._send = buf => {
    if (ws.readyState !== 1) return;
    try { ws.send(buf); } catch (e) {}
  };
}

async function handleWs(ws, req, presetCode) {
  try { req.socket.setNoDelay(true); } catch (e) {}
  try { ws._socket && ws._socket.setNoDelay(true); } catch (e) {}
  attachSend(ws);
  const client = {ws, name: 'Player', playerId: null, uid: null, room: null, slot: null, hello: false, ping: 0};
  ws.binaryType = 'arraybuffer';

  const fail = msg => { try { ws._send(encodeError(msg)); } catch (e) {} try { ws.close(); } catch (e) {} };

  ws.on('message', async (data, isBinary) => {
    try {
      if (!client.hello) {
        let hello;
        if (!isBinary) {
          const txt = typeof data === 'string' ? data : Buffer.from(data).toString('utf8');
          hello = JSON.parse(txt);
          hello.type = C_HELLO;
        } else {
          hello = decode(toArrayBuffer(data));
        }
        if (hello.type !== C_HELLO && hello.t !== 'hello') return fail('expected hello');
        client.hello = true;
        client.name = String(hello.name || 'Player').slice(0, 20);
        client.playerId = hello.playerId || null;
        const token = hello.token || '';
        if (token) {
          const user = await verifyIdToken(token);
          if (user) { client.uid = user.uid; client.boardName = user.name; if (!hello.name) client.name = user.name; }
          if (ws.readyState !== 1) return; // left while we checked
        }
        const wantCode = (hello.room || presetCode || '').toUpperCase();
        let room = null;
        if (wantCode) {
          room = rooms.getByCode(wantCode);
          if (!room) return fail('room not found');
        } else if (hello.roomId) {
          room = rooms.rooms.get(hello.roomId);
        }
        if (!room) {
          const mode = hello.mode === 255 || hello.mode == null ? 0 : hello.mode | 0;
          const priv = !!(hello.privateRoom || hello.private);
          if (priv) room = rooms.createRoom({mode, privateRoom: true, arena: hello.arena, bots: parseBotsFlag(hello)});
          else room = rooms.findOpen(mode) || rooms.createRoom({mode, privateRoom: false});
        }
        const seat = rooms.join(room, client);
        if (!seat) return fail('room full');
        ws._send(encodeWelcome({
          playerId: client.playerId,
          slot: client.slot,
          room: room.id,
          code: room.code || '',
          mode: room.mode,
          arena: room.arena,
          seed: room.seed,
          tickHz: TICK_HZ,
          snapHz: SNAP_HZ
        }));
        // everyone in the room gets the new name list
        const names = room.seats.map(s => s ? {id: s.id, name: s.name, bot: !s.human} : null);
        for (const s of room.seats) if (s && s.ws && s.ws._send) s.ws._send(encodeMatch({
          seed: room.seed, arena: room.arena, mode: room.mode, code: room.code || '', slot: s.id, names
        }));
        ws._send(encodeRoom(rooms.publicInfo(room)));
        return;
      }

      const buf = toArrayBuffer(data);
      const msg = decode(buf);
      if (msg.type === C_PING) {
        const now = Date.now() >>> 0;
        ws._send(encodePong(msg.t, 0));
        return;
      }
      if (msg.type === C_LEAVE) {
        rooms.leave(client, true);
        try { ws.close(); } catch (e) {}
        return;
      }
      if (msg.type === C_RESYNC) {
        if (client.room && client.slot != null) {
          const snap = client.room.match.snapshotFor(client.slot);
          ws._sendSnap(snap);
        }
        return;
      }
      if (msg.type === C_INPUT) {
        if (!client.room || client.slot == null) return;
        const seat = client.room.seats[client.slot];
        if (!seat) return;
        msg.ping = client.ping || msg.ping || 0;
        client.room.match.queueInput(client.slot, msg);
      }
    } catch (e) {
      console.warn('[ws] message error', e.message);
    }
  });

  ws.on('close', () => { rooms.leave(client, false); });
  ws.on('error', () => { rooms.leave(client, false); });
}

const server = http.createServer(async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));

  if (req.method === 'GET' && url.pathname === '/health') {
    return json(res, 200, {ok: true, rooms: rooms.rooms.size, tickHz: TICK_HZ, snapHz: SNAP_HZ, scores: firebaseReady()});
  }

  if ((req.method === 'GET' || req.method === 'POST') && url.pathname === '/matchmake') {
    const body = req.method === 'POST' ? await readBody(req) : {};
    const mode = +(url.searchParams.get('mode') ?? body.mode ?? 0) || 0;
    let room = rooms.findOpen(mode);
    if (!room) room = rooms.createRoom({mode, privateRoom: false});
    return json(res, 200, {
      ok: true,
      room: room.id,
      mode: room.mode,
      arena: room.arena,
      seed: room.seed,
      humans: rooms.humanCount(room),
      scores: firebaseReady() && countsForWorld(room), // does this match count for the world board
      ws: wsUrl(req) + '/ws'
    });
  }

  if (req.method === 'POST' && url.pathname === '/rooms') {
    const body = await readBody(req);
    const mode = +(body.mode ?? 0) || 0;
    const room = rooms.createRoom({mode, privateRoom: true, arena: body.arena, bots: parseBotsFlag(body)});
    return json(res, 200, {
      ok: true,
      room: room.id,
      code: room.code,
      mode: room.mode,
      arena: room.arena,
      seed: room.seed,
      bots: room.bots !== false,
      ws: wsUrl(req) + '/ws',
      wsRoom: wsUrl(req) + '/room/' + room.code
    });
  }

  const m = url.pathname.match(/^\/rooms\/([A-Za-z0-9-]+)$/);
  if (req.method === 'GET' && m) {
    const room = rooms.getByCode(m[1]) || rooms.rooms.get(m[1]);
    if (!room) return json(res, 404, {ok: false, error: 'not found'});
    return json(res, 200, {ok: true, ...rooms.publicInfo(room), seed: room.seed, ws: wsUrl(req) + '/ws'});
  }

  json(res, 404, {ok: false, error: 'not found'});
});

const wss = new WebSocketServer({noServer: true});
server.on('upgrade', (req, socket, head) => {
  const origin = req.headers.origin;
  if (origin && !originOk(origin)) {
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    socket.destroy();
    return;
  }
  try { socket.setNoDelay(true); } catch (e) {}
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  let code = null;
  if (url.pathname === '/ws' || url.pathname === '/ws/') code = url.searchParams.get('code');
  else {
    const m = url.pathname.match(/^\/room\/([A-Za-z0-9-]+)$/);
    if (m) code = m[1];
    else { socket.destroy(); return; }
  }
  wss.handleUpgrade(req, socket, head, ws => handleWs(ws, req, code));
});

await initFirebase();

if (process.env.BEAMCADE_NO_LISTEN !== '1') {
  server.listen(PORT, HOST, () => {
    console.log(`[beamcade-mp] http://${HOST}:${PORT}  ws /ws  health /health`);
  });
}

export {server, rooms, PORT, HOST};
