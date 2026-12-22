// BeamCade multiplayer client: prediction, interpolation, UI wiring.
import {NetTransport, httpJson, defaultServerUrl} from './net.js';
import {createMatch, buildMap, TICK_DT, dirOf, EYE, MATCH, clampRoundLen, botTauntOk, pickBotTaunt} from './sim.js';
import {BTN_JUMP, BTN_DASH, BTN_FIRE, FL_ALIVE, FL_PROT, FL_BOT, EV_SHOT, EV_KILL, EV_END} from './protocol.js';
import {
  P2PHost, P2PGuest, defaultP2pUrl, makeRoomCode, normalizeRoomCode,
  PUBLIC_ROOM_CODE, rememberRecentRoom, loadRecentRooms, loadMpStats, saveMpStats,
  applyMpKill, applyMpMatchEnd, mpWonFromScores, nextQuickPlayAction,
  fetchLobbies, pickOpenLobby, mapNameOf
} from './p2p.js';
import {
  RECON_EASE_MS, lerpYaw, lerpPitch, reconDist, shouldHardSnap, easeRecon,
  interpTick, findSnapPair, restoreLocalPhysics, boardSignature
} from './mp-sync.js';

function waitBc() {
  return new Promise(ok => {
    const t = () => window.__bc ? ok(window.__bc) : setTimeout(t, 20);
    t();
  });
}

function note(msg) {
  const el = document.getElementById('mpNote');
  if (!el) return;
  el.hidden = !msg;
  el.textContent = msg || '';
}

function serverUrl() {
  return defaultServerUrl();
}

function p2pUrl() {
  return defaultP2pUrl();
}

function netMode() {
  try {
    const q = new URLSearchParams(location.search);
    if (q.get('p2p')) return 'p2p';
    if (q.get('server')) return 'ded';
  } catch (e) {}
  return 'p2p';
}

function hostArena() {
  return Math.max(0, Math.min(6, (bc && bc.arena) | 0));
}

function showRoomCode(code, role, opt) {
  window.__mpCode = code || '';
  const el = document.getElementById('mpCodeShow');
  if (el) {
    el.hidden = !code;
    el.textContent = code || '';
  }
  if (code && role) {
    const pub = !!(opt && opt.isPublic === true);
    try { rememberRecentRoom(code, role, undefined, undefined, {isPublic: pub}); } catch (e) {}
    if (typeof window.__mpDrawLobby === 'function') window.__mpDrawLobby();
  }
  if (typeof window.__mpDrawRoom === 'function') window.__mpDrawRoom();
}

function hud(text, show) {
  const el = document.getElementById('mpHud');
  if (!el) return;
  el.hidden = !show;
  el.textContent = text || '';
}

const bc = await waitBc();
const net = new NetTransport();
try { net.playerId = localStorage.getItem('beamcade-mp-id') || ''; } catch (e) {}

let transport = net;
let hostSess = null;
let mpMatch = null;
let localSimEnt = null;
let pending = [];
let snaps = [];
let lastSnap = null;
let names = {};
let status = 'idle';
let tickHz = 60;
let snapHz = 30;
let predAcc = 0;
let edgeButtons = 0;
let reconErr = {x: 0, y: 0, z: 0};
let reconAt = 0;
let boardKey = '';
const remoteMesh = new Map();
let mpRun = {streak: 0, ended: false, seen: new Set()};
let helloWait = null;

function armHello(ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { helloWait = null; reject(new Error('timeout')); }, ms || 8000);
    helloWait = {
      ok: () => { clearTimeout(t); helloWait = null; resolve(true); },
      fail: m => { clearTimeout(t); helloWait = null; reject(new Error(String(m || 'error'))); }
    };
  });
}

function persistMpStats(stats) {
  const clean = saveMpStats(stats);
  if (typeof window.__mpDrawLobby === 'function') window.__mpDrawLobby();
  return clean;
}

