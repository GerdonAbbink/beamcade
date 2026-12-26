// BeamCade multiplayer client: prediction, interpolation, UI wiring.
import {NetTransport, httpJson, defaultServerUrl} from './net.js';
import {matchEvent, cleanRules, createMatch, buildMap, physics, TICK_DT, dirOf, EYE, MATCH, SPAWNLOCK, HIT_RAD, HEAD_RAD, HEAD_RAD_TOUCH, isHead, hillAt, BOT_NAMES, trickNames, KILL_PORTAL, KILL_RAIL, rayWorld, rayEnt, clampRoundLen, botTauntOk, pickBotTaunt, ITEMS, RAIL_LEN} from './sim.js';
import {BTN_JUMP, BTN_DASH, BTN_FIRE, BTN_TOUCH, FL_ALIVE, FL_PROT, FL_BOT, FL_OUT, FL_GHOST, FL_SHIELD, FL_STYLE, EV_SHOT, EV_KILL, EV_END, EV_JOIN, EV_LEAVE, EV_STYLE, EV_ITEM, EV_RARE} from './protocol.js';
import {
  P2PHost, P2PGuest, defaultP2pUrl, makeRoomCode, normalizeRoomCode,
  PUBLIC_ROOM_CODE, rememberRecentRoom, loadRecentRooms, loadMpStats, saveMpStats,
  applyMpKill, applyMpMatchEnd, mpWon, mpDraw, mpMatchXp, nextQuickPlayAction,
  fetchLobbies, pickOpenLobby, nextArena, mapNameOf, MAP_NAMES, openRooms, fillRooms, openRoomOpts, roomId
} from './p2p.js';
import {
  RECON_EASE_MS, lerpYaw, lerpPitch, reconDist, shouldHardSnap, easeRecon,
  interpTick, aimLagMs, findSnapPair, restoreLocalPhysics, boardSignature,
  holdShot, aimHelp, huntAim, rareNews, predictGun, stepPitch, moveState, moveEvents, firstSeen, flagNews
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
  return Math.max(0, Math.min(MAP_NAMES.length - 1, (bc && bc.arena) | 0));
}

