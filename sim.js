// BeamCade shared simulation. Pure JS: no Three.js, DOM, or Audio.
// Fixed 60 Hz tick. Seeded mulberry32 for deterministic maps, towers, pickups.

export const TICK_HZ = 60;
export const TICK_DT = 1 / 60;
export const SNAP_HZ = 30;
export const MAX_PLAYERS = 8;
export const INPUT_Q_MAX = 6;
export const BTN_JUMP = 1;
export const BTN_DASH = 2;
export const BTN_FIRE = 4;
export const BTN_TOUCH = 8;
export const BTN_EDGE = BTN_DASH | BTN_FIRE;
export const LAG_TICKS = 18;
export const MAX_REWIND_MS = 267; // 0.2 s of lag, plus the 4 ticks (67 ms) that other players are drawn late to look smooth

export const G = 24, MAXS = 9.5, GACC = 11, RECHARGE = 1.1;
export const JUMP = 8.2, FRIC = 6.5, STOP = 2.5, AACC = 12, AIRCAP = 1.0;
export const DASH = 12, DASHCD = 2.2;
export const SPAWNLOCK = 0.8, SPAWNPROT = SPAWNLOCK + 3, MATCH = 180, MATCH_SHORT = 90, MATCH_LONG = 300;
export const RAD = 0.55, HGT = 1.8, EYE = 1.6;
export const LIVES = 3, HILLCAP = 3, HILLH = HGT * 2, HILLMOVE = 20;
export const TRAIN = 60;
export const MAX_SPEED = 30;
export const HIT_RAD = 0.55;
export const FIRE_HOLD = 0.18; // a press this many seconds too early still counts
export const HEAD_Y = 1.52, HEAD_RAD = .38, HEAD_RAD_TOUCH = .45;
// Style points, same numbers as kill() in index.html. A kill event carries the tricks as bits, in this order.
export const TRICKS = [['Headshot', 200], ['Air shot', 150], ['Midair', 250], ['Long shot', 100], ['Speed kill', 100], ['Revenge', 50]];
// spare bits in the same number: no points, they count for badges and the daily challenge. Old clients skip them
export const KILL_PORTAL = 64, KILL_RAIL = 128;
export const STYLE_FLAG_BACK = 100, STYLE_FLAG_CAP = 500, STYLE_HILL = 10;
// rare power-ups in the same number: you killed the holder, or your Golden beam paid triple. Old clients skip the names, the points are in the event
export const KILL_KING = 256, KILL_GOLD = 512, STYLE_KING = 300;
export function trickNames(bits) {
  return [...TRICKS.filter((t, i) => bits & (1 << i)).map(t => t[0]), ...(bits & KILL_KING ? ['Kingslayer'] : []), ...(bits & KILL_GOLD ? ['Golden x3'] : [])];
}
export function killPoints(bits, multi, streak, double) {
  const pts = 100 + TRICKS.reduce((n, t, i) => n + (bits & (1 << i) ? t[1] : 0), 0) + (bits & KILL_KING ? STYLE_KING : 0) + (multi - 1) * 100 + (streak >= 3 ? streak * 25 : 0);
  return pts * (double ? 2 : 1) * (bits & KILL_GOLD ? 3 : 1);
}
// the beam passes through the head sphere
export function isHead(o, d, e, rad) {
  const x = e.x - o.x, y = e.y + HEAD_Y - o.y, z = e.z - o.z, t = Math.max(0, x * d.x + y * d.y + z * d.z);
  return Math.hypot(o.x + d.x * t - e.x, o.y + d.y * t - e.y - HEAD_Y, o.z + d.z * t - e.z) < rad;
}

export const BOT_NAMES = ['Hex', 'Volt', 'Nova', 'Rook', 'Zap', 'Ion', 'Flux'];
export const BOT_COLORS = [0xff2bd6, 0xc6ff3d, 0xff9a2e, 0x9b6bff, 0x3dffb0, 0xff5e78, 0xffd166];
export const ITEMKEYS = ['ghost', 'over', 'shield', 'speed', 'style'];
export const ITEMS = {
  ghost: {name: 'Ghost', dur: 5}, over: {name: 'Overcharge', dur: 10}, shield: {name: 'Shield', dur: 0},
  speed: {name: 'Speed boost', dur: 8}, style: {name: 'Double style', dur: 15}
};
// rare power-ups, same numbers as RARE in index.html: t = seconds, n = kills or uses
export const RARES = {rail: {t: 10}, hunt: {t: 12}, gold: {n: 3}, nuke: {n: 1}};
export const RAREKEYS = Object.keys(RARES), RARELIFE = 30, NUKER = 12, RAIL_LEN = 120, HUNT_AIM = .05, GHOSTNEAR = 3.5, HUNTSEE = 50;
export const SK = [
  {react: 1.28, err: .105, turn: 1.65, cone: .13, move: .30, think: .50, hold: .55, strafe: .95},
  {react: .38, err: .022, turn: 4.2, cone: .06, move: .8, think: .18, hold: 0, strafe: .45},
  {react: .22, err: .012, turn: 6.0, cone: .04, move: 1, think: .18, hold: 0, strafe: .45}
];
// How each bot likes to play, same numbers as PERS in index.html. near/far = distance it keeps, aim = miss factor, camp = sits on towers, rail = rail jumps
export const PERS = {
  Hex: {kind: 'rusher', near: 4, far: 14, dash: 2.5, aim: 1.15, move: 1.1},
  Volt: {kind: 'rail jumper', rail: true},
  Nova: {kind: 'sniper', near: 22, far: 48, aim: .65, move: .75, dash: .5},
  Rook: {kind: 'tower camper', camp: true, near: 14, far: 40},
  Zap: {kind: 'rusher', near: 5, far: 16, dash: 2, aim: 1.1, move: 1.05},
  Ion: {kind: 'sniper', near: 20, far: 44, aim: .7, move: .8, dash: .6},
  Flux: {kind: 'rail jumper', rail: true}
};
// Capture the flag, same numbers as CTF in index.html, per bot skill: how often a bot goes for the flag, and how near it notices its own
export const CTF_BOTS = [{commit: .34, grab: .5, near: 10, react: 1.2}, {commit: .66, grab: .8, near: 18, react: .45}, {commit: .96, grab: .98, near: 32, react: .1}];
export const BOT_TAUNTS = ['Too slow!', 'Beam cleaned!', 'Sit down.', 'Next!', 'Outplayed.', 'Stay down.', 'Gotcha!', 'Nice try.', 'Arcade rules.', 'Keep up!'];
export const TAUNT_GAP = 8;
export const ITEM_SPAWN_LABEL = {
  ghost: 'GHOST SPAWNED', over: 'OVERCHARGE SPAWNED', shield: 'SHIELD SPAWNED',
  speed: 'SPEED BOOST SPAWNED', style: 'DOUBLE STYLE SPAWNED'
};
// the score that ends a match, per mode: the default first, then the choices in Customize. Same table in index.html
export const MAX_SCORES = {0: [15, 10, 15, 20, 30], 1: [20, 10, 20, 30, 50], 2: [3, 2, 3, 5, 10], 4: [60, 30, 60, 90, 120]};
export function clampMaxScore(m, n) { const c = MAX_SCORES[m]; return !c ? 0 : c.indexOf(n | 0, 1) > 0 ? n | 0 : c[0]; }
// The rules of an online room. The host picks them, the welcome message carries them to every guest, and whatever comes in goes through here,
// so an old version or a wrong value simply gives the normal game. A new rule: add it here, and use it below in createMatch or in the page.
// night: true, false, or null = day, unless the lights event starts at night. size: players per team, 0 = the number of bots counts. theme: null = your own pick
export const ROOM_THEMES = ['neon', 'sunset', 'ice', 'lava'];
// The mutators a host can pick, by key, in the order of MUTS in index.html and with the same numbers (tests/room-rules.test.mjs)
export const MUTATORS = {gravity: {g: 11}, speed: {maxs: 15, gacc: 16}, charge: {beam: .45}, heads: {hit: 1.7}, pads: {pad: 1.35}, rails: {rail: 1.6}};
// The Advanced rules: the choices, the normal one first. Same choices in ADV in index.html (tests/room-rules.test.mjs)
// beam: seconds to recharge, resp: seconds you are out, shield: seconds safe after the spawn animation, lives: Last standing, back: seconds until a power-up is back, hill: does it move,
// mut: mutator, heads: only headshots count, dash: seconds between two dashes, 0 = no dash
// power: which power-ups there are (common = no rare ones), event: the big event of the map, zone: does the closing zone come, press: the big press of the Factory
export const ROOM_RULES = {beam: [RECHARGE, 1.6, .45], resp: [1.4, .5, 3], shield: [3, 1, 0], lives: [LIVES, 1, 5], back: [20, 10, 40], hill: [true, false],
  mut: ['none', ...Object.keys(MUTATORS)], heads: [false, true], dash: [DASHCD, 0, 1],
  power: ['all', 'common', 'off'], event: ['chance', 'always', 'off'], zone: [true, false], press: ['normal', 'fast', 'off']};