let lastMpTauntAt = -99;
function resetMpRun() {
  mpRun = {streak: 0, ended: false, seen: new Set()};
  lastMpTauntAt = -99;
}

function noteMpKill(ev) {
  if (!window.__mpOn && !hostSess) return;
  const slot = window.__mpSlot | 0;
  const key = (ev.tick | 0) + ':' + (ev.a | 0) + ':' + (ev.b | 0);
  if (mpRun.seen.has(key)) return;
  mpRun.seen.add(key);
  let stats = loadMpStats();
  stats._streak = mpRun.streak | 0;
  stats = applyMpKill(stats, ev, slot);
  mpRun.streak = stats._streak | 0;
  persistMpStats(stats);
}

function noteMpEnd() {
  if (mpRun.ended) return;
  mpRun.ended = true;
  const slot = window.__mpSlot | 0;
  const ents = hostSess && hostSess.game ? hostSess.game.match.ents : ((lastSnap && lastSnap.ents) || (bc.ents || []));
  const won = mpWonFromScores(ents, slot);
  persistMpStats(applyMpMatchEnd(loadMpStats(), won));
}

async function idToken() {
  try {
    const u = bc.fb && bc.fb.user;
    if (u && u.getIdToken) return await u.getIdToken();
  } catch (e) {}
  return '';
}

function playerName() {
  try { return (bc.fbName && bc.fbName()) || 'Player'; } catch (e) { return 'Player'; }
}

function privateBotsOn() {
  return true;
}

function bindTransport(t) {
  transport = t;
  t.on('status', s => {
    status = s;
    const ping = hostSess ? 0 : (t.pingMs | 0);
    if (window.__mpOn) hud((s === 'connected' ? 'LIVE' : String(s || '').toUpperCase()) + '  ' + ping + ' ms', true);
  });
  t.on('ping', p => {
    if (window.__mpOn) hud((t.reconnecting ? 'RECONNECTING' : 'LIVE') + '  ' + ((hostSess ? 0 : p) | 0) + ' ms', true);
  });
  t.on('error', m => {
    if (helloWait) helloWait.fail(m);
    else if (!hostSess && isHostGoneNotice(m)) dropGuestToLobby();
    else note(String(m || 'connection error'));
  });
  t.on('welcome', w => {
    if (helloWait) helloWait.ok();
    bc.mode = w.mode;
    bc.arena = w.arena;
    tickHz = w.tickHz || 60;
    snapHz = w.snapHz || 30;
    const map = buildMap({seed: w.seed, arena: w.arena, mode: w.mode});
    bc.buildArenaFromSim(map);
    if (bc.syncViewport) bc.syncViewport({resetFov: true});
    if (bc.applyMatchLook) bc.applyMatchLook();
    mpMatch = createMatch({seed: w.seed, arena: w.arena, mode: w.mode, matchLen: clampRoundLen(w.matchLen == null ? MATCH : w.matchLen)});
    pending = [];
    snaps = [];
    predAcc = 0;
    edgeButtons = 0;
    reconErr = {x: 0, y: 0, z: 0};
    boardKey = '';
    remoteMesh.clear();
    window.__mpOn = true;
    window.__mpSlot = w.slot;
    if (w.code) {
      const pub = hostSess ? hostSess.isPublic === true : w.isPublic === true;
      showRoomCode(w.code, hostSess ? 'host' : 'guest', {isPublic: pub});
    }
    resetMpRun();
    startMpPlay();
  });
  t.on('match', info => {
    names = {};
    (info.names || []).forEach(n => { if (n) names[n.id] = n; });
    maybeDrawBoard(lastSnap);
  });
  t.on('snapshot', snap => {
    if (hostSess) return;
    lastSnap = snap;
    snaps.push({snap});
    while (snaps.length > 16) snaps.shift();
    reconcile(snap);
    applyEvents(snap.events || []);
    if (snap.timeLeft != null) bc.timeLeft = snap.timeLeft;
  });
  t.on('event', ev => { applyEvents([ev]); });
}