function showRoomCode(code, role, opt) {
  window.__mpCode = roomId(code);
  const el = document.getElementById('mpCodeShow');
  if (el) {
    el.hidden = !code;
    el.textContent = window.__mpCode;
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
const matchMode = () => bc.mode >= 7 ? 0 : bc.mode; // the pixel range, the tutorial and the try-out are offline only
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
let viewTick = null;    // server tick the other players are drawn at
let edgeButtons = 0;
let reconErr = {x: 0, y: 0, z: 0};
let reconAt = 0;
let boardKey = '';
const remoteMesh = new Map();
let mpRun = {streak: 0, ended: false, seen: new Set()};
let helloWait = null;
let seenEv = new Set();
let predShots = [];     // times of shots already shown before the server confirmed them
let lockTick = 0;       // server tick from which you may shoot after a spawn
let lifeAlive = null;   // null = not known yet
let lastKiller = null;  // {ent, name, by, at}
let gunReady = true;
let hostMove = null, hostYaw = 0;
let lastCtf = null;     // the flags as last heard from the server
let lastPower = null;   // the power-ups as last heard from the server
let pwEnd = {};         // server tick at which each of your power-ups runs out
const held = {t: 0};    // a shot pressed a bit too early
function resetFeel() {
  seenEv = new Set(); predShots = []; lockTick = 0; lifeAlive = null; lastKiller = null; gunReady = true; hostMove = null; held.t = 0; lastCtf = null; lastPower = null; pwEnd = {};
}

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

// The match is over: count the win, pay style and XP and put it in the match history, once per match. Leave early and you get nothing, like offline.
const END_WAIT = 1400;
const isBotEnt = e => !!(e.bot || e.flags & FL_BOT); // the host has the players themselves, a guest their snapshot
function noteMpEnd(ev) {
  if (mpRun.ended) return;
  mpRun.ended = true;
  const slot = window.__mpSlot | 0;
  const ents = hostSess && hostSess.game ? hostSess.game.match.ents : ((lastSnap && lastSnap.ents) || (bc.ents || []));
  const won = mpWon(ents, slot, bc.mode, ev), me = ents.find(e => e.id === slot);
  persistMpStats(applyMpMatchEnd(loadMpStats(), won));
  const draw = !won && mpDraw(ents, slot, bc.mode, ev), run = mpRun;
  const diff = ents.some(e => isBotEnt(e)) ? mpMatch.rules.diff : 1; // no bots in the room: pays like Normal
  if (me) bc.netFx.pay(mpMatchXp({mode: bc.mode, score: me.score, style: bc.player.style, won, diff}), won, me.deaths, me.score, draw, diff);
  // same short finish as offline, then the scoreboard. The room stays open for the next round
  setTimeout(() => { if (run === mpRun && window.__mpOn) bc.netFx.over(won, draw); }, END_WAIT);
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
function playerRfx() {
  try { return (bc.rfx | 0) & 3; } catch (e) { return 0; }
}
function applyLook(id, rfx) {
  const n = names[id] || (names[id] = {id, name: 'Player', bot: false});
  n.rfx = rfx | 0;
  const e = entOf(id); if (e) e.rfx = n.rfx;
}

function privateBotsOn() {
  return true;
}

// Always-open room between two rounds: when the next one starts. The host has the clock, guests get the seconds that are left
let nextAt = 0;
const nextIn = m => { nextAt = m && Number.isFinite(m.left) ? Date.now() + m.left * 1000 : 0; };
window.__mpNextIn = () => {
  const at = window.__mpWait === 'host' ? hostSess && hostSess.auto && hostSess.nextAt : window.__mpWait === 'guest' && nextAt;
  return at ? Math.max(0, Math.ceil((at - Date.now()) / 1000)) : null;
};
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
    else if (!hostSess && isHostGoneNotice(m)) { if (window.__mpWait) hostGone(); else if (!mpRun.ended) dropGuestToLobby(); } // after the match the scoreboard comes, also without a host
    else note(String(m || 'connection error'));
  });
  t.on('welcome', w => {
    if (helloWait) helloWait.ok();
    bc.mode = w.mode;
    bc.arena = w.arena;
    tickHz = w.tickHz || 60;
    snapHz = w.snapHz || 30;
    const map = buildMap({seed: w.seed, arena: w.arena, mode: w.mode});
    const rules = cleanRules(w.mode, w.rules);
    const event = matchEvent(w.arena, w.mode, w.seed, rules.night, rules);
    if (rules.power === 'off') map.items.length = 0; // no spots to draw
    bc.roomRules = {...rules, seed: w.seed};
    bc.buildArenaFromSim(map, event.night, rules.theme);
    if (bc.syncViewport) bc.syncViewport({resetFov: true});
    if (bc.applyMatchLook) bc.applyMatchLook(w.seed);
    mpMatch = createMatch({seed: w.seed, arena: w.arena, mode: w.mode, matchLen: clampRoundLen(w.matchLen == null ? MATCH : w.matchLen), maxScore: w.maxScore, rules});
    bc.roomMax = w.maxScore;
    bc.evLive = event.k;
    bc.roomLen = clampRoundLen(w.matchLen == null ? MATCH : w.matchLen);
    pending = [];
    snaps = [];
    predAcc = 0;
    viewTick = null;
    edgeButtons = 0;
    reconErr = {x: 0, y: 0, z: 0};
    boardKey = '';
    remoteMesh.clear();
    resetFeel();
    window.__mpWait = '';
    backRoom = null; nextAt = 0;
    pubRoom = !hostSess && w.isPublic === true && w.code ? {code: w.code, arena: w.arena, mode: w.mode, map: mapNameOf(w.arena), matchLen: w.matchLen, maxScore: w.maxScore, rules, auto: w.auto === true} : null;
    window.__mpMenu = false; // it can still be open: photo mode at the end of the last round
    bc.netFx.roundStart();
    window.__mpOn = true;
    window.__mpSlot = w.slot;
    if (w.code) {
      const pub = hostSess ? hostSess.isPublic === true : w.isPublic === true;
      showRoomCode(w.code, hostSess ? 'host' : 'guest', {isPublic: pub});
    }
    resetMpRun();
    startMpPlay();
  });
  t.on('removed', () => {
    const text = 'The host removed you from the room.';
    markRemoved(t.code);
    if (helloWait) helloWait.fail('the host removed you');
    else if (window.__mpWait) hostGone(text);
    else if (!mpRun.ended) dropGuestToLobby(text);
  });
  t.on('wait', m => {
    if (helloWait) helloWait.ok();
    window.__mpWait = 'guest';
    note('You are in. Waiting for host to start the next round.');
    nextIn(m);
    if (nextAt) bc.netFx.autoRound();
  });
  t.on('next', m => { nextIn(m); if (window.__mpWait === 'guest') bc.netFx.autoRound(); });
  t.on('match', info => {
    names = {};
    (info.names || []).forEach(n => { if (n) { names[n.id] = n; const e = entOf(n.id); if (e) e.rfx = n.rfx | 0; } });
    boardKey = ''; // drawn again once the bodies have the new names
    if (hostSess && window.__mpDrawPeople) window.__mpDrawPeople();
  });
  t.on('snapshot', snap => {
    if (hostSess || !window.__mpOn) return; // late ones after the match do not count
    lastSnap = snap;
    snaps.push({snap});
    while (snaps.length > 16) snaps.shift();
    const evs = (snap.events || []).map(ev => ({...ev, tick: snap.tick}));
    noteKiller(evs);
    reconcile(snap);
    applyEvents(evs);
    applyFlags(snap.ctf);
    applyPower(snap.power);
    if (snap.timeLeft != null) bc.timeLeft = snap.timeLeft;
  });
  t.on('event', ev => { if (!window.__mpOn) return; noteKiller([ev]); applyEvents([ev]); });
}

function bindNet() { bindTransport(net); }