export function cleanRules(mode, r) {
  const x = r && typeof r === 'object' ? r : {}, pick = (v, list, normal) => list.includes(v) ? v : normal;
  const adv = {};
  for (const k in ROOM_RULES) adv[k] = mode > 4 ? ROOM_RULES[k][0] : pick(x[k], ROOM_RULES[k], ROOM_RULES[k][0]); // race and training have no Advanced rules
  const teams = mode === 1 ? pick(x.teams, [2, 3, 4], 2) : 2;
  return {
    night: pick(x.night, [true, false], null), diff: pick(x.diff, [0, 1, 2], 1), theme: pick(x.theme, ROOM_THEMES, null),
    teams, size: mode === 1 || mode === 2 ? Math.min(pick(x.size, [1, 2, 3, 4], 0), Math.floor(MAX_PLAYERS / teams)) : 0, ...adv
  };
}
// The numbers a room moves, shoots and hits by. createMatch hangs them on the map, so the host and the guess on every guest's screen use the same.
export const TUNE = {g: G, maxs: MAXS, gacc: GACC, beam: RECHARGE, dash: DASHCD, hit: 1, pad: 1, rail: 1, heads: false};
export function tuneOf(rules) { return {...TUNE, beam: rules.beam, dash: rules.dash, heads: rules.heads, ...MUTATORS[rules.mut]}; }
export function clampRoundLen(n) {
  return [MATCH_SHORT, MATCH_LONG].includes(n | 0) ? n | 0 : MATCH;
}
export function botTauntOk(killerBot, vsPlayer, streak, now, lastAt) {
  if (!killerBot) return false;
  if (!vsPlayer && !((streak | 0) >= 3)) return false;
  return (now || 0) - (lastAt == null ? -99 : lastAt) >= TAUNT_GAP;
}
export function pickBotTaunt(n) {
  return BOT_TAUNTS[Math.abs(n | 0) % BOT_TAUNTS.length];
}
export function itemSpawnLabel(kind, rare) {
  if (rare) return 'RARE POWER-UP IN CENTER';
  return ITEM_SPAWN_LABEL[kind] || 'POWER-UP SPAWNED';
}
export function coalesceItemSpawns(kinds, rare) {
  if (rare) return itemSpawnLabel(null, true);
  const list = (kinds || []).filter(Boolean);
  if (list.length > 1) return 'POWER-UPS ON THE MAP';
  if (list.length === 1) return itemSpawnLabel(list[0]);
  return '';
}
const SPAWNS = [[-34, -6], [34, 6], [-14, 34], [14, -34], [-16, 16, 6], [16, -16, 6], [-20, 0, 0], [20, 0], [0, -24], [0, 24], [-34, 7.5], [34, -7.5]];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function dirOf(yaw, pitch) {
  const cp = Math.cos(pitch);
  return {x: -Math.sin(yaw) * cp, y: Math.sin(pitch), z: -Math.cos(yaw) * cp};
}
export function angDiff(a, b) {
  return ((a - b + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
}

function box(x, z, w, d, y, h) {
  return {min: [x - w / 2, y, z - d / 2], max: [x + w / 2, y + h, z + d / 2], x, z, w, d, y, h};
}

export const RARE_EXCL = 4;
export const ITEM_R = 1.25, RARE_R = 1.45; // floor rings of the power-ups (outer edge); same numbers in index.html
// pick-up area: a cylinder as wide as the floor ring and as tall as a player; touching it with any part of the body counts
export const touchItem = (px, py, pz, it, r) => Math.hypot(px - it.x, pz - it.z) < r + RAD && Math.abs(py - it.y) < HGT;

// does a w2 x d2 (half sizes) floor area around x, z touch any part of this ramp? Same in index.html and sim.js
export function onRamp(r, x, z, w2, d2) {
  const a = r.axis === 'x' ? x : z, c = r.axis === 'x' ? z : x, ha = r.axis === 'x' ? w2 : d2, hc = r.axis === 'x' ? d2 : w2;
  return a + ha > Math.min(r.a0, r.a1) && a - ha < Math.max(r.a0, r.a1) && c + hc > r.c0 && c - hc < r.c1;
}
export function surfaceTop(boxes, ramps, x, z) {
  let top = 0;
  for (const b of boxes) {
    if (b.mover) continue;
    if (x < b.min[0] || x > b.max[0] || z < b.min[2] || z > b.max[2]) continue;
    if (b.max[1] > top) top = b.max[1];
  }
  for (const r of ramps) {
    const y = rampY(r, x, z);
    if (y != null && y > top) top = y;
  }
  return top;
}

// portals per map: [x, z, way it faces x, z, floor height], always in pairs (1 with 2, 3 with 4), each spot mirrored so both teams get the same.
// Rail race keeps the old spots at the two ends, so saved ghosts fit. Must be the same in index.html and sim.js (tests/portals.test.mjs).
const PORTAL_ENDS = [[0, 36, 0, -1, 0], [0, -36, 0, 1, 0]];
const PORTALS = [
  [[-16, 16, -1, 0, 0], [16, -16, 1, 0, 0]], // under the high decks
  [[39.2, 12, -1, 0, 0], [-39.2, -12, 1, 0, 0]], // mouse holes in the side walls
  [[24, 37, 0, -1, 0], [-24, -37, 0, 1, 0]], // north and south, past the front lines
  [[28, 0, -1, 0, 4], [-28, 0, 1, 0, 4]], // on the long side roofs
  PORTAL_ENDS,
  [[0, 18, 0, -1, 0], [0, -18, 0, 1, 0]], // you run out onto the middle jump pad
  [[39.2, 12, -1, 0, 0], [-18.4, 16, 1, 0, 6], [-39.2, -12, 1, 0, 0], [18.4, -16, -1, 0, 6]], // hole in the wall, out on a high deck
  [[-24, 36.5, 0, -1, 5], [24, -36.5, 0, 1, 5]], // on the long worktops: from one high counter to the other
  [[36.15, 0, 0, -1, 0], [-36.15, 0, 0, 1, 0]] // behind the side decks, room to walk on both sides
];
const portalSpots = (arena, race) => (!race || arena === 8) && PORTALS[arena] || PORTAL_ENDS; // a map without a row uses the two ends. The Factory has its main line there, also in a race
// end of portals

// portal frames: solid sides, posts and tops of each portal model. The middle stays open. Same in index.html and sim.js (tests/portal-collision.test.mjs).
// [lx, lz, side size, along size, y0, height] in portal space, facing +along
const PORTAL_FRAME = [
  [[-2.55, 0, .75, 1.25, 0, 3.4], [2.55, 0, .75, 1.25, 0, 3.4], [0, 0, 4.3, .8, 3.35, .85]], // Neon crystal gate
  [[-2.25, -.1, .85, 1.25, 0, 3.45], [2.25, -.1, .85, 1.25, 0, 3.45], [0, -.08, 5.3, .9, 3.48, .7]], // Playroom books
  [[-1.92, 0, .5, 1.25, 0, 3.4], [1.92, 0, .5, 1.25, 0, 3.4], [-2.05, 0, .5, 1.25, 0, 1.2], [2.05, 0, .5, 1.25, 0, 1.2], [0, 0, 3.5, .9, 3.35, .5]], // Battlefield pipe and sandbags
  [[-2.12, 0, .5, 1.25, 0, 3.5], [2.12, 0, .5, 1.25, 0, 3.5], [0, 0, 4.6, .7, 3.5, .9]], // Rooftops lift
  [[-2.2, 0, .7, 1.25, 0, 3.3], [2.2, 0, .7, 1.25, 0, 3.3], [-2.5, 0, .85, 1.25, 0, 2.85], [2.5, 0, .85, 1.25, 0, 2.85], [0, 0, 4.2, .55, 3.3, 1]], // Dock arch
  [[-1.9, 0, .48, 1.7, 0, 3.4], [1.9, 0, .48, 1.7, 0, 3.4], [-2.45, 0, .7, 1.3, 0, 1.35], [2.45, 0, .7, 1.3, 0, 1.35], [0, 0, 3.5, .9, 3.38, .45]], // Skatepark pipe
  [[-2, 0, .55, 1.25, 0, 1.9], [2, 0, .55, 1.25, 0, 1.9], [-1.88, 0, .32, 1.25, .15, 3.2], [1.88, 0, .32, 1.25, .15, 3.2], [0, 0, 1.2, .3, 3.55, .4]], // Pinball hoop
  [[-2.1, 0, .7, 1.25, 0, 3.3], [2.1, 0, .7, 1.25, 0, 3.3], [0, 0, 3.6, .9, 3.35, .85]], // Kitchen doughnut
  [[-2, 0, .55, 1.25, 0, 3.4], [2, 0, .55, 1.25, 0, 3.4], [0, 0, 4.2, .9, 3.4, .9]] // Factory scanner
];
const PORTAL_WALL = {
  1: [[-2.25, -.1, .85, 1.25, 0, 3.5], [2.25, -.1, .85, 1.25, 0, 3.5], [0, -.08, 5.3, .9, 3.48, .7]],
  6: [[-2.15, -.55, .7, 1.25, 0, 3.5], [2.15, -.55, .7, 1.25, 0, 3.5], [0, -.55, 4.4, .4, 3.4, .7]]
};
function portalFrameBoxes(arena, p) {
  const rows = Math.abs(p.x) > 39 && PORTAL_WALL[arena] || PORTAL_FRAME[arena];
  return rows.map(([lx, lz, sw, aw, y0, h]) => {
    const onX = Math.abs(p.nx) > .5;
    return [p.x + p.nz * lx + p.nx * lz, p.z - p.nx * lx + p.nz * lz, onX ? aw : sw, onX ? sw : aw, p.y + y0, h];
  });
}
function solidPortalFrames(arena, portals, put) { for (const p of portals) for (const b of portalFrameBoxes(arena, p)) put(...b); }
// end of portal frames

// own layouts: a map with a row here gets its own places to stand in place of the towers, mid blocks and decks of the shared layout(). The centre stays the map's own.
// A plan is numbers only, so index.html and sim.js use the same text (tests/map-plans.test.mjs). Rail race never uses one, so saved ghosts fit.
// boxes [x, z, w, d, y, h], ramps [axis, a0, a1, c0, c1, h], pads [x, z, dx, dz, vy, push, colour number], towers = the two flag bases and where bots camp (diag = their numbers i),
// floaters [x, z, top] (lower than 4: an item lies there), jets = side vents, spawns [x, z, y], ends = two floor spots for an item and the hill, hills = more hill spots,
// open [x, z, radius] = keep cover away, lane = the path of the moving platform (see COVER). Mirror everything through the middle, so both teams get the same.
const PLANS = [];
// Playroom: a high bunk bed in one corner and a stepped bookcase in the opposite one. Same flag height and distance; the centre table stays.
PLANS[1] = rnd => {
  const H = 5.4, C = 24, corners = [[1, 1], [-1, -1], [1, -1], [-1, 1]], diag = rnd() < .5 ? [0, 1] : [2, 3], bunkFirst = rnd() < .5;
  const p = {
    boxes: [], ramps: [], pads: [], towers: [], floaters: [], jets: [], spawns: [], open: [], cubes: [], diag, bunk: null, shelf: null,
    ends: [[0, 31], [0, -31]], hills: [[31, 8], [-31, -8], [8, -31], [-8, 31]],
    lane: {w: 3.2, d: 3.2, y: 0, at: a => [Math.cos(a) * 16, Math.sin(a) * 16]} // the train: between the table and the pads, book steps and power-ups
  };
  const bunk = (sx, sz, i) => {
    const cx = C * sx, cz = C * sz, zIn = cz - sz * 5, xIn = cx - sx * 6;
    p.boxes.push([cx, cz, 12, 10, 5.05, .35], [cx, cz, 12, 10, 2.35, .4]);
    for (const px of [-1, 1]) for (const pz of [-1, 1]) p.boxes.push([cx + px * 5.7, cz + pz * 4.7, .65, .65, 0, H]);
    for (let k = 1; k <= 10; k++) p.boxes.push([cx, zIn - sz * (1.2 * (10.5 - k)), 3.6, 2.4, 0, .5 * k]);
    const xOut = cx + sx * 6;
    p.ramps.push(['x', cx + sx * 14.4, xOut, cz - 2.3, cz + 2.3, H]);
    const nx = cx + sx * 10.4, nz = cz + sz * 8.4;
    p.boxes.push([nx, nz, 3.4, 3.2, 0, 2.4]);
    for (let k = 1; k <= 4; k++) p.boxes.push([nx - sx * (1.15 * (5 - k) + .4), nz, 2.2, 2.4, 0, .5 * k]);
    p.floaters.push([cx, cz, H], [nx, nz, 2.4]);
    p.towers.push({x: cx, z: cz, h: H, S: 10, i, sx, sz, look: false, kind: 'bunk'});
    p.spawns.push([cx, cz, H], [cx - sx * 6, cz - sz * 10], [cx + sx * 8, cz - sz * 12]);
    p.pads.push([cx - sx * 9.5, cz - sz * 9.5, sx * .7071, sz * .7071, 18, 9, 1]);
    for (let t = 8; t <= 20; t += 3) p.open.push([cx, cz - sz * t, 2.6]);
    for (const [x, z, r] of [[xIn - sx * 12, cz, 3], [cx - sx * 9.5, cz - sz * 9.5, 3], [nx, nz, 2.6]]) p.open.push([x, z, r]);
    p.bunk = {x: cx, z: cz, sx, sz, i};
  };
  const shelf = (sx, sz, i) => {
    const cx = C * sx, cz = C * sz;
    p.boxes.push([cx, cz, 8, 8, 0, H]);
    // L: steps in from the inner z side to a mid landing, then along x up to the top shelf
    const tx = cx - sx * 12.4;
    for (let k = 1; k <= 4; k++) p.boxes.push([tx, cz - sz * (1.7 + 1.2 * (4.5 - k)), 3.4, 2.4, 0, .5 * k]);
    p.boxes.push([tx, cz, 3.4, 3.4, 0, 2.5]);
    for (let k = 6; k <= 10; k++) p.boxes.push([cx - sx * (3 + 1.5 * (10 - k)), cz, 4, 3.4, 0, .5 * k]);
    p.ramps.push(['x', cx + sx * 12.4, cx + sx * 4, cz - 2.3, cz + 2.3, H]);
    p.floaters.push([cx, cz, H], [tx, cz, 2.5]);
    p.towers.push({x: cx, z: cz, h: H, S: 8, i, sx, sz, look: false, kind: 'shelf'});
    p.spawns.push([cx, cz, H], [cx - sx * 6, cz - sz * 10], [cx + sx * 8, cz - sz * 12]);
    p.pads.push([cx - sx * 9.5, cz - sz * 9.5, sx * .7071, sz * .7071, 18, 9, 2]);
    for (let t = 8; t <= 18; t += 3) p.open.push([tx, cz - sz * t, 2.6], [cx, cz - sz * t, 2.6]);
    for (const [x, z, r] of [[cx - sx * 9.5, cz - sz * 9.5, 3], [tx, cz, 2.4]]) p.open.push([x, z, r]);
    p.shelf = {x: cx, z: cz, sx, sz, i};
  };
  corners.forEach(([sx, sz], i) => {
    if (!diag.includes(i)) {
      p.boxes.push([C * sx, C * sz, 4.4, 4.4, 0, 1.8], [C * sx - sx * 5.2, C * sz + sz * 1.4, 3, 3, 0, 1.2]);
      p.cubes.push([C * sx, C * sz, 4.4, 1.8, i], [C * sx - sx * 5.2, C * sz + sz * 1.4, 3, 1.2, i]);
      p.spawns.push([C * sx, C * sz, 1.8], [sx * 18, sz * -32], [sx * -32, sz * 18]);
      p.open.push([C * sx, C * sz, 3.2]);
    } else if ((i === diag[0]) === bunkFirst) bunk(sx, sz, i); else shelf(sx, sz, i);
  });
  for (const s of [1, -1]) {
    p.pads.push([0, s * 11, 0, -s, 15, 7, 0]);
    p.spawns.push([s * 33, s * 9], [s * 9, s * -33], [s * 8, s * 8], [s * -8, s * 8]);
    p.open.push([0, s * 11, 3], [s * 31, 0, 3], [0, s * 31, 3], [s * 36, s * 20, 3.4], [s * 20, s * 36, 3.4], [s * 36, -s * 12, 3.2], [-s * 36, s * 12, 3.2]);
  }
  return p;
};
// Battlefield: two front lines, three bunkers on the west and east flanks, two trench rows in front, open ground round the tank
PLANS[2] = rnd => {
  const S = 6, BX = 33, rows = [20, 0, -20], H = [3.2, 3.5, 3.8], hs = [H[Math.floor(rnd() * 3)], H[Math.floor(rnd() * 3)], 0], diag = rnd() < .5 ? [1, 4] : [0, 5];
  hs[2] = hs[0]; // north and south share a height, so a half turn keeps both teams the same
  const p = {
    boxes: [], ramps: [], pads: [], towers: [], floaters: [], jets: [], trenches: [], rubble: [], spawns: [], open: [], diag,
    ends: [[0, 26], [0, -26]], hills: [[26, 30], [-26, -30], [26, -30], [-26, 30]],
    lane: {w: 4, d: 4, y: 0, at: a => [Math.sin(a) * 9, Math.cos(a) * 15]}
  };
  rows.forEach((z, k) => {
    const h = hs[k];
    for (const s of [1, -1]) {
      const x = s * BX, face = s * (BX - S / 2), i = s < 0 ? k : 3 + k, sz = z < 0 ? -1 : 1;
      p.boxes.push([x, z, S, S, 0, h]);
      p.ramps.push(['x', face - s * 2 * h, face, z - 2, z + 2, h]);
      p.towers.push({x, z, h, S, i, sx: s, sz, look: false});
      p.floaters.push([x, z, h]);
      p.spawns.push([x, z, h], [s * 38, z === 0 ? s * 10 : z + Math.sign(z) * 10]);
      p.open.push([face - s * (2 * h + 2), z, 3], [x, z, 4], [s * 38, z === 0 ? s * 10 : z + Math.sign(z) * 10, 2.4]);
    }
  });
  for (const s of [1, -1]) {
    for (const z of [18, 0, -18]) { p.trenches.push([s * 19.4, z, 1.2, 9]); p.boxes.push([s * 19.4, z, 1.2, 9, 0, 1.6]); }
    for (const z of [12, -12]) { p.trenches.push([s * 14.5, z, 1.2, 8]); p.boxes.push([s * 14.5, z, 1.2, 8, 0, 1.6]); }
    for (const z of [6, -6]) { p.rubble.push([s * 16.6, s * z]); p.boxes.push([s * 16.6, s * z, 1.6, 1.6, 0, 1.2]); }
    p.pads.push([s * 10, s * 12, s * .7071, -s * .7071, 18, 7, s > 0 ? 1 : 2], [s * 10, -s * 12, s * .7071, s * .7071, 18, 8, s > 0 ? 3 : 4], [s * 18, s * 28, 0, -s, 15, 7, 0], [0, s * 11, 0, -s, 15, 7, 0]);
    p.open.push([s * 18, s * 28, 3], [0, s * 11, 3]);
    p.spawns.push([s * 8, s * 24], [s * 26, s * 8], [s * 8, -s * 28], [0, s * 32]);
    p.open.push([s * 10, s * 12, 3], [s * 10, -s * 12, 3], [0, s * 26, 3.5], [s * 26, s * 30, 3], [s * 24, 0, 3]);
  }
  return p;
};
// Rooftops: roofs side by side round the courtyard, three heights, a ramp up onto each mid roof
PLANS[3] = rnd => {
  const corners = [[1, 1], [-1, -1], [1, -1], [-1, 1]], diag = rnd() < .5 ? [0, 1] : [2, 3];
  const HI = 4.95, MID = 4, SIDE = 3.6, LOW = 2.7, C = 28, S = 8, BW = 12.8;
  const p = {
    boxes: [], ramps: [], pads: [], towers: [], floaters: [], jets: [], tanks: [], legs: [], spawns: [], open: [], diag,
    ends: [[0, 15], [0, -15]], hills: [[14, 8], [-14, -8], [8, -14], [-8, 14]],
    lane: {w: 4, d: 3, y: 7, at: a => [Math.sin(a) * 12, 9]}
  };
  corners.forEach(([sx, sz], i) => {
    const h = diag.includes(i) ? HI : SIDE;
    p.boxes.push([C * sx, C * sz, S, S, 0, h]);
    p.floaters.push([C * sx, C * sz, h]);
    p.spawns.push([C * sx, C * sz, h]);
    if (diag.includes(i)) {
      p.boxes.push([(C + S / 2 - 1.5) * sx, (C + S / 2 - 1.5) * sz, 3, 3, h, 1.2]);
      p.towers.push({x: C * sx, z: C * sz, h, S, i, sx, sz, look: true});
    }
  });
  // north/south: a roof beside each corner and a mid roof in between; east/west: one long mid roof.
  // The mid roof beside a high corner meets it, so bots can walk up; the other gaps stay about 2.4 for a jump
  for (const s of [1, -1]) {
    const hiL = diag.includes(s > 0 ? 3 : 1), hiR = diag.includes(s > 0 ? 0 : 2);
    for (const [x, h, w] of [[-15.2, hiL ? MID : LOW, hiL ? 15.2 : BW], [0, SIDE, BW], [15.2, hiR ? MID : LOW, hiR ? 15.2 : BW]]) {
      p.boxes.push([x + (hiL && x < 0 ? -1.2 : 0) + (hiR && x > 0 ? 1.2 : 0), s * C, w, S, 0, h]);
      p.floaters.push([x, s * C, h]); p.spawns.push([x, s * C, h]);
    }
    p.boxes.push([s * C, 0, S, 48, 0, MID]); p.floaters.push([s * C, 0, MID]); p.spawns.push([s * C, s * -10, MID]);
    p.ramps.push(['z', s * 16, s * 24, -2, 2, SIDE], ['x', s * 16, s * 24, -2, 2, MID]);
    p.pads.push([0, s * 11, 0, -s, 15, 8, 0], [0, s * 14, 0, s, 16, 10, 0], [16 * s, 16 * s, s * .7071, s * .7071, 18, 11, s > 0 ? 1 : 2], [16 * s, -16 * s, s * .7071, -s * .7071, 18, 11, s > 0 ? 3 : 4]);
    p.spawns.push([s * 8, s * 8], [s * 12, s * -6], [s * 6, s * -13]);
    p.open.push([0, s * 18, 3], [s * 18, 0, 3], [s * 16, s * 16, 3], [s * 16, s * -16, 3], [0, s * 6, 3.2], [0, s * 8, 3.2], [0, s * 11, 3.2], [0, s * 14, 3], [0, s * 15, 3], [s * 14, 9.2, 1.3], [s * 17.5, 9.2, 1.1]);
  }
  return p;
};
// Orbital Dock: one high ring to walk on round the centre, a ramp in the middle of each side, control rooms on two corners
PLANS[4] = rnd => {
  const H = 5, R = 20, W = 4, corners = [[1, 1], [-1, -1], [1, -1], [-1, 1]], diag = rnd() < .5 ? [0, 1] : [2, 3];
  const p = {
    boxes: [], ramps: [], pads: [], towers: [], floaters: [], jets: [], tanks: [], legs: [], spawns: [], open: [], diag,
    ends: [[12, 29], [-12, -29]], hills: [[29, -12], [-29, 12]],
    lane: {w: 5.4, d: 3.2, y: 4.35, at: a => [Math.sin(a) * 14.6, Math.cos(a) * 14.5]}
  };
  for (const s of [1, -1]) {
    p.boxes.push([0, s * R, 2 * R - W, W, H - .5, .5], [s * R, 0, W, 2 * R - W, H - .5, .5]);
    for (const t of [9, -9]) p.legs.push([t, s * R, 1.2], [s * R, t, 1.2]);
    p.ramps.push(['z', s * 32, s * 22, -2, 2, H], ['x', s * 32, s * 22, -2, 2, H]);
    p.pads.push([0, s * 11, 0, -s, 15, 7, 0]);
    p.floaters.push([0, s * R, H], [s * R, 0, H], [s * 37.5, 0, 3.5]);
    // freight modules against the side walls, their vents blow beside the ramp towards the middle
    p.boxes.push([s * 37.5, 0, 5, 12, 0, 3.5]);
    for (const z of [3.9, -3.9]) { p.jets.push({x: s * 35, y: 1.65, z, nx: -s, nz: 0}); for (const x of [33, 31, 29, 27]) p.open.push([s * x, z, 2.2]); }
    p.spawns.push([s * 33.5, s * 9], [s * 9, s * -34], [s * 30, s * 20], [s * 7, s * 14], [s * 14, s * -7], [s * R, s * -10, H], [s * 10, s * R, H]);
  }
  corners.forEach(([sx, sz], i) => {
    p.pads.push([12.75 * sx, 12.75 * sz, sx * .7071, sz * .7071, 18, 9, i + 1]); // up onto the ring
    if (diag.includes(i)) {
      const S = 8, c = R - W / 2 + S / 2;
      p.boxes.push([c * sx, c * sz, S, S, 0, H], [(c + S / 2 - 1.5) * sx, (c + S / 2 - 1.5) * sz, 3, 3, H, 1.2]);
      p.towers.push({x: c * sx, z: c * sz, h: H, S, i, sx, sz, look: true}); p.spawns.push([c * sx, c * sz, H]);
    } else { p.boxes.push([R * sx, R * sz, W, W, H - .5, .5]); p.legs.push([R * sx, R * sz, 2.4]); }
  });
  for (const [x, z, w] of p.legs) p.boxes.push([x, z, w, w, 0, H - .5]);
  // fuel tanks out in the corners: always one pair, often two, each pair at a new spot
  const first = rnd() < .5 ? 0 : 2, both = rnd() < .6;
  for (const k of [0, 2]) {
    const a = 31.5 + rnd() * 2.5, b = 31.5 + rnd() * 2.5;
    if (k === first || both) for (const i of [k, k + 1]) { const x = a * corners[i][0], z = b * corners[i][1]; p.tanks.push([x, z, i]); p.boxes.push([x, z, 5.2, 5.2, 0, 2.2]); }
  }
  return p;
};
// Skatepark: no corner towers, two long banks along the north and south walls, two side decks, low skate props on the floor
PLANS[5] = rnd => {
  const H = 3.8, ZD = 37.6, DW = 72, DD = 3.2, SH = rnd() < .5 ? 2.2 : 2.4, SX = 36.8, SD = 4, SL = 16, diag = rnd() < .5 ? [0, 1] : [2, 3];
  const p = {
    boxes: [], ramps: [], pads: [], towers: [], floaters: [], jets: [], tanks: [], legs: [], spawns: [], open: [], diag,
    ends: [[18, 12], [-18, -12]], hills: [[-18, 12], [18, -12]],
    lane: {w: 4.2, d: 3.2, y: 5.7, at: a => [Math.sin(a) * 20, -8 + Math.cos(a) * 6]}
  };
  for (const s of [1, -1]) {
    p.boxes.push([0, s * ZD, DW, DD, 0, H - .5], [0, s * ZD, DW, DD, H - .5, .5], [s * SX, 0, SD, SL, 0, SH - .4], [s * SX, 0, SD, SL, SH - .4, .4]);
    p.ramps.push(['z', s * 26, s * (ZD - DD / 2), -32, 32, H], ['x', s * 26, s * (SX - SD / 2), -6, 6, SH]);
    p.pads.push([0, s * 11, 0, -s, 15, 7, 0], [0, s * 23.2, 0, s, 18, 11, 0], [s * 23, 0, s, 0, 16, 11, 1], [s * -10, s * 10, s * -.7071, s * .7071, 18, 7, s > 0 ? 2 : 3]);
    p.floaters.push([0, s * ZD, H], [s * SX, 0, SH]);
    p.boxes.push([s * 14, s * 6, 5.2, 1.6, 0, 1.1], [s * 8, s * -16, 6, 1.4, 0, .7]);
    p.ramps.push(['x', s * 18, s * 22, s > 0 ? -19.4 : 16.6, s > 0 ? -16.6 : 19.4, 1.2]);
    p.spawns.push([s * 22, s * 8], [s * 8, s * -22], [s * 30, s * 14], [s * 14, s * -8], [s * 10, s * 16], [0, s * ZD, H], [s * SX, s * 4, SH]);
    p.open.push([0, s * 23.2, 3.4], [s * 23, 0, 3.4], [0, s * 24, 3.2], [s * 24, 0, 3.2], [s * 14, s * 6, 2.6], [s * 8, s * -16, 2.6], [s * 20, s * -18, 2.8], [18, s * 12, 3], [-18, s * 12, 3], [0, s * 8, 4.2], [s * 9.5, s * -1.5, 4]);
  }
  for (const [x, z, sx, sz, i] of [[0, ZD, 0, 1, diag[0]], [0, -ZD, 0, -1, diag[1]]]) {
    p.towers.push({x, z, h: H, S: 6, i, sx, sz, look: false});
    p.spawns.push([x + 8, z, H], [x - 8, z, H]);
  }
  if (rnd() < .55) for (const s of [1, -1]) p.boxes.push([s * 28, s * -14, 2.4, 2.4, 0, 2.2]);
  return p;
};
// Pinball: a real table, mirrored through the middle so both teams get the same. The centre island stays the map's own.
// Each end: two high corner decks with inward ramps, a bumper triangle, two flippers with pivot blocks and slingshots. Both flanks: a shooter lane of two rails.
PLANS[6] = rnd => {
  const H = 5, S = 8, C = 28, corners = [[1, 1], [-1, -1], [1, -1], [-1, 1]], diag = rnd() < .5 ? [0, 1] : [2, 3];
  const p = {
    boxes: [], ramps: [], pads: [], towers: [], floaters: [], jets: [], bumps: [], rails: [], slings: [], pivots: [], legs: [], spawns: [], open: [], diag,
    ends: [[22, -8], [-22, 8]], hills: [[0, 35], [0, -35], [20, 8], [-20, -8]],
    lane: {w: 5.6, d: 1.2, y: 4.1, at: a => [Math.sin(a) * 16, 14.2]}
  };
  const lookOff = rnd() < .5;
  corners.forEach(([sx, sz], i) => {
    const look = diag.includes(i) || lookOff, x = C * sx, z = C * sz;
    p.boxes.push([x, z, S, S, 0, H]);
    if (look) p.boxes.push([(C + S / 2 - 1.5) * sx, (C + S / 2 - 1.5) * sz, 3, 3, H, 1.2]);
    p.towers.push({x, z, h: H, S, i, sx, sz, look}); p.spawns.push([x, z, H]);
    p.ramps.push(['z', sz * 14, sz * (C - S / 2), x - 2, x + 2, H]);
    p.open.push([x, sz * 12, 3]);
  });
  // bumper triangle at each end, with a ramp up from the middle
  for (const s of [1, -1]) for (const [x, z, h] of [[0, 24, 3.5], [-9, 19, 4], [9, 19, 4]]) {
    const X = s * x, Z = s * z, q = 2.2;
    p.boxes.push([X, Z, 4.4, 4.4, 0, h]); p.bumps.push([X, Z, 4.4, h]); p.spawns.push([X, Z, h]);
    p.ramps.push(['z', Z - s * (h === 4 ? 6.8 : q + 2 * h), Z - s * q, X - 1.6, X + 1.6, h]);
  }
  // shooter lanes: two long rails on each flank
  for (const sx of [1, -1]) for (const x of [32, 35.2]) {
    p.boxes.push([sx * x, 0, 1.1, 20, 0, 1.6]); p.rails.push([sx * x, 0, 1.1, 20, 1.6]);
    p.open.push([sx * 33.6, 0, 2.4]);
  }
  // flippers at both ends, sloping up to the outer pivot, slingshots just in front of them
  for (const sz of [1, -1]) for (const sx of [1, -1]) {
    const c0 = sz * 30, c1 = sz * 33, px = sx * 20, pz = sz * 31.5, slx = sx * 8, slz = sz * 27;
    p.ramps.push(['x', sx * 9, sx * 18.4, Math.min(c0, c1), Math.max(c0, c1), 1.8]);
    p.boxes.push([px, pz, 3.2, 3.2, 0, 1.8]); p.pivots.push([px, pz, 3.2, 1.8]);
    p.boxes.push([slx, slz, 2.4, 2.4, 0, 1.4]); p.slings.push([slx, slz, 2.4, 1.4]);
    p.open.push([sx * 7, sz * 31.5, 2.6], [slx, slz, 2.4]);
  }
  // portal decks stay, plus the other diagonal so there are four high decks
  for (const [x, z] of [[-16, 16], [16, -16], [16, 16], [-16, -16]]) {
    p.boxes.push([x, z, 6, 6, 5.5, .5]); p.floaters.push([x, z, 6]);
    for (const dx of [2.6, -2.6]) for (const dz of [2.6, -2.6]) { p.boxes.push([x + dx, z + dz, .28, .28, 0, 5.5]); p.legs.push([x + dx, z + dz]); }
  }
  p.pads.push([0, 11, 0, -1, 15, 7, 0], [0, -11, 0, 1, 15, 7, 0], [-10, 10, -.7071, .7071, 18, 7, 1], [10, -10, .7071, -.7071, 18, 7, 2], [10, 10, .7071, .7071, 18, 7, 3], [-10, -10, -.7071, -.7071, 18, 7, 4]);
  for (const s of [1, -1]) p.spawns.push([s * 33.6, s * 6], [s * 6, s * -34], [s * 18, s * 4], [s * 4, s * 18], [s * -14, s * 8], [s * 24, s * -18]);
  for (const [x, z] of p.ends) p.open.push([x, z, 3]);
  for (const [x, z] of p.hills) p.open.push([x, z, 3.4]);
  for (const q of p.pads) p.open.push([q[0], q[1], 3]);
  return p;
};
// Kitchen: two long L-shaped worktops on opposite corners, drawer stairs up from the floor, open middle round the stove
PLANS[7] = rnd => {
  const H = 5, W = 7, OUT = 38, ARM = 28, corners = [[-1, 1], [1, -1]], diag = [2, 3];
  const p = {
    boxes: [], ramps: [], pads: [], towers: [], floaters: [], jets: [], stools: [], spawns: [], open: [], diag,
    ends: [[0, 24], [0, -24]], hills: [[24, 0], [-24, 0]],
    lane: {w: 5, d: 5, y: 5.7, at: a => [Math.sin(a) * 12, 0]}
  };
  corners.forEach(([sx, sz], k) => {
    const i = diag[k], zc = sz * (OUT - W / 2), xc = sx * (OUT - W / 2);
    p.boxes.push([sx * (OUT - ARM / 2), zc, ARM, W, 0, H], [xc, sz * (OUT - ARM / 2), W, ARM, 0, H]);
    const tip0 = sx * (OUT - ARM), tip1 = sx * (OUT - ARM + 6), xa = Math.min(tip0, tip1), xb = Math.max(tip0, tip1);
    const end0 = sz * (OUT - ARM), end1 = sz * (OUT - ARM + 6), za = Math.min(end0, end1), zb = Math.max(end0, end1);
    p.ramps.push(['z', sz * 18, sz * (OUT - W + 1), xa, xb, H], ['x', sx * 18, sx * (OUT - W + 1), za, zb, H]);
    for (let n = 1; n <= 4; n++) {
      const h = n * 1.1, d = 1.6, inn = OUT - W - d / 2 - d * (4 - n);
      p.boxes.push([sx * 22, sz * inn, 2.4, d, 0, h], [sx * inn, sz * 22, d, 2.4, 0, h]);
    }
    p.pads.push([sx * 25.5, sz * 25.5, sx, 0, 18, 8, k + 1]); // one pad in the corner, aimed at the side worktop
    p.floaters.push([sx * (OUT - ARM / 2), zc, H], [xc, sz * (OUT - ARM / 2), H]);
    p.boxes.push([xc + sx * (W / 2 - 1.5), zc + sz * (W / 2 - 1.5), 3, 3, H, 1.2]);
    p.towers.push({x: xc, z: zc, h: H, S: W, i, sx, sz, look: true});
    p.spawns.push([xc, zc, H], [sx * 22, zc, H], [xc, sz * 22, H], [sx * 8, sz * -24], [sx * 4, sz * 22], [sx * 26, sz * -20]);
    for (const t of [16, 20, 24, 28]) p.open.push([sx * t, sz * (OUT - W - 5), 2.6], [sx * (OUT - W - 5), sz * t, 2.6]);
    p.open.push([sx * 25.5, sz * 25.5, 3], [sx * 2, zc, 3], [xc, sz * 2, 3], [sx * 13, sz * 16, 3], [sx * 16, sz * 13, 3], [sx * 8, sz * -24, 2.4], [sx * 4, sz * 22, 2.4], [sx * 26, sz * -20, 2.4]);
  });
  p.pads.push([0, 11, 0, -1, 15, 7, 0], [0, -11, 0, 1, 15, 7, 0]);
  for (const s of [1, -1]) p.open.push([s * 9, s * 6, 3.2], [s * 6, s * 9, 3.2], [s * 9, s * -6, 3.2], [s * 6, s * -9, 3.2]);
  for (const s of [1, -1]) p.boxes.push([s * 33, s * 14, 5, 6, 0, 2.4], [s * 29.4, s * 14, 2.2, 2.2, 0, 1.2]); // a toaster with a step, on the open side of the floor. Its slices: TOAST
  // in front of the fridge and the freezer nothing stands: the ice cubes come out there, and the door swings round from (31, 38) to (31, 27), with room for a player beside it
  for (let x = 18; x <= 33; x += 2.5) for (let z = 25; z <= 38; z += 2.6) if (x > 31 || Math.hypot(x - 31, z - 38.4) < 13.5) for (const s of [1, -1]) p.open.push([s * x, s * z, 2]);
  const first = rnd() < .5 ? 0 : 1, both = rnd() < .6;
  for (const k of [0, 1]) {
    if (k === first || both) {
      const a = 17 + rnd() * 2, b = 7 + rnd() * 2;
      for (const s of [1, -1]) {
        const x = s * (k ? b : a), z = s * (k ? a : b);
        p.stools.push([x, z]); p.boxes.push([x, z, 2.8, 2.8, 0, 1.2]); p.floaters.push([x, z, 1.2]);
      }
    }
  }
  return p;
};
const planOf = (arena, race, rnd) => !race && PLANS[arena] ? PLANS[arena](rnd) : null;
// end of own layouts

// fixed power-up spots: [kind, x, z]. Same kind always on the same spot. Must match in index.html and sim.js
export const ITEM_SPOTS = [
  [['over', 11, 0], ['speed', 30, 0], ['ghost', -30, 0], ['style', -16, 16], ['shield', 16, -16]],
  [['over', 19.5, 0], ['shield', -19.5, 0], ['speed', 32, 6], ['ghost', -32, -6], ['style', -20, -12]],
  [['over', 0, 8], ['shield', 0, -8], ['speed', 27, 27], ['ghost', -27, -27], ['style', 0, -26]],
  [['over', 12, 0], ['shield', -12, 0], ['speed', 28, 14], ['ghost', -28, -14], ['style', 0, 28]],
  [['over', 0, 20], ['shield', 0, -20], ['speed', 20, 0], ['ghost', -20, 0], ['style', 12, 29]],
  [['over', 18, 12], ['shield', -18, -12], ['speed', 20, 37], ['ghost', -20, -37], ['style', -16, 12]],
  [['over', 11, 0], ['speed', 22, -8], ['ghost', -22, 8], ['style', 0, 24], ['shield', 0, -24]],
  [['over', 11, 0], ['speed', 22, 0], ['ghost', -24, 0], ['style', -16, 34], ['shield', 16, -34]],
  [['over', 11, 0], ['speed', 30, 0], ['ghost', -30, 0], ['style', 12, 17], ['shield', -12, -17]]
];
// rail race keeps the shared layout on maps with their own plan, so those rounds use the old five spots
export const ITEM_SPOTS_RACE = [
  null,
  [['over', 13.5, 0], ['speed', 30, 0], ['ghost', -30, 0], ['style', 0, 26], ['shield', 0, -26]],
  [['over', 9.5, -1.5], ['speed', 30, 0], ['ghost', -30, 0], ['style', 0, 26], ['shield', 0, -26]],
  [['over', 9.5, -1.5], ['speed', 30, 0], ['ghost', -30, 0], ['style', 0, 26], ['shield', 0, -26]],
  [['over', 11, 0], ['speed', 30, 0], ['ghost', -30, 0], ['style', 0, 26], ['shield', 0, -26]],
  [['over', 9.5, -1.5], ['speed', 30, 0], ['ghost', -30, 0], ['style', 0, 26], ['shield', 0, -26]],
  [['over', 11, 0], ['speed', 30, 0], ['ghost', -30, 0], ['style', 0, 26], ['shield', 0, -26]],
  [['over', 11, 0], ['speed', 30, 0], ['ghost', -30, 0], ['style', 0, 26], ['shield', 0, -26]],
  null
];
export const itemSpotsFor = (arena, race) => (race && ITEM_SPOTS_RACE[arena]) || ITEM_SPOTS[arena];

// shuffled cover: walls, pillars and crates get a new spot every round. Rail race keeps the old spots, so saved ghosts fit.
// This block must be the same in index.html and sim.js (tests/shuffle.test.mjs): online, both draw from the match seed right after layout().
// lane = the path of the moving platform (a runs one round), w and d its size, y its underside; keep = spots [x, z, radius] to leave open
// floor belts of the Factory: a ring past the four corner pads, and last the main line: from the big door at z -40, under the press, to the hatch at z 40.
// [x, z, w, d, dx, dz], dx and dz = the way it runs
const FACTORY_BELTS = [[21, 0, 3, 30, 0, 1], [8.5, 21, 13, 3, -1, 0], [-8.5, 21, 13, 3, -1, 0], [-21, 0, 3, 30, 0, -1], [-8.5, -21, 13, 3, 1, 0], [8.5, -21, 13, 3, 1, 0], [0, 0, 3, 80, 0, 1]];
// stamping machines over the ring, you can run through them: [x, z, 1 = the belt runs along z]
const FACTORY_STAMPS = [[21, 5, 1], [5, 21, 0], [-21, -5, 1], [-5, -21, 0]];
// the big press in the middle, [x, z, w, d, y, h]: two decks beside the main line, four posts and the crown
const FACTORY_PRESS = [[4, 0, 4, 12, 0, 2.5], [-4, 0, 4, 12, 0, 2.5], [2.5, 2.6, .9, .9, 2.5, 6.9], [-2.5, 2.6, .9, .9, 2.5, 6.9], [2.5, -2.6, .9, .9, 2.5, 6.9], [-2.5, -2.6, .9, .9, 2.5, 6.9], [0, 0, 6, 6.2, 9.4, 1.4]];
// its head, a moving platform of w x d x h with its top at `top` when it hangs up; it comes down to the belt. On top of it there is room to ride along.
// One beat is up, down, up again: PRESS_SLOW seconds, or PRESS_FAST in a rush. A rush {from, to} (match clock) counts per slow beat, so the head never jumps.
// {up: true} = it hangs up all match, a host can turn it off
const PRESS = {w: 3.6, d: 4, h: 1.7, top: 7.5, low: 1.76}, PRESS_SLOW = 8, PRESS_FAST = 2;
function pressTop(t, rush) {
  if (rush && rush.up) return PRESS.top;
  const slot = Math.floor(t / PRESS_SLOW) * PRESS_SLOW, P = rush && slot >= rush.from && slot < rush.to ? PRESS_FAST : PRESS_SLOW, q = (t - slot) % P / P;
  const k = q < .4 ? 0 : q < .65 ? (q - .4) / .25 : q < .72 ? 1 : (1 - q) / .28;
  const low = P === PRESS_FAST && slot >= rush.box && slot < rush.box + BOX.n * PRESS_FAST ? PRESS.h + BOX.flat : PRESS.low; // on a box instead of on the belt
  return PRESS.top - (PRESS.top - low) * (q < .65 ? k * k : k * k * (3 - 2 * k));
}
// the boxes of the big event: they come in through the big door on the main line, one per fast beat, each is under the head when that comes down, and they leave flat by the hatch.
// All by the clock, so it is the same for everyone. A tall box pushes who stands in front of it, a flat one is low enough to step on
const BOX = {w: 2, flat: .5, n: 8, hit: 1.37}; // width and height, height once flat, how many, and when in its beat a box is right under the head
// start = when the event begins (match clock). The press goes fast at the next slow beat, and one slow beat later the first box is there
function boxRush(start) {
  const from = Math.ceil(start / PRESS_SLOW) * PRESS_SLOW, box = from + PRESS_SLOW;
  return {from, to: box + BOX.n * PRESS_FAST, box};
}
// what the press does this match: the host's pick ('normal', 'fast' or 'off'), and start = when the boxes come, null = no boxes
function pressPlan(pick, start) {
  if (pick === 'off') return {up: true};
  const rush = start == null ? null : boxRush(start);
  return pick === 'fast' ? {...rush, from: 0, to: Infinity} : rush;
}
// box i at time t: {z, top}, or null when it is not in the hall
function boxAt(t, rush, i) {
  if (!rush || rush.box === undefined) return null;
  const beat = t - rush.box - i * PRESS_FAST, z = (beat - BOX.hit) * BELT_V;
  if (z < -43.9 || z > 41.5) return null;
  return {z, top: beat < 0 ? BOX.w : beat >= PRESS_FAST * .65 ? BOX.flat : Math.min(BOX.w, pressTop(t, rush) - PRESS.h)};
}
// the front of a tall box b against someone at x, y, z (feet): the z it pushes them to, or null
function boxPush(b, x, y, z) {
  const deep = b.max[2] + RAD - z;
  return deep > 0 && deep < .5 && Math.abs(x - (b.min[0] + b.max[0]) / 2) < BOX.w / 2 + RAD && b.max[1] - y > .6 && y + HGT > b.min[1] ? b.max[2] + RAD + .001 : null;
}
// height of the box someone at x, y, z stands on or hangs over, else the belt: 0
function boxUnder(movers, x, y, z) {
  for (const {box, b} of movers) if (box && y > b.max[1] - .3 && x > b.min[0] - RAD && x < b.max[0] + RAD && z > b.min[2] - RAD && z < b.max[2] + RAD) return Math.max(0, b.max[1]);
  return 0;
}
// the tank column of the Battlefield: three tanks come in one after the other through the north gate, drive south on the east side of the wreck, turn round outside
// and come back on the west side, so both teams get the same. All by the clock. A tank is two boxes, hull and turret: you can jump on the hull and step up on the turret.
// lane = x of the middle of the way, v = speed, gap = seconds between two tanks, out = z where a tank is all gone behind the wall, back = when the first one returns
const TANK = {n: 3, lane: 11.1, w: 3.2, d: 6, h: 1.2, tw: 2.5, td: 3.4, th: .59, v: 6, gap: 2.2, out: 43.2, back: 15.4};
const TANK_LANES = [1, -1].map(s => [s * TANK.lane, 0, TANK.w + .6, 80]); // cover stays out of here, see COVER
// tank i at time t (match clock), from = when the event starts: {x, z}, or null when it is not on the field
function tankAt(t, from, i) {
  if (from == null) return null;
  const k = t - from - i * TANK.gap, s = k < TANK.back ? 1 : -1, z = -TANK.out + (s > 0 ? k : k - TANK.back) * TANK.v;
  return k < 0 || z > TANK.out ? null : {x: s * TANK.lane, z: s * z};
}
// someone at x, y, z (feet) in front of a hull or turret b: where it pushes them, [x, z], or null. It shoves you along and slowly off to the side.
// Close to the gate it does that sooner and faster, so nobody gets stuck between a tank and the wall
function tankPush(b, x, y, z) {
  const cx = (b.min[0] + b.max[0]) / 2, w = (b.max[0] - b.min[0]) / 2 + RAD, dir = cx > 0 ? 1 : -1, front = dir > 0 ? b.max[2] : -b.min[2], gap = z * dir - front;
  if (Math.abs(x - cx) >= w || gap <= -.5 || gap >= (front > 33 ? 3.2 : RAD) || b.max[1] - y <= .001 || y + HGT <= b.min[1]) return null;
  return [x + (x < cx ? -1 : 1) * (front > 33 ? .1 : .03), gap < RAD ? dir * (front + RAD + .001) : z];
}
// someone at x, y, z (feet) and the head b. Beside it or on top: null, the normal walls and floors do the rest. Under it: dead = pressed onto the belt,
// else where to go: down with the head while in the air, or out from under its edge when only a shoulder is caught. floor = the belt, or the top of a box
function pressOn(b, x, y, z, floor = 0) {
  const sx = x - (b.min[0] + b.max[0]) / 2, sz = z - (b.min[2] + b.max[2]) / 2, ox = Math.abs(sx) - PRESS.w / 2, oz = Math.abs(sz) - PRESS.d / 2;
  if (ox >= RAD || oz >= RAD || y >= b.min[1] || y + HGT <= b.min[1]) return null;
  if (ox > 0 || oz > 0) return ox > oz ? {x: x + Math.sign(sx) * (RAD - ox + .001), y, z} : {x, y, z: z + Math.sign(sz) * (RAD - oz + .001)};
  const ny = b.min[1] - HGT - .001;
  return ny < floor ? {dead: true} : {x, y: ny, z};
}
// bots stay out when the head is low or comes down within 1.2 s: which way to run along the belt, 0 = no need
function pressShy(t, rush, x, y, z) {
  const onBox = Math.abs(y - BOX.w) < .1;
  if (y > .8 && !onBox || Math.abs(x) > 1.9 || z > 2.9 || z < -4.5) return 0;
  for (let k = 0; k <= 1.2; k += .2) if (pressTop(t + k, rush) - PRESS.h < (onBox ? BOX.w : 0) + 2.2) return z > -.6 ? 1 : -1;
  return 0;
}
// the helicopter of the Rooftops event. It comes down on the house in the middle, waits, flies one round over the roofs and opens its floor over the middle again, so everyone drops off.
// All by the clock, t = seconds since the event began (below 0 = the warning). pad = its floor while it stands, fly = while it flies, r = the round.
// down, up, round, back, drop and gone are the moments: it stands, it lifts off, the round starts and ends, the floor opens, it is away
const HELI = {pad: 3, fly: 12.5, r: 20.5, down: 3.5, up: 11, round: 14, back: 36, drop: 37, gone: 42};
// what is solid: floor, nose and roof, each [width, height, top above the floor, how far ahead]. They never turn, so on a bend the model is a little off
const HELI_PARTS = [[4, .5, 0, 0], [2, 2.2, 1.7, 3.1], [4, .7, 3.1, 0]], HELI_HEAD = 2.4;
// one and a half turn from the middle out and back to it, so it leaves and comes back facing +x. u = 0 to 1
function heliPath(u) {
  const s = HELI.r * Math.sin(Math.PI / 2 * Math.max(0, Math.min(1, u / .25, (1 - u) / .25))), a = u * Math.PI * 3;
  return [s * Math.cos(a), s * Math.sin(a)];
}
// {x, y = its floor, z, a = where the nose points (0 = +x), wind 0 to 1, open = the floor 0 to 1, solid}, or null when it is not there
function heliAt(t) {
  const H = HELI, ease = k => k * k * (3 - 2 * k);
  if (t === null || t < -EVWARN || t >= H.gone) return null;
  const h = {t, x: 0, y: H.fly, z: 0, a: 0, wind: 1, open: Math.max(0, Math.min(1, (t - H.drop) / .4)), solid: t < H.drop};
  if (t < 0) { const u = t / EVWARN; h.x = -110 * u * u; h.y += 60 * u * u; } // down from the sky, over the tops of the city
  else if (t < H.down) h.y -= (H.fly - H.pad) * ease(t / H.down);
  else if (t < H.up) { h.y = H.pad; h.wind = Math.max(0, 1 - (t - H.down) / .8, 1 - (H.up - t) / .6); } // calm while it stands, so you can get on
  else if (t < H.round) h.y = H.pad + (H.fly - H.pad) * ease((t - H.up) / (H.round - H.up));
  else if (t < H.back) {
    const k = (t - H.round) / (H.back - H.round), q = .12, n = 2 * q * (1 - q), u = k < q ? k * k / n : k > 1 - q ? 1 - (1 - k) ** 2 / n : (k - q / 2) / (1 - q); // gets going and brakes softly
    const [x0, z0] = heliPath(Math.max(0, u - .001)), [x1, z1] = heliPath(Math.min(1, u + .001));
    [h.x, h.z] = heliPath(u); h.a = Math.atan2(z1 - z0, x1 - x0);
  } else if (t > H.drop + .5) { const u = (t - H.drop - .5) / (H.gone - H.drop - .5); h.x = 120 * u * u; h.y += 60 * u * u; }
  return h;
}
// part i of the helicopter: the middle and the top of its box, far below the floor when there is nothing to touch
function heliBox(h, i) {
  const [, , top, ahead] = HELI_PARTS[i];
  return h && h.solid ? {x: h.x + Math.cos(h.a) * ahead, y: h.y + top, z: h.z + Math.sin(h.a) * ahead} : {x: 0, y: -50, z: 0};
}
const inHeli = (h, x, y, z) => !!h && h.solid && Math.abs(x - h.x) < HELI_PARTS[0][0] / 2 + RAD && Math.abs(z - h.z) < HELI_PARTS[0][0] / 2 + RAD && y > h.y - .1 && y < h.y + HELI_HEAD;
// the helicopter went from p to q: where someone at x, y, z (feet) goes, or null. On board you go along, also while you jump.
// Under it you never get crushed or lifted through the floor: it pushes you down while you are in the air, and out to the side when it lands
function heliMove(p, q, x, y, z) {
  if (!p || !q || !p.solid || !q.solid) return null;
  if (inHeli(p, x, y, z)) {
    const c = Math.cos(q.a - p.a), s = Math.sin(q.a - p.a), dx = x - p.x, dz = z - p.z;
    return {x: q.x + dx * c - dz * s, y: q.y + (y - p.y < .001 ? 0 : y - p.y), z: q.z + dx * s + dz * c}; // feet exactly on the floor: a hair below it and a jump throws you out
  }
  for (const i of [0, 1]) {
    const [w, h] = HELI_PARTS[i], b = heliBox(q, i), low = b.y - h, side = w / 2 + RAD - Math.abs(z - b.z), room = low - y - HGT;
    if (side <= 0 || Math.abs(x - b.x) >= w / 2 + RAD || y >= low) continue;
    if (q.y < p.y && room < 1.2) return {x, y: Math.min(y, y + room - .001), z: z + (z < b.z ? -1 : 1) * Math.min(.25, side + .001), head: room < 0};
    if (room < 0) return {x, y: y + room - .001, z, head: true};
  }
  return null;
}
// its wind blows you away from it, on the roofs and in the air, but not on board. On top of it the rotor sweeps you off. null = no wind here
function heliWind(h, x, y, z, vx, vz, ground) {
  if (!h || !h.solid || inHeli(h, x, y, z)) return null;
  const dx = x - h.x, dz = z - h.z, r = Math.hypot(dx, dz), top = y - h.y - HELI_PARTS[2][2];
  const k = top > -.1 ? (top < 2 && r < 4 ? 1 : 0) : h.wind * Math.max(0, 1 - Math.max(0, h.y - .5 - y) / 10) * Math.max(0, 1 - r / 11);
  const nx = r > .01 ? dx / r : 0, nz = r > .01 ? dz / r : 1, a = (ground ? 110 : 30) * k * Math.max(0, 1 - (vx * nx + vz * nz) / 14);
  return a <= 0 || ground && a < STOP * FRIC ? null : [a * nx, a * nz]; // too weak to beat friction: stand still instead of creeping
}
// the toasters of the Kitchen: every TOAST.gap seconds, all match long, both slices of each toaster shoot up out of their slots and fall back in. Who stands on one is thrown up with it.
// Not a big event (G): it comes in every match, also next to one. All by the match clock, so it is the same for everyone. This block must be the same in index.html and sim.js (tests/toast.test.mjs)
// w, d, h = size of a slice, rest = its top while it waits, high = how far it flies up, gap = seconds from pop to pop, heat = seconds the wires glow before one, at = the middle of each slot
const TOAST = {w: 3.6, d: 1.2, h: 2.6, rest: 2.9, high: 10, gap: 20, heat: 4, at: [[33, 12.4], [33, 15.6], [-33, -12.4], [-33, -15.6]]};
// how far the slices are up at time t of the match, and their speed v. The first pop is one gap after the start. g = gravity: with less of it they fly slower, just as high
function toastAt(t, g) {
  if (t < TOAST.gap) return {up: 0, v: 0};
  const s = t % TOAST.gap, v = Math.sqrt(2 * g * TOAST.high), up = v * s - g * s * s / 2;
  return up > 0 ? {up, v: v - g * s} : {up: 0, v: 0};
}
// a flying slice b with speed v against someone at x, y, z (feet). Going up it throws up who is on top: {y, vy}, a bit faster than the slice, so you fly loose from it.
// Falling, it moves who is under it out of the way: {z}. Else null
function toastHit(b, v, x, y, z) {
  if (!v || x <= b.min[0] - RAD || x >= b.max[0] + RAD) return null;
  const mid = (b.min[2] + b.max[2]) / 2, side = z < mid ? -1 : 1, deep = TOAST.d / 2 + RAD - side * (z - mid);
  if (deep <= 0) return null;
  if (v > 0) return y > b.max[1] - .8 && y < b.max[1] + .08 ? {y: b.max[1], vy: v + 1} : null;
  const room = b.min[1] - y - HGT;
  if (y > b.max[1] - .6 || room > 4) return null;
  return {z: z + side * (room > 0 ? Math.min(deep + .001, .12) : deep + .001)};
}
// end of toasters
const COVER_WALLS = [[-14, 24, 0], [14, -24, 0], [24, 14, 1], [-24, -14, 1]], COVER_PILLARS = [[16, 0], [-16, 0], [0, 16], [0, -16]];
const COVER = [
  {mid: [-9.2, 9.2, 6], wall: [8, 1.2, 1.6], pillar: [2.5, 9], keep: [[11, 0, 3]], lane: {w: 6, d: 6, y: 5.5, at: a => [-8, Math.sin(a) * 28]}},
  {mid: [-14, 11.6, 6], wall: [6, 2, 4], pillar: [2.5, 9], crates: [[38, -20, 2.56], [-38, 22, 2.24], [6, 38, 1.92], [-37, -4, 1.76]], racePillars: [[16, 0], [-16.9, 0], [0, 16], [0, -16]], keep: [[13.5, 0, 3], [-16, 0, 3]], lane: {w: 3.2, d: 3.2, y: 0, at: a => [Math.cos(a) * 20, Math.sin(a) * 20]}},
  {mid: [-8.2, 8.2, 3.8], wall: [8, 1.2, 1.6], pillar: [2.5, 7], crates: [[8, 22, 2], [-8, -22, 2], [22, -8, 2], [-22, 8, 2]], keep: [[9.5, -1.5, 3]], flat: TANK_LANES, lane: {w: 5.4, d: 5.4, y: 0, at: () => [-8, -8]}},
  {mid: [-8.2, 8.2, 3], wall: [6, 2, 1.6], pillar: [2.5, 7], keep: [[9.5, -1.5, 3], [14, 9.2, 1.3], [-14, 9.2, 1.3], [17.5, 9.2, 1.1], [-17.5, 9.2, 1.1], [28, -5.8, 1.3], [-28, -5.8, 1.3], [31.5, -5.8, 1.1], [-31.5, -5.8, 1.1]], lane: {w: 4, d: 3, y: 7, at: a => [Math.sin(a) * 22, -6]}},
  {mid: [-9.2, 9.2, 6], wall: [8, 1.2, 1.6], pillar: [2.2, 9], keep: [[11, 0, 3]], lane: {w: 5.4, d: 3.2, y: 4.35, at: a => [Math.sin(a) * 21, Math.cos(a) * 10]}},
  {mid: [-8.2, 8.2, 3], wall: [8, 1.1, 1.15], pillar: [1.2, 8], keep: [[9.5, -1.5, 3]], lane: {w: 4.2, d: 3.2, y: 5.7, at: a => [Math.sin(a) * 20, -8 + Math.cos(a) * 6]}},
  {mid: [-9.2, 9.2, 6], wall: [8, 1.2, 1.6], pillar: [2.2, 9], keep: [[11, 0, 3], [-19.5, 9.5, 2.5], [-15, 9.5, 4], [19.5, -9.5, 2.5], [15, -9.5, 4]], lane: {w: 5.6, d: 1.2, y: 4.1, at: a => [Math.sin(a) * 16, 14.2]}},
  {mid: [-9.2, 9.2, 6], wall: [7, 1.6, 1.6], pillar: [2.5, 9], crates: [[8, 24, 2], [-8, -24, 2], [24, -8, 2], [-24, 8, 2]], keep: [[11, 0, 3]], lane: {w: 5, d: 5, y: 5.7, at: a => [Math.sin(a) * 12, 0]}},
  {mid: [-9.2, 9.2, 6], wall: [8, 1.2, 1.6], pillar: [2.2, 9], crates: [[6.5, 26.5, 2], [-6.5, -26.5, 2], [35, 12, 2], [-35, -12, 2]], racePillars: [[16, 0], [-16, 0], [4.5, 16], [-4.5, -16]], ends: [-6.5, 26], keep: [[11, 0, 3]], flat: FACTORY_BELTS, lane: {w: 4, d: 4, y: 5.5, at: a => [8 * Math.cos(a) ** 3 - 10.5 * Math.sin(a) ** 3, Math.sin(a) * 16]}}
];
// the two floor spots near the ends of the map, for an item and for King of the hill: in the middle, or beside the main line of the Factory
const floorEnds = (arena, plan) => { if (plan) return plan.ends; const [x, z] = COVER[arena].ends || [0, 26]; return [[x, z], [-x, -z]]; };
// every floor spot King of the hill may use; the map builder leaves out those that are not free
const hillSpots = (arena, plan) => [...floorEnds(arena, plan), ...plan ? plan.hills : [[26, 0], [-26, 0], [22, 22], [-22, -22]]];
// map = {boxes, ramps, pads, portals, spawns, plan} as layout() left them. Gives walls [x, z, w, d], pillars [x, z] and crates [x, z, size].
function shuffleCover(arena, race, map, rnd) {
  const o = COVER[arena], plan = map.plan, lane = plan ? plan.lane : o.lane, [long, thick, tall] = o.wall, GAP = 2.2;
  const walls = COVER_WALLS.map(([x, z, turn]) => turn ? [x, z, thick, long] : [x, z, long, thick]), pillars = COVER_PILLARS.map(p => [...p]), crates = (o.crates || []).map(p => [...p]);
  if (race) return {walls, pillars: o.racePillars ? o.racePillars.map(p => [...p]) : pillars, crates};
  // what every map has at a fixed spot: centre with its steps, high decks, side decks. Then towers, ramps (with room to run up) and the rest.
  // A map with its own layout has only the centre there; its decks have a fifth number, the underside: low cover may stand below.
  const solids = [[o.mid[0], o.mid[1], -o.mid[2], o.mid[2]]];
  if (!plan) solids.push([-19, -13, 13, 19], [13, 19, -19, -13], [-32.5, -27.5, -6, 6], [27.5, 32.5, -6, 6]);
  for (const b of map.boxes) if (b.max[1] > .3) solids.push([b.min[0], b.max[0], b.min[2], b.max[2], plan ? b.min[1] : 0]);
  for (const r of map.ramps) {
    const up = Math.sign(r.a1 - r.a0), lo = Math.min(r.a0 - up * 1.5, r.a1), hi = Math.max(r.a0 - up * 1.5, r.a1);
    solids.push(r.axis === 'x' ? [lo, hi, r.c0, r.c1] : [r.c0, r.c1, lo, hi]);
  }
  // open spots: portals and the way out of them, items, jump pads, floor spawns, and in front of the side vents of the dock
  const open = [...floorEnds(arena, plan).map(p => [...p, 3]), ...map.portals.filter(p => p.y < 1).flatMap(p => [5, 4, 3].map((r, i) => [p.x + p.nx * i * 5, p.z + p.nz * i * 5, r])), ...o.keep, ...map.pads.map(p => [p.x, p.z, 3]), ...map.spawns.filter(s => !s[2]).map(s => [s[0], s[1], 2]), ...itemSpotsFor(arena, race).map(([, x, z]) => [x, z, 3])];
  if (plan) open.push(...plan.open);
  else if (arena === 4) for (const x of [19, 21, 23, 25]) for (const z of [3.9, -3.9]) open.push([x, z, 2.2], [-x, z, 2.2]);
  const free = (x, z, w, d, h) => {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    const far = (px, pz) => Math.hypot(Math.max(x0 - px, 0, px - x1), Math.max(z0 - pz, 0, pz - z1));
    const hits = (cx, cz, hw, hd) => x0 < cx + hw && x1 > cx - hw && z0 < cz + hd && z1 > cz - hd;
    if (Math.max(-x0, x1, -z0, z1) > 36) return false;
    if (solids.some(s => !(h + 2 <= s[4]) && x0 < s[1] + GAP && x1 > s[0] - GAP && z0 < s[3] + GAP && z1 > s[2] - GAP)) return false;
    if (open.some(([px, pz, r]) => far(px, pz) < r)) return false;
    // floor spots of King of the hill
    if (hillSpots(arena, plan).some(([hx, hz]) => hits(hx, hz, 4.2, 3.2))) return false;
    // jump pad flights (gravity 24): nothing to bump into on the way
    for (const p of map.pads) for (let t = .05; t < p.vy / 12; t += .05) if (p.vy * t - 12 * t * t < h + .3 && far(p.x + p.dx * p.push * t, p.z + p.dz * p.push * t) < .9) return false;
    // conveyor belts and the way of the tanks stay free, with a little room beside them
    if (o.flat && o.flat.some(([bx, bz, bw, bd]) => hits(bx, bz, bw / 2 + .8, bd / 2 + .8))) return false;
    // moving platform, with headroom for whoever stands under it
    if (h + 2 > lane.y) for (let i = 0; i < 128; i++) { const [mx, mz] = lane.at(i / 128 * Math.PI * 2); if (hits(mx, mz, lane.w / 2 + 1.4, lane.d / 2 + 1.4)) return false; }
    return true;
  };
  // each group is spread over the four quarters of the map, so no side ends up empty
  const place = (list, h, reach, size) => {
    const first = Math.floor(rnd() * 4), got = [];
    list.forEach((s, i) => {
      const q = (first + i) % 4, sx = q % 2 ? -1 : 1, sz = q === 0 || q === 3 ? 1 : -1;
      for (let n = 0; n < 400; n++) {
        const [w, d] = size(s, rnd), any = n > 200, x = Math.round(rnd() * reach * 4) / 4 * (any && rnd() < .5 ? -sx : sx), z = Math.round(rnd() * reach * 4) / 4 * (any && rnd() < .5 ? -sz : sz);
        if (!free(x, z, w, d, h)) continue;
        s[0] = x; s[1] = z; if (s.length > 3) { s[2] = w; s[3] = d; }
        solids.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2]);
        got.push(s);
        return; // with no room at all, this one is left out for the round
      }
    });
    return got;
  };
  return {
    walls: place(walls, tall, 35, (s, r) => r() < .5 ? [long, thick] : [thick, long]),
    pillars: place(pillars, o.pillar[1], 30, () => [o.pillar[0], o.pillar[0]]),
    crates: place(crates, 3.2, 35, s => [s[2], s[2]])
  };
}
// the fridge event of the Kitchen: the fridge (25, 40) and the freezer (-25, -40) open, ice cubes slide out over the floor and stay where they stop, as cover.
// Four to each side, big ones to hide behind and low ones to ride on. All by the clock, so it is the same for everyone. w and h of each pair of cubes, speed at the door,
// when the first pair comes and how long until the next one, and room for a player (1.1 wide) beside every lane and between cubes that lie still
const ICE = {size: [[2.2, 2.2], [1.8, 1.2], [2.2, 2.2], [1.8, 1.2]], v: 14, first: 1.8, gap: 1.3, room: 1.35};
// where they slide: for each cube {x0, z0, x1, z1} or null when a round has no room for it. Even ones start at the fridge, odd ones do the same turned round.
// Looked up in the finished map, so walls, pillars and small stuff are never in the way, and nothing useful ends up under a cube
function iceLanes(arena, seed, map) {
  const rnd = propDice((seed ^ 0x1cec0be5) >>> 0), lanes = ICE.size.flatMap(() => [null, null]), plan = map.plan, rests = []; let last = 99;
  const solids = map.boxes.filter(b => !b.mover && b.max[1] > .3 && b.min[1] < 4 && Math.max(Math.abs(b.min[0]), Math.abs(b.max[0]), Math.abs(b.min[2]), Math.abs(b.max[2])) < 39.9);
  for (const m of [1, -1]) solids.push(doorBox(m));
  const open = [...map.pads.map(p => [p.x, p.z, 3]), ...map.spawns.filter(s => !s[2]).map(s => [s[0], s[1], 2.4]), ...floorEnds(arena, plan).map(p => [...p, 3]), ...itemSpotsFor(arena, false).map(([, x, z]) => [x, z, 3]), ...map.portals.filter(p => p.y < 1).map(p => [p.x + p.nx * 2, p.z + p.nz * 2, 4])];
  const clear = (x, z, q) => !solids.some(b => x + q > b.min[0] && x - q < b.max[0] && z + q > b.min[2] && z - q < b.max[2]) && !map.ramps.some(r => onRamp(r, x, z, q, q)) && !rests.some(r => Math.abs(x - r.x) < q + r.q && Math.abs(z - r.z) < q + r.q);
  const stay = (x, z, half, h) => {
    const far = (px, pz) => Math.hypot(Math.max(0, Math.abs(x - px) - half), Math.max(0, Math.abs(z - pz) - half));
    if ([1, -1].some(m => { const {min, max} = doorBox(m); return Math.max(min[0] - x, x - max[0], min[2] - z, z - max[2]) < half + 2.6; })) return false; // no narrow slot beside an open door
    if (open.some(([px, pz, r]) => far(px, pz) < r) || hillSpots(arena, plan).some(([hx, hz]) => Math.abs(x - hx) < half + 4.2 && Math.abs(z - hz) < half + 3.2)) return false;
    for (const p of map.pads) for (let t = .05; t < p.vy / 12; t += .05) if (p.vy * t - 12 * t * t < h + .3 && far(p.x + p.dx * p.push * t, p.z + p.dz * p.push * t) < .9) return false;
    return true;
  };
  // far ones go first, so a later cube never has to pass one that lies there
  ICE.size.forEach(([w, h], k) => {
    const half = w / 2, q = half + ICE.room;
    for (let n = 0; n < 2400; n++) { // first out in the open near the stove, then anywhere, then shorter
      const x0 = 20 + half + rnd() * (8.4 - w), z0 = 42.4, x1 = Math.round((rnd() * 40 - 4) * 4) / 4, z1 = Math.round((7.5 + rnd() * (n < 800 ? 15 : 25)) * 4) / 4, L = Math.hypot(x1 - x0, z1 - z0);
      if (L < [24, 17, 12, 8][k] - (n < 1500 ? 0 : 6) || L > last) continue;
      const ok = m => {
        if (!stay(m * x1, m * z1, half, h)) return false;
        for (let i = 0, N = Math.ceil(L * 2); i <= N; i++) if (!clear(m * (x0 + (x1 - x0) * i / N), m * (z0 + (z1 - z0) * i / N), q)) return false;
        return true;
      };
      if (!ok(1) || !ok(-1)) continue;
      [1, -1].forEach((m, i) => { lanes[2 * k + i] = {x0: m * x0, z0: m * z0, x1: m * x1, z1: m * z1}; rests.push({x: m * x1, z: m * z1, q: half}); });
      last = L; return;
    }
  });
  return lanes;
}
// the doors: w wide, d thick, h high, hinge at (x, z) on the front edge of the fridge, and turned round for the freezer. They open in `swing` seconds to a right angle and stay like that.
// Shut and open they are plain boxes (movers). On the way doorPush() takes players along and doorRay() stops beams
const FDOOR = {w: 11.5, d: .8, h: 13.75, x: 31, z: 38.4, swing: 1.6};
// how far it is open t seconds after the event began, in radians
function doorAng(t) { const u = Math.max(0, Math.min(1, t / FDOOR.swing)); return u * u * (3 - 2 * u) * Math.PI / 2; }
// middle of the shut or the open door of side m (1 fridge, -1 freezer)
const doorAt = (m, open) => open ? [m * (FDOOR.x + FDOOR.d / 2), m * (FDOOR.z - FDOOR.w / 2)] : [m * (FDOOR.x - FDOOR.w / 2), m * (FDOOR.z - FDOOR.d / 2)];
// the hitbox of the open door
function doorBox(m) { const [x, z] = doorAt(m, true); return {min: [x - FDOOR.d / 2, 0, z - FDOOR.w / 2], max: [x + FDOOR.d / 2, FDOOR.h, z + FDOOR.w / 2]}; }
// the mover of a door: open = the one for the open door, else the shut one. t = seconds since the event began, null = no event. The one that is not needed waits under the floor
function doorMove(m, open, t) { const a = t == null ? 0 : doorAng(t), [x, z] = doorAt(m, open); return {x, y: open ? a >= Math.PI / 2 ? FDOOR.h : -50 : a ? -50 : FDOOR.h, z}; }
// a door on its way, open by a, against someone at x, y, z (feet): where it pushes them, or null
function doorPush(a, m, x, y, z) {
  if (y > FDOOR.h) return null;
  const c = Math.cos(a), k = Math.sin(a), dx = x * m - FDOOR.x, dz = z * m - FDOOR.z, along = -c * dx - k * dz, out = k * dx - c * dz, R = RAD * (c + k);
  if (along <= -R || along >= FDOOR.w + R || out <= -R || out >= FDOOR.d + R) return null;
  const f = FDOOR.d + R - out, b = out + R, tip = FDOOR.w + R - along, v = Math.min(f, b, tip) + .001;
  const [px, pz] = tip < f && tip < b ? [-c * v, -k * v] : f <= b ? [k * v, -c * v] : [-k * v, c * v];
  return {x: x + m * px, z: z + m * pz};
}
// how far along a beam a door on its way is, Infinity = not hit
function doorRay(o, d, a) {
  let best = Infinity;
  const c = Math.cos(a), k = Math.sin(a);
  for (const m of [1, -1]) {
    const x = o.x * m - FDOOR.x, z = o.z * m - FDOOR.z, vx = d.x * m, vz = d.z * m;
    best = Math.min(best, rayBox({x: -c * x - k * z, y: o.y, z: k * x - c * z}, {x: -c * vx - k * vz, y: d.y, z: k * vx - c * vz}, {min: [0, 0, 0], max: [FDOOR.w, FDOOR.h, FDOOR.d]}));
  }
  return best;
}
const iceSize = i => ICE.size[i >> 1];
// top and middle of cube i, t seconds after the event began: fast out of the door, slower and slower. Before that it waits under the floor
function iceAt(lane, i, t) {
  if (!lane) return {x: 0, y: -50, z: 0};
  const T = 2 * Math.hypot(lane.x1 - lane.x0, lane.z1 - lane.z0) / ICE.v, u = (t - ICE.first - (i >> 1) * ICE.gap) / T;
  const s = u >= 1 ? 1 : u > 0 ? 1 - (1 - u) * (1 - u) : 0;
  return {x: lane.x0 + (lane.x1 - lane.x0) * s, y: u > 0 ? iceSize(i)[1] : -50, z: lane.z0 + (lane.z1 - lane.z0) * s};
}
// a cube b that just slid by dx, dz against someone at x, y, z (feet): where it pushes them, or null
function icePush(b, dx, dz, x, y, z) {
  if (!dx && !dz || b.max[1] - y <= .6 || y + HGT <= b.min[1]) return null;
  const inX = Math.min(x - b.min[0], b.max[0] - x) + RAD, inZ = Math.min(z - b.min[2], b.max[2] - z) + RAD;
  if (inX <= 0 || inZ <= 0) return null;
  const px = !dx ? 9 : dx > 0 ? b.max[0] + RAD - x : x - b.min[0] + RAD, pz = !dz ? 9 : dz > 0 ? b.max[2] + RAD - z : z - b.min[2] + RAD;
  if (Math.min(px, pz) >= .5) return null;
  return px < pz ? {x: x + Math.sign(dx) * (px + .001), z} : {x, z: z + Math.sign(dz) * (pz + .001)};
}
// bots stroll to random spots: leave out the ones where a cube will lie or a door will stand
const iceFree = (lanes, p) => ![1, -1].some(m => { const {min, max} = doorBox(m); return p.x > min[0] - 1.2 && p.x < max[0] + 1.2 && p.z > min[2] - 1.2 && p.z < max[2] + 1.2; }) && !lanes.some((l, i) => l && Math.max(Math.abs(p.x - l.x1), Math.abs(p.z - l.z1)) < iceSize(i)[0] / 2 + 1.2);
// end of shuffled cover
// loose props: a few themed solids on the floor, new spots every round. Rail race keeps none, so saved ghosts fit.
// Own dice, so shuffleCover, plans, waypoints and the match keep the same numbers. Same block in index.html and sim.js.
function propDice(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function scatterProps(arena, mode, seed, map) {
  if (mode === 5) return [];
  const rnd = propDice((seed ^ 0x9e3779b1 ^ arena * 7919) >>> 0), team = mode === 1 || mode === 2, GAP = 2.2;
  const nOf = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const bag = [];
  const add = (kind, n, w, d, h, lie) => { for (let i = 0; i < n; i++) bag.push({kind, w, d, h, lie: !!lie}); };
  if (arena === 0) { add('holo', nOf(3, 4), 1.6, 1.6, 1.2); add('slab', 2, 2.4, 1.2, .8, 1); add('crystal', 2, 1.2, 1.2, 1.4); }
  else if (arena === 1) {
    add('abc', nOf(2, 3), 1.6, 1.6, 1.6);
    const np = nOf(3, 4), up = Math.round(np / 2);
    for (let i = 0; i < np; i++) bag.push(i < up ? {kind: 'pencil', w: .7, d: .7, h: 2.6, lie: false} : {kind: 'pencil', w: 3.2, d: .8, h: .8, lie: true});
    add('ball', 2, 1.8, 1.8, 2.2);
  } else if (arena === 2) { add('ammo', 3, 1.6, 1.6, 1.6); add('drum', 2, 1.4, 1.4, 1.6); add('bags', 2, 2, 1.2, 1); add('rubble', 2, 1.6, 1.6, .8, 1); }
  else if (arena === 3) { add('crate', 3, 1.6, 1.6, 1.6); add('vent', 2, 1.8, 1.8, 1.2); add('pipe', 2, 2.8, .8, .8, 1); add('reel', nOf(1, 2), 1.6, 1.6, 1.2); }
  else if (arena === 4) { add('cargo', 3, 1.8, 1.8, 1.8); add('can', 2, 1.2, 1.2, 1.8); add('bottle', 2, 2.4, .8, .8, 1); add('boxcar', 1, 3, 1.6, 1.6); }
  else if (arena === 5) { add('cone', 4, .8, .8, 1); add('sbox', 3, 2, 1.2, .8, 1); add('rail', nOf(1, 2), 3, .6, .8, 1); add('mramp', 2, 2, 1.6, 1); }
  else if (arena === 6) { add('bump', 3, 1.8, 1.8, 1.2); add('pegs', 3, 1.2, 1.2, 1.4); add('pinball', nOf(2, 3), 1.4, 1.4, 1.4); add('drop', 2, 2.4, .6, 1.4); }
  else if (arena === 7) { add('mug', 3, 1.4, 1.4, 1.6); add('tin', 2, 1.2, 1.2, 1.6); add('carton', 2, 1.4, 1.4, 2); add('spoon', 2, 3, .8, .8, 1); }
  else { add('pallet', 3, 2, 1.6, 1.2); add('drum', 2, 1.4, 1.4, 1.6); add('crate', 2, 1.5, 1.5, 1.5); add('pipe', 2, 3, .8, .8, 1); }
  const o = COVER[arena], plan = map.plan, lane = plan ? plan.lane : o.lane;
  const solids = [];
  for (const b of map.boxes) if (!b.mover && b.max[1] > .3) solids.push([b.min[0], b.max[0], b.min[2], b.max[2]]);
  for (const r of map.ramps) {
    const up = Math.sign(r.a1 - r.a0), lo = Math.min(r.a0 - up * 1.5, r.a1), hi = Math.max(r.a0 - up * 1.5, r.a1);
    solids.push(r.axis === 'x' ? [lo, hi, r.c0, r.c1] : [r.c0, r.c1, lo, hi]);
  }
  const open = [...floorEnds(arena, plan).map(p => [...p, 3]), ...map.portals.filter(p => p.y < 1).flatMap(p => [5, 4, 3].map((r, i) => [p.x + p.nx * i * 5, p.z + p.nz * i * 5, r])), ...o.keep, ...map.pads.map(p => [p.x, p.z, 3]), ...map.spawns.filter(s => !s[2]).map(s => [s[0], s[1], 2]), ...itemSpotsFor(arena, false).map(([, x, z]) => [x, z, 3])];
  if (plan) open.push(...plan.open);
  else if (arena === 4) for (const x of [19, 21, 23, 25]) for (const z of [3.9, -3.9]) open.push([x, z, 2.2], [-x, z, 2.2]);
  if (arena === 8) open.push([0, 0, 8], [4.2, 11, 4], [-4.2, -11, 4], [4.2, -11, 4], [-4.2, 11, 4]);
  const rare = map.rareSpot || {x: 0, z: 0};
  const gap2 = (a, b) => Math.max(a[0] - b[1], b[0] - a[1], a[2] - b[3], b[2] - a[3]);
  const free = (x, z, w, d, h) => {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    const far = (px, pz) => Math.hypot(Math.max(x0 - px, 0, px - x1), Math.max(z0 - pz, 0, pz - z1));
    const hits = (cx, cz, hw, hd) => x0 < cx + hw && x1 > cx - hw && z0 < cz + hd && z1 > cz - hd;
    if (Math.max(-x0, x1, -z0, z1) > 36) return false;
    if (surfaceTop(map.boxes, map.ramps, x, z) !== 0) return false;
    for (const [cx, cz] of [[x0, z0], [x0, z1], [x1, z0], [x1, z1]]) if (surfaceTop(map.boxes, map.ramps, cx, cz) !== 0) return false;
    if (map.ramps.some(r => onRamp(r, x, z, w / 2, d / 2))) return false;
    if (solids.some(s => x0 < s[1] + GAP && x1 > s[0] - GAP && z0 < s[3] + GAP && z1 > s[2] - GAP)) return false;
    if (open.some(([px, pz, r]) => far(px, pz) < r)) return false;
    if (itemSpotsFor(arena, false).some(([, px, pz]) => far(px, pz) < 3)) return false;
    if (far(rare.x, rare.z) < RARE_EXCL) return false;
    if (hillSpots(arena, plan).some(([hx, hz]) => hits(hx, hz, 4.2, 3.2))) return false;
    for (const t of map.towers || []) if (gap2([x0, x1, z0, z1], [t.x - t.S / 2, t.x + t.S / 2, t.z - t.S / 2, t.z + t.S / 2]) < 3) return false;
    for (const p of map.pads) for (let t = .05; t < p.vy / 12; t += .05) if (p.vy * t - 12 * t * t < h + .3 && far(p.x + p.dx * p.push * t, p.z + p.dz * p.push * t) < .9) return false;
    if (o.flat && o.flat.some(([bx, bz, bw, bd]) => hits(bx, bz, bw / 2 + .8, bd / 2 + .8))) return false;
    if (h + 2 > lane.y) for (let i = 0; i < 128; i++) { const [mx, mz] = lane.at(i / 128 * Math.PI * 2); if (hits(mx, mz, lane.w / 2 + 1.4, lane.d / 2 + 1.4)) return false; }
    for (const j of map.jets || []) for (let k = 0; k < 9; k++) if (far(j.x + j.nx * k, j.z + (j.nz || 0) * k) < 2.2) return false;
    return true;
  };
  const put = (p, x, z, w, d) => {
    solids.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2]);
    return {kind: p.kind, x, z, w, d, h: p.h, lie: p.lie};
  };
  const got = [], first = Math.floor(rnd() * 4);
  bag.forEach((p, i) => {
    const q = (first + i) % 4, sx = q % 2 ? -1 : 1, sz = q === 0 || q === 3 ? 1 : -1;
    for (let n = 0; n < 400; n++) {
      let w = p.w, d = p.d;
      if (p.lie && rnd() < .5) { w = p.d; d = p.w; }
      const any = n > 200, x = Math.round(rnd() * 34 * 4) / 4 * (any && rnd() < .5 ? -sx : sx), z = Math.round(rnd() * 34 * 4) / 4 * (any && rnd() < .5 ? -sz : sz);
      if (!free(x, z, w, d, p.h)) continue;
      if (team) {
        if (!free(-x, -z, w, d, p.h)) continue;
        if (gap2([x - w / 2, x + w / 2, z - d / 2, z + d / 2], [-x - w / 2, -x + w / 2, -z - d / 2, -z + d / 2]) < GAP) continue;
        got.push(put(p, x, z, w, d), put(p, -x, -z, w, d));
      } else got.push(put(p, x, z, w, d));
      return;
    }
  });
  return got;
}
// end of loose props
// a hill with a gap in the middle has a deck on both sides, `beside` from the centre: bots stand on the one they are nearest to
const hillSide = (h, x) => h.beside ? (x < h.x ? -h.beside : h.beside) : 0;