function bindNet() { bindTransport(net); }

function startMpPlay() {
  if (bc.syncViewport) bc.syncViewport({resetFov: true});
  bc.cdClear && bc.cdClear();
  bc.resetMatch();
  bc.ents.forEach((e) => {
    e.inMatch = false;
    e.alive = false;
    if (e.mesh) e.mesh.visible = false;
  });
  bc.player.inMatch = true;
  bc.player.alive = true;
  bc.player.name = 'You';
  bc.state = 'play';
  bc.hideMenu();
  if (bc.syncViewport) bc.syncViewport({resetFov: true});
  bc.capturePlay && bc.capturePlay();
  bc.musicStart && bc.musicStart();
  hud('LIVE  0 ms', true);
  note('');
}

function localInput() {
  if (window.__mpMenu) {
    edgeButtons = 0;
    if (bc.setFirePressed) bc.setFirePressed(false);
    if (bc.setDashReq) bc.setDashReq(false);
    return {fwd: 0, side: 0, buttons: 0, yaw: bc.player.yaw, pitch: bc.player.pitch, tick: mpMatch ? mpMatch.tick : 0};
  }
  const keys = bc.keys || {};
  let fwd = 0, side = 0;
  if (bc.touch) {
    const joy = bc.joy();
    fwd = -joy.y; side = joy.x;
  } else {
    fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    side = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  }
  let buttons = 0;
  if (keys.Space || bc.jumpHeld()) buttons |= BTN_JUMP;
  if (bc.dashReq()) { edgeButtons |= BTN_DASH; bc.setDashReq(false); }
  if (bc.firePressed()) { edgeButtons |= BTN_FIRE; bc.setFirePressed(false); }
  buttons |= edgeButtons;
  return {fwd, side, buttons, yaw: bc.player.yaw, pitch: bc.player.pitch, tick: mpMatch ? mpMatch.tick : 0};
}

function localEnt() {
  if (!mpMatch) return null;
  let e = mpMatch.ents.find(x => x.id === (window.__mpSlot | 0));
  if (!e) e = mpMatch.addPlayer({id: window.__mpSlot | 0, name: 'You', bot: false});
  localSimEnt = e;
  return e;
}

function applyPredictInput(e, inp) {
  e.yaw = inp.yaw; e.pitch = inp.pitch;
  e.inp.fwd = inp.fwd; e.inp.side = inp.side;
  e.inp.jump = !!(inp.buttons & BTN_JUMP);
  if (inp.buttons & BTN_DASH) e.inp.dash = true;
  mpMatch.predictLocal(e);
}

function visualLocalPos(e) {
  const age = performance.now() - reconAt;
  const off = easeRecon(reconErr, age, RECON_EASE_MS);
  return {x: e.x + off.x, y: e.y + off.y, z: e.z + off.z};
}

function presentLocal(e) {
  const p = bc.player;
  const vis = visualLocalPos(e);
  p.pos.set(vis.x, vis.y, vis.z);
  p.vel.set(e.vx, e.vy, e.vz);
  p.ground = e.ground;
  p.charge = e.charge;
  p.alive = e.alive;
  p.dashCd = e.dashCd;
  if (mpMatch && bc.syncVisualMovers) bc.syncVisualMovers(mpMatch.map);
}

function applyLocalPredict(inp) {
  const e = localEnt();
  if (!e) return;
  applyPredictInput(e, inp);
  presentLocal(e);
}

function meshForRemote(id) {
  if (remoteMesh.has(id)) return remoteMesh.get(id);
  const used = new Set(remoteMesh.values());
  const meshEnt = (bc.bots || []).find(b => !used.has(b));
  if (!meshEnt) return null;
  remoteMesh.set(id, meshEnt);
  meshEnt._mpId = id;
  return meshEnt;
}