function startMpPlay() {
  if (bc.syncViewport) bc.syncViewport({resetFov: true});
  bc.cdClear && bc.cdClear();
  bc.netFx.reset();
  bc.resetMatch();
  bc.netFx.items(mpMatch.map.items.map(i => i.kind), true); // what really lies there, not this page's own roll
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
  bc.netFx.showRules();
}

// e = you in the game rules, lock = seconds until you may shoot after a spawn
function localInput(e, lock) {
  if (window.__mpMenu) {
    edgeButtons = 0; held.t = 0;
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
  const {yaw, pitch} = bc.player;
  const pressed = bc.firePressed(); bc.setFirePressed(false);
  if (e) {
    const shot = holdShot(held, pressed, e.alive && !mpRun.ended, e.charge, lock, TICK_DT);
    if (shot === 'fire') {
      edgeButtons |= BTN_FIRE;
    } else if (shot) bc.netFx.noShot(shot);
  }
  buttons |= edgeButtons;
  if (bc.touch) buttons |= BTN_TOUCH;
  // no walking, jumping or dashing right after a spawn. The server holds you too; sending nothing keeps both on the same spot
  if (lock > 0) { fwd = side = 0; buttons &= ~(BTN_JUMP | BTN_DASH); }
  const inp = {fwd, side, buttons, yaw, pitch, tick: mpMatch ? mpMatch.tick : 0};
  if (buttons & BTN_FIRE) aimShot(inp);
  return inp;
}

// First enemy or wall in the line of a shot
function castShot(o, d) {
  let hs = rayWorld(mpMatch.map, o, d, 250), hit = null;
  for (const m of remoteMesh.values()) {
    if (!m.alive || (m.team && m.team === bc.player.team)) continue;
    const s = rayEnt(o, d, m.pos, hs, HIT_RAD * mpMatch.tune.hit);
    if (s < hs) { hs = s; hit = m; }
  }
  return {hs, hit};
}

// Where a shot really goes. The camera climbs a step softly, but the server shoots from your real eyes: send the pitch that hits what
// the crosshair is on. After that, phones get aim help.
// The shot leaves after this tick's move, so look one tick ahead: that move can be the one that takes the step.
function aimShot(inp) {
  const me = localSimEnt;
  if (!me || !me.alive || !mpMatch) return;
  const e = {...me, yaw: inp.yaw, pitch: inp.pitch, inp: {fwd: inp.fwd, side: inp.side, jump: !!(inp.buttons & BTN_JUMP), dash: !!(inp.buttons & BTN_DASH)}};
  physics(mpMatch.map, e, TICK_DT);
  const lag = bc.stepLag(e);
  if (lag >= .001) inp.pitch = stepPitch(inp.pitch, lag, castShot({x: e.x, y: e.y + EYE - lag, z: e.z}, dirOf(e.yaw, inp.pitch)).hs);
  const help = bc.touch && aimHelp(mpMatch.map, {x: e.x, y: e.y + EYE, z: e.z}, inp.yaw, inp.pitch, foesSeen(), mpMatch.tune);
  if (help) Object.assign(inp, help);
  const hunt = bc.player.rare && bc.player.rare.k === 'hunt' && huntAim(mpMatch.map, {x: e.x, y: e.y + EYE, z: e.z}, inp.yaw, inp.pitch, foesSeen());
  if (hunt) Object.assign(inp, hunt);
}

// Living enemies, where you see them
function foesSeen() {
  return [...remoteMesh.values()].filter(m => m.alive && !(m.team && m.team === bc.player.team)).map(m => m.pos);
}

// Seconds until you may shoot after a spawn, as far as this screen knows
function lockLeft() { return mpMatch ? Math.max(0, lockTick - mpMatch.tick) * TICK_DT : 0; }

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
  return predictGun(e, !!(inp.buttons & BTN_FIRE) && !mpRun.ended, mpMatch.tick, lockTick, TICK_DT, mpMatch.recharge);
}

// Show your own shot at once. The server still decides who is hit.
function showOwnShot(e) {
  const o = {x: e.x, y: e.y + EYE, z: e.z}, d = dirOf(e.yaw, e.pitch), rk = bc.player.rare && bc.player.rare.k;
  if (rk === 'nuke' || rk === 'rail') {
    if (rk === 'nuke') bc.netFx.nuke(bc.player);
    else bc.netFx.shot(bc.player, o.x + d.x * RAIL_LEN, o.y + d.y * RAIL_LEN, o.z + d.z * RAIL_LEN, null, rk);
    predShots.push(performance.now());
    return;
  }
  let {hs, hit} = castShot(o, d);
  const {tune} = mpMatch;
  if (hit && tune.heads && !isHead(o, d, hit.pos, (bc.touch ? HEAD_RAD_TOUCH : HEAD_RAD) * tune.hit)) { hit = null; bc.netFx.bodyHit(); }
  bc.netFx.shot(bc.player, o.x + d.x * hs, o.y + d.y * hs, o.z + d.z * hs, hit);
  predShots.push(performance.now());
}

