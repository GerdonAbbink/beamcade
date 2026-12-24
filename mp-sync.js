// Pure multiplayer sync helpers. No DOM / Three.js.
import {FIRE_HOLD, HIT_RAD, HEAD_RAD_TOUCH, HEAD_Y, TUNE, isHead, HUNT_AIM, dirOf, rayWorld, rayEnt} from './sim.js';
export const RECON_SNAP_M = 1.5;
export const RECON_EASE_MS = 100;
export const INTERP_SNAPS = 2;

export function wrapAngle(a) {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

export function angDiff(a, b) {
  return wrapAngle(a - b);
}

export function lerpYaw(a, b, k) {
  return a + angDiff(b, a) * k;
}

export function lerpPitch(a, b, k) {
  return a + (b - a) * k;
}

export function reconDist(ax, ay, az, bx, by, bz) {
  return Math.hypot(ax - bx, ay - by, az - bz);
}

export function shouldHardSnap(dist) {
  return dist > RECON_SNAP_M;
}

export function easeRecon(err, ageMs, easeMs = RECON_EASE_MS) {
  const k = Math.max(0, 1 - Math.max(0, ageMs) / easeMs);
  return {x: err.x * k, y: err.y * k, z: err.z * k, k};
}

export function interpTick(latestTick, tickHz, snapHz, snaps = INTERP_SNAPS) {
  const every = Math.max(1, Math.round((tickHz || 60) / (snapHz || 30)));
  return (latestTick || 0) - snaps * every;
}

// How far back the server has to look to see what you aimed at, in ms. simTick = the server tick your input will reach,
// viewTick = the tick the other players are drawn at. Ping alone is too short: it leaves out the drawing delay and the wait at the server.
export function aimLagMs(simTick, viewTick, tickHz) {
  return Math.max(0, Math.min(1000, Math.round((simTick - viewTick) * 1000 / (tickHz || 60))));
}

export function findSnapPair(snaps, renderTick) {
  if (!snaps || !snaps.length) return null;
  if (snaps.length === 1) return {a: snaps[0], b: snaps[0], k: 1};
  let a = snaps[0], b = snaps[snaps.length - 1];
  for (let i = 0; i < snaps.length - 1; i++) {
    const ta = snaps[i].snap.tick, tb = snaps[i + 1].snap.tick;
    if (ta <= renderTick && tb >= renderTick) { a = snaps[i]; b = snaps[i + 1]; break; }
    if (tb < renderTick) { a = snaps[i]; b = snaps[i + 1]; }
  }
  const span = Math.max(1, (b.snap.tick - a.snap.tick) || 1);
  const k = Math.max(0, Math.min(1, (renderTick - a.snap.tick) / span));
  return {a, b, k};
}

export function restoreLocalPhysics(e, me, local) {
  const loc = local || {};
  e.x = me.x; e.y = me.y; e.z = me.z;
  e.yaw = me.yaw; e.pitch = me.pitch;
  e.vx = loc.vx || 0; e.vy = loc.vy || 0; e.vz = loc.vz || 0;
  e.ground = loc.onGround != null ? !!loc.onGround : !!(me.flags & 2);
  e.dashCd = loc.dashCd || 0;
}

export function boardSignature(ents, names) {
  return (ents || []).map(e => {
    const n = names && names[e.id] ? names[e.id].name : '';
    return e.id + ':' + e.score + ':' + e.deaths + ':' + e.team + ':' + (e.flags & 1) + ':' + n;
  }).join('|');
}

// Keeps an early press until the gun is ready, like offline. h = {t: seconds left}, lock = seconds of no shooting left after a spawn.
// Returns 'fire' = shoot with this input, 'locked' or 'empty' = this press is too early and is lost, '' = nothing to tell.
export function holdShot(h, pressed, alive, charge, lock, dt) {
  if (!alive) { h.t = 0; return ''; }
  if (pressed) h.t = FIRE_HOLD;
  if (h.t > 0 && charge >= 1 && lock <= 0) { h.t = 0; return 'fire'; }
  h.t = Math.max(0, h.t - dt);
  if (!pressed) return '';
  return lock > FIRE_HOLD ? 'locked' : charge < .85 ? 'empty' : '';
}

// Phone aim help: a shot that just misses (about 2.5 degrees) turns to the body. o = your eye, foes = [{x, y, z}] where you see them.
// Returns {yaw, pitch}, or null when the shot needs no help: it already hits (so a headshot stays one), or nobody is near.
// Headshots only: it turns to the head, but only from half as far off, or every body shot would become a headshot.
export function aimHelp(map, o, yaw, pitch, foes, tune = TUNE) {
  const d = dirOf(yaw, pitch), wall = rayWorld(map, o, d, 250);
  if (tune.heads) return foes.some(f => rayEnt(o, d, f, wall, HIT_RAD * tune.hit) < wall && isHead(o, d, f, HEAD_RAD_TOUCH * tune.hit)) ? null : turnTo(map, o, d, foes, HEAD_Y, .022, .05);
  if (foes.some(f => rayEnt(o, d, f, wall, HIT_RAD * tune.hit) < wall)) return null;
  return turnTo(map, o, d, foes, 1, .045, .05);
}

// Hunter sight: a shot that comes close to a head turns to it, same as offline
export function huntAim(map, o, yaw, pitch, foes) {
  return turnTo(map, o, dirOf(yaw, pitch), foes, HEAD_Y, HUNT_AIM, .3);
}

// The foe closest to the line d, no more than ba radians off and not behind a wall. up = how high on the body to aim
function turnTo(map, o, d, foes, up, ba, slack) {
  let best = null;
  for (const f of foes) {
    const x = f.x - o.x, y = f.y + up - o.y, z = f.z - o.z, len = Math.hypot(x, y, z) || .01;
    const t = {x: x / len, y: y / len, z: z / len};
    const a = Math.acos(Math.min(1, t.x * d.x + t.y * d.y + t.z * d.z));
    if (a < ba && rayWorld(map, o, t, len) >= len - slack) { ba = a; best = t; }
  }
  return best && {yaw: Math.atan2(-best.x, -best.z), pitch: Math.asin(best.y)};
}

// Your own gun, run ahead of the server: recharge, speed boost time and the shot itself. Same order as sim.js step().
// Returns true when this input fires.
export function predictGun(e, fire, tick, lockTick, dt, recharge) {
  if (!e.alive) return false;
  const pw = e.pw || {};
  e.charge = Math.min(1, e.charge + dt / recharge * (pw.over ? 2 : 1));
  if (pw.speed > 0) pw.speed = Math.max(0, pw.speed - dt);
  if (!fire || tick < lockTick || e.charge < 1) return false;
  e.charge = 0;
  return true;
}

// While the camera is still climbing a step it is lag lower than your eyes. The pitch that makes a shot from the eyes hit
// what the crosshair is on, far metres away. A step is straight up, so yaw stays the same.
export function stepPitch(pitch, lag, far) {
  if (lag < .001) return pitch;
  return Math.atan2(Math.sin(pitch) * far - lag, Math.cos(pitch) * far);
}

export function moveState(e) {
  return {alive: e.alive, ground: e.ground, dashCd: e.dashCd, x: e.x, y: e.y, z: e.z, vx: e.vx, vy: e.vy, vz: e.vz, rail: e.lastRail, railT: e.railT || 0, yaw: e.yaw};
}

// What you did in one tick, from the state before and after it. Used for sounds.
export function moveEvents(a, b) {
  if (!a || !a.alive || !b.alive) return [];
  if (Math.hypot(b.x - a.x, b.z - a.z) > 3) return a.y > -9 ? ['portal'] : [];
  const out = [];
  if (b.dashCd > a.dashCd + .5) out.push('dash');
  if (b.vy > 10 && b.vy - a.vy > 11 && a.rail === b.rail && !a.railT) out.push('pad'); // a rail jump can be as strong as a pad
  else if (a.ground && !b.ground && b.vy > 6 && a.rail === b.rail || a.railT > 0 && !b.railT && b.vy > a.vy + 1) out.push('jump'); // the second: shot first, jump right after
  return out;
}

// true the first time an event is seen. Player-host rooms send each event twice (snapshot + reliable channel).
export function firstSeen(seen, ev) {
  const key = ev.kind + ':' + (ev.tick | 0) + ':' + ev.a + ':' + ev.b;
  if (seen.has(key)) return false;
  seen.add(key);
  if (seen.size > 400) seen.delete(seen.values().next().value);
  return true;
}

// What happened to the flags between two flag states from the server. homes = where each flag belongs.
// Per change: what (take, drop, back, cap), flag = 1 or 2, id = who did it (take and cap)
export function flagNews(was, now, homes) {
  const news = [];
  if (!was || !now) return news;
  const home = (f, i) => f.carrier == null && Math.hypot(f.x - homes[i].x, f.y - homes[i].y, f.z - homes[i].z) < .15;
  now.flags.forEach((f, i) => {
    const old = was.flags[i], flag = i + 1;
    if (f.carrier != null) { if (f.carrier !== old.carrier) news.push({what: 'take', flag, id: f.carrier}); }
    else if (now.caps[1 - i] > was.caps[1 - i]) news.push({what: 'cap', flag, id: old.carrier});
    else if (home(f, i)) { if (!home(old, i)) news.push({what: 'back', flag}); }
    else if (old.carrier != null) news.push({what: 'drop', flag});
  });
  return news;
}

// What changed for the rare power-up between two states from the server: 'warn' = on its way, 'here' = there to take, 'gone' = nobody took it
export function rareNews(was, now) {
  if (!was || was.state === now.state) return '';
  if (now.state === 1) return 'warn';
  if (now.state === 2) return 'here';
  return was.state === 2 && now.holder == null ? 'gone' : '';
}