function dropMissingRemotes(liveIds) {
  for (const [id, meshEnt] of [...remoteMesh.entries()]) {
    if (liveIds.has(id)) continue;
    remoteMesh.delete(id);
    meshEnt.inMatch = false;
    meshEnt.alive = false;
    meshEnt._mpId = null;
    if (meshEnt.mesh) meshEnt.mesh.visible = false;
  }
}

function maybeDrawBoard(snap) {
  if (!snap) return;
  const key = boardSignature(snap.ents, names);
  if (key === boardKey) return;
  boardKey = key;
  bc.drawBoard && bc.drawBoard();
}

function reconcile(snap) {
  const slot = window.__mpSlot | 0;
  const me = (snap.ents || []).find(e => e.id === slot);
  if (me && mpMatch) {
    const e = localEnt();
    const prev = {x: bc.player.pos.x, y: bc.player.pos.y, z: bc.player.pos.z};
    restoreLocalPhysics(e, me, snap.local);
    e.alive = !!(me.flags & FL_ALIVE);
    e.charge = me.charge; e.score = me.score; e.deaths = me.deaths;
    mpMatch.syncToTick(snap.tick);
    pending = pending.filter(p => p.seq > snap.lastProcessedSeq);
    for (const inp of pending) applyPredictInput(e, inp);
    const dist = reconDist(prev.x, prev.y, prev.z, e.x, e.y, e.z);
    if (shouldHardSnap(dist) || !e.alive) {
      reconErr = {x: 0, y: 0, z: 0};
    } else {
      reconErr = {x: prev.x - e.x, y: prev.y - e.y, z: prev.z - e.z};
    }
    reconAt = performance.now();
    presentLocal(e);
    bc.player.prot = me.flags & FL_PROT ? 1 : 0; // only for the spawn look; the server decides who is protected
    bc.player.score = e.score;
    bc.player.deaths = e.deaths;
  }
  const live = new Set();
  for (const se of snap.ents || []) {
    if (se.id === slot) continue;
    live.add(se.id);
    const meshEnt = meshForRemote(se.id);
    if (!meshEnt) continue;
    meshEnt.inMatch = true;
    meshEnt.alive = !!(se.flags & FL_ALIVE);
    meshEnt.prot = se.flags & FL_PROT ? 1 : 0;
    meshEnt.score = se.score;
    meshEnt.deaths = se.deaths;
    meshEnt.team = se.team;
    meshEnt.bot = !!(se.flags & FL_BOT);
    meshEnt.name = (names[se.id] && names[se.id].name) || (meshEnt.bot ? meshEnt.name : 'Player');
    meshEnt._tx = se.x; meshEnt._ty = se.y; meshEnt._tz = se.z; meshEnt._tyaw = se.yaw; meshEnt._tpitch = se.pitch;
    if (meshEnt.mesh) meshEnt.mesh.visible = meshEnt.alive;
  }
  dropMissingRemotes(live);
  maybeDrawBoard(snap);
}

function interpRemotes() {
  if (!snaps.length) return;
  const latest = snaps[snaps.length - 1];
  const renderTick = interpTick(latest.snap.tick, tickHz, snapHz);
  const pair = findSnapPair(snaps, renderTick);
  if (!pair) return;
  const slot = window.__mpSlot | 0;
  const {a, b, k} = pair;
  for (const se of b.snap.ents || []) {
    if (se.id === slot) continue;
    const meshEnt = remoteMesh.get(se.id);
    if (!meshEnt) continue;
    const prev = (a.snap.ents || []).find(x => x.id === se.id) || se;
    meshEnt.pos.set(prev.x + (se.x - prev.x) * k, prev.y + (se.y - prev.y) * k, prev.z + (se.z - prev.z) * k);
    meshEnt.yaw = lerpYaw(prev.yaw, se.yaw, k);
    meshEnt.pitch = lerpPitch(prev.pitch || 0, se.pitch || 0, k);
  }
}