// sent = the way you looked when this move started. A portal turns you: turn the view too, or you would run straight back
function moveFx(a, b, sent) {
  for (const kind of moveEvents(a, b)) {
    if (kind === 'portal') { bc.player.yaw += b.yaw - sent; bc.player.prevYaw = bc.player.yaw; }
    const dx = b.vx - a.vx, dz = b.vz - a.vz, len = Math.hypot(dx, dz) || 1;
    bc.netFx.move(kind, dx / len, dz / len);
  }
}

function entOf(id) { return id === (window.__mpSlot | 0) ? bc.player : remoteMesh.get(id) || null; }

// Players who are not signed in are all called "Player": add their number so you can tell them apart
function nameOf(id, bot) {
  const n = names[id] && names[id].name;
  if (n && n !== 'Player') return n;
  return bot ? n || BOT_NAMES[id % BOT_NAMES.length] : 'Player ' + (id + 1);
}

// Name, team color and power-ups of another player
function dressRemote(m, id, out, ghost, shield) {
  const name = nameOf(id, m.bot);
  if (m.name !== name || m._team !== m.team) { m.name = name; m._team = m.team; bc.netFx.paint(m); boardKey = ''; }
  if (m.pw && m.pw.shield && !shield && m.alive) bc.netFx.shieldBreak(m);
  m.pw = {ghost, shield};
  m.out = out; m.lives = Math.max(0, mpMatch.rules.lives - m.deaths);
  if (m.mesh) bc.netFx.show(m);
}

function noteKiller(events) {
  const slot = window.__mpSlot | 0;
  for (const ev of events) {
    if (ev.kind !== EV_KILL || ev.b !== slot || seenEv.has('k' + ev.tick)) continue;
    seenEv.add('k' + ev.tick);
    if (ev.extra && ev.extra.crush) {
      lastKiller = {ent: null, name: '', by: 'Crushed by the press', at: performance.now()};
      if (lifeAlive === false) bc.netFx.dieText(null, lastKiller.by + bc.netFx.livesLeft(bc.player));
      continue;
    }
    lastKiller = {ent: entOf(ev.a), name: nameOf(ev.a, !names[ev.a] || names[ev.a].bot), by: ev.extra && ev.extra.t & 1 ? 'Headshot by ' : 'Beamed by ', at: performance.now()};
    if (lifeAlive === false) bc.netFx.dieText(lastKiller.ent, lastKiller.by + lastKiller.name + bc.netFx.livesLeft(bc.player));
  }
}

// You died or came back
function localLife(alive, out, x, z, tick) {
  const p = bc.player;
  p.lives = Math.max(0, mpMatch.rules.lives - p.deaths);
  if (alive === lifeAlive) return;
  const first = lifeAlive === null;
  lifeAlive = alive;
  if (alive) {
    lastKiller = null; gunReady = true; hostMove = null;
    lockTick = tick + Math.ceil(SPAWNLOCK / TICK_DT);
    bc.netFx.respawn(x, z);
  } else if (!first) {
    const k = lastKiller && performance.now() - lastKiller.at < 1000 ? lastKiller : null;
    bc.netFx.die(k && k.ent, k ? k.by + k.name + bc.netFx.livesLeft(p) : bc.mode === 3 ? 'Zapped by the zone' : 'You died');
    if (out) bc.netFx.out();
  }
}

function localPower(pw, team) {
  const p = bc.player;
  if (p.pw && p.pw.shield && !pw.shield && p.alive) bc.netFx.shieldBreak(p);
  p.pw = {...pw};
  if (p.team !== team) { p.team = team; bc.netFx.paint(p); boardKey = ''; }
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
  bc.stepCam(e);
  p.charge = e.charge;
  p.alive = e.alive;
  p.dashCd = e.dashCd;
  p.lock = lockLeft(); // the crosshair is dim until you may shoot
  if (e.charge < .5) gunReady = false;
  else if (e.charge >= 1 && !gunReady) { gunReady = true; if (e.alive) bc.netFx.ready(); }
  if (mpMatch && bc.syncVisualMovers) bc.syncVisualMovers(mpMatch.map);
}

function applyLocalPredict(inp) {
  const e = localEnt();
  if (!e) return;
  const before = moveState(e);
  const fired = applyPredictInput(e, inp);
  presentLocal(e);
  moveFx(before, moveState(e), inp.yaw);
  if (fired) showOwnShot(e);
}

