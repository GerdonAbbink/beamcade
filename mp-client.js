// BeamCade multiplayer client: prediction, interpolation, UI wiring.
import {NetTransport, httpJson, defaultServerUrl} from './net.js';
import {createMatch, buildMap, TICK_DT, dirOf, EYE} from './sim.js';
import {BTN_JUMP, BTN_DASH, BTN_FIRE, FL_ALIVE, FL_BOT, EV_SHOT, EV_KILL, EV_END} from './protocol.js';

const INTERP_MS = 100;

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
  const inp = document.getElementById('mpServer');
  const v = (inp && inp.value.trim()) || defaultServerUrl();
  try { localStorage.setItem('beamcade-server', v); } catch (e) {}
  return v.replace(/\/$/, '');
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

let mpMatch = null;
let localSimEnt = null;
let pending = [];
let snaps = [];
let lastSnap = null;
let names = {};
let status = 'idle';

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

function bindNet() {
  net.on('status', s => {
    status = s;
    if (window.__mpOn) hud((s === 'connected' ? 'LIVE' : s.toUpperCase()) + '  ' + (net.pingMs | 0) + ' ms', true);
  });
  net.on('ping', p => {
    if (window.__mpOn) hud((net.reconnecting ? 'RECONNECTING' : 'LIVE') + '  ' + (p | 0) + ' ms', true);
  });
  net.on('error', m => { note(String(m || 'connection error')); });
  net.on('welcome', w => {
    bc.mode = w.mode;
    bc.arena = w.arena;
    const map = buildMap({seed: w.seed, arena: w.arena, mode: w.mode});
    bc.buildArenaFromSim(map);
    mpMatch = createMatch({seed: w.seed, arena: w.arena, mode: w.mode});
    pending = [];
    snaps = [];
    window.__mpOn = true;
    window.__mpSlot = w.slot;
    if (w.code) {
      const el = document.getElementById('mpCodeShow');
      if (el) { el.hidden = false; el.textContent = w.code; }
    }
    startMpPlay();
  });
  net.on('match', info => {
    names = {};
    (info.names || []).forEach(n => { if (n) names[n.id] = n; });
  });
  net.on('snapshot', snap => {
    lastSnap = snap;
    snaps.push({t: performance.now(), snap});
    while (snaps.length > 12) snaps.shift();
    reconcile(snap);
    applyEvents(snap.events || []);
    if (snap.timeLeft != null) bc.timeLeft = snap.timeLeft;
  });
}

function startMpPlay() {
  bc.cdClear && bc.cdClear();
  bc.resetMatch();
  // remap seats: local player is ents[0] visually, others use bot meshes
  const slot = window.__mpSlot | 0;
  bc.ents.forEach((e, i) => {
    e.inMatch = false;
    e.alive = false;
    if (e.mesh) e.mesh.visible = false;
  });
  bc.player.inMatch = true;
  bc.player.alive = true;
  bc.player.name = 'You';
  bc.state = 'play';
  bc.hideMenu();
  bc.capturePlay && bc.capturePlay();
  bc.musicStart && bc.musicStart();
  hud('LIVE  0 ms', true);
  note('');
}

function localInput() {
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
  if (bc.dashReq()) { buttons |= BTN_DASH; bc.setDashReq(false); }
  if (bc.firePressed()) { buttons |= BTN_FIRE; bc.setFirePressed(false); }
  return {fwd, side, buttons, yaw: bc.player.yaw, pitch: bc.player.pitch, tick: mpMatch ? mpMatch.tick : 0};
}

function applyLocalPredict(inp) {
  const p = bc.player;
  if (!mpMatch) return;
  let e = mpMatch.ents.find(x => x.id === (window.__mpSlot | 0));
  if (!e) {
    e = mpMatch.addPlayer({id: window.__mpSlot | 0, name: 'You', bot: false});
  }
  localSimEnt = e;
  e.yaw = inp.yaw; e.pitch = inp.pitch;
  e.inp.fwd = inp.fwd; e.inp.side = inp.side;
  e.inp.jump = !!(inp.buttons & BTN_JUMP);
  if (inp.buttons & BTN_DASH) e.inp.dash = true;
  if (e.alive) mpMatch.physics(e, TICK_DT);
  p.pos.set(e.x, e.y, e.z);
  p.vel.set(e.vx, e.vy, e.vz);
  p.ground = e.ground;
  p.charge = e.charge;
  p.alive = e.alive;
}