function applyEvents(events) {
  for (const ev of events) {
    if (ev.kind === EV_SHOT && ev.extra) {
      const from = (lastSnap && lastSnap.ents || []).find(e => e.id === ev.a);
      if (from && bc.addBeam) {
        const a = new THREE.Vector3(from.x, from.y + EYE, from.z);
        const b = new THREE.Vector3(ev.extra.ex, ev.extra.ey, ev.extra.ez);
        bc.addBeam(a, b, 0x22f0ff, 0);
      }
    }
    if (ev.kind === EV_KILL) {
      const feed = document.getElementById('feed');
      if (feed) {
        const li = document.createElement('li');
        const kn = names[ev.a] || {}, vn = names[ev.b] || {};
        let line = (kn.name || ('#' + ev.a)) + ' beamed ' + (vn.name || ('#' + ev.b));
        const killerBot = !!kn.bot, vsPlayer = !vn.bot;
        if (botTauntOk(killerBot, vsPlayer, (mpRun.streak | 0) + 1, performance.now() / 1000, lastMpTauntAt)) {
          lastMpTauntAt = performance.now() / 1000;
          line += ' · “' + pickBotTaunt((ev.tick | 0) + (ev.a | 0) * 13) + '”';
        }
        li.textContent = line;
        feed.prepend(li); setTimeout(() => li.remove(), 4000);
      }
      boardKey = '';
      maybeDrawBoard(lastSnap);
      noteMpKill(ev);
    }
    if (ev.kind === EV_END) {
      hud('MATCH OVER', true);
      noteMpEnd();
    }
  }
}

function presentHost() {
  if (!hostSess || !hostSess.game) return;
  const match = hostSess.game.match;
  mpMatch = match;
  const me = match.ents.find(e => e.id === 0);
  if (me) {
    localSimEnt = me;
    presentLocal(me);
    bc.player.prot = me.prot;
    bc.player.score = me.score;
    bc.player.deaths = me.deaths;
  }
  const live = new Set();
  for (const se of match.ents) {
    if (se.id === 0) continue;
    live.add(se.id);
    const meshEnt = meshForRemote(se.id);
    if (!meshEnt) continue;
    meshEnt.inMatch = true;
    meshEnt.alive = !!se.alive;
    meshEnt.prot = se.prot;
    meshEnt.score = se.score;
    meshEnt.deaths = se.deaths;
    meshEnt.team = se.team;
    meshEnt.bot = !!se.bot;
    meshEnt.name = se.name || (meshEnt.bot ? meshEnt.name : 'Player');
    meshEnt.pos.set(se.x, se.y, se.z);
    meshEnt.yaw = se.yaw;
    meshEnt.pitch = se.pitch || 0;
    if (meshEnt.mesh) meshEnt.mesh.visible = meshEnt.alive;
  }
  dropMissingRemotes(live);
  if (match.timeLeft != null) bc.timeLeft = match.timeLeft;
}

window.__mpSim = function (dt) {
  if (!window.__mpOn || bc.state !== 'play') return;
  if (hostSess) {
    hostSess.frame(dt, () => {
      const inp = localInput();
      bc.player.inp.fwd = inp.fwd; bc.player.inp.side = inp.side;
      edgeButtons = 0;
      return inp;
    });
    presentHost();
    const ch = bc.player.charge;
    const xh = document.getElementById('xh');
    if (xh) { xh.style.setProperty('--k', ch.toFixed(3)); xh.classList.toggle('full', ch >= 1); }
    return;
  }
  predAcc += dt;
  interpRemotes();
  if (localSimEnt) presentLocal(localSimEnt);
  while (predAcc >= TICK_DT) {
    predAcc -= TICK_DT;
    const inp = localInput();
    bc.player.inp.fwd = inp.fwd; bc.player.inp.side = inp.side;
    const seq = transport.sendInput(inp);
    if (seq) pending.push({...inp, seq});
    edgeButtons = 0;
    applyLocalPredict(inp);
  }
  const ch = bc.player.charge;
  const xh = document.getElementById('xh');
  if (xh) { xh.style.setProperty('--k', ch.toFixed(3)); xh.classList.toggle('full', ch >= 1); }
};