function meshForRemote(id) {
  if (remoteMesh.has(id)) return remoteMesh.get(id);
  const used = new Set(remoteMesh.values());
  const meshEnt = (bc.bots || []).find(b => !used.has(b));
  if (!meshEnt) return null;
  remoteMesh.set(id, meshEnt);
  meshEnt._mpId = id;
  meshEnt.pw = {};
  meshEnt._team = null; // paint it again, the colors may be new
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
    const loc = snap.local || {};
    e.pw = {speed: loc.speed || 0, over: !!loc.over, ghost: !!(me.flags & FL_GHOST), shield: !!(me.flags & FL_SHIELD), style: !!(me.flags & FL_STYLE)};
    for (const k of ['ghost', 'over', 'style']) if (e.pw[k] && pwEnd[k] > snap.tick) e.pw[k] = (pwEnd[k] - snap.tick) / tickHz; // seconds left, for the list on screen
    bc.player.deaths = e.deaths;
    localLife(e.alive, !!(me.flags & FL_OUT), me.x, me.z, snap.tick);
    mpMatch.syncToTick(snap.tick);
    pending = pending.filter(p => p.seq > snap.lastProcessedSeq);
    // the portal wait is not in a snapshot: go back to what it was, or the replay walks past the portal you just took
    if (pending.length) e.prtCd = pending[0].prtCd || 0;
    for (const inp of pending) { inp.prtCd = e.prtCd; applyPredictInput(e, inp); }
    e.stepUp = 0; // these steps were already shown when you took them
    const dist = reconDist(prev.x, prev.y, prev.z, e.x, e.y, e.z);
    if (shouldHardSnap(dist) || !e.alive) {
      reconErr = {x: 0, y: 0, z: 0};
    } else {
      reconErr = {x: prev.x - e.x, y: prev.y - e.y, z: prev.z - e.z};
    }
    reconAt = performance.now();
    presentLocal(e);
    localPower(e.pw, me.team);
    bc.player.prot = me.flags & FL_PROT ? Math.max(.01, (lockTick - mpMatch.tick) * TICK_DT + mpMatch.rules.shield) : 0; // seconds left; only for the spawn look; the server decides who is protected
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
    meshEnt.rfx = se.rfx != null ? se.rfx | 0 : (names[se.id] && names[se.id].rfx | 0);
    dressRemote(meshEnt, se.id, !!(se.flags & FL_OUT), !!(se.flags & FL_GHOST), !!(se.flags & FL_SHIELD));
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
  viewTick = Math.max(pair.a.snap.tick, Math.min(pair.b.snap.tick, renderTick));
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
    meshEnt.ground = !!((k < .5 ? prev : se).flags & 2); // for footsteps and landings
  }
}

// Capture the flag: where the flags are, who has them and the captures. An old server does not send it
function applyFlags(ctf) {
  if (!ctf || !mpMatch) return;
  const news = flagNews(lastCtf, ctf, mpMatch.map.flags.slice(1).map(f => f.home));
  lastCtf = ctf;
  bc.netFx.flags(ctf.flags.map(f => ({...f, carrier: f.carrier == null ? null : entOf(f.carrier)})), ctf.caps);
  for (const n of news) bc.netFx.flagNews(n.what, n.flag, n.id == null ? null : entOf(n.id));
}

// Power-ups: what lies on each spot, the rare one, and who holds it. An old server does not send it
function applyPower(pow) {
  if (!pow) return;
  bc.netFx.items(pow.items, !lastPower);
  bc.netFx.rare({...pow, holder: pow.holder == null ? null : entOf(pow.holder)}, rareNews(lastPower, pow));
  lastPower = pow;
}

// true when this shot of yours is already on the screen, because it was shown before the server confirmed it
function shotShown(id) {
  if (id !== (window.__mpSlot | 0)) return false;
  const now = performance.now();
  while (predShots.length && now - predShots[0] > 1500) predShots.shift();
  return predShots.shift() != null;
}

function applyEvents(events) {
  const slot = window.__mpSlot | 0;
  for (const ev of events) {
    if (!firstSeen(seenEv, ev)) continue;
    if (ev.kind === EV_JOIN && ev.extra) { names[ev.a] = {id: ev.a, name: ev.extra.name, bot: !!ev.extra.bot, rfx: ev.extra.rfx | 0}; applyLook(ev.a, ev.extra.rfx); }
    if (ev.kind === 3 && ev.extra && ev.extra.rfx != null) applyLook(ev.a, ev.extra.rfx);
    if (ev.kind === EV_LEAVE) delete names[ev.a];
    if (ev.kind === EV_SHOT && ev.extra) {
      const {ex, ey, ez} = ev.extra, from = entOf(ev.a);
      const shown = shotShown(ev.a);
      if (from) from.shots = (from.shots || 0) + 1; // for the scoreboard, like hits, streak and airk below
      if (from && !shown) bc.netFx.shot(from, ex, ey, ez, entOf(ev.b), ev.extra.r || '');
      if (ev.b !== 255 && events.length > 1 && !events.some(k => k.kind === EV_KILL && k.a === ev.a && k.b === ev.b)) bc.netFx.blocked(ex, ey, ez);
    }
    if (ev.kind === EV_KILL) {
      const k = entOf(ev.a), v = entOf(ev.b);
      if (v && ev.extra && ev.extra.crush) bc.netFx.crushed(v);
      let taunt = '';
      if (k && v) {
        if (botTauntOk(!!k.bot, !v.bot, (mpRun.streak | 0) + 1, performance.now() / 1000, lastMpTauntAt)) {
          lastMpTauntAt = performance.now() / 1000;
          taunt = pickBotTaunt((ev.tick | 0) + (ev.a | 0) * 13);
        }
        const x = ev.extra || {}, tags = k.bot ? [] : trickNames(x.t | 0);
        bc.netFx.kill(v, k);
        k.hits = (k.hits || 0) + 1; v.streak = 0;
        if (x.st != null) { k.streak = x.s; if (k !== bc.player) k.style = x.st; }
        if (trickNames(x.t | 0).some(t => t === 'Air shot' || t === 'Midair')) k.airk = (k.airk || 0) + 1;
        if (k === bc.player && x.st != null) bc.netFx.style(x, tags, !!(x.t & KILL_PORTAL), !!(x.t & KILL_RAIL)); // an old server sends no style
        bc.addFeed(k, v, tags, taunt);
      }
      boardKey = '';
      maybeDrawBoard(lastSnap);
      noteMpKill(ev);
    }
    if (ev.kind === EV_STYLE && ev.a === slot && ev.extra) {
      bc.netFx.style(ev.extra);
      if (ev.b === 2) bc.netFx.flagCap();
      if (ev.b === 3) bc.netFx.hillSecond();
    }
    if (ev.kind === EV_ITEM && ev.extra && ITEMS[ev.extra.k]) {
      if (ev.a === slot) pwEnd[ev.extra.k] = ev.tick + ITEMS[ev.extra.k].dur * tickHz;
      bc.netFx.itemTaken(ev.b, ev.extra.k, entOf(ev.a));
    }
    if (ev.kind === EV_RARE) {
      const who = entOf(ev.a);
      if (ev.b === 1) bc.netFx.rareTaken(who, ev.extra && ev.extra.k);
      else if (ev.b === 2 && !shotShown(ev.a) && who) bc.netFx.nuke(who);
    }
    if (ev.kind === EV_END) {
      hud('MATCH OVER', true);
      noteMpEnd(ev);
    }
  }
}