export function buildMap({seed = 1, arena = 0, mode = 0} = {}) {
  const rng = mulberry32(seed >>> 0);
  const boxes = [{min: [-42, -2, -42], max: [42, 0, 42], x: 0, z: 0, w: 84, d: 84, y: -2, h: 2}];
  const ramps = [], pads = [], portals = [], spawns = [], floaters = [], towers = [], movers = [], items = [], vents = [], jets = [], belts = [];
  const addBox = (x, z, w, d, y, h) => { const b = box(x, z, w, d, y, h); boxes.push(b); return b; };
  const solid = (x, z, w, d, y, h) => addBox(x, z, w, d, y, h);
  const addRamp = (axis, a0, a1, c0, c1, h) => { ramps.push({axis, a0, a1, c0, c1, h}); };
  const addPad = (x, z, dx, dz, vy, push) => { pads.push({x, z, dx, dz, vy, push}); };
  const addPortal = (x, z, nx, nz, y) => { portals.push({x, y, z, nx, nz}); };
  const addFloat = (x, z, w, d, top) => { addBox(x, z, w, d, top - .5, .5); floaters.push({x, z, top}); };
  const heli = arena === 3 && mode < 5 ? {start: null, now: null} : null; // the Rooftops: start = second of the match clock at which its event begins, now = where the helicopter is, see heliAt()
  const column = {from: null}; // the Battlefield: second of the match clock at which the tanks come, null = never, see tankAt()
  const line = {rush: null, toast: false, g: G}; // the Factory: {from, to} on the match clock makes the press fast, with box also boxes, see boxRush(). The Kitchen: toast = the toasters run (in a match), g = gravity
  const ice = {start: null, lanes: [], ang: 0}; // the Kitchen: when the fridge opens (match clock, null = never) and where the ice cubes slide, see iceLanes()
  const addMover = (w, d, h, fn) => {
    const cur = fn(0);
    const b = {min: [cur.x - w / 2, cur.y - h, cur.z - d / 2], max: [cur.x + w / 2, cur.y, cur.z + d / 2]};
    b.mover = true;
    boxes.push(b);
    movers.push({b, fn, w, d, h, last: {...cur}, cur: {...cur}});
  };

  let plan = null; // the map's own layout, see PLANS
  const layout = (o = {}) => {
    plan = planOf(arena, mode === 5, rng);
    if (plan) {
      for (const b of plan.boxes) addBox(...b);
      for (const r of plan.ramps) addRamp(...r);
      for (const p of plan.pads) addPad(...p);
      for (const [x, z, top] of plan.floaters) floaters.push({x, z, top});
      towers.push(...plan.towers); towers.diag = plan.diag; jets.push(...plan.jets); spawns.push(...plan.spawns);
      for (const p of portalSpots(arena, false)) addPortal(...p);
      return;
    }
    const corners = [[1, 1, 'x'], [-1, -1, 'x'], [1, -1, 'z'], [-1, 1, 'z']];
    const diag = rng() < .5 ? [0, 1] : [2, 3], pick = new Set(diag), n = 2 + Math.floor(rng() * 3);
    const rest = [0, 1, 2, 3].filter(i => !pick.has(i)).sort(() => rng() - .5);
    while (pick.size < n) pick.add(rest.pop());
    corners.forEach(([sx, sz, ax], i) => {
      const cx = 28 * sx, cz = 28 * sz;
      if (!pick.has(i)) { if (o.extra) o.extra(cx, cz, sx, sz); return; }
      const S = 8 + Math.floor(rng() * 4), hr = rng(), h = mode === 5 ? 4 + Math.floor(hr * 3) : 3 + Math.floor(hr * 5), q = S / 2, Lr = 2 * h;
      const lo = 22.6 + q, hi = 37.5 - q, at = () => rng() < .25 ? 40 - q : lo + rng() * (hi - lo);
      const tx = sx * at(), tz = sz * at();
      addBox(tx, tz, S, S, 0, h);
      const fa = ax === 'x' ? Math.abs(tx) - q : Math.abs(tz) - q, fc = ax === 'x' ? Math.abs(tz) - q : Math.abs(tx) - q;
      // a tower against the outer wall: its ramp stays 2 off that wall, so you can walk past (rail race keeps the old spots for saved ghosts)
      const off = Math.min(.5 + rng() * (S - 5), mode === 5 ? S : 34 - fc), sc = ax === 'x' ? sz : sx, sg = ax === 'x' ? sx : sz;
      const k0 = Math.min((fc + off) * sc, (fc + off + 4) * sc), k1 = Math.max((fc + off) * sc, (fc + off + 4) * sc);
      addRamp(ax, sg * (fa - Lr), sg * fa, k0, k1, h);
      addPad(20 * sx, 20 * sz, sx * .7071, sz * .7071, 18, 9);
      const look = mode === 5 ? i < 2 : rng() < .5;
      if (look) addBox(tx + sx * (q - 1.5), tz + sz * (q - 1.5), 3, 3, h, 1.2);
      towers.push({x: tx, z: tz, h, S, i, sx, sz, look});
      spawns.push([tx, tz, h]);
    });
    towers.diag = diag;
    const mc = o.mesa ?? 10, mq = 3, mh = 2;
    for (const s of [1, -1]) {
      const x = s * mc, z = s * mc;
      addBox(x, z, mq * 2, mq * 2, 0, mh);
      // beside a belt (line) the ramp and the crate swap sides, so the pad in the middle stays free
      addRamp(o.line ? 'z' : 'x', s * (mc - mq - 2 * mh), s * (mc - mq), mc * s - 1.5, mc * s + 1.5, mh);
      if (o.line) addBox(s * (mc - mq - 1), z, 2, 2, 0, 1.2); else addBox(x, s * (mc - mq - 1), 2, 2, 0, 1.2);
      spawns.push([x, z, mh]);
    }
    const px = o.line || 0; // line = this far beside a belt through the middle
    addPad(px, 11, 0, -1, 15, 7); addPad(-px, -11, 0, 1, 15, 7);
    const up = mode === 5 ? 18 : 19.5; // high enough to land on the middle of the deck, not on its edge (rail race keeps the old jump)
    addPad(-10, 10, -.7071, .7071, up, 7); addPad(10, -10, .7071, -.7071, up, 7);
    for (const p of portalSpots(arena, mode === 5)) addPortal(...p);
    spawns.push(...SPAWNS.map(p => !o.line ? p : !p[0] ? [Math.sign(p[1]) * -6.5, p[1]] : Math.abs(p[0]) === 20 ? [Math.sign(p[0]) * 18.4, p[1]] : p)); // not on a belt
  };

  // walls, pillars and crates of this round; call right after layout()
  let cover;
  const shuffled = () => cover = shuffleCover(arena, mode === 5, {boxes, ramps, pads, portals, spawns, plan}, rng);
  let hill;
  let rareXZ = [0, 0], rareLift = 0;
  if (arena === 1) {
    addBox(0, -41, 84, 2, 0, 24); addBox(0, 41, 84, 2, 0, 24); addBox(-41, 0, 2, 80, 0, 24); addBox(41, 0, 2, 80, 0, 24);
    layout({mesa: 9, extra: (x, z) => solid(x, z, 5, 5, 0, 2.5)});
    const {walls, pillars, crates} = shuffled();
    addBox(0, 0, 12, 12, 3.4, .6);
    for (const [x, z] of [[5, 5], [-5, 5], [5, -5], [-5, -5]]) addBox(x, z, 1, 1, 0, 3.4);
    for (let i = 1; i <= 7; i++) addBox(6 + .8 * i - .4, 0, .8, 4, 0, 4 - .5 * i);
    addRamp('x', -14, -6, -2, 2, 4);
    pillars.forEach(([x, z]) => solid(x, z, 2.5, 2.5, 0, 9));
    walls.forEach(([x, z, w, d]) => {
      for (let i = -1; i <= 1; i++) addBox(w > d ? x + i * 2 : x, w > d ? z : z + i * 2, 2, 2, 0, 2);
      addBox(x, z, 2, 2, 2, 2);
    });
    if (!plan) {
      addFloat(-16, 16, 6, 6, 6); addFloat(16, -16, 6, 6, 6);
      for (const x of [-30, 30]) {
        addFloat(x, 0, 5, 5, 3.5);
        for (const [dx, dz] of [[2, 2], [-2, 2], [2, -2], [-2, -2]]) addBox(x + dx, dz, .4, .4, 0, 3);
      }
    }
    crates.forEach(([x, z, w]) => solid(x, z, w, w, 0, w * 1.25));
    spawns.push([0, 0, 4]);
    hill = {x: 0, z: 0, w: 12, d: 12, top: 4, ap: {x: 13.5, y: 0, z: 0}};
    addMover(3.2, 3.2, 2, t => plan ? {x: Math.cos(t * .15) * 16, y: 2, z: Math.sin(t * .15) * 16} : {x: Math.cos(t * .12) * 20, y: 2, z: Math.sin(t * .12) * 20});
  } else if (arena === 2) {
    addBox(0, -41, 84, 2, 0, 8); addBox(0, 41, 84, 2, 0, 8); addBox(-41, 0, 2, 80, 0, 8); addBox(41, 0, 2, 80, 0, 8);
    layout({mesa: 13.5, extra: (x, z, sx, sz) => { addBox(x - sx * 2, z, 1.2, 7, 0, 1.6); addBox(x + sx, z + sz * 2, 2, 2, 0, 2); addBox(x + sx * 1.5, z - sz * 1.5, 2, 2, 0, 2); }});
    const {walls, pillars, crates} = shuffled();
    addBox(0, 0, 10, 6, 0, 2.5);
    addBox(0, 3.4, 10.4, .8, 0, 1.2); addBox(0, -3.4, 10.4, .8, 0, 1.2);
    addBox(-1.2, 0, 4, 3.6, 2.5, 1.4);
    addBox(3.3, .6, 5, .5, 3.1, .5);
    for (let i = 1; i <= 4; i++) { const h = 2.5 - .5 * i, x = 5 + .8 * i - .4; addBox(x, -1.5, .8, 3, 0, h); addBox(-x, 1.5, .8, 3, 0, h); }
    for (const [x, z] of pillars) addBox(x, z, 2.5, 2.5, 0, 7);
    for (const [x, z, w, d] of walls) addBox(x, z, w, d, 0, 1.6);
    for (const [x, z] of crates) addBox(x, z, 2, 2, 0, 2);
    if (plan) addMover(4, 4, .5, t => { const [x, z] = plan.lane.at(t * .22); return {x, y: 4.2, z}; });
    else { // rail race: the shared layout, with its watchtowers, containers and lift
      for (const [x, z] of [[-16, 16], [16, -16]]) {
        addFloat(x, z, 6, 6, 6);
        for (const [dx, dz] of [[2.6, 2.6], [-2.6, 2.6], [2.6, -2.6], [-2.6, -2.6]]) addBox(x + dx, z + dz, .35, .35, 0, 5.5);
      }
      for (const x of [-30, 30]) { addBox(x, 0, 5, 12, 0, 3.5); floaters.push({x, z: 0, top: 3.5}); }
      for (const [dx, dz] of [[2.2, 2.2], [-2.2, 2.2], [2.2, -2.2], [-2.2, -2.2]]) addBox(-8 + dx, -8 + dz, .25, .25, 0, 7);
      addMover(4, 4, .5, t => ({x: -8, y: .5 + 5.5 * (.5 - .5 * Math.cos(t * .5)), z: -8}));
    }
    // the tanks of the big event wait far below the floor: all hulls, then all turrets
    if (plan && mode < 5) for (const [w, d, bh, top] of [[TANK.w, TANK.d, TANK.h, TANK.h], [TANK.tw, TANK.td, TANK.th, TANK.h + TANK.th]]) for (let i = 0; i < TANK.n; i++) {
      addMover(w, d, bh, t => { const q = tankAt(t, column.from, i); return q ? {x: q.x, y: top, z: q.z} : {x: 0, y: -50, z: 0}; });
      movers[movers.length - 1].tank = true;
    }
    spawns.push([3, -2, 2.5]);
    hill = {x: 0, z: 0, w: 10, d: 6, top: 2.5, ap: {x: 9.5, y: 0, z: -1.5}};
    // turret top y=3.9 is +1.4 from hull y=2.5; jump peak is JUMP^2/(2G)≈1.401, too tight to land cleanly
    rareXZ = [3, -2];
  } else if (arena === 3) {
    for (const [x, z, w, d] of [[0, -41, 84, 2], [0, 41, 84, 2], [-41, 0, 2, 80], [41, 0, 2, 80]]) addBox(x, z, w, d, 0, 1.4);
    layout({});
    const {walls, pillars} = shuffled();
    addBox(0, 0, 10, 6, 0, 2.5);
    for (let i = 1; i <= 4; i++) { const hh = 2.5 - .5 * i, x = 5 + .8 * i - .4; addBox(x, -1.5, .8, 3, 0, hh); addBox(-x, 1.5, .8, 3, 0, hh); }
    for (const [x, z] of pillars) addBox(x, z, 2.5, 2.5, 0, 7);
    for (const [x, z, w, d] of walls) { addBox(x, z, w, d, 0, 1.6); for (const f of [-1.75, .55]) vents.push(w > d ? {x: x + f, y: 1.6, z} : {x, y: 1.6, z: z - f}); }
    if (plan) addMover(4, 3, .5, t => ({x: Math.sin(t * .25) * 12, y: 7.5, z: 9})); // gondola over the courtyard, clear of the roofs
    else { // rail race: the shared layout, with its high decks and sheds
      for (const [x, z] of [[-16, 16], [16, -16]]) {
        addFloat(x, z, 6, 6, 6);
        for (const [dx, dz] of [[2.6, 2.6], [-2.6, 2.6], [2.6, -2.6], [-2.6, -2.6]]) addBox(x + dx, z + dz, .35, .35, 0, 5.5);
      }
      for (const x of [-30, 30]) { addBox(x, 0, 5, 12, 0, 3.5); floaters.push({x, z: 0, top: 3.5}); }
      addMover(4, 3, .5, t => ({x: Math.sin(t * .25) * 22, y: 7.5, z: -6}));
    }
    // the helicopter of the big event waits far below the floor
    if (heli) HELI_PARTS.forEach(([w, h], i) => { addMover(w, w, h, t => heliBox(heliAt(heli.start === null ? null : t - heli.start), i)); const m = movers[movers.length - 1]; m.heli = i + 1; m.b.heli = true; });
    spawns.push(plan ? [0, 0, 2.5] : [3, -2, 2.5]);
    hill = {x: 0, z: 0, w: 10, d: 6, top: 2.5, ap: {x: 9.5, y: 0, z: -1.5}};
  } else if (arena === 4) {
    addBox(0, -41, 84, 2, 0, 18); addBox(0, 41, 84, 2, 0, 18); addBox(-41, 0, 2, 80, 0, 18); addBox(41, 0, 2, 80, 0, 18);
    layout({mesa: 11, extra: (x, z) => addBox(x, z, 5.2, 5.2, 0, 2.2)});
    const {walls, pillars} = shuffled();
    addBox(0, 0, 12, 12, 0, 2.5);
    for (let i = 1; i <= 4; i++) { const h = 2.5 - .5 * i, x = 6 + .8 * i - .4; addBox(x, 0, .8, 4, 0, h); addBox(-x, 0, .8, 4, 0, h); }
    for (const [x, z] of pillars) addBox(x, z, 2.2, 2.2, 0, 9);
    for (const [x, z, w, d] of walls) addBox(x, z, w, d, 0, 1.6);
    if (plan) addMover(5.4, 3.2, .7, t => ({x: Math.sin(t * .22) * 14.6, y: 5.4 + Math.sin(t * .7) * .35, z: Math.cos(t * .22) * 14.5})); // round the inside of the ring
    else { // rail race: the shared layout, with its high decks and freight modules
      for (const [x, z] of [[-16, 16], [16, -16]]) {
        addFloat(x, z, 6, 6, 6);
        for (const [dx, dz] of [[2.6, 2.6], [-2.6, 2.6], [2.6, -2.6], [-2.6, -2.6]]) addBox(x + dx, z + dz, .3, .3, 0, 5.5);
      }
      for (const x of [-30, 30]) { addBox(x, 0, 5, 12, 0, 3.5); floaters.push({x, z: 0, top: 3.5}); for (const z of [-3.9, 3.9]) jets.push({x: x - Math.sign(x) * 2.5, y: 1.65, z, nx: -Math.sign(x), nz: 0}); }
      addMover(5.4, 3.2, .7, t => ({x: Math.sin(t * .22) * 21, y: 5.4 + Math.sin(t * .7) * .35, z: Math.cos(t * .22) * 10}));
    }
    spawns.push([0, 0, 2.5]);
    hill = {x: 0, z: 0, w: 12, d: 12, top: 2.5, ap: {x: 11, y: 0, z: 0}};
  } else if (arena === 5) {
    addBox(0, -41, 84, 2, 0, 2.4); addBox(0, 41, 84, 2, 0, 2.4); addBox(-41, 0, 2, 80, 0, 2.4); addBox(41, 0, 2, 80, 0, 2.4);
    layout({mesa: 10, extra: (x, z, sx, sz) => {
      addBox(x, z, 7, 3.2, 0, 1.4);
      // the ledge is 7 long on x and 3.2 on z: the ramp must end at its face, or the ledge blocks it halfway
      const end = sx === sz ? 3.5 : 1.6;
      addRamp(sx === sz ? 'x' : 'z', (sx === sz ? x : z) - sx * (end + 3.4), (sx === sz ? x : z) - sx * end, (sx === sz ? z : x) - 1.6, (sx === sz ? z : x) + 1.6, 1.4);
    }});
    const {walls, pillars} = shuffled();
    addBox(0, 0, 10, 6, 0, 2.5);
    for (let i = 1; i <= 4; i++) { const hh = 2.5 - .5 * i, x = 5 + .8 * i - .4; addBox(x, -1.5, .8, 3, 0, hh); addBox(-x, 1.5, .8, 3, 0, hh); }
    for (const [x, z] of pillars) addBox(x, z, 1.2, 1.2, 0, 8);
    for (const [x, z, w, d] of walls) addBox(x, z, w, d, 0, 1.15);
    if (!plan) { // rail race: the shared layout, with its high decks and side banks
      for (const [x, z] of [[-16, 16], [16, -16]]) {
        addFloat(x, z, 6, 6, 6);
        for (const [dx, dz] of [[2.6, 2.6], [-2.6, 2.6], [2.6, -2.6], [-2.6, -2.6]]) addBox(x + dx, z + dz, .3, .3, 0, 5.5);
      }
      for (const x of [-30, 30]) { addBox(x, 0, 5, 12, 0, 3.5); floaters.push({x, z: 0, top: 3.5}); }
    }
    addMover(4.2, 3.2, .5, t => ({x: Math.sin(t * .2) * 20, y: 6.2, z: plan ? -8 + Math.cos(t * .2) * 6 : -6 + Math.cos(t * .2) * 5}));
    spawns.push(plan ? [0, 0, 2.5] : [3, -2, 2.5]);
    hill = {x: 0, z: 0, w: 10, d: 6, top: 2.5, ap: {x: 9.5, y: 0, z: -1.5}};
  } else if (arena === 6) {
    addBox(0, -41, 84, 2, 0, 14); addBox(0, 41, 84, 2, 0, 14); addBox(-41, 0, 2, 80, 0, 14); addBox(41, 0, 2, 80, 0, 14);
    layout({mesa: 10.5, extra: (x, z) => solid(x, z, 4.4, 4.4, 0, 2.4)});
    const {walls, pillars} = shuffled();
    addBox(0, 0, 12, 12, 0, 2.5);
    for (let i = 1; i <= 4; i++) { const h = 2.5 - .5 * i, x = 6 + .8 * i - .4; addBox(x, 0, .8, 4, 0, h); addBox(-x, 0, .8, 4, 0, h); }
    for (const [x, z] of pillars) addBox(x, z, 2.2, 2.2, 0, 9);
    for (const [x, z, w, d] of walls) addBox(x, z, w, d, 0, 1.6);
    if (!plan) { // rail race: the shared layout, with its flippers, high decks and side lanes
      addRamp('x', -18, -12, 8, 11, 1.6); addRamp('x', 12, 18, -11, -8, 1.6);
      for (const [x, z] of [[-16, 16], [16, -16]]) {
        addFloat(x, z, 6, 6, 6);
        for (const [dx, dz] of [[2.6, 2.6], [-2.6, 2.6], [2.6, -2.6], [-2.6, -2.6]]) addBox(x + dx, z + dz, .28, .28, 0, 5.5);
      }
      for (const x of [-30, 30]) { addBox(x, 0, 5, 12, 0, 3.5); floaters.push({x, z: 0, top: 3.5}); }
    }
    addMover(5.6, 1.2, .5, t => ({x: Math.sin(t * .35) * 16, y: 4.6, z: 14.2}));
    spawns.push([0, 0, 2.5]);
    hill = {x: 0, z: 0, w: 12, d: 12, top: 2.5, ap: {x: 11, y: 0, z: 0}};
  } else if (arena === 7) {
    addBox(0, -41, 84, 2, 0, 24); addBox(0, 41, 84, 2, 0, 24); addBox(-41, 0, 2, 80, 0, 24); addBox(41, 0, 2, 80, 0, 24);
    layout({mesa: 11.5, extra: (x, z) => solid(x, z, 5, 5, 0, 2.5)});
    // fridge and freezer: the body, and the part above the door (in a rail race the shut door is part of it)
    for (const m of [1, -1]) { addBox(m * 25, m * (mode === 5 ? 38.8 : 39.2), 12, mode === 5 ? 2.4 : 1.6, 0, 13.75); addBox(m * 25, m * 38.8, 12, 2.4, 13.75, 7.25); }
    // stove with cookbook steps, and two boiling pots: their steam lifts you to the pan that slides over the stove
    addBox(0, 0, 12, 12, 0, 2.5);
    for (let i = 1; i <= 4; i++) { const h = 2.5 - .5 * i, x = 6 + .8 * i - .4; addBox(x, 0, .8, 4, 0, h); addBox(-x, 0, .8, 4, 0, h); }
    for (const s of [1, -1]) { addBox(s * 3.4, s * 3.4, 2.4, 2.4, 2.5, 1.1); vents.push({x: s * 3.4, y: 3.6, z: s * 3.4}); }
    if (!plan) { // rail race: the shared layout, with its baking trays, sink and toaster
      // baking trays on legs
      for (const [x, z] of [[-16, 16], [16, -16]]) {
        addFloat(x, z, 6, 6, 6);
        for (const [dx, dz] of [[2.6, 2.6], [-2.6, 2.6], [2.6, -2.6], [-2.6, -2.6]]) addBox(x + dx, z + dz, .3, .3, 0, 5.5);
      }
      // sink full of suds: a rim around the water, .9 higher
      addBox(-30, 0, 4, 11, 0, 2.6);
      for (const s of [1, -1]) { addBox(-30 + s * 2.25, 0, .5, 12, 0, 3.5); addBox(-30, s * 5.75, 4, .5, 0, 3.5); }
      // toaster, with two slices sticking out
      addBox(30, 0, 5, 12, 0, 3.5);
      for (const s of [1, -1]) addBox(30, s * 4, 3.6, .8, 3.5, .9);
      floaters.push({x: -30, z: 0, top: 2.6}, {x: 30, z: 0, top: 3.5});
      // two steps up to each of them
      for (const s of [1, -1]) { addBox(s * 26.4, s * 3.6, 2.2, 2.2, 0, 1.2); addBox(s * 26.4, s * 1.3, 2.2, 2.2, 0, 2.4); }
    }
    const {walls, pillars, crates} = shuffled();
    for (const [x, z] of pillars) addBox(x, z, 2.5, 2.5, 0, 9);
    for (const [x, z, w, d] of walls) addBox(x, z, w, d, 0, 1.6);
    for (const [x, z] of crates) addBox(x, z, 2, 2, 0, 2);
    addMover(5, 5, .5, t => ({x: Math.sin(t * .35) * 12, y: 6.2, z: 0}));
    // the slices in the toasters
    if (plan) for (const [x, z] of TOAST.at) {
      addMover(TOAST.w, TOAST.d, TOAST.h, t => ({x, y: TOAST.rest + (line.toast ? toastAt(t, line.g).up : 0), z}));
      movers[movers.length - 1].toast = true;
    }
    // the ice cubes of the fridge event wait far below the floor
    if (mode !== 5) ICE.size.forEach(([w, h], k) => { for (const i of [2 * k, 2 * k + 1]) { addMover(w, w, h, t => iceAt(ice.start == null ? null : ice.lanes[i], i, t - ice.start)); movers[movers.length - 1].ice = true; } });
    if (mode !== 5) for (const m of [1, -1]) for (const open of [false, true]) addMover(open ? FDOOR.d : FDOOR.w, open ? FDOOR.w : FDOOR.d, FDOOR.h, t => doorMove(m, open, ice.start == null ? null : t - ice.start));
    spawns.push([0, 0, 2.5]);
    hill = {x: 0, z: 0, w: 12, d: 12, top: 2.5, ap: {x: 11, y: 0, z: 0}};
  } else if (arena === 8) {
    addBox(0, -41, 84, 2, 0, 14); addBox(0, 41, 84, 2, 0, 14); addBox(-41, 0, 2, 80, 0, 14); addBox(41, 0, 2, 80, 0, 14);
    layout({mesa: 11, line: 4.2, extra: (x, z) => { solid(x, z, 5.2, 5.2, 0, 1.2); solid(x, z, 3.2, 3.2, 1.2, 1.2); }});
    for (const [x, z, w, d, dx, dz] of FACTORY_BELTS) belts.push({x, z, w, d, dx, dz});
    for (const [x, z, along] of FACTORY_STAMPS) {
      for (const o of [-1.75, 1.75]) solid(x + (along ? o : 0), z + (along ? 0 : o), along ? .4 : 4, along ? 4 : .4, 0, 3.2);
      solid(x, z, along ? 3.9 : 4, along ? 4 : 3.9, 3.2, .7);
    }
    // belts that carry you up to the side decks, with a landing at the top
    for (const s of [1, -1]) {
      const x = s * 26;
      addRamp('z', s * -6, s * 2, x - 1.5, x + 1.5, 3.5);
      solid(x, s * 4, 3, 4, 0, 3.5);
      belts.push({x, z: s * -2, w: 3, d: 8, dx: 0, dz: s, r: ramps[ramps.length - 1]});
    }
    const {walls, pillars, crates} = shuffled();
    for (const b of FACTORY_PRESS) solid(...b);
    for (let i = 1; i <= 4; i++) { const h = 2.5 - .5 * i, x = 6 + .8 * i - .4; solid(x, 0, .8, 4, 0, h); solid(-x, 0, .8, 4, 0, h); }
    for (const [x, z] of pillars) solid(x, z, 2.2, 2.2, 0, 9);
    for (const [x, z, w, d] of walls) solid(x, z, w, d, 0, 1.6);
    for (const [x, z] of crates) solid(x, z, 2, 2, 0, 2);
    for (const [x, z] of [[-16, 16], [16, -16]]) {
      addFloat(x, z, 6, 6, 6);
      for (const [dx, dz] of [[2.6, 2.6], [-2.6, 2.6], [2.6, -2.6], [-2.6, -2.6]]) solid(x + dx, z + dz, .35, .35, 0, 5.5);
    }
    for (const x of [-30, 30]) { solid(x, 0, 5, 12, 0, 3.5); floaters.push({x, z: 0, top: 3.5}); }
    addMover(4, 4, .5, t => ({x: 8 * Math.cos(t * .25) ** 3 - 10.5 * Math.sin(t * .25) ** 3, y: 6, z: Math.sin(t * .25) * 16}));
    // the boxes of the big event wait far below the floor
    if (mode < 5) for (let i = 0; i < BOX.n; i++) {
      addMover(BOX.w, BOX.w, BOX.w, t => { const q = boxAt(t, line.rush, i); return {x: 0, y: q ? q.top : -50, z: q ? q.z : 0}; });
      movers[movers.length - 1].box = true;
    }
    // in a rail race the head stays up: a checkpoint hangs under it
    addMover(PRESS.w, PRESS.d, PRESS.h, t => ({x: 0, y: mode >= 5 ? PRESS.top : pressTop(t, line.rush), z: 0}));
    movers[movers.length - 1].press = true;
    rareXZ = [-4.2, 0]; // on a deck of the press, not on its crown
    spawns.push([mode === 5 ? 0 : 4.2, 0, 2.5]); // rail race keeps the old spot, so saved ghosts fit
    hill = {x: 0, z: 0, w: 12, d: 12, top: 2.5, beside: 4, ap: {x: 11, y: 0, z: 0}};
  } else {
    addBox(0, -41, 84, 2, 0, 10); addBox(0, 41, 84, 2, 0, 10); addBox(-41, 0, 2, 80, 0, 10); addBox(41, 0, 2, 80, 0, 10);
    addBox(0, 0, 12, 12, 0, 2.5);
    for (let i = 1; i <= 4; i++) { const h = 2.5 - .5 * i, x = 6 + .8 * i - .4; addBox(x, 0, .8, 4, 0, h); addBox(-x, 0, .8, 4, 0, h); }
    addFloat(-16, 16, 6, 6, 6); addFloat(16, -16, 6, 6, 6);
    addFloat(-30, 0, 5, 5, 3.5); addFloat(30, 0, 5, 5, 3.5);
    layout({mesa: mode === 5 ? 10 : 11.5, extra: (x, z, sx, sz) => { addBox(x, z, 6, 6, 0, 1.5); addBox(x - sx * 1.5, z - sz * 1.5, 1.5, 1.5, 1.5, 2); }});
    // a ramp up to each side deck, on the outer half and away from the tower ramps (rail race: none, as before)
    if (mode !== 5) for (const s of [1, -1]) addRamp('z', s * 9.5, s * 2.5, Math.min(s * 30, s * 32.5), Math.max(s * 30, s * 32.5), 3.5);
    const {walls, pillars} = shuffled();
    for (const [x, z] of pillars) addBox(x, z, 2.5, 2.5, 0, 9);
    for (const [x, z, w, d] of walls) addBox(x, z, w, d, 0, 1.6);
    spawns.push([0, 0, 2.5]);
    hill = {x: 0, z: 0, w: 12, d: 12, top: 2.5, ap: {x: 11, y: 0, z: 0}};
    addMover(6, 6, .5, t => ({x: -8, y: 6, z: Math.sin(t * .25) * 28}));
  }
  const rampY = (r, x, z) => {
    const a = r.axis === 'x' ? x : z, c = r.axis === 'x' ? z : x;
    if (c < r.c0 || c > r.c1) return null;
    const t = (a - r.a0) / (r.a1 - r.a0);
    return t < 0 || t > 1 ? null : r.h * t;
  };
  const waypoints = [];
  for (let i = 0; i < 300 && waypoints.length < 40; i++) {
    const x = (rng() * 2 - 1) * 36, z = (rng() * 2 - 1) * 36;
    if (!boxes.some(b => b.max[1] > .6 && b.min[1] < 2 && x > b.min[0] - 1.2 && x < b.max[0] + 1.2 && z > b.min[2] - 1.2 && z < b.max[2] + 1.2) && !ramps.some(r => rampY(r, x, z) !== null)) waypoints.push({x, y: 0, z});
  }
  pads.forEach(p => { waypoints.push({x: p.x, y: 0, z: p.z}); waypoints.push({x: p.x, y: 0, z: p.z}); });
  portals.filter(p => p.y < 1).forEach(p => waypoints.push({x: p.x + p.nx * 1.4, y: 0, z: p.z + p.nz * 1.4}));
  const rampEnds = [];
  for (const r of ramps) {
    const m = (r.c0 + r.c1) / 2, d = Math.sign(r.a1 - r.a0);
    rampEnds.push(r.axis === 'x' ? {r, lo: {x: r.a0 - d * 1.5, y: 0, z: m}, hi: {x: r.a1 + d * 2, y: r.h, z: m}} : {r, lo: {x: m, y: 0, z: r.a0 - d * 1.5}, hi: {x: m, y: r.h, z: r.a1 + d * 2}});
  }
  const towerTops = towers.map(t => ({x: t.x, y: t.h, z: t.z}));
  const rareSpot = {x: rareXZ[0], y: surfaceTop(boxes, ramps, rareXZ[0], rareXZ[1]) + rareLift, z: rareXZ[1]};
  waypoints.push({x: rareSpot.x, y: rareSpot.y, z: rareSpot.z});
  for (const [kind, x, z] of itemSpotsFor(arena, mode === 5)) {
    const iy = surfaceTop(boxes, ramps, x, z);
    items.push({x, z, y: iy, kind, t: 0});
    waypoints.push({x, y: iy, z});
  }
  for (let i = 0; i < 5; i++) rng(); // same five rolls as the old kind pick, so the rest of the match keeps its dice
  const hills = [hill];
  for (const [x, z] of hillSpots(arena, plan)) {
    if (boxes.some(b => b.max[1] > .3 && b.min[1] < 3 && x + 4 > b.min[0] && x - 4 < b.max[0] && z + 3 > b.min[2] && z - 3 < b.max[2]) || ramps.some(r => onRamp(r, x, z, 4, 3)) || pads.some(p => Math.abs(p.x - x) < 5.6 && Math.abs(p.z - z) < 4.6)) continue;
    hills.push({x, z, w: 8, d: 6, top: 0, ap: {x, y: 0, z}});
  }
  const [ta, tb] = (towers.diag || [0, 1]).map(i => towers.find(t => t.i === i) || towers[0]);
  const flags = [
    null,
    {team: 1, home: {x: ta ? ta.x : -28, y: ta ? ta.h : 5, z: ta ? ta.z : -28}},
    {team: 2, home: {x: tb ? tb.x : 28, y: tb ? tb.h : 5, z: tb ? tb.z : 28}}
  ];
  flags[1].pos = {...flags[1].home}; flags[2].pos = {...flags[2].home};
  flags[1].carrier = flags[2].carrier = null; flags[1].dropT = flags[2].dropT = 0;

  let race = [];
  if (mode === 5) {
    const raceMid = spawns[spawns.length - 1];
    const pts = [...towers.map(t => [t.x, t.h, t.z]), ...floaters.map(f => [f.x, f.top, f.z]), [raceMid[0], raceMid[2] || 0, raceMid[1]]];
    pts.sort((a, b) => Math.atan2(a[2], a[0]) - Math.atan2(b[2], b[0]));
    pts.push(pts[0]);
    race = pts.map(([x, y, z]) => ({x, y: y + 1.6, z}));
  }
  solidPortalFrames(arena, portals, addBox);
  const props = scatterProps(arena, mode, seed, {boxes, ramps, pads, portals, spawns, plan, towers, jets, rareSpot});
  for (const p of props) { const b = addBox(p.x, p.z, p.w, p.d, 0, p.h); b.prop = true; }
  return {seed, arena, mode, boxes, ramps, vents, jets, belts, line, heli, column, ice, plan, pads, portals, spawns, floaters, towers, movers, items, waypoints, rampEnds, towerTops, hills, hill, flags, race, rareSpot, cover, props, rng};
}