function reconcile(snap) {
  const slot = window.__mpSlot | 0;
  const me = (snap.ents || []).find(e => e.id === slot);
  if (me && mpMatch) {
    let e = mpMatch.ents.find(x => x.id === slot);
    if (!e) e = mpMatch.addPlayer({id: slot, name: 'You', bot: false});
    e.x = me.x; e.y = me.y; e.z = me.z; e.yaw = me.yaw; e.pitch = me.pitch;
    e.alive = !!(me.flags & FL_ALIVE); e.charge = me.charge; e.score = me.score; e.deaths = me.deaths;
    pending = pending.filter(p => p.seq > snap.lastProcessedSeq);
    for (const inp of pending) {
      e.yaw = inp.yaw; e.pitch = inp.pitch;
      e.inp.fwd = inp.fwd; e.inp.side = inp.side;
      e.inp.jump = !!(inp.buttons & BTN_JUMP);
      if (inp.buttons & BTN_DASH) e.inp.dash = true;
      if (e.alive) mpMatch.physics(e, TICK_DT);
    }
    bc.player.pos.set(e.x, e.y, e.z);
    bc.player.alive = e.alive;
    bc.player.score = e.score;
    bc.player.deaths = e.deaths;
    bc.player.charge = e.charge;
  }
  // remotes
  const used = new Set([0]);
  let botI = 0;
  for (const se of snap.ents || []) {
    if (se.id === slot) continue;
    const meshEnt = bc.bots[botI++];
    if (!meshEnt) break;
    used.add(meshEnt);
    meshEnt.inMatch = true;
    meshEnt.alive = !!(se.flags & FL_ALIVE);
    meshEnt.score = se.score;
    meshEnt.deaths = se.deaths;
    meshEnt.team = se.team;
    meshEnt.bot = !!(se.flags & FL_BOT);
    meshEnt.name = (names[se.id] && names[se.id].name) || (meshEnt.bot ? meshEnt.name : 'Player');
    meshEnt._tx = se.x; meshEnt._ty = se.y; meshEnt._tz = se.z; meshEnt._tyaw = se.yaw; meshEnt._tpitch = se.pitch;
    if (meshEnt.mesh) meshEnt.mesh.visible = meshEnt.alive;
  }
  for (let i = botI; i < bc.bots.length; i++) {
    bc.bots[i].inMatch = false; bc.bots[i].alive = false;
    if (bc.bots[i].mesh) bc.bots[i].mesh.visible = false;
  }
  bc.drawBoard && bc.drawBoard();
}

function interpRemotes() {
  if (snaps.length < 2) {
    for (const e of bc.bots) {
      if (!e.inMatch || e._tx == null) continue;
      e.pos.set(e._tx, e._ty, e._tz); e.yaw = e._tyaw; e.pitch = e._tpitch;
    }
    return;
  }
  const target = performance.now() - INTERP_MS;
  let a = snaps[0], b = snaps[snaps.length - 1];
  for (let i = 0; i < snaps.length - 1; i++) {
    if (snaps[i].t <= target && snaps[i + 1].t >= target) { a = snaps[i]; b = snaps[i + 1]; break; }
  }
  const span = Math.max(1, b.t - a.t), k = Math.max(0, Math.min(1, (target - a.t) / span));
  const slot = window.__mpSlot | 0;
  let botI = 0;
  for (const se of b.snap.ents || []) {
    if (se.id === slot) continue;
    const meshEnt = bc.bots[botI++];
    if (!meshEnt) break;
    const prev = (a.snap.ents || []).find(x => x.id === se.id) || se;
    meshEnt.pos.set(prev.x + (se.x - prev.x) * k, prev.y + (se.y - prev.y) * k, prev.z + (se.z - prev.z) * k);
    meshEnt.yaw = prev.yaw + (se.yaw - prev.yaw) * k;
    meshEnt.pitch = se.pitch;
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
        li.textContent = (names[ev.a] && names[ev.a].name || ('#' + ev.a)) + ' beamed ' + (names[ev.b] && names[ev.b].name || ('#' + ev.b));
        feed.prepend(li); setTimeout(() => li.remove(), 4000);
      }
    }
    if (ev.kind === EV_END) {
      hud('MATCH OVER', true);
    }
  }
}

window.__mpSim = function (dt) {
  if (!window.__mpOn || bc.state !== 'play') return;
  const inp = localInput();
  bc.player.inp.fwd = inp.fwd; bc.player.inp.side = inp.side;
  const seq = net.sendInput(inp);
  if (seq) pending.push({...inp, seq});
  applyLocalPredict(inp);
  interpRemotes();
  const ch = bc.player.charge;
  const xh = document.getElementById('xh');
  if (xh) { xh.style.setProperty('--k', ch.toFixed(3)); xh.classList.toggle('full', ch >= 1); }
};

window.__mpLeave = function () {
  window.__mpOn = false;
  mpMatch = null; pending = []; snaps = [];
  net.leave();
  hud('', false);
  const el = document.getElementById('mpCodeShow');
  if (el) el.hidden = true;
};

async function connectWith(hello) {
  const base = serverUrl();
  note('Connecting to ' + base + '…');
  const token = await idToken();
  net.playerId = net.playerId || '';
  net.connect(base, {...hello, name: playerName(), token, playerId: net.playerId, mode: bc.mode});
}

window.__mpQuick = async function () {
  try {
    const base = serverUrl();
    const mm = await httpJson(base, '/matchmake', {method: 'POST', body: {mode: bc.mode}});
    await connectWith({room: '', mode: bc.mode, roomId: mm.room});
  } catch (e) { note('Quick Play failed: ' + e.message); }
};

window.__mpPrivate = async function () {
  try {
    const base = serverUrl();
    const rm = await httpJson(base, '/rooms', {method: 'POST', body: {mode: bc.mode}});
    const el = document.getElementById('mpCodeShow');
    if (el) { el.hidden = false; el.textContent = rm.code; }
    note('Private room ' + rm.code + ' — share this code');
    await connectWith({room: rm.code, mode: bc.mode});
  } catch (e) { note('Create room failed: ' + e.message); }
};

window.__mpJoin = async function () {
  const code = ((document.getElementById('lobbyCode') || {}).value || '').trim().toUpperCase();
  if (!code) { note('Enter a room code'); return; }
  try {
    await connectWith({room: code, mode: bc.mode});
  } catch (e) { note('Join failed: ' + e.message); }
};

bindNet();
try {
  const q = new URLSearchParams(location.search).get('server');
  if (q) localStorage.setItem('beamcade-server', q);
} catch (e) {}