// The host runs the real game, so compare your state tick by tick
function noteHostMove(me) {
  const now = moveState(me);
  moveFx(hostMove, now, hostYaw);
  hostMove = now;
}

function presentHost() {
  if (!hostSess || !hostSess.game) return;
  const match = hostSess.game.match;
  mpMatch = match;
  const me = match.ents.find(e => e.id === 0);
  if (me) {
    localSimEnt = me;
    bc.player.deaths = me.deaths;
    localLife(me.alive, !!me.out, me.x, me.z, match.tick);
    presentLocal(me);
    noteHostMove(me);
    localPower(me.pw || {}, me.team);
    bc.player.prot = me.prot;
    bc.player.score = me.score;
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
    meshEnt.rfx = se.rfx | 0;
    meshEnt.pos.set(se.x, se.y, se.z);
    meshEnt.yaw = se.yaw;
    meshEnt.pitch = se.pitch || 0;
    meshEnt.ground = !!se.ground;
    dressRemote(meshEnt, se.id, !!se.out, !!(se.pw && se.pw.ghost > 0), !!(se.pw && se.pw.shield));
  }
  dropMissingRemotes(live);
  if (!boardKey) maybeDrawBoard(lastSnap);
  if (match.timeLeft != null) bc.timeLeft = match.timeLeft;
}

const hillSpot = (moves, count) => hillAt(mpMatch.seed, moves, count);

window.__mpSim = function (dt) {
  if (!window.__mpOn || bc.state !== 'play') return;
  if (hostSess) {
    hostSess.frame(dt, () => {
      const me = hostSess.game && hostSess.game.match.ents.find(e => e.id === 0);
      if (me) noteHostMove(me);
      const inp = localInput(me, me ? me.lock : 0);
      bc.player.inp.fwd = inp.fwd; bc.player.inp.side = inp.side;
      edgeButtons = 0;
      hostYaw = inp.yaw;
      return inp;
    });
    presentHost();
    bc.netFx.world(dt, hillSpot);
    bc.netFx.drawFlags();
    bc.netFx.drawPw();
    bc.netFx.drawPower(dt);
    const ch = bc.player.charge;
    const xh = document.getElementById('xh');
    if (xh) { xh.style.setProperty('--k', ch.toFixed(3)); xh.classList.toggle('full', ch >= 1); }
    return;
  }
  predAcc += dt;
  interpRemotes();
  for (const m of remoteMesh.values()) if (m.mesh) bc.netFx.show(m);
  if (localSimEnt) presentLocal(localSimEnt);
  while (predAcc >= TICK_DT) {
    predAcc -= TICK_DT;
    const inp = localInput(localSimEnt, lockLeft());
    if (viewTick != null && mpMatch) inp.lag = aimLagMs(mpMatch.tick, viewTick, tickHz);
    bc.player.inp.fwd = inp.fwd; bc.player.inp.side = inp.side;
    const seq = transport.sendInput(inp);
    if (seq) pending.push({...inp, seq, prtCd: localSimEnt ? localSimEnt.prtCd : 0});
    edgeButtons = 0;
    applyLocalPredict(inp);
  }
  bc.netFx.world(dt, hillSpot);
  bc.netFx.drawFlags();
  bc.netFx.drawPw();
  bc.netFx.drawPower(dt);
  const ch = bc.player.charge;
  const xh = document.getElementById('xh');
  if (xh) { xh.style.setProperty('--k', ch.toFixed(3)); xh.classList.toggle('full', ch >= 1); }
};