function overlap(e, b) {
  return e.x + RAD > b.min[0] && e.x - RAD < b.max[0] && e.z + RAD > b.min[2] && e.z - RAD < b.max[2] && e.y + HGT > b.min[1] && e.y < b.max[1];
}
function rampY(r, x, z) {
  const a = r.axis === 'x' ? x : z, c = r.axis === 'x' ? z : x;
  if (c < r.c0 || c > r.c1) return null;
  const t = (a - r.a0) / (r.a1 - r.a0);
  return t < 0 || t > 1 ? null : r.h * t;
}
function rampTop(r, x, z, R) {
  const a = r.axis === 'x' ? x : z, c = r.axis === 'x' ? z : x;
  if (c + R < r.c0 || c - R > r.c1) return null;
  if (a + R < Math.min(r.a0, r.a1) || a - R > Math.max(r.a0, r.a1)) return null;
  const far = r.a1 > r.a0 ? Math.min(a + R, r.a1) : Math.max(a - R, r.a1);
  return r.h * Math.max(0, Math.min(1, (far - r.a0) / (r.a1 - r.a0)));
}
function rayBox(o, d, b) {
  const O = [o.x, o.y, o.z], D = [d.x, d.y, d.z];
  let tmin = 0, tmax = 1e9;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(D[k]) < 1e-9) { if (O[k] < b.min[k] || O[k] > b.max[k]) return Infinity; continue; }
    let t1 = (b.min[k] - O[k]) / D[k], t2 = (b.max[k] - O[k]) / D[k];
    if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return Infinity;
  }
  return tmin;
}
// a ramp is a solid wedge: slope, both sides, the tall end and the foot all stop a ray. Same in index.html and sim.js
function rayRamp(o, d, r) {
  const k = r.h / (r.a1 - r.a0), onX = r.axis === 'x', oa = onX ? o.x : o.z, da = onX ? d.x : d.z, oc = onX ? o.z : o.x, dc = onX ? d.z : d.x;
  // how far the start is inside each face, and how fast the ray moves inward; the slope is the last one
  const P = [oa - Math.min(r.a0, r.a1), Math.max(r.a0, r.a1) - oa, oc - r.c0, r.c1 - oc, o.y, k * (oa - r.a0) - o.y];
  const Q = [da, -da, dc, -dc, d.y, k * da - d.y];
  let tin = 0, tout = Infinity, last = -1;
  for (let i = 0; i < 6; i++) {
    if (Math.abs(Q[i]) < 1e-9) { if (P[i] < 0) return Infinity; continue; }
    const s = -P[i] / Q[i];
    if (Q[i] > 0) { if (s > tin) tin = s; } else if (s < tout) { tout = s; last = i; }
    if (tin > tout) return Infinity;
  }
  if (tin > 0) return tin;
  return last === 5 && tout > 0 ? tout : Infinity; // started inside: only the slope stops it, so nobody who slipped in gets stuck shots
}
export function rayWorld(map, o, d, max) {
  let t = max;
  for (const b of map.boxes) { const s = rayBox(o, d, b); if (s < t) t = s; }
  for (const r of map.ramps) { const s = rayRamp(o, d, r); if (s < t) t = s; }
  return map.ice && map.ice.ang ? Math.min(t, doorRay(o, d, map.ice.ang)) : t;
}
export function rayEnt(o, d, e, max, rad) {
  const ax = e.x, ay = e.y + .4, az = e.z, Lh = 1.05;
  const wx = o.x - ax, wy = o.y - ay, wz = o.z - az;
  const B = d.y * Lh, Cc = Lh * Lh, D = d.x * wx + d.y * wy + d.z * wz, E = Lh * wy;
  const den = Cc - B * B;
  let s, t;
  if (den < 1e-6) { s = 0; t = E / Cc; }
  else { s = (B * E - Cc * D) / den; t = (E - B * D) / den; }
  t = Math.max(0, Math.min(1, t));
  s = Math.max(0, B * t - D);
  t = Math.max(0, Math.min(1, (B * s + E) / Cc));
  const px = o.x + d.x * s - ax, py = o.y + d.y * s - (ay + Lh * t), pz = o.z + d.z * s - az;
  return (px * px + py * py + pz * pz < rad * rad && s < max) ? s : Infinity;
}