function isHostGoneNotice(msg) {
  return /host left|room closed/i.test(String(msg || ''));
}

function dropGuestToLobby() {
  window.__mpLeave();
  try { if (bc.cdClear) bc.cdClear(); } catch (e) {}
  try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) {}
  try { bc.state = 'menu'; } catch (e) {}
  try { if (bc.showMenu) bc.showMenu('menu'); } catch (e) {}
  try { if (bc.panel) bc.panel('pMulti'); } catch (e) {}
  note('Host left — room closed');
}

window.__mpLeave = function () {
  window.__mpOn = false;
  mpMatch = null; pending = []; snaps = []; localSimEnt = null;
  remoteMesh.clear();
  try { if (hostSess) hostSess.leave(); } catch (e) {}
  hostSess = null;
  try { if (transport && transport !== net) transport.leave(); } catch (e) {}
  net.leave();
  transport = net;
  hud('', false);
  showRoomCode('');
  window.__mpMenu = false;
};

function leaveOnPageHide() {
  if (window.__mpOn || hostSess || (transport && transport !== net)) {
    try { window.__mpLeave(); } catch (e) {}
  }
}
try {
  window.addEventListener('pagehide', leaveOnPageHide);
  window.addEventListener('beforeunload', leaveOnPageHide);
} catch (e) {}

async function connectWith(hello) {
  hostSess = null;
  bindTransport(net);
  const base = serverUrl();
  note('Connecting to ' + base + '…');
  const token = await idToken();
  net.playerId = net.playerId || '';
  net.connect(base, {...hello, name: playerName(), token, playerId: net.playerId, mode: bc.mode});
}

async function joinP2p(code) {
  const base = p2pUrl();
  if (!base) { note('Could not connect'); return false; }
  hostSess = null;
  const guest = new P2PGuest({workerUrl: base, code, name: playerName()});
  bindTransport(guest);
  note('Joining ' + code + '…');
  const wait = armHello(12000);
  await guest.start();
  await wait;
  return true;
}

async function hostP2p(opt = {}) {
  const base = p2pUrl();
  if (!base) { note('Could not connect'); return false; }
  if (hostSess) hostSess.leave();
  const code = opt.code ? normalizeRoomCode(opt.code) : makeRoomCode();
  const botCount = opt.botCount != null ? Math.max(0, opt.botCount | 0) : 4;
  const bots = botCount > 0;
  const arena = opt.arena != null ? opt.arena | 0 : hostArena();
  const mode = opt.mode != null ? opt.mode | 0 : (bc.mode | 0);
  hostSess = new P2PHost({
    workerUrl: base, code, name: playerName(), mode, arena, bots, maxBots: botCount,
    deferWelcome: !!opt.deferWelcome, isPublic: opt.isPublic === true, map: opt.map || mapNameOf(arena),
    matchLen: clampRoundLen(opt.matchLen == null ? MATCH : opt.matchLen)
  });
  bindTransport(hostSess);
  hostSess.on('snapshot-host', snap => {
    lastSnap = snap;
    applyEvents(snap.events || []);
    if (snap.timeLeft != null) bc.timeLeft = snap.timeLeft;
  });
  showRoomCode(code);
  note('Hosting ' + code + (bots ? '' : ' · no bots') + ' — share this code');
  if (opt.deferWelcome) {
    const wait = armHello(12000);
    await hostSess.start();
    await wait;
  } else {
    await hostSess.start();
  }
  return true;
}