function isHostGoneNotice(msg) {
  return /host left|room closed/i.test(String(msg || ''));
}

// Removed by the host: this device stays out of that room for 10 minutes
const REMOVED_KEY = 'beamcade-removed', REMOVED_MS = 600000;
function removedRooms() {
  try { return JSON.parse(localStorage.getItem(REMOVED_KEY) || '[]').filter(r => r.code && Date.now() - r.at < REMOVED_MS); } catch (e) { return []; }
}
function markRemoved(code) {
  try { localStorage.setItem(REMOVED_KEY, JSON.stringify([...removedRooms(), {code, at: Date.now()}])); } catch (e) {}
}
const wasRemoved = code => removedRooms().some(r => r.code === normalizeRoomCode(code));

function dropGuestToLobby(text) {
  window.__mpLeave();
  if (!text) keepRoom();
  try { if (bc.cdClear) bc.cdClear(); } catch (e) {}
  try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) {}
  try { bc.state = 'menu'; } catch (e) {}
  try { if (bc.showMenu) bc.showMenu('menu'); } catch (e) {}
  try { if (bc.panel) bc.panel('pMulti'); } catch (e) {}
  note(text || (backRoom ? 'The host left. Press Keep playing to go on with the others.' : 'Host left — room closed'));
}
function keepRoom() { if (pubRoom) backRoom = {...pubRoom, at: Date.now()}; }

// The host left while you waited for the next round: the scoreboard stays, the button goes back to Play online
function hostGone(text) {
  window.__mpLeave();
  if (!text) keepRoom();
  if (backRoom && backRoom.auto) { backRoom.arena = nextArena(backRoom.arena, 'random', MAP_NAMES.length); backRoom.map = mapNameOf(backRoom.arena); } // that round was over: another map
  note(text || 'Host left — room closed');
  bc.netFx.roomGone(text);
}

// put the match away, the room can stay
function closeMatch() {
  if (window.__mpOn) bc.netFx.reset();
  resetFeel();
  window.__mpOn = false;
  mpMatch = null; pending = []; snaps = []; lastSnap = null; localSimEnt = null;
  remoteMesh.clear();
  hud('', false);
  window.__mpMenu = false;
}

// Match over. Stay in the room and wait for the next round: gives 'host' or 'guest', or '' when there is no room to stay in
window.__mpEnd = function () {
  const role = transport === net || !transport.connected ? '' : hostSess ? 'host' : 'guest';
  if (!role) { window.__mpLeave(); return ''; }
  closeMatch();
  if (hostSess) hostSess.endRound();
  window.__mpWait = role;
  return role;
};

// The settings of this round (or the one that just ended), and who else is in the room
window.__mpRoom = function () {
  if (!hostSess) return null;
  const {mode, arena, maxBots, matchLen, maxScore, rules, isPublic, seed, maxPlayers, closed, nextMap, auto} = hostSess;
  const people = [...hostSess.peers.values()].map(p => ({id: p.id, name: p.seat.name === 'Player' ? 'Player ' + (p.seat.id + 1) : p.seat.name}));
  return {mode, arena, botCount: maxBots, matchLen, maxScore, rules, isPublic, seed, maxPlayers, closed, nextMap, auto, people, guests: people.length};
};
// Host: send a player out, and close or open the door
window.__mpKick = id => !!hostSess && hostSess.kick(id);
window.__mpDoor = on => { if (hostSess) hostSess.setClosed(on); };
window.__mpNextArena = nextArena;

// Host: start the next round for everyone in the room
window.__mpNext = async function (opt = {}) {
  if (!hostSess) return;
  if (hostSess.connected) { hostSess.nextRound({...opt, maxBots: opt.botCount}); return; }
  // the line to the room was lost while you waited: open it again under the same code
  const {code, isPublic, closed, auto} = hostSess;
  try { await hostP2p({...opt, code, isPublic, closed, auto}); }
  catch (e) { window.__mpLeave(); bc.showMenu('menu'); bc.panel('pMulti'); note('Host failed: ' + e.message); }
};

window.__mpLeave = function () {
  closeMatch();
  window.__mpWait = '';
  try { if (hostSess) hostSess.leave(); } catch (e) {}
  hostSess = null;
  try { if (transport && transport !== net) transport.leave(); } catch (e) {}
  net.leave();
  transport = net;
  showRoomCode('');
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
  if (window.__mpWait) window.__mpLeave();
  hostSess = null;
  bindTransport(net);
  const base = serverUrl();
  note('Connecting to ' + base + '…');
  const token = await idToken();
  net.playerId = net.playerId || '';
  net.connect(base, {...hello, name: playerName(), token, playerId: net.playerId, mode: matchMode(), rfx: playerRfx()});
}

async function joinP2p(code) {
  if (window.__mpWait) window.__mpLeave(); // one room at a time
  const base = p2pUrl();
  if (!base) { note('Could not connect'); return false; }
  hostSess = null;
  if (wasRemoved(code)) throw new Error('the host removed you from this room');
  const guest = new P2PGuest({workerUrl: base, code, name: playerName(), rfx: playerRfx()});
  bindTransport(guest);
  note('Joining ' + roomId(code) + '…');
  const wait = armHello(12000);
  wait.catch(() => {}); // start can fail first
  try { await guest.start(); await wait; }
  catch (e) { guest.leave(); if (transport === guest) transport = net; throw e; } // not in: do not keep a place in the room
  return true;
}