function accelerate(e, wx, wz, wishspeed, acc, cap, dt) {
  const cur = e.vx * wx + e.vz * wz;
  const add = Math.min(wishspeed, cap) - cur;
  if (add <= 0) return;
  const as = Math.min(acc * dt * wishspeed, add);
  e.vx += as * wx; e.vz += as * wz;
}

// A step lifts the feet in one tick. Remember how much, so the camera can climb it softly (see stepCam in index.html).
// min = what a normal slope or landing can lift in one tick. The feet, and so the hitbox, never wait.
const stepped = (e, rise, min) => { if (rise > min) e.stepUp = (e.stepUp || 0) + rise; };
function collide(map, e, dt) {
  const g0 = e.ground; e.ground = false;
  const anyOverlap = () => map.boxes.some(b => overlap(e, b));
  for (const [a, k] of [['x', 0], ['z', 2]]) {
    const pre = map.ramps.map(r => rampTop(r, e.x, e.z, RAD));
    e[a] += e[a === 'x' ? 'vx' : 'vz'] * dt;
    for (const b of map.boxes) {
      if (!overlap(e, b)) continue;
      const rise = b.max[1] - e.y;
      if ((g0 || e.vy <= 0) && rise > 0 && rise <= .6) {
        const oy = e.y; e.y = b.max[1];
        if (!anyOverlap()) { stepped(e, rise, .1); continue; }
        e.y = oy;
      }
      const mid = (b.min[k] + b.max[k]) / 2;
      e[a] = e[a] < mid ? b.min[k] - RAD - 1e-4 : b.max[k] + RAD + 1e-4;
      if (a === 'x') e.vx = 0; else e.vz = 0;
    }
    map.ramps.forEach((r, i) => {
      const y = rampTop(r, e.x, e.z, RAD), y0 = pre[i];
      if (y !== null && e.y < y - .6 && (y0 === null || e.y >= y0 - .6 || y > y0 + 1e-6)) {
        e[a] -= e[a === 'x' ? 'vx' : 'vz'] * dt;
        if (a === 'x') e.vx = 0; else e.vz = 0;
      }
    });
  }
  e.y += e.vy * dt;
  for (const r of map.ramps) {
    const y = rampTop(r, e.x, e.z, RAD * .5);
    if (y === null) continue;
    if (e.vy > .5) { if (e.y < y && e.y > y - .7) { stepped(e, y - e.y, .1 + Math.hypot(e.vx, e.vy, e.vz) * dt); e.y = y; } continue; } // still rising (dash, jump): slide up the ramp, don't sink in and get stuck
    if (e.y < y + (g0 ? .35 : 0) && e.y > y - .7) { stepped(e, y - e.y, .1 + Math.hypot(e.vx, e.vy, e.vz) * dt); e.y = y; e.vy = Math.min(0, e.vy); e.ground = true; }
  }
  // after the slope snap: centre still inside a ramp and well below it means the body is in the wedge, so push out
  for (const r of map.ramps) {
    const y = rampY(r, e.x, e.z);
    if (y == null || e.y >= y - .6) continue;
    const onX = r.axis === 'x', a = onX ? e.x : e.z, c = onX ? e.z : e.x, lo = Math.min(r.a0, r.a1), hi = Math.max(r.a0, r.a1);
    const d0 = c - r.c0, d1 = r.c1 - c, da0 = a - lo, da1 = hi - a, m = Math.min(d0, d1, da0, da1);
    if (m === d0) { if (onX) e.z = r.c0 - RAD - 1e-4; else e.x = r.c0 - RAD - 1e-4; e.vz = onX ? 0 : e.vz; e.vx = onX ? e.vx : 0; }
    else if (m === d1) { if (onX) e.z = r.c1 + RAD + 1e-4; else e.x = r.c1 + RAD + 1e-4; e.vz = onX ? 0 : e.vz; e.vx = onX ? e.vx : 0; }
    else if (m === da0) { if (onX) e.x = lo - RAD - 1e-4; else e.z = lo - RAD - 1e-4; if (onX) e.vx = 0; else e.vz = 0; }
    else { if (onX) e.x = hi + RAD + 1e-4; else e.z = hi + RAD + 1e-4; if (onX) e.vx = 0; else e.vz = 0; }
  }
  for (const b of map.boxes) {
    if (!overlap(e, b)) continue;
    if (e.vy <= 0) { e.y = b.max[1]; e.ground = true; } else e.y = b.min[1] - HGT - 1e-4;
    e.vy = 0;
  }
}