async function refreshLobbies() {
  window.__mpLobbyBusy = true;
  if (typeof window.__mpDrawLobby === 'function') window.__mpDrawLobby();
  const base = p2pUrl();
  try {
    const lobbies = netMode() === 'p2p' ? await fetchLobbies(base) : [];
    window.__mpLobbies = lobbies;
    return lobbies;
  } finally {
    window.__mpLobbyBusy = false;
    if (typeof window.__mpDrawLobby === 'function') window.__mpDrawLobby();
  }
}
window.__mpRefreshLobbies = refreshLobbies;
window.__mpRecentRooms = function () { return loadRecentRooms(); };

window.__mpQuick = async function () {
  if (netMode() === 'p2p') {
    try {
      const lobbies = await refreshLobbies();
      const open = pickOpenLobby(lobbies);
      if (open && open.code) {
        try {
          await joinP2p(open.code);
          return;
        } catch (e) {
          try { if (transport && transport.leave) transport.leave(); } catch (er) {}
        }
      }
      const code = makeRoomCode();
      try {
        await hostP2p({code, arena: 0, mode: 0, botCount: 4, bots: true, isPublic: true, deferWelcome: true});
        return;
      } catch (e) {
        const act = nextQuickPlayAction('host', e.message);
        try { if (hostSess) hostSess.leave(); } catch (er) {}
        hostSess = null;
        if (act === 'rejoin') {
          await joinP2p(code);
          return;
        }
        const again = pickOpenLobby(await refreshLobbies());
        if (again && again.code) { await joinP2p(again.code); return; }
        note('Quick Play failed: ' + e.message);
      }
    } catch (e) { note('Quick Play failed: ' + e.message); }
    return;
  }
  try {
    const base = serverUrl();
    const mm = await httpJson(base, '/matchmake', {method: 'POST', body: {mode: bc.mode}});
    await connectWith({room: '', mode: bc.mode, roomId: mm.room});
  } catch (e) { note('Quick Play failed: ' + e.message); }
};

window.__mpPrivate = async function (opt = {}) {
  if (netMode() === 'p2p') return window.__mpHost(opt);
  try {
    const base = serverUrl();
    const botCount = opt.botCount != null ? Math.max(0, opt.botCount | 0) : 4;
    const bots = botCount > 0;
    const rm = await httpJson(base, '/rooms', {method: 'POST', body: {mode: bc.mode, bots, botFill: bots, maxBots: bots ? botCount : 0}});
    showRoomCode(rm.code, 'host', {isPublic: false});
    note('Private room ' + rm.code + (bots ? '' : ' · no bots') + ' — share this code');
    await connectWith({room: rm.code, mode: bc.mode, bots});
  } catch (e) { note('Create room failed: ' + e.message); }
};

window.__mpHost = async function (opt = {}) {
  if (netMode() === 'ded') return window.__mpPrivate(opt);
  try {
    await hostP2p(opt);
  } catch (e) { note('Host failed: ' + e.message); hostSess = null; }
};

window.__mpJoinCode = async function (raw) {
  const code = normalizeRoomCode(String(raw || '').trim());
  if (!code) { note('Enter a room code'); return; }
  const input = document.getElementById('lobbyCode');
  if (input) input.value = code;
  if (netMode() === 'p2p') {
    try { await joinP2p(code); }
    catch (e) { note('Join failed: ' + e.message); }
    return;
  }
  try {
    await connectWith({room: code, mode: bc.mode});
  } catch (e) { note('Join failed: ' + e.message); }
};

window.__mpJoin = async function () {
  const code = ((document.getElementById('lobbyCode') || {}).value || '').trim();
  return window.__mpJoinCode(code);
};

bindNet();
try {
  const q = new URLSearchParams(location.search).get('server');
  if (q) localStorage.setItem('beamcade-server', q);
} catch (e) {}
try {
  const p = new URLSearchParams(location.search).get('p2p');
  if (p) localStorage.setItem('beamcade-p2p-url', p);
} catch (e) {}