async function hostP2p(opt = {}) {
  if (window.__mpWait) window.__mpLeave();
  const base = p2pUrl();
  if (!base) { note('Could not connect'); return false; }
  if (hostSess) hostSess.leave();
  const code = opt.code ? normalizeRoomCode(opt.code) : makeRoomCode();
  const botCount = opt.botCount != null ? Math.max(0, opt.botCount | 0) : 4;
  const bots = botCount > 0;
  const arena = opt.arena != null ? opt.arena | 0 : hostArena();
  const mode = opt.mode != null ? opt.mode | 0 : matchMode();
  hostSess = new P2PHost({
    workerUrl: base, code, name: playerName(), rfx: playerRfx(), mode, arena, bots, maxBots: botCount, seed: opt.seed,
    deferWelcome: !!opt.deferWelcome, isPublic: opt.isPublic === true, map: opt.map || mapNameOf(arena),
    matchLen: clampRoundLen(opt.matchLen == null ? MATCH : opt.matchLen), maxScore: opt.maxScore, rules: opt.rules,
    maxPlayers: opt.maxPlayers, closed: opt.closed, nextMap: opt.nextMap, auto: opt.auto
  });
  bindTransport(hostSess);
  hostSess.on('snapshot-host', snap => {
    lastSnap = snap;
    const evs = (snap.events || []).map(ev => ({...ev, tick: snap.tick}));
    noteKiller(evs);
    applyEvents(evs);
    applyFlags(snap.ctf);
    applyPower(snap.power);
    if (snap.timeLeft != null) bc.timeLeft = snap.timeLeft;
  });
  showRoomCode(code);
  note('Hosting ' + roomId(code) + (hostSess.bots ? '' : ' · no bots') + ' — share this code');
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

// Press an always-open room: be its host, or join the player who was faster. No seat there: an own room with the same map and mode
async function playOpen(room) {
  const night = bc.netFx.freshRoom(), opt = openRoomOpts({...room, rules: room.rules || {night}});
  const host = async code => {
    try { await hostP2p({...opt, code, deferWelcome: true}); return ''; }
    catch (e) {
      try { if (hostSess) hostSess.leave(); } catch (er) {}
      hostSess = null;
      transport = net;
      if (nextQuickPlayAction('host', e.message) !== 'rejoin') throw e;
      return 'taken';
    }
  };
  if (!wasRemoved(room.code)) {
    if (!await host(room.code)) return;
    try { await joinP2p(room.code); return; } catch (e) {} // full, or the host just left
  }
  if (await host(makeRoomCode())) throw new Error('try again');
}
let opening = false; // one press at a time
window.__mpOpen = async function (room) {
  if (opening || !room) return;
  opening = true;
  try { await playOpen(room); }
  catch (e) { note('Could not open the room: ' + e.message); }
  finally { opening = false; }
};
window.__mpRoomId = roomId;
window.__mpOpenRows = lobbies => netMode() === 'p2p' ? fillRooms(lobbies) : [];

// The host of a public room left: for two minutes the others can go on in the same room. The first one to press is the new host
const BACK_MS = 120000;
let pubRoom = null, backRoom = null;
window.__mpBack = () => backRoom && Date.now() - backRoom.at < BACK_MS ? backRoom : null;

window.__mpQuick = async function () {
  if (netMode() === 'p2p') {
    try {
      const lobbies = await refreshLobbies();
      const open = pickOpenLobby(lobbies.filter(r => !wasRemoved(r.code)));
      if (open && open.code) {
        try { await joinP2p(open.code); return; }
        catch (e) {} // full or gone by now: play in an open room
      }
      await playOpen(openRooms()[0]);
    } catch (e) { note('Quick Play failed: ' + e.message); }
    return;
  }
  try {
    const base = serverUrl();
    const mm = await httpJson(base, '/matchmake', {method: 'POST', body: {mode: matchMode()}});
    await connectWith({room: '', mode: matchMode(), roomId: mm.room});
  } catch (e) { note('Quick Play failed: ' + e.message); }
};

window.__mpPrivate = async function (opt = {}) {
  if (netMode() === 'p2p') return window.__mpHost(opt);
  try {
    const base = serverUrl();
    const botCount = opt.botCount != null ? Math.max(0, opt.botCount | 0) : 4;
    const bots = botCount > 0;
    const rm = await httpJson(base, '/rooms', {method: 'POST', body: {mode: matchMode(), bots, botFill: bots, maxBots: bots ? botCount : 0}});
    showRoomCode(rm.code, 'host', {isPublic: false});
    note('Private room ' + rm.code + (bots ? '' : ' · no bots') + ' — share this code');
    await connectWith({room: rm.code, mode: matchMode(), bots});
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
    await connectWith({room: code, mode: matchMode()});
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