// fan wind: a soft column of air over each fan. It lifts you to VENT_UP above the fan, then you bob there.
// The bob lives in place and speed alone (no clock), so server and client always agree. null = not in the wind.
const VENT_R = 1.1, VENT_UP = 3, VENT_BOB = .4, VENT_W = 2.2;
function ventAcc(vents, x, y, z, vy) {
  for (const v of vents) {
    const d = y - v.y - VENT_UP;
    if (d < -VENT_UP - .05 || d > 1.5 || (x - v.x) ** 2 + (z - v.z) ** 2 > VENT_R * VENT_R) continue;
    const swing = (d * d + vy * vy / (VENT_W * VENT_W)) / (VENT_BOB * VENT_BOB); // 1 = bobbing just right
    return Math.min(9, -VENT_W * VENT_W * d) - vy * Math.min(2.2, swing - 1);
  }
  return null;
}
// side wind: air blown flat out of a wall vent along (nx, nz). It pushes you towards JET_V and fades out at JET_LEN.
// Feet on the floor need a harder push than a jump, because friction eats most of it. null = not in the wind.
const JET_LEN = 9, JET_R = 1.3, JET_V = 14;
function jetAcc(jets, x, y, z, vx, vz, ground) {
  for (const j of jets) {
    const rx = x - j.x, rz = z - j.z, along = rx * j.nx + rz * j.nz;
    if (along < 0 || along > JET_LEN || Math.abs(y + .9 - j.y) > 1.4 || Math.abs(rx * j.nz - rz * j.nx) > JET_R + along * .1) continue;
    const a = (ground ? 30 : 14) * Math.min(1, 2 - 2 * along / JET_LEN) * Math.max(0, 1 - (vx * j.nx + vz * j.nz) / JET_V);
    if (ground && a < STOP * FRIC) return null; // too weak to beat friction: stand still instead of creeping
    return [a * j.nx, a * j.nz];
  }
  return null;
}
// conveyor belt: the floor itself moves along (dx, dz) at BELT_V. b.r = the ramp it lies on, else it lies flat on the floor.
// physics() works out friction and running as seen from the belt: stand still and you ride along, run along and you go faster, jump and you keep the speed.
const BELT_V = 5;
function beltAt(belts, x, y, z) {
  for (const b of belts) {
    if (Math.abs(x - b.x) > b.w / 2 || Math.abs(z - b.z) > b.d / 2) continue;
    if (Math.abs(y - (b.r ? rampY(b.r, x, z) || 0 : 0)) < .4) return b;
  }
  return null;
}
// rail jump: with your feet on the ground, a beam that hits the world close to you pushes you away. (ax, ay, az) = from the hit to your middle, dir = where you shoot.
// Off a wall: away from the hit, the closer the harder. Off a floor: exactly opposite to your aim. Only your height counts for the strength,
// so from the ground it is always the same push, down to 45 degrees; flatter shots fade out. ay = .9 is feet on that floor.
// Returns [x, y, z] or null. Same in index.html and sim.js.
const RAIL_R = 3.5, WALL_PUSH = 12, FLOOR_PUSH = 15.2, COMBO_T = .2, FEET_T = .1, COMBO_JUMP = 5, RECOIL = 1.5;
function railPush(ax, ay, az, floor, dir) {
  const d = Math.max(Math.hypot(ax, ay, az), .01);
  if (d >= RAIL_R) return null;
  if (!floor) { const k = WALL_PUSH * (1 - d / RAIL_R) / d; return [ax * k, ay * k, az * k]; }
  const side = Math.hypot(ax, az), room = Math.sqrt(RAIL_R * RAIL_R - ay * ay);
  const k = -FLOOR_PUSH * (RAIL_R - Math.max(ay, .9)) / (RAIL_R - .9) * Math.min(1, (room - side) / (room * .52));
  return [dir.x * k, dir.y * k, dir.z * k];
}
// A shot never stops you: the faster you move against the push, the less it takes, down to the small nudge of a recoil. Standing still you get all of it.
function railSide(vx, vz, x, z) {
  const q = Math.hypot(x, z), run = q > 0 ? -(vx * x + vz * z) / q : 0;
  const k = run > 0 && q > RECOIL ? 1 + (RECOIL / q - 1) * Math.min(1, run / 5) : 1;
  return [x * k, z * k];
}
// A jump makes a rail jump higher, like in Quake 3. There the rocket goes off a moment later, so part of the jump speed (JUMP) is gone and it
// is about 1.8 times as high as the shot alone. COMBO_JUMP is what is left. A jump within COMBO_T after a floor shot, or a floor shot within
// FEET_T after the jump, is one move, or it would be luck which comes first: the speed that is left at height h of both together.
const railUp = (up, h, g) => Math.sqrt(Math.max(0, (COMBO_JUMP + up) ** 2 - 2 * g * Math.max(0, h)));
export function physics(map, e, dt) {
  const tune = map.tune || TUNE, inp = e.inp, sy = Math.sin(e.yaw), cy = Math.cos(e.yaw);
  let wx = -sy * inp.fwd + cy * inp.side, wz = -cy * inp.fwd - sy * inp.side;
  let wl = Math.hypot(wx, wz);
  if (wl > 1e-3) { wx /= wl; wz /= wl; } else { wx = wz = 0; }
  const wish = tune.maxs * (e.pw && e.pw.speed > 0 ? 1.4 : 1) * Math.min(1, wl);
  if (e.ground) e.jumpT = e.railT = 0;
  e.jumpT = Math.max(0, (e.jumpT || 0) - dt); e.railT = Math.max(0, (e.railT || 0) - dt); // time left to add the other half of a rail jump
  if (inp.jump && e.railT > 0) { e.vy = Math.max(e.vy, railUp(e.railV, e.y - e.jumpY, tune.g)); e.railT = 0; } // shot first, jump a moment later
  const belt = e.ground && !inp.jump && map.belts && map.belts.length ? beltAt(map.belts, e.x, e.y, e.z) : null;
  if (belt) { e.vx -= belt.dx * BELT_V; e.vz -= belt.dz * BELT_V; }
  if (e.ground) {
    if (inp.jump) { e.vy = JUMP; e.ground = false; e.jumpT = FEET_T; e.jumpY = e.y; }
    else {
      const sp = Math.hypot(e.vx, e.vz);
      if (sp < .05) { e.vx = e.vz = 0; }
      else { const drop = Math.max(sp, STOP) * FRIC * dt, k = Math.max(sp - drop, 0) / sp; e.vx *= k; e.vz *= k; }
    }
  }
  if (e.ground) accelerate(e, wx, wz, wish, tune.gacc, wish, dt);
  else accelerate(e, wx, wz, wish, AACC, AIRCAP, dt);
  if (belt) { e.vx += belt.dx * BELT_V; e.vz += belt.dz * BELT_V; }
  if (inp.dash && tune.dash && e.dashCd <= 0) {
    let dx = wx, dz = wz;
    if (!wl) { dx = -sy; dz = -cy; }
    e.vx += dx * DASH; e.vz += dz * DASH; e.vy = Math.max(e.vy, 2.5); e.jumpT = 0;
    e.dashCd = tune.dash; e.ground = false;
  }
  inp.dash = false;
  const hs = Math.hypot(e.vx, e.vz);
  if (hs > MAX_SPEED) { e.vx *= MAX_SPEED / hs; e.vz *= MAX_SPEED / hs; }
  const lift = map.vents && map.vents.length ? ventAcc(map.vents, e.x, e.y, e.z, e.vy) : null;
  if (lift === null) e.vy -= tune.g * dt;
  else { e.vy += lift * dt; if (!wl) { const k = Math.exp(-2.5 * dt); e.vx *= k; e.vz *= k; } }
  const push = map.jets && map.jets.length ? jetAcc(map.jets, e.x, e.y, e.z, e.vx, e.vz, e.ground) : null;
  if (push) { e.vx += push[0] * dt; e.vz += push[1] * dt; }
  const blow = map.heli ? heliWind(map.heli.now, e.x, e.y, e.z, e.vx, e.vz, e.ground) : null;
  if (blow) { e.vx += blow[0] * dt; e.vz += blow[1] * dt; }
  collide(map, e, dt);
  if (e.ground && e.y < .1) for (const p of map.pads) {
    if ((e.x - p.x) ** 2 + (e.z - p.z) ** 2 < 1.6 ** 2) {
      e.vy = p.vy * tune.pad; e.vx = p.dx * p.push * tune.pad + e.vx * .3; e.vz = p.dz * p.push * tune.pad + e.vz * .3; e.ground = false;
    }
  }
  e.prtCd = Math.max(0, (e.prtCd || 0) - dt);
  if (e.prtCd <= 0) map.portals.forEach((p, i) => {
    const rx = e.x - p.x, rz = e.z - p.z, along = rx * p.nx + rz * p.nz, side = Math.abs(rx * p.nz - rz * p.nx);
    // a box round the ring: in from the front or the back, always out of the front of the other one, and you look straight out of it (G)
    if (Math.abs(along) < .6 && side < 1.3 && e.y < p.y + 1.6 && e.y > p.y - .5) {
      const into = e.vx * p.nx + e.vz * p.nz, w = into ? Math.sign(into) : along < 0 ? 1 : -1; // -1 = in from the front, 1 = from the back
      const q = map.portals[i ^ 1], rot = Math.atan2(q.nx, q.nz) - Math.atan2(w * p.nx, w * p.nz), c = Math.cos(rot), s = Math.sin(rot);
      const vx = e.vx * c + e.vz * s, vz = -e.vx * s + e.vz * c;
      e.vx = vx; e.vz = vz; e.yaw += angDiff(Math.atan2(-q.nx, -q.nz), e.yaw);
      e.x = q.x + q.nx * 1.2; e.y = q.y + Math.max(e.y - p.y, 0); e.z = q.z + q.nz * 1.2;
      e.prtCd = .6; e.jumpT = e.railT = 0;
    }
  });
  const LIM = 40 - RAD;
  if (e.x > LIM) { e.x = LIM; e.vx = Math.min(0, e.vx); } else if (e.x < -LIM) { e.x = -LIM; e.vx = Math.max(0, e.vx); }
  if (e.z > LIM) { e.z = LIM; e.vz = Math.min(0, e.vz); } else if (e.z < -LIM) { e.z = -LIM; e.vz = Math.max(0, e.vz); }
  if (e.y < -10) { e.x = 0; e.y = 3; e.z = 0; e.vx = e.vy = e.vz = 0; }
}
// Right after a spawn you stand still, as long as you can not shoot: gravity, belts and vents work, your keys do not. Keys you hold count from the first free tick.
const STILL = {fwd: 0, side: 0, jump: false, dash: false};
function physicsStill(map, e, dt) {
  const inp = e.inp; e.inp = STILL; physics(map, e, dt); e.inp = inp; inp.dash = false;
}

// ---------- bot routes ----------
// A grid of spots a player can stand on (floor, ramps, steps, decks, tower tops), used by bots in Capture the flag.
// It is built once, when the first bot joins, and only on the machine that runs the bots. A route map (field)
// holds for every spot the next spot on the way to one goal, so a bot only has to look up its own spot.
const NAV_N = 80, NAV_R = RAD + .05, NAV_JUMP = 1.15, NAV_PORTAL = 6;
export function buildNav(map) {
  const tune = map.tune || TUNE;
  const at = i => i - NAV_N / 2 + .5, idx = v => Math.max(0, Math.min(NAV_N - 1, Math.floor(v + NAV_N / 2)));
  const cells = Array.from({length: NAV_N * NAV_N}, () => ({bs: [], rs: [], tops: [0], nodes: []})), nodes = [];
  // hand every box and ramp to the spots it touches
  const each = (x0, x1, z0, z1, fn) => {
    for (let i = idx(x0 - 1); i <= idx(x1 + 1); i++) for (let j = idx(z0 - 1); j <= idx(z1 + 1); j++) fn(at(i), at(j), cells[i * NAV_N + j]);
  };
  for (const b of map.boxes) {
    if (b.mover || b.max[1] <= 0) continue;
    each(b.min[0], b.max[0], b.min[2], b.max[2], (x, z, c) => {
      if (x + NAV_R <= b.min[0] || x - NAV_R >= b.max[0] || z + NAV_R <= b.min[2] || z - NAV_R >= b.max[2]) return;
      c.bs.push(b); if (b.max[1] < 9) c.tops.push(b.max[1]);
    });
  }
  // where an ice cube will lie and a door will stand after the fridge event: walk round that spot from the start, so the routes stay right all match
  if (map.ice && map.ice.start != null) [doorBox(1), doorBox(-1), ...map.ice.lanes.flatMap((l, k) => { const q = ICE.size[k >> 1][0] / 2; return l ? [{min: [l.x1 - q, 0, l.z1 - q], max: [l.x1 + q, 2.2, l.z1 + q]}] : []; })].forEach(b => {
    each(b.min[0], b.max[0], b.min[2], b.max[2], (x, z, c) => { if (x + NAV_R > b.min[0] && x - NAV_R < b.max[0] && z + NAV_R > b.min[2] && z - NAV_R < b.max[2]) c.bs.push(b); });
  });
  for (const r of map.ramps) {
    const a0 = Math.min(r.a0, r.a1), a1 = Math.max(r.a0, r.a1), onX = r.axis === 'x';
    each(onX ? a0 : r.c0, onX ? a1 : r.c1, onX ? r.c0 : a0, onX ? r.c1 : a1, (x, z, c) => {
      const y = rampTop(r, x, z, NAV_R), feet = rampTop(r, x, z, RAD * .5);
      if (y !== null) c.rs.push({r, y});
      if (feet !== null) c.tops.push(feet);
    });
  }
  for (let i = 0; i < NAV_N; i++) for (let j = 0; j < NAV_N; j++) {
    const x = at(i), z = at(j), cell = cells[i * NAV_N + j];
    if (Math.max(Math.abs(x), Math.abs(z)) > 40 - RAD) continue;
    for (const y of [...new Set(cell.tops)].sort((a, b) => a - b)) if (fits(cell, y)) { const n = {i: nodes.length, x, y, z, from: [], edge: y > .1 && !held(cell, x, y, z)}; nodes.push(n); cell.nodes.push(n); }
  }
  // room for a body with its feet at y
  function fits(cell, y) {
    if (!cell.bs.length && !cell.rs.length) return true;
    return !cell.bs.some(b => b.max[1] > y + .02 && b.min[1] < y + HGT) && !cell.rs.some(t => t.y > y + .6);
  }
  // something under the middle of the body? If not, it stands on an edge and slips off easily: a poor spot to walk over
  function held(cell, x, y, z) {
    return cell.bs.some(b => Math.abs(b.max[1] - y) < .02 && x > b.min[0] - .2 && x < b.max[0] + .2 && z > b.min[2] - .2 && z < b.max[2] + .2) || map.ramps.some(q => { const t = rampY(q, x, z); return t !== null && Math.abs(t - y) < .5; });
  }
  const cellAt = (x, z) => cells[idx(x) * NAV_N + idx(z)];
  // the spot under someone's feet; right next to a wall or an edge the nearest one around it
  const nodeAt = (x, y, z) => {
    let best = null, bd = 1e9;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const n of cellAt(x + dx, z + dz).nodes) {
      const up = n.y - y, d = Math.hypot(n.x - x, n.z - z) + (up > .7 ? 20 + up : Math.abs(up) * .8);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  };
  const link = (a, b, cost) => { if (a && b && a !== b) b.from.push(a.i, cost); }; // pairs of numbers: spot, cost
  for (let i = 0; i < NAV_N; i++) for (let j = 0; j < NAV_N; j++) for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    if (i + di < 0 || i + di >= NAV_N || j + dj < 0 || j + dj >= NAV_N) continue;
    const here = cells[i * NAV_N + j], to = cells[(i + di) * NAV_N + j + dj];
    // a ramp can be walked onto from its foot, but its side is a wall once it is higher than a step
    let side = 0;
    for (const {r, y} of to.rs) if (!here.rs.some(t => t.r === r) && (r.axis === 'x' ? dj : di)) side = Math.max(side, y);
    for (const a of here.nodes) for (const b of to.nodes) {
      const rise = b.y - a.y, y = Math.max(a.y, b.y);
      if (side > a.y + (map.jets.length ? .35 : .6) && !(rise > .6)) continue; // side wind can blow you along a ramp, past where its side is still a low step
      if (rise > NAV_JUMP || rise < 0 && !fits(to, y)) continue; // room to walk over the edge
      if (rise < -.6 && to.bs.some(q => q.max[1] > b.y + .02 && q.max[1] <= y + .02)) continue; // no dropping through a deck to the floor under it
      if (rise > .6 && (di && dj || !fits(here, y))) continue;
      if (di && dj && !(fits(cells[(i + di) * NAV_N + j], y) && fits(cells[i * NAV_N + j + dj], y))) continue; // no cutting corners
      link(a, b, Math.hypot(di, dj) + (rise > .6 ? 2 : 0) + Math.max(0, -rise - 1) * .3 + (b.edge ? 2.5 : 0));
    }
  }
  // jump pads: fly one for real to see where it lands, then again from the rim at a run, from all sides.
  // A pad that always gets there counts from everywhere around it, any other pad only from the sides where a run (also a bit askew) does.
  // Not in Capture the flag: a bot that misses such a pad now and then can try again for a power-up, but not with a flag.
  const fly = (p, vx, vz, to) => {
    const e = {x: p.x - vx / 6, y: 0, z: p.z - vz / 6, vx, vy: 0, vz, yaw: 0, ground: true, dashCd: 9, pw: {}, prtCd: 9, inp: {fwd: to ? 1 : 0, side: 0, jump: false, dash: false}};
    if (to) e.yaw = Math.atan2(-vx, -vz); // running in
    e.t = 0;
    do { if (to && e.t > .05) e.yaw = Math.atan2(e.x - to.x, e.z - to.z); physics(map, e, TICK_DT); e.t += TICK_DT; } while (e.t < 3 * G / tune.g && !e.ground);
    return e;
  };
  for (const p of map.pads) {
    const e = fly(p, 0, 0), land = nodeAt(e.x, e.y, e.z);
    const lands = (vx, vz) => { const q = fly(p, vx, vz, land); return q.ground && Math.abs(q.y - land.y) < .7; };
    const sure = land && [[9, 0], [-9, 0], [0, 9], [0, -9], [6.4, 6.4], [6.4, -6.4], [-6.4, 6.4], [-6.4, -6.4]].every(v => lands(...v));
    const from = n => { const a = Math.atan2(p.z - n.z, p.x - n.x); return [-.5, 0, .5].every(o => lands(9 * Math.cos(a + o), 9 * Math.sin(a + o))); };
    for (const n of nodes) if (n.y < .1 && Math.hypot(n.x - p.x, n.z - p.z) < 2) {
      for (let k = 1; k < n.from.length; k += 2) n.from[k] += 6;
      if (sure || map.mode !== 2 && land && land.y > 2 && from(n)) { n.fly = land; n.pad = p; link(n, land, e.t * tune.maxs); }
    }
  }
  // portals: walk into one from the front or the back, come out of the other
  map.portals.forEach((p, i) => {
    const q = map.portals[i ^ 1], b = q && nodeAt(q.x + q.nx * 1.5, q.y, q.z + q.nz * 1.5);
    if (!b) return;
    const inBox = n => Math.abs((n.x - p.x) * p.nx + (n.z - p.z) * p.nz) < .6 && Math.abs((n.x - p.x) * p.nz - (n.z - p.z) * p.nx) < 1.3 && Math.abs(n.y - p.y) < .5;
    // nobody can walk straight across a portal: a way over its spots costs extra
    for (const n of nodes) if (inBox(n)) for (let k = 1; k < n.from.length; k += 2) n.from[k] += NAV_PORTAL;
    for (const s of [1, -1]) {
      const a = nodeAt(p.x + p.nx * .8 * s, p.y, p.z + p.nz * .8 * s);
      if (!a || a === b || a.portal || Math.abs(a.y - p.y) > .5) continue;
      a.portal = {to: b, x: p.x - p.nx * s, z: p.z - p.nz * s}; link(a, b, inBox(a) ? .1 : NAV_PORTAL);
    }
  });
  // field: shortest way to one spot from everywhere (Dijkstra, with a bucket for every half metre)
  function field(goal) {
    const g = nodeAt(goal.x, goal.y, goal.z), dist = new Float32Array(nodes.length).fill(Infinity), next = new Int32Array(nodes.length).fill(-1), buckets = [];
    if (!g) return {dist, next, goal};
    dist[g.i] = 0; buckets[0] = [g];
    for (let k = 0; k < buckets.length; k++) for (let m = 0; buckets[k] && m < buckets[k].length; m++) {
      const b = buckets[k][m];
      if (Math.floor(dist[b.i] * 2) < k) continue; // already done from a nearer bucket
      for (let q = 0; q < b.from.length; q += 2) {
        const i = b.from[q], d = dist[b.i] + b.from[q + 1];
        if (d < dist[i] - 1e-4) { dist[i] = d; next[i] = b.i; (buckets[Math.floor(d * 2)] ||= []).push(nodes[i]); }
      }
    }
    return {dist, next, goal};
  }
  // where to walk now: a little ahead while the way is straight, so bots don't zigzag from spot to spot
  function step(f, e, out) {
    let n = nodeAt(e.x, e.y, e.z), dx, dz; out.jump = false; out.fly = null;
    if (n && e.ground && n.y > e.y + .7) { // slipped in under a ramp: first walk out to the nearest free floor
      let bd = 1e9;
      for (const m of nodes) { const d = Math.hypot(m.x - e.x, m.z - e.z); if (d < bd && Math.abs(m.y - e.y) < .7) { bd = d; n = m; } }
      out.x = n.x; out.z = n.z; return out;
    }
    if (!n || f.next[n.i] < 0) { out.x = f.goal.x; out.z = f.goal.z; return out; }
    for (let k = 0; k < 3; k++) {
      const m = nodes[f.next[n.i]], rise = m ? m.y - n.y : 0;
      if (k && (!m || n.fly === m || n.portal && n.portal.to === m || Math.abs(rise) > .05 || m.x - n.x !== dx || m.z - n.z !== dz)) return out;
      if (n.portal && n.portal.to === m) { out.x = n.portal.x; out.z = n.portal.z; return out; }
      if (n.fly === m) { out.fly = m; out.x = n.pad.x; out.z = n.pad.z; return out; }
      dx = m.x - n.x; dz = m.z - n.z; n = m; out.x = m.x; out.z = m.z;
      if (rise > .6) { out.jump = true; return out; }
    }
    return out;
  }
  return {nodes, nodeAt, field, step};
}

// Power-ups for bots, like a player: every few seconds a look around, and now and then a run to the nearest one that lies there.
// In a fight only to one close by, and never to a kind the bot still has. This block must be the same in index.html and sim.js (tests/bot-items.test.mjs).
const ITEMSEE = 30, ITEMNEAR = 14, ITEMWISH = .7, ITEMRUN = 10; // metres it looks, metres in a fight, chance per look, seconds before it gives up
function pickItem(items, x, z, pw, fight, zone) {
  let best = null, bd = fight ? ITEMNEAR : ITEMSEE;
  for (const it of items) {
    const d = Math.hypot(it.x - x, it.z - z), has = pw && (it.kind === 'shield' ? pw.shield : pw[it.kind] > 0);
    if (it.t > 0 || has || d >= bd || Math.hypot(it.x, it.z) > zone - 4) continue;
    bd = d; best = it;
  }
  return best;
}

function mkEnt(id, name, bot) {
  return {
    id, name, bot: !!bot, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0,
    ground: false, alive: false, respT: 0, charge: 1, dashCd: 0, score: 0, deaths: 0,
    prot: 0, lock: 0, inMatch: true, team: 0, lives: LIVES, out: false, flag: null,
    zoneT: 0, hillT: 0, raceIdx: 0, pw: {}, rare: null, streak: 0, lastKill: -9, lastPortal: -9, lastRail: -9, multi: 0, style: 0, killer: null, touch: false,
    inp: {fwd: 0, side: 0, jump: false, dash: false, fire: false},
    ai: {think: 0, seen: 0, st: 0, sd: 1, fw: 0, hop: false, errT: 0, ex: 0, ey: 0, cx: 0, cy: 0, wp: null, wpT: 0, stuck: 0, tgt: null},
    lastSeq: 0, lastRecvSeq: 0, inputQ: [], human: !bot, uid: null, fireBuf: 0, color: bot ? BOT_COLORS[id % BOT_COLORS.length] : 0x22f0ff, rfx: 0
  };
}

function cloneInput(input) {
  return {
    seq: input.seq >>> 0,
    fwd: Math.max(-1, Math.min(1, input.fwd || 0)),
    side: Math.max(-1, Math.min(1, input.side || 0)),
    buttons: (input.buttons || 0) & 255,
    yaw: input.yaw || 0,
    pitch: Math.max(-1.5, Math.min(1.5, input.pitch || 0)),
    ping: input.ping || 0
  };
}

function mergeEdgeButtons(dst, src) {
  dst.buttons |= (src.buttons || 0) & BTN_EDGE;
}

function applyQueuedInput(e, input) {
  e.lastSeq = input.seq >>> 0;
  e.yaw = input.yaw;
  e.pitch = input.pitch;
  e.inp.fwd = input.fwd;
  e.inp.side = input.side;
  e.inp.jump = !!(input.buttons & BTN_JUMP);
  if (input.buttons & BTN_DASH) e.inp.dash = true;
  e.inp.fire = !!(input.buttons & BTN_FIRE);
  e.touch = !!(input.buttons & BTN_TOUCH);
  e._ping = input.ping || 0;
}

// The weather of an online match and how far bots see in it, same rules as rollWeather, setWeather and fogSight in index.html
// (tests/bot-fog.test.mjs). Only weather with fog closer than the 90 m bots can see at all is listed.
const OUTDOOR = [2, 3, 5], WXFOG = {fog: [4, 48], rain: [18, 95], storm: [18, 95]}, FOGSEE = .8;
function rollWeather(r) { return r < .3 ? 'clear' : r < .46 ? 'rain' : r < .6 ? 'fog' : r < .72 ? 'storm' : r < .86 ? 'snow' : 'wind'; }
export function matchWeather(arena, seed) { return OUTDOOR.includes(arena) ? rollWeather(mulberry32((seed ^ 0x57ea7e12) >>> 0)()) : 'clear'; }
export function fogSight(arena, seed) {
  const f = WXFOG[matchWeather(arena, seed)];
  return f ? f[0] + (f[1] - f[0]) * FOGSEE : Infinity;
}

// big events: with some luck, and at most once a match, the map does one big thing. Everything follows from the match clock, so everyone online has it at the same moment,
// also who joins late. A new event: add its map here, and in index.html what it looks like (EVFX). This block must be the same in index.html and sim.js (tests/big-events.test.mjs).
const EVENTS = {1: ['lights'], 2: ['tanks'], 3: ['helicopter'], 7: ['fridge'], 8: ['boxes']}, EVWARN = 5, EVLEN = {lights: Infinity, helicopter: HELI.gone, tanks: 35, boxes: 25, fridge: Infinity}; // map number: its events, a match gets one of them at most. Seconds of warning, and how long each event lasts (Infinity = till the match ends)
const EVCHANCE = .5; // about one match in two has its event
const DARKSEE = 61.6; // lights off: how far bots see, as in a night match
const eventStart = len => len >= 150 ? 80 : 15; // between the rare power-ups and before the zone shrinks
// which event this match gets, '' = none: first the luck, then one of the map's events, each as likely. rnd = the dice, rules = what the host chose for the room.
// The boxes need the press, so without it they stay away
function pickEvent(arena, mode, rnd, rules = {}) {
  const luck = rnd() < EVCHANCE, can = (EVENTS[arena] || []).filter(k => !(k === 'boxes' && rules.press === 'off'));
  if (mode >= 5 || !can.length || rules.event === 'off' || !(luck || rules.event === 'always')) return '';
  return can.length > 1 ? can[Math.floor(rnd() * can.length)] : can[0];
}
// k = the event of this match, from pickEvent. Gives null, or {k, t: seconds since it began (below 0 = warning), on}
function bigEvent(k, mode, len, timeLeft) {
  const t = len - timeLeft - eventStart(len);
  return k && mode < 5 && t >= -EVWARN && t < EVLEN[k] ? {k, t, on: t >= 0} : null;
}
// end of big events
// online the match seed decides, so it is the same for everyone: k = the event of this match ('' = none), live = there is one, night = it starts at night and turns to day
// (online matches are day otherwise). pick = the host chose day (false) or night (true), and that wins. rules.event = by chance, always or off
export function matchEvent(arena, mode, seed, pick, rules = {}) {
  const rnd = mulberry32((seed ^ 0x2b1e7e47) >>> 0), k = pickEvent(arena, mode, rnd, rules);
  return {k, live: !!k, night: pick == null ? k === 'lights' && rnd() < .5 : pick};
}
export {TANK, tankAt, tankPush, ICE, FDOOR, doorAng, doorBox, doorPush, iceLanes, iceAt, icePush, iceFree, iceSize, bigEvent, pickEvent, eventStart, EVENTS, EVCHANCE, EVWARN, EVLEN, DARKSEE};

// King of the hill online: which of the count spots is the hill after n moves. From the match seed, so every screen knows it without asking
export function hillAt(seed, n, count) {
  const rnd = mulberry32((seed ^ 0x41c6ce57) >>> 0);
  let i = 0;
  for (let k = 0; k < n && count > 1; k++) { const j = Math.floor(rnd() * (count - 1)); i = j >= i ? j + 1 : j; }
  return i;
}

function foe(a, b) { return !a.team || a.team !== b.team; }

export function createMatch(opts = {}) {
  const mode = opts.mode | 0;
  const arena = opts.arena | 0;
  const seed = (opts.seed == null ? 1 : opts.seed) >>> 0;
  const map = buildMap({seed, arena, mode});
  const rng = map.rng;
  const ents = [];
  const events = [];
  const history = [];
  const matchLen = mode === 6 ? TRAIN : clampRoundLen(opts.matchLen == null ? MATCH : opts.matchLen);
  const maxScore = clampMaxScore(mode, opts.maxScore), rules = cleanRules(mode, opts.rules);
  const tune = map.tune = tuneOf(rules);
  if (rules.power === 'off') map.items.length = 0;
  let tick = 0, gt = 0, timeLeft = matchLen, ended = false, winner = null;
  let zoneR = 999, hill = map.hill, hillOwner = null, hillCap = 0, hillCapper = null, hillMoves = 0;
  const caps = [0, 0, 0];
  const flags = map.flags;
  const recharge = mode === 5 ? 0.5 : mode === 6 ? 0.7 : tune.beam, hitRad = HIT_RAD * tune.hit;
  const train = {tg: [], hits: 0};
  // the rare power-up: once or twice a match, same times as offline. Its own dice, so the rest of the match rolls the same
  const rareRnd = mulberry32(seed ^ 0x5a4e);
  const rare = {next: [], state: 0, kind: null, life: 0, bag: []}; // state: 0 none, 1 coming, 2 there to take
  const TM = mode === 1 || mode === 2, LS = mode === 3, SOLO = mode === 5 || mode === 6;
  const skill = SK[rules.diff], ctfBot = CTF_BOTS[rules.diff];

  if (!SOLO && rules.power === 'all') rare.next = [40 + rareRnd() * 30, 110 + rareRnd() * 30].filter(t => t < matchLen - 20);

  function emit(kind, a, b, extra) { events.push({kind, a, b, extra: extra || {}, tick}); }

  function spawn(e) {
    const others = ents.filter(o => o !== e && o.alive);
    let list = mode === 2 ? map.spawns.filter(s => ![flags[1], flags[2]].some(f => Math.hypot(f.home.x - s[0], f.home.z - s[1]) < 5)) : map.spawns;
    if (map.heli && map.heli.now && map.heli.now.y < HELI.fly) list = list.filter(s => Math.hypot(s[0], s[1]) > 5); // the helicopter is there
    if (zoneR < 200) {
      const inZ = (x, z, m) => Math.hypot(x, z) < zoneR - m;
      let l = list.filter(s => inZ(s[0], s[1], 4));
      if (l.length < 4) l = l.concat(map.waypoints.filter(w => inZ(w.x, w.z, 3)).map(w => [w.x, w.z, 0]));
      if (!l.length) l = [map.spawns[map.spawns.length - 1]];
      list = l;
    }
    const scored = list.map(s => {
      let m = 1e9; for (const o of others) m = Math.min(m, Math.hypot(o.x - s[0], o.z - s[1]));
      return [m + rng() * 8, s];
    }).sort((a, b) => b[0] - a[0]);
    const s = scored[Math.floor(rng() * Math.min(2, scored.length))][1];
    e.x = s[0]; e.y = s[2] || 0; e.z = s[1]; e.vx = e.vy = e.vz = 0;
    e.yaw = Math.atan2(s[0], s[1]); e.pitch = 0;
    e.pw = {}; e.alive = true; e.charge = 1; e.prot = SPAWNLOCK + rules.shield; e.lock = SPAWNLOCK; e.fireBuf = 0; e.dashCd = 0; e.ground = false; e.jumpT = e.railT = 0;
    e.ai.tgt = e.ai.fly = e.ai.wp = e.ai.top = e.ai.item = null; e.ai.railT = 0; e.raceIdx = e.raceIdx || 0;
    emit(3, e.id, 255, {x: e.x, y: e.y, z: e.z, rfx: e.rfx | 0});
  }

  function dropFlag(v) {
    const f = v.flag; v.flag = null; if (!f) return;
    // beamed in the air: the flag falls to what is below, same as offline. It never stays on the helicopter
    const up = Math.max(0, rayWorld({boxes: map.boxes.filter(b => !b.heli), ramps: map.ramps}, {x: v.x, y: v.y + .05, z: v.z}, {x: 0, y: -1, z: 0}, 60) - .05);
    f.carrier = null; f.pos = {x: v.x, y: Math.max(0, v.y - up), z: v.z}; f.dropT = 15;
  }
  const atHome = f => f.carrier == null && Math.hypot(f.pos.x - f.home.x, f.pos.z - f.home.z) < .1 && Math.abs((f.pos.y || 0) - f.home.y) < .2;

  function down(v) {
    v.pw = {}; v.rare = null; v.alive = false; v.respT = rules.resp; v.deaths++; v.streak = 0; v.zoneT = 0;
    if (v.flag) dropFlag(v);
    if (LS) {
      v.lives--;
      if (v.lives <= 0) v.out = true;
    }
  }

  // Last standing: one player left ends the match. Call it after the kill is sent, or the last kill comes too late to be paid
  function lastOne() {
    if (!LS || ended) return;
    const left = ents.filter(e => e.inMatch && !e.out);
    if (left.length <= 1 && ents.some(e => e.out)) { ended = true; winner = left[0] ? left[0].id : null; emit(5, winner == null ? 255 : winner, 255, {mode}); }
  }

  // style for flags and the hill. why: 1 flag brought back, 2 flag captured, 3 a second on the hill
  function addStyle(e, pts, why) {
    e.style += pts;
    if (e.human) emit(8, e.id, why, {p: pts, st: e.style});
  }

  // which tricks a kill was. at = where the victim was on the shooter's screen
  function tricksOf(v, k, dist, head, at) {
    const up = rayWorld(map, {x: at.x, y: at.y + .05, z: at.z}, {x: 0, y: -1, z: 0}, 60) - .05;
    const is = [head, !k.ground, !at.ground && up > 1.2, dist > 40, Math.hypot(k.vx, k.vz) > 14, k.killer === v.id];
    const extra = (gt - k.lastPortal < 3 ? KILL_PORTAL : 0) | (gt - k.lastRail < 2.5 ? KILL_RAIL : 0);
    return is.reduce((n, on, i) => n | (on ? 1 << i : 0), extra);
  }

  function kill(v, k, dist, head, at) {
    const gold = k.rare && k.rare.k === 'gold';
    const bits = tricksOf(v, k, dist, head, at) | (v.rare ? KILL_KING : 0) | (gold ? KILL_GOLD : 0);
    down(v);
    if (gold && --k.rare.n <= 0) k.rare = null;
    if (k.killer === v.id) k.killer = null; // paid back, same as offline
    v.killer = k.id;
    k.score++; k.streak++;
    k.multi = gt - k.lastKill < 3 ? k.multi + 1 : 1; k.lastKill = gt;
    const pts = killPoints(bits, k.multi, k.streak, k.pw && k.pw.style > 0);
    k.style += pts;
    // t tricks, p points, st style total, m multi kill, s streak
    emit(2, k.id, v.id, {score: k.score, t: bits, p: pts, st: k.style, m: k.multi, s: k.streak});
    lastOne();
    if ((mode === 1 ? teamTotal(k.team) >= maxScore : mode === 0 && k.score >= maxScore) && !ended) {
      ended = true; winner = k.id; emit(5, k.id, 255, {mode, score: k.score});
    }
  }
  function teamTotal(t) { return ents.reduce((n, e) => n + (e.inMatch && e.team === t ? e.score : 0), 0); }

  // in the air a shot is only a small nudge, opposite to the aim
  function recoil(sh, dir) { sh.vx -= dir.x * RECOIL; sh.vy -= dir.y * RECOIL; sh.vz -= dir.z * RECOIL; }
  function railJump(sh, end, dir, hit) {
    // a floor or ramp: just before the hit there is ground right below the beam. Next to a wall there is not
    const floor = !hit && end.y < sh.y + .9 && rayWorld(map, {x: end.x - dir.x * .05, y: end.y - dir.y * .05, z: end.z - dir.z * .05}, {x: 0, y: -1, z: 0}, 1) < .06;
    const was = sh.ground, just = floor && !was && sh.jumpT > 0 && Math.abs(end.y - sh.jumpY) < .8;
    if (!was && !just) return recoil(sh, dir);
    if (hit) return;
    let ax = sh.x - end.x, ay = sh.y + .9 - end.y, az = sh.z - end.z;
    if (just || floor && Math.abs(end.y - sh.y) < .8) { const k = EYE / (ay - .9 + EYE); ax *= k; az *= k; ay = .9; } // same aim, as seen with your feet on that floor
    const p = railPush(ax, ay, az, floor, dir);
    if (!p) return;
    const y = p[1] * tune.rail, [x, z] = railSide(sh.vx, sh.vz, p[0] * tune.rail, p[2] * tune.rail);
    sh.vx += x; sh.vz += z;
    if (just) { sh.vy = Math.max(sh.vy, railUp(y, sh.y - sh.jumpY, tune.g)); sh.jumpT = 0; }
    else sh.vy = Math.max(0, sh.vy) + y; // on a ramp your fall speed builds up while you stand: leave it out
    if (y > .5) { sh.ground = false; if (was && floor) { sh.railT = COMBO_T; sh.railV = y; sh.jumpY = sh.y; } }
    sh.lastRail = gt;
  }

  function fire(sh, dir, rewind) {
    if (!sh.alive || sh.lock > 0 || sh.charge < 1) return null;
    sh.prot = 0; sh.charge = 0;
    const o = {x: sh.x, y: sh.y + EYE, z: sh.z}, rk = sh.rare && sh.rare.k;
    if (rk === 'nuke') return nuke(sh);
    let hs = rayWorld(map, o, dir, 250), hit = null;
    const targets = rewind || ents;
    if (rk === 'rail') { if (!sh.ground) recoil(sh, dir); return railShot(sh, o, dir, targets); }
    for (const e of targets) {
      const live = rewind ? e : e;
      if ((live.id ?? e.id) === sh.id || !(rewind ? e.alive : e.alive) || !foe(sh, e)) continue;
      const s = rayEnt(o, dir, rewind ? {x: e.x, y: e.y, z: e.z} : e, hs, hitRad);
      if (s < hs) { hs = s; hit = e; }
    }
    if (mode === 6) {
      for (const t of train.tg) {
        const ocx = t.x - o.x, ocy = t.y - o.y, ocz = t.z - o.z;
        const along = ocx * dir.x + ocy * dir.y + ocz * dir.z; if (along < 0) continue;
        const d2 = ocx * ocx + ocy * ocy + ocz * ocz - along * along, rr = (t.r + .15) ** 2;
        if (d2 > rr) continue;
        const s = along - Math.sqrt(rr - d2);
        if (s < hs) { hs = s; hit = null; t.dead = true; sh.score++; train.hits++; }
      }
      train.tg = train.tg.filter(t => !t.dead);
      while (train.tg.length < 6) trainAdd();
    }
    const end = {x: o.x + dir.x * hs, y: o.y + dir.y * hs, z: o.z + dir.z * hs};
    railJump(sh, end, dir, hit);
    // headshots only: a body stops the beam, but nobody is hit
    if (hit && tune.heads && !headHit(sh, o, dir, hit)) hit = null;
    emit(1, sh.id, hit ? hit.id : 255, {ex: end.x, ey: end.y, ez: end.z, ...(rk === 'gold' ? {r: 'gold'} : {})});
    if (hit) strike(sh, hit, o, dir, hs);
    return {hit: hit ? hit.id : null, end};
  }

  const headHit = (sh, o, dir, at) => isHead(o, dir, at, (sh.touch ? HEAD_RAD_TOUCH : HEAD_RAD) * tune.hit);
  // a beam or blast reaches someone. at = where the shooter saw them
  function strike(sh, at, o, dir, dist) {
    const victim = ents.find(e => e.id === at.id);
    if (!victim || !victim.alive || victim.prot > 0) return;
    if (victim.pw && victim.pw.shield) victim.pw.shield = false;
    else if (mode !== 5) kill(victim, sh, dist, headHit(sh, o, dir, at), at);
  }

  // Railstorm: the beam ignores walls and goes through every enemy in its line
  function railShot(sh, o, dir, targets) {
    const hits = targets.filter(e => e.id !== sh.id && e.alive && foe(sh, e) && (!tune.heads || headHit(sh, o, dir, e)))
      .map(e => [rayEnt(o, dir, e, 250, hitRad * 1.2), e]).filter(h => h[0] < 250).sort((a, b) => a[0] - b[0]);
    const end = {x: o.x + dir.x * RAIL_LEN, y: o.y + dir.y * RAIL_LEN, z: o.z + dir.z * RAIL_LEN};
    emit(1, sh.id, 255, {ex: end.x, ey: end.y, ez: end.z, r: 'rail'});
    for (const [t, e] of hits) strike(sh, e, o, dir, t);
    return {hit: hits.length ? hits[0][1].id : null, end};
  }

  // Nuke pulse: one blast that kills every enemy near enough that it can reach (walls block it)
  function nuke(sh) {
    sh.rare = null;
    const c = {x: sh.x, y: sh.y + 1, z: sh.z};
    emit(10, sh.id, 2, {});
    for (const e of ents) {
      if (e === sh || !e.alive || !foe(sh, e)) continue;
      const dx = e.x - c.x, dy = e.y + 1 - c.y, dz = e.z - c.z, L = Math.hypot(dx, dy, dz) || .01;
      if (L > NUKER) continue;
      const d = {x: dx / L, y: dy / L, z: dz / L};
      if (rayWorld(map, c, d, L) >= L - .3) strike(sh, e, c, d, L);
    }
    return {hit: null, end: c};
  }

  function trainAdd() {
    train.tg.push({
      x: (rng() * 2 - 1) * 28, y: 2 + rng() * 9, z: (rng() * 2 - 1) * 28,
      r: rng() < .3 ? .9 : .6, ph: rng() * 6, w: .5 + rng() * 1.2,
      ax: (rng() * 2 - 1) * 6, az: (rng() * 2 - 1) * 6, ay: rng() * 2, life: 6 + rng() * 4
    });
  }

  const aimY = tune.heads ? HEAD_Y : 1.1; // where bots look and aim on a body
  function visible(a, b) {
    const o = {x: a.x, y: a.y + EYE, z: a.z};
    const dx = b.x - o.x, dy = b.y + aimY - o.y, dz = b.z - o.z, len = Math.hypot(dx, dy, dz) || 1;
    return rayWorld(map, o, {x: dx / len, y: dy / len, z: dz / len}, len) >= len - .05;
  }

  // ---------- bots in Capture the flag ----------
  let nav = null;
  const routes = {};
  // route map to a base, or to a flag on the ground; made once and kept until that flag lies somewhere else
  function routeTo(key, p) {
    nav ||= buildNav(map);
    const r = routes[key];
    if (r && r.goal.x === p.x && r.goal.y === p.y && r.goal.z === p.z) return r;
    return routes[key] = nav.field({x: p.x, y: p.y, z: p.z});
  }
  const near2 = (b, p) => Math.hypot(b.x - p.x, b.z - p.z);
  // what this bot runs for: a place, and the route map that leads there
  function ctfGoal(b) {
    const t = b.team, mine = flags[t], theirs = flags[3 - t];
    const base = k => ({p: flags[k].home, r: routeTo('base' + k, flags[k].home)}), lying = f => atHome(f) ? base(f.team) : {p: f.pos, r: routeTo('drop' + f.team, f.pos)};
    if (b.flag) return base(t);
    const thief = mine.carrier == null ? null : ents.find(e => e.id === mine.carrier);
    if (thief && near2(b, thief) < ctfBot.near && Math.abs(thief.y - b.y) < 2) return {p: thief, r: null};
    if (mine.carrier == null && !atHome(mine) && (near2(b, mine.pos) < ctfBot.near || theirs.carrier != null)) return lying(mine);
    if (thief && theirs.carrier != null) return base(3 - t); // the thief must come home some time: wait for him there
    if (theirs.carrier != null) return base(t);
    return lying(theirs);
  }
  // steer to the goal whatever the gun points at. Sets fwd, side and jump
  function ctfMove(b, dt) {
    const ai = b.ai, inp = b.inp, mine = flags[b.team], theirs = flags[3 - b.team];
    ai.ctfR = (ai.ctfR || 0) - dt;
    if (ai.ctfR <= 0) {
      const urgent = !atHome(mine) || (theirs.carrier == null && !atHome(theirs));
      ai.ctfR = urgent ? ctfBot.react : .9 + rng() * .8;
      ai.ctfOn = rng() < (urgent ? ctfBot.commit + .08 : ctfBot.grab);
    }
    if (!b.flag && !ai.ctfOn) { ai.fly = null; return null; }
    const way = ai.way ||= {x: 0, z: 0};
    if (b.ground || !ai.fly) {
      const g = ctfGoal(b);
      if (g.r) nav.step(g.r, b, way); else { way.x = g.p.x; way.z = g.p.z; way.jump = false; way.fly = null; }
      ai.fly = way.fly;
    } else { way.x = ai.fly.x; way.z = ai.fly.z; way.jump = false; } // on a jump pad: steer to where it lands
    const dx = way.x - b.x, dz = way.z - b.z, l = Math.hypot(dx, dz);
    if (l < .3) { inp.fwd = inp.side = 0; return way; }
    const sy = Math.sin(b.yaw), cy = Math.cos(b.yaw);
    inp.fwd = (dx * -sy + dz * -cy) / l; inp.side = (dx * cy + dz * -sy) / l;
    inp.jump = way.jump;
    return way;
  }

  // bots can't see a ghost unless they are right next to it
  const ghosted = (e, b) => e.pw && e.pw.ghost > 0 && Math.hypot(e.x - b.x, e.y - b.y, e.z - b.z) > GHOSTNEAR;

  // Walk to the rare power-up, whatever the bot aims at. It lies on top of the middle, and the two jump pads beside it throw you up there
  function botToRare(b) {
    if (rare.state !== 2 || !b.ai.wantRare || mode === 2 || ents.some(e => e.rare)) return;
    const s = map.rareSpot, low = b.ground && b.y < s.y - 1;
    // up by a pad beside the middle; a hill with a gap has one pad per deck, so take the one on the side of the rare one
    const pz = map.hill.beside ? (s.x < 0 ? -11 : 11) : b.z < 0 ? -11 : 11;
    const midPads = map.pads.filter(p => Math.abs(p.x) < 5), to = low ? map.pads.find(p => p.z === pz && Math.abs(p.x) < 5) || midPads.sort((a, c) => Math.abs(a.z - pz) - Math.abs(c.z - pz))[0] || {x: 0, z: pz} : s;
    let gx = to.x, gz = to.z, hop = false;
    if (low) { // walk round loose props to the pad; a pad only works with your feet on it
      const way = b.ai.rareWay ||= {x: 0, z: 0}, r = routeTo('rare' + pz, {x: to.x, y: 0, z: to.z});
      nav.step(r, b, way);
      gx = way.x; gz = way.z; hop = !!way.jump;
      if (arena === 8 && Math.hypot(b.x - to.x, b.z - to.z) > 1.4) { gx = to.x - Math.sign(to.x || 1) * 1.8; gz = to.z; }
    }
    const dx = gx - b.x, dz = gz - b.z, l = Math.hypot(dx, dz) || 1, sy = Math.sin(b.yaw), cy = Math.cos(b.yaw);
    b.inp.fwd = (dx * -sy + dz * -cy) / l; b.inp.side = (dx * cy + dz * -sy) / l;
    if (low) b.inp.jump = hop && Math.hypot(b.x - to.x, b.z - to.z) > 2.5;
    if (low && Math.hypot(b.x - to.x, b.z - to.z) < 1.2) { b.inp.fwd = 1; b.inp.side = 0; }
  }

  // run to a power-up, whatever the bot aims at
  function botToItem(b, dt, fight) {
    const ai = b.ai;
    if (mode === 2 || mode === 4 && hill || SOLO || b.rare || ai.wantRare && rare.state === 2) { ai.item = null; return; }
    ai.itemT = (ai.itemT ?? 1) - dt;
    if (ai.item && (ai.item.t > 0 || ai.itemT <= 0)) { ai.item = null; ai.itemT = 2 + rng() * 3; }
    if (!ai.item && ai.itemT <= 0) {
      ai.itemT = 2 + rng() * 3;
      if (rng() < ITEMWISH * ((PERS[b.name] || {}).camp ? .5 : 1)) ai.item = pickItem(map.items, b.x, b.z, b.pw, fight, zoneR);
      if (ai.item) ai.itemT = ITEMRUN;
    }
    const way = ai.item && climb(b, ai.item);
    if (!way) { ai.item = null; return; }
    const dx = way.x - b.x, dz = way.z - b.z, l = Math.hypot(dx, dz), sy = Math.sin(b.yaw), cy = Math.cos(b.yaw);
    if (l < .1) return;
    b.inp.fwd = (dx * -sy + dz * -cy) / l; b.inp.side = (dx * cy + dz * -sy) / l; b.inp.jump = way.jump;
    if (!fight) { ai.top = null; ai.wp = {x: way.x, y: 0, z: way.z}; ai.wpT = 1; } // nobody to aim at: look where you go
  }

  // the next step to a spot up high, or null if there is no way up
  function climb(b, p) {
    const r = routeTo('up' + p.x + ',' + p.z, p), n = nav.nodeAt(b.x, b.y, b.z), way = b.ai.upWay ||= {x: 0, z: 0};
    if (b.ground) {
      if (!n || !(r.dist[n.i] < Infinity)) return null;
      nav.step(r, b, way);
    } else if (way.fly) { way.x = way.fly.x; way.z = way.fly.z; way.jump = false; } // on a jump pad: steer to where it lands
    return way;
  }

  // the way up a tower: the foot of its ramp, then the top of the ramp
  function navTo(b, g) {
    if (g.y < 2 || b.y > g.y - 1) return g;
    const far = re => Math.hypot(re.hi.x - g.x, re.hi.y - g.y, re.hi.z - g.z);
    const re = map.rampEnds.reduce((a, c) => far(c) < far(a) ? c : a);
    return rampY(re.r, b.x, b.z) !== null ? re.hi : re.lo;
  }

  // nor anyone deeper in the fog than a player can see
  const sight = fogSight(arena, seed);
  // hunter sight looks through fog and walls, for bots up to HUNTSEE m
  const hunts = (e, b) => !!b.rare && b.rare.k === 'hunt' && Math.hypot(e.x - b.x, e.y - b.y, e.z - b.z) < HUNTSEE;
  // lights off, by the event or because the match started at night: bots see as far as in an offline night match
  const event = matchEvent(arena, mode, seed, rules.night, rules);
  if (map.line) map.line.rush = pressPlan(rules.press, event.k === 'boxes' ? eventStart(matchLen) : null);
  if (map.line) { map.line.toast = true; map.line.g = tune.g; }
  if (map.heli) map.heli.start = event.k === 'helicopter' ? eventStart(matchLen) : null;
  if (event.k === 'tanks') map.column.from = eventStart(matchLen);
  if (event.k === 'fridge') { map.ice.start = eventStart(matchLen); map.ice.lanes = iceLanes(arena, seed, map); map.waypoints = map.waypoints.filter(p => iceFree(map.ice.lanes, p)); }
  const darkSight = () => { const ev = event.k === 'lights' && bigEvent(event.k, mode, matchLen, timeLeft), flip = !!ev && ev.on; return event.night !== flip ? DARKSEE : Infinity; };
  const inFog = (e, b) => Math.hypot(e.x - b.x, e.y - b.y, e.z - b.z) > Math.min(sight, darkSight()) && !hunts(e, b);

  function botThink(b, dt) {
    const inp = b.inp, ai = b.ai, pe = PERS[b.name] || {};
    inp.fwd = 0; inp.side = 0; inp.jump = false; inp.fire = false;
    ai.think -= dt;
    if (ai.think <= 0) {
      ai.think = (skill.think || .15) + rng() * .1;
      let best = null, bd = 1e9;
      for (const e of ents) {
        if (e === b || !e.alive || !foe(b, e) || e.out || ghosted(e, b) || inFog(e, b)) continue;
        let d = Math.hypot(e.x - b.x, e.y - b.y, e.z - b.z);
        if (e === ai.tgt) d *= .7;
        if (d < bd && d < 90 && (visible(b, e) || hunts(e, b))) { bd = d; best = e; }
      }
      if (best !== ai.tgt) { ai.tgt = best; ai.seen = 0; ai.holdT = 0; }
    }
    if (ai.tgt && (ghosted(ai.tgt, b) || inFog(ai.tgt, b))) ai.tgt = null; // a ghost, or someone who runs into the fog, drops out of sight at once
    const tg = ai.tgt, nuker = b.rare && b.rare.k === 'nuke';
    if (tg && tg.alive) {
      ai.seen += dt;
      const dx = tg.x - b.x, dy = tg.y + aimY - (b.y + EYE), dz = tg.z - b.z, hd = Math.hypot(dx, dz), dist = Math.hypot(hd, dy);
      ai.errT -= dt;
      if (ai.errT <= 0) {
        ai.errT = .25 + rng() * .35;
        const m = skill.err * (pe.aim || 1) * (1 + Math.hypot(tg.vx, tg.vz) / 12 + (tg.ground ? 0 : .4));
        ai.ex = (rng() * 2 - 1) * m; ai.ey = (rng() * 2 - 1) * m * .6;
      }
      const f = Math.min(1, dt * 5);
      ai.cx += (ai.ex - ai.cx) * f; ai.cy += (ai.ey - ai.cy) * f;
      const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, hd || 1e-6);
      const errCap = skill.cone * .45;
      const wy = yaw + Math.max(-errCap, Math.min(errCap, ai.cx)), wp = pitch + Math.max(-errCap, Math.min(errCap, ai.cy));
      const max = skill.turn * dt;
      b.yaw += Math.max(-max, Math.min(max, angDiff(wy, b.yaw)));
      b.pitch += Math.max(-max, Math.min(max, wp - b.pitch));
      ai.st -= dt;
      if (ai.st <= 0) {
        ai.st = (skill.strafe || .45) + rng() * 1.0; ai.sd = rng() < .5 ? -1 : 1;
        ai.fw = dist > (pe.far || 28) ? 1 : dist < (pe.near || 9) ? -1 : (rng() * 2 - 1) * .5;
        ai.hop = rng() < .4 * skill.move;
      }
      if (nuker) ai.fw = 1; // walk close before the blast
      const mv = Math.min(1, skill.move * (pe.move || 1));
      inp.side = ai.sd * mv; inp.fwd = ai.fw * mv; inp.jump = ai.hop;
      if (b.ground && map.props && map.props.some(p => p.h <= 1.4 && Math.hypot(b.x - Math.sin(b.yaw) * 1.3 - p.x, b.z - Math.cos(b.yaw) * 1.3 - p.z) < Math.max(p.w, p.d) / 2 + RAD)) inp.jump = true;
      if (b.dashCd <= 0 && rng() < dt * .3 * skill.move * (pe.dash || 1)) inp.dash = true;
      const face = dirOf(b.yaw, b.pitch);
      const aimDot = (face.x * dx + face.y * dy + face.z * dz) / (dist || 1);
      if (b.charge >= 1 && !(nuker && dist >= 10) && ai.seen > skill.react && aimDot >= Math.cos(skill.cone) && visible(b, tg)) {
        ai.holdT = (ai.holdT || 0) + dt;
        if (ai.holdT >= (skill.hold || 0)) { inp.fire = true; ai.seen = skill.react * .5; ai.holdT = 0; }
      } else ai.holdT = 0;
    } else {
      ai.tgt = null;
      ai.wpT -= dt;
      const top = ai.top; // the tower a camper is on its way to, or sits on
      if (top ? ai.wpT <= 0 : !ai.wp || ai.wpT <= 0 || Math.hypot(ai.wp.x - b.x, ai.wp.z - b.z) < (ai.wp.y > 2 ? 1 : 2) && ai.wp.y < b.y + 2) {
        ai.top = pe.camp && mode !== 4 && map.towerTops.length && rng() < .7 ? map.towerTops[Math.floor(rng() * map.towerTops.length)] : null;
        ai.wp = map.waypoints[Math.floor(rng() * map.waypoints.length)] || {x: 0, y: 0, z: 0};
        ai.wpT = pe.camp || ai.wp.y > 2 ? 12 : 7;
      }
      if (ai.top) ai.wp = navTo(b, ai.top);
      const way = !ai.top && ai.wp.y > 2 ? climb(b, ai.wp) : null, to = way || ai.wp; // a power-up up high: by ramp or jump pad
      const sit = ai.top && b.y > ai.top.y - 1 && Math.hypot(ai.top.x - b.x, ai.top.z - b.z) < 3; // up there: stand still and look around
      const wy = sit ? b.yaw + dt * .8 : Math.atan2(-(to.x - b.x), -(to.z - b.z));
      b.yaw += Math.max(-5 * dt, Math.min(5 * dt, angDiff(wy, b.yaw)));
      b.pitch -= Math.max(-5 * dt, Math.min(5 * dt, b.pitch)); // nobody to aim at: gun level again, like offline
      inp.fwd = sit ? 0 : 1; inp.jump = way ? way.jump : !sit && ai.hop && skill.move > .6; // no hops on the way up: a jump pad only works with your feet on it
    }
    botToItem(b, dt, !!(tg && tg.alive));
    botToRare(b);
    if (Math.hypot(b.x, b.z) > zoneR - 4) {
      const wy = Math.atan2(b.x, b.z);
      b.yaw += Math.max(-5 * dt, Math.min(5 * dt, angDiff(wy, b.yaw)));
      inp.fwd = 1;
    }
    if (mode === 2 && b.team) {
      const way = ctfMove(b, dt);
      if (way && !(tg && tg.alive)) ai.wp = {x: way.x, y: 0, z: way.z}; // nobody to aim at: look where you go
    }
    if (mode === 4 && hill && !(Math.abs(b.x - hill.x) < hill.w / 2 && Math.abs(b.z - hill.z) < hill.d / 2)) {
      const wy = Math.atan2(-(hill.x + hillSide(hill, b.x) - b.x), -(hill.z - b.z));
      b.yaw += Math.max(-4 * dt, Math.min(4 * dt, angDiff(wy, b.yaw)));
      inp.fwd = 1;
    }
    const sp = Math.hypot(b.vx, b.vz);
    if ((inp.fwd || inp.side) && sp < 1.5 && b.ground && !(b.lock > 0)) ai.stuck += dt; else ai.stuck = 0;
    if (ai.stuck > .3) inp.jump = true;
    if (ai.stuck > 1.2) { ai.wp = ai.top = null; ai.stuck = 0; }
    // rail jump: hop, then beam the floor. Not on the way to a jump pad, that only works with your feet on it
    if (pe.rail) {
      if (ai.railT > 0) { ai.railT -= dt; if (ai.railT <= 0) fire(b, dirOf(b.yaw, -1.35)); }
      else if (b.ground && b.charge >= 1 && !ai.fly && rng() < dt * (tg ? .12 : .4)) { inp.jump = true; ai.railT = .05; }
    }
  }

  // guess = a player's own screen online: the server decides who the press gets
  function updMovers(guess) {
    if (map.heli) {
      const was = map.heli.now, now = placeHeli();
      for (const e of ents) if (e.alive) { const q = heliMove(was, now, e.x, e.y, e.z); if (q) { e.x = q.x; e.y = q.y; e.z = q.z; if (q.head) e.vy = Math.min(e.vy, 0); } }
    }
    // the fridge doors on their way: ang only while they swing
    const dt = map.ice.start == null ? -1 : gt - map.ice.start;
    map.ice.ang = dt > 0 && dt < FDOOR.swing + .05 ? doorAng(dt) : 0;
    if (map.ice.ang) for (const m of [1, -1]) for (const e of ents) if (e.alive) { const q = doorPush(map.ice.ang, m, e.x, e.y, e.z); if (q) { e.x = q.x; e.z = q.z; } }
    for (const m of map.movers) {
      const p = m.fn(gt);
      const dx = p.x - m.last.x, dy = p.y - m.last.y, dz = p.z - m.last.z;
      for (const e of ents) {
        if (!e.alive || !e.ground || m.heli === 1 || Math.abs(dy) > 9) continue; // heliMove() took who is on board along; that far in one tick = it goes away, nobody rides along
        if (Math.abs(e.y - m.b.max[1]) < .08 && e.x > m.b.min[0] - RAD && e.x < m.b.max[0] + RAD && e.z > m.b.min[2] - RAD && e.z < m.b.max[2] + RAD) {
          e.x += dx; e.y += dy; e.z += dz;
          if (m.tank) e.z = Math.max(RAD - 40, Math.min(40 - RAD, e.z)); // the wall sweeps you off the back
        }
      }
      m.b.min[0] = p.x - m.w / 2; m.b.max[0] = p.x + m.w / 2; m.b.min[2] = p.z - m.d / 2; m.b.max[2] = p.z + m.d / 2; m.b.min[1] = p.y - m.h; m.b.max[1] = p.y;
      m.last.x = p.x; m.last.y = p.y; m.last.z = p.z;
      if (m.toast && map.line.toast) {
        const {v} = toastAt(gt, map.line.g);
        if (v) for (const e of ents) if (e.alive) {
          const q = toastHit(m.b, v, e.x, e.y, e.z);
          if (q && q.vy) { e.y = q.y; e.vy = Math.max(e.vy, q.vy); e.ground = false; } else if (q) e.z = q.z;
        }
      }
      if (m.box && p.y > 0) for (const e of ents) if (e.alive) { const z = boxPush(m.b, e.x, e.y, e.z); if (z !== null) e.z = z; }
      if (m.tank && p.y > 0) for (const e of ents) if (e.alive) { const q = tankPush(m.b, e.x, e.y, e.z); if (q) { e.x = q[0]; e.z = q[1]; } }
      if (m.ice && p.y > 0) for (const e of ents) if (e.alive) { const q = icePush(m.b, dx, dz, e.x, e.y, e.z); if (q) { e.x = q.x; e.z = q.z; } }
      if (m.press) for (const e of ents) if (e.alive) {
        const q = pressOn(m.b, e.x, e.y, e.z, boxUnder(map.movers, e.x, e.y, e.z)); e.pressed = !!(q && q.dead);
        if (!q) continue;
        if (!q.dead) { e.x = q.x; e.z = q.z; if (q.y !== e.y) { e.y = q.y; e.vy = Math.min(e.vy, 0); } }
        else if (!guess && e.inMatch) { down(e); emit(2, 255, e.id, {crush: true}); lastOne(); }
      }
    }
  }

  function updFlags(dt) {
    if (mode !== 2) return;
    for (const t of [1, 2]) {
      const f = flags[t];
      if (f.carrier != null) { const c = ents.find(e => e.id === f.carrier); if (c) f.pos = {x: c.x, y: c.y + .4, z: c.z}; }
      else if (!atHome(f)) { f.dropT -= dt; if (f.dropT <= 0) f.pos = {...f.home}; }
      for (const e of ents) {
        if (!e.alive || !e.inMatch || f.carrier != null) continue; // seat 0 (the host) is a carrier too
        if (Math.hypot(e.x - f.pos.x, e.z - f.pos.z) > 1.5 || Math.abs(e.y - f.pos.y) > 1.6) continue;
        if (e.team === t) {
          if (!atHome(f)) { f.pos = {...f.home}; addStyle(e, STYLE_FLAG_BACK, 1); }
          else if (e.flag) {
            const g = e.flag; e.flag = null; g.carrier = null; g.pos = {...g.home};
            caps[t]++; addStyle(e, STYLE_FLAG_CAP, 2);
            if (caps[t] >= maxScore && !ended) { ended = true; winner = e.id; emit(5, e.id, 255, {mode, caps: caps[t], w: t}); }
          }
        } else if (!e.flag) { f.carrier = e.id; e.flag = f; }
      }
    }
  }

  function updZone(dt) {
    if (mode === 2 || SOLO || !rules.zone) zoneR = 999;
    else if (LS) zoneR = Math.max(9, 60 - (matchLen - timeLeft) * 51 / Math.max(1, matchLen - 30));
    else zoneR = timeLeft < 30 ? 15 + 45 * timeLeft / 30 : 999;
    for (const e of ents) {
      if (!e.alive || !e.inMatch) continue;
      if (Math.hypot(e.x, e.z) > zoneR) {
        e.zoneT = (e.zoneT || 0) + dt;
        if (e.zoneT > 2) { down(e); emit(2, 255, e.id, {zone: true}); lastOne(); }
      } else e.zoneT = 0;
    }
  }

  function updItems() {
    for (const it of map.items) {
      if (it.t > 0) { it.t -= TICK_DT; if (it.t <= 0) it.t = 0; continue; }
      for (const e of ents) {
        if (!e.alive || !e.inMatch || SOLO) continue;
        if (!touchItem(e.x, e.y, e.z, it, ITEM_R)) continue;
        const d = ITEMS[it.kind]; e.pw = e.pw || {};
        if (it.kind === 'shield') e.pw.shield = true; else e.pw[it.kind] = d.dur;
        it.t = rules.back;
        emit(9, e.id, map.items.indexOf(it), {k: it.kind});
        break;
      }
    }
  }

  function updRare(dt) {
    const el = matchLen - timeLeft, at = rare.next[0], spot = map.rareSpot;
    if (!rare.state && at != null && el >= at - 5 && !ents.some(e => e.rare)) {
      if (!rare.bag.length) rare.bag = RAREKEYS.map(k => [rareRnd(), k]).sort((a, b) => a[0] - b[0]).map(r => r[1]);
      rare.state = 1; rare.kind = rare.bag.pop();
      for (const b of ents) if (b.bot) b.ai.wantRare = rareRnd() < .6;
    }
    if (rare.state === 1 && el >= at) { rare.state = 2; rare.life = RARELIFE; }
    if (rare.state !== 2) return;
    rare.life -= dt;
    const e = ents.find(o => o.alive && o.inMatch && touchItem(o.x, o.y, o.z, spot, RARE_R));
    if (e) { e.rare = {k: rare.kind, ...RARES[rare.kind]}; emit(10, e.id, 1, {k: rare.kind}); }
    if (e || rare.life <= 0) { rare.state = 0; rare.next.shift(); }
  }

  function onHill(e) {
    return hill && e.alive && Math.abs(e.x - hill.x) < hill.w / 2 && Math.abs(e.z - hill.z) < hill.d / 2 && e.y > hill.top - .3 && e.y < hill.top + HILLH;
  }
  function updHill(dt) {
    if (mode !== 4 || !hill) return;
    const moves = rules.hill ? Math.floor((matchLen - timeLeft) / HILLMOVE) : 0;
    if (moves !== hillMoves && map.hills.length > 1) {
      hillMoves = moves;
      hill = map.hills[hillAt(seed, moves, map.hills.length)];
      hillOwner = null; hillCap = 0; hillCapper = null;
    }
    const on = ents.filter(e => e.inMatch && onHill(e)), solo = on.length === 1 ? on[0] : null;
    const contested = on.length > 1;
    if (!contested) {
      if (solo) {
        if (solo.id === hillOwner) { hillCap = 0; hillCapper = null; }
        else {
          if (hillCapper !== solo.id) { hillCapper = solo.id; hillCap = 0; }
          hillCap += dt;
          if (hillCap >= HILLCAP) { hillOwner = solo.id; hillCap = 0; hillCapper = null; }
        }
      } else { hillCap = 0; hillCapper = null; }
    }
    const kingOn = hillOwner != null && solo && solo.id === hillOwner;
    if (kingOn) {
      const owner = ents.find(e => e.id === hillOwner);
      if (owner) {
        owner.hillT = (owner.hillT || 0) + dt;
        if (owner.hillT >= 1) { owner.hillT -= 1; owner.score++; addStyle(owner, STYLE_HILL, 3); }
        if (owner.score >= maxScore && !ended) { ended = true; winner = owner.id; emit(5, owner.id, 255, {mode}); }
      }
    }
  }

  function updRace() {
    if (mode !== 5 || !map.race.length) return;
    for (const e of ents) {
      if (!e.alive || !e.inMatch) continue;
      const c = map.race[e.raceIdx];
      if (c && Math.hypot(e.x - c.x, e.y + .9 - c.y, e.z - c.z) < 2.4) {
        e.raceIdx++;
        if (e.raceIdx >= map.race.length && !ended) { ended = true; winner = e.id; emit(5, e.id, 255, {mode}); }
      }
    }
  }

  function recordHistory() {
    history.push({
      tick,
      ents: ents.map(e => ({id: e.id, x: e.x, y: e.y, z: e.z, yaw: e.yaw, pitch: e.pitch, alive: e.alive, ground: e.ground, team: e.team}))
    });
    while (history.length > LAG_TICKS) history.shift();
  }

  function rewindEnts(pingMs) {
    const ms = Math.max(0, Math.min(MAX_REWIND_MS, pingMs || 0));
    const back = Math.min(LAG_TICKS - 1, Math.round(ms / 1000 * TICK_HZ));
    const frame = history[Math.max(0, history.length - 1 - back)];
    return frame ? frame.ents : ents;
  }

  function addPlayer({id, name, bot, uid, rfx} = {}) {
    if (ents.length >= MAX_PLAYERS) return null;
    const slot = id == null ? (ents.length ? Math.max(...ents.map(e => e.id)) + 1 : 0) : id;
    if (ents.some(e => e.id === slot)) return null;
    const e = mkEnt(slot, name || (bot ? BOT_NAMES[slot % BOT_NAMES.length] : 'Player'), bot);
    e.uid = uid || null;
    e.rfx = Math.max(0, Math.min(3, rfx | 0));
    if (TM) e.team = (slot % rules.teams) + 1;
    e.lives = rules.lives;
    ents.push(e);
    if (bot && mode === 2) for (const t of [1, 2]) routeTo('base' + t, flags[t].home); // now, not in the middle of the match
    else if (bot && !SOLO && !(mode === 4 && hill)) nav ||= buildNav(map); // the same, for the way to power-ups
    spawn(e);
    emit(6, e.id, 255, {name: e.name, bot: e.bot, rfx: e.rfx | 0});
    return e;
  }

  function removePlayer(id) {
    const i = ents.findIndex(e => e.id === id);
    if (i < 0) return;
    const e = ents[i];
    if (e.flag) dropFlag(e);
    for (const o of ents) if (o.killer === id) o.killer = null; // the seat goes to someone else
    ents.splice(i, 1);
    emit(7, id, 255, {});
  }

  function queueInput(id, input) {
    const e = ents.find(x => x.id === id);
    if (!e || !e.human) return false;
    const seq = input.seq >>> 0;
    if (e.lastRecvSeq !== 0 && seq <= e.lastRecvSeq) return false;
    e.lastRecvSeq = seq;
    const item = cloneInput(input);
    if (e.inputQ.length >= INPUT_Q_MAX) {
      const dropped = e.inputQ.shift();
      if (e.inputQ.length) mergeEdgeButtons(e.inputQ[0], dropped);
      else mergeEdgeButtons(item, dropped);
    }
    e.inputQ.push(item);
    return true;
  }

  function applyInput(id, input) {
    return queueInput(id, input);
  }

  function consumeInputs() {
    for (const e of ents) {
      if (!e.human) continue;
      const inp = e.inputQ.shift();
      if (!inp) {
        e.inp.dash = false;
        e.inp.fire = false;
        continue;
      }
      applyQueuedInput(e, inp);
    }
  }

  const placeHeli = () => map.heli.now = heliAt(map.heli.start === null ? null : gt - map.heli.start);
  function placeMovers() {
    if (map.heli) placeHeli();
    for (const m of map.movers) {
      const p = m.fn(gt);
      m.b.min[0] = p.x - m.w / 2; m.b.max[0] = p.x + m.w / 2; m.b.min[2] = p.z - m.d / 2; m.b.max[2] = p.z + m.d / 2; m.b.min[1] = p.y - m.h; m.b.max[1] = p.y;
      m.last.x = p.x; m.last.y = p.y; m.last.z = p.z;
    }
  }

  function syncToTick(t) {
    tick = t >>> 0;
    gt = tick * TICK_DT;
    placeMovers();
  }

  function predictLocal(e) {
    const dt = TICK_DT;
    gt += dt; tick++;
    updMovers(true);
    if (e && e.alive && !e.pressed) physics(map, e, dt);
    if (e) e.dashCd = Math.max(0, (e.dashCd || 0) - dt);
  }

  function step() {
    if (ended) { tick++; return; }
    const dt = TICK_DT;
    consumeInputs();
    gt += dt; tick++;
    if (mode !== 5) { timeLeft -= dt; if (timeLeft <= 0 && !ended) { ended = true; emit(5, 255, 255, {mode, time: true, ...(mode === 2 ? {w: caps[1] === caps[2] ? 0 : caps[1] > caps[2] ? 1 : 2} : {})}); } }
    // 0 bots is valid: skip AI, keep timer / respawn / end flow on remaining humans
    for (const b of ents) if (b.bot && b.alive) {
      botThink(b, dt);
      const out = arena === 8 && mode < 5 ? pressShy(gt, map.line.rush, b.x, b.y, b.z) : 0;
      if (out) { b.inp.fwd = -out * Math.cos(b.yaw); b.inp.side = -out * Math.sin(b.yaw); b.inp.jump = false; }
    }
    updMovers();
    for (const e of ents) if (e.alive) {
      const cd = e.prtCd || 0;
      if (e.lock > 0) physicsStill(map, e, dt); else physics(map, e, dt);
      if (e.prtCd > cd) e.lastPortal = gt; // just went through a portal
    }
    updFlags(dt); updZone(dt); updItems(); updRare(dt); updHill(dt); updRace();
    if (mode === 6) {
      for (const t of train.tg) {
        t.ph += dt * t.w; t.life -= dt;
        t.x += Math.sin(t.ph) * 0; // drift via phase offsets
        if (t.life <= 0) { t.dead = true; }
      }
      train.tg = train.tg.filter(t => !t.dead);
      while (train.tg.length < 6) trainAdd();
    }
    for (const e of ents) {
      if (e.alive) {
        e.charge = Math.min(1, e.charge + dt / recharge * (e.pw && e.pw.over > 0 ? 2 : 1));
        if (e.pw) for (const k of ['ghost', 'over', 'speed', 'style']) if (e.pw[k] > 0) e.pw[k] -= dt;
        if (e.rare && e.rare.t != null && (e.rare.t -= dt) <= 0) e.rare = null;
        e.dashCd = Math.max(0, e.dashCd - dt); e.prot = Math.max(0, e.prot - dt); e.lock = Math.max(0, e.lock - dt);
        // a player's press just before the gun is ready is kept for a moment, like offline
        if (e.inp.fire) e.fireBuf = e.human ? FIRE_HOLD : dt;
        if (e.fireBuf > 0 && e.charge >= 1 && e.lock <= 0) {
          e.fireBuf = 0;
          fire(e, dirOf(e.yaw, e.pitch), e.human ? rewindEnts(e._ping) : null);
        }
        e.fireBuf = Math.max(0, e.fireBuf - dt);
        e.inp.fire = false;
      } else if (e.inMatch && !e.out) { e.respT -= dt; if (e.respT <= 0) spawn(e); }
    }
    recordHistory();
  }

  function localPhysics(playerId) {
    const me = ents.find(e => e.id === playerId);
    if (!me) return {vx: 0, vy: 0, vz: 0, onGround: false, dashCd: 0, lastSeq: 0};
    return {vx: me.vx, vy: me.vy, vz: me.vz, onGround: !!me.ground, dashCd: me.dashCd || 0, speed: (me.pw && me.pw.speed) || 0, over: !!(me.pw && me.pw.over > 0), lastSeq: me.lastSeq || 0};
  }

  // Capture the flag: captures per team, and per flag who carries it (null = nobody) and where it is
  function flagState() {
    if (mode !== 2) return null;
    return {caps: [caps[1], caps[2]], flags: [flags[1], flags[2]].map(f => ({carrier: f.carrier, ...f.pos}))};
  }

  // Power-ups: per spot what lies there (null = taken), the rare one (state 0 none, 1 coming, 2 there), and who holds a rare one and how much is left
  function powerState() {
    if (SOLO) return null;
    const h = ents.find(e => e.rare), r = h && h.rare;
    return {items: map.items.map(i => i.t > 0 ? null : i.kind), state: rare.state, kind: r ? r.k : rare.state ? rare.kind : null, holder: h ? h.id : null, left: r ? r.t ?? r.n : 0};
  }

  function snapshotFor(playerId) {
    const {lastSeq, ...local} = localPhysics(playerId);
    return {
      tick,
      lastProcessedSeq: lastSeq,
      timeLeft,
      local,
      ents: ents.map(e => ({
        id: e.id, x: e.x, y: e.y, z: e.z, yaw: e.yaw, pitch: e.pitch,
        flags: (e.alive ? 1 : 0) | (e.ground ? 2 : 0) | (e.bot ? 4 : 0) | (e.prot > 0 ? 8 : 0) | (e.pw && e.pw.style > 0 ? 16 : 0) | (e.out ? 32 : 0) | (e.pw && e.pw.ghost > 0 ? 64 : 0) | (e.pw && e.pw.shield ? 128 : 0),
        charge: e.charge, score: e.score, team: e.team, deaths: e.deaths, name: e.name, rfx: e.rfx | 0
      })),
      events: events.splice(0, events.length),
      ctf: flagState(),
      power: powerState()
    };
  }

  function hashState() {
    let h = 2166136261;
    const mix = n => { h ^= (n * 1000) | 0; h = Math.imul(h, 16777619); };
    mix(tick); mix(timeLeft);
    for (const e of ents) { mix(e.x); mix(e.y); mix(e.z); mix(e.yaw); mix(e.score); mix(e.alive ? 1 : 0); }
    for (const b of map.boxes) { mix(b.min[0]); mix(b.max[1]); }
    return h >>> 0;
  }

  if (mode === 6) while (train.tg.length < 6) trainAdd();
  recordHistory();

  return {
    map, ents, flags, caps, rare, mode, arena, seed, rules, tune, recharge,
    get tick() { return tick; },
    get gt() { return gt; },
    get timeLeft() { return timeLeft; },
    get ended() { return ended; },
    get winner() { return winner; },
    get zoneR() { return zoneR; },
    get hill() { return hill; },
    addPlayer, removePlayer, applyInput, queueInput, consumeInputs, step, fire, snapshotFor, localPhysics, hashState, spawn,
    setRfx(id, rfx) { const e = ents.find(x => x.id === id); if (e) e.rfx = Math.max(0, Math.min(3, rfx | 0)); },
    syncToTick, predictLocal, placeMovers, updMovers,
    rewindEnts, physics: (e, dt) => physics(map, e, dt)
  };
}

export function cloneEnt(e) {
  return JSON.parse(JSON.stringify({
    id: e.id, x: e.x, y: e.y, z: e.z, vx: e.vx, vy: e.vy, vz: e.vz, yaw: e.yaw, pitch: e.pitch,
    ground: e.ground, alive: e.alive, charge: e.charge, dashCd: e.dashCd, prot: e.prot, lock: e.lock,
    inp: e.inp, pw: e.pw, prtCd: e.prtCd
  }));
}

export function applyEnt(e, s) {
  e.x = s.x; e.y = s.y; e.z = s.z; e.vx = s.vx; e.vy = s.vy; e.vz = s.vz;
  e.yaw = s.yaw; e.pitch = s.pitch; e.ground = s.ground; e.alive = s.alive;
  e.charge = s.charge; e.dashCd = s.dashCd; e.prot = s.prot; e.lock = s.lock;
  e.pw = s.pw || {}; e.prtCd = s.prtCd;
}
