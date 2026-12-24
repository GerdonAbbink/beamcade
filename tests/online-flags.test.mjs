// Capture the flag online: grab, carry, drop, return and capture for every seat, seat 0 (the host) too, and what players hear about it.
import {createMatch, MAX_SCORES} from '../sim.js';
const CAPS = MAX_SCORES[2][0];
import {encodeSnapshotShared, patchSnapshotClient, decode} from '../protocol.js';
import {flagNews} from '../mp-sync.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }

// four players, no bots. Everyone waits in a corner until put() moves them
function game() {
  const m = createMatch({seed: 5, arena: 0, mode: 2}), P = [0, 1, 2, 3].map(id => m.addPlayer({id, name: 'P' + id}));
  for (const k of ['boxes', 'ramps', 'movers', 'items', 'pads', 'portals']) m.map[k].length = 0;
  m.map.boxes.push({min: [-60, -1, -60], max: [60, 0, 60]});
  const F = [m.flags[1], m.flags[2]], homes = F.map(f => f.home);
  for (const f of F) f.pos.y = f.home.y = 0; // bases on the floor
  const at = P.map((e, i) => ({x: 30 - i * 3, z: -30}));
  let was = null;
  const g = {
    m, P, F, homes, heard: [],
    put(i, p) { at[i] = {x: p.x, z: p.z}; },
    step(n = 1) {
      for (let k = 0; k < n; k++) {
        P.forEach((e, i) => { if (e.alive) Object.assign(e, {...at[i], y: 0, vx: 0, vy: 0, vz: 0, ground: true}); });
        m.step();
        const now = decode(patchSnapshotClient(encodeSnapshotShared(m.snapshotFor(-1)))).ctf;
        g.heard.push(...flagNews(was, now, homes).map(n => [n.what, n.flag, n.id].filter(x => x != null).join(' ')));
        was = g.ctf = now;
      }
    },
    news() { return g.heard.splice(0).join(', '); }
  };
  g.step();
  return g;
}

// every seat can hold a flag, and nobody can take it from them
function testCarrierKeepsIt() {
  for (const id of [0, 1, 2, 3]) {
    const g = game(), e = g.P[id], f = g.m.flags[3 - e.team], mate = g.P[(id + 2) % 4], foe = g.P[(id + 1) % 4];
    g.put(id, f.home); g.step();
    assert(f.carrier === id && g.news() === `take ${f.team} ${id}`, 'seat ' + id + ' takes it');
    const mid = {x: 3, z: 4}; g.put(id, mid); g.step();
    g.put(mate.id, mid); g.put(foe.id, mid); g.step(30);
    assert(f.carrier === id && e.flag === f && !mate.flag, 'seat ' + id + ' keeps it with others on top');
    assert(g.ctf.flags[f.team - 1].carrier === id && Math.hypot(f.pos.x - 3, f.pos.z - 4) < .1, 'the flag goes along with seat ' + id);
    assert(g.news() === '', 'nothing else to hear: ' + g.news());
  }
}

function testDropAndReturn() {
  for (const id of [0, 1]) {
    const g = game(), e = g.P[id], t = 3 - e.team, f = g.m.flags[t], mate = g.P[id + 2], foe = g.P[1 - id];
    const grab = () => { g.put(id, f.home); g.step(); g.put(id, {x: 5, z: 5}); g.step(); };
    // beamed: the flag stays where they fell
    const die = () => { Object.assign(foe, {charge: 1, lock: 0}); e.prot = 0; g.put(foe.id, {x: 5, z: 15}); g.step(20); g.m.fire(foe, {x: 0, y: -.07, z: -1}, null); };
    grab(); die(); assert(!e.alive, 'beamed'); g.put(id, {x: 30, z: -30}); g.step();
    assert(f.carrier === null && !e.flag && Math.hypot(f.pos.x - 5, f.pos.z - 5) < .2, 'dropped where they fell');
    assert(g.news() === `take ${t} ${id}, drop ${t}`, 'heard the drop');
    g.put(mate.id, f.pos); g.step(); assert(f.carrier === mate.id, 'a teammate picks it up'); g.news();
    // the carrier leaves the match
    g.m.removePlayer(mate.id); g.P.splice(g.P.indexOf(mate), 1, {alive: false}); g.step();
    assert(f.carrier === null && g.news() === `drop ${t}`, 'dropped by a player who left');
    g.put(foe.id, f.pos); g.step();
    assert(g.news() === `back ${t}` && f.pos.x === f.home.x, 'the owner brings it back');
    // nobody comes: it goes home by itself
    g.put(foe.id, {x: 30, z: -20}); f.pos = {x: 9, y: 0, z: 9}; f.dropT = 15; g.step(); g.news();
    g.step(14 * 60); assert(g.news() === '', 'still there after 14 s');
    g.step(2 * 60); assert(g.news() === `back ${t}`, 'home after 15 s');
  }
}

// beamed in the air: the flag falls to the floor, or onto what is below
function testFallsDown() {
  for (const top of [0, 3]) {
    const g = game(), [e, foe] = g.P, f = g.m.flags[2];
    if (top) g.m.map.boxes.push({min: [4, 0, 4], max: [6, top, 6]});
    g.put(0, f.home); g.step(); assert(f.carrier === 0, 'has it');
    Object.assign(e, {x: 5, y: 8, z: 5, prot: 0}); Object.assign(foe, {x: 5, y: 8, z: 15, charge: 1, lock: 0});
    g.m.fire(foe, {x: 0, y: -.07, z: -1}, null);
    assert(!e.alive && f.carrier === null && Math.abs(f.pos.y - top) < .01, 'lands at ' + top + ', got ' + f.pos.y);
    g.put(2, {x: 5, z: 5}); if (!top) { g.step(); assert(f.carrier === 2, 'a teammate can pick it up'); }
  }
}

function testCapture() {
  for (const id of [0, 1]) {
    const g = game(), e = g.P[id], own = g.m.flags[e.team], f = g.m.flags[3 - e.team], foe = g.P[1 - id];
    // no capture while your own flag is away
    g.put(id, f.home); g.step(); g.put(foe.id, own.home); g.step(); g.put(foe.id, {x: 0, z: 0}); g.step(); g.put(id, own.home); g.step(5);
    assert(g.m.caps[e.team] === 0 && f.carrier === id, 'own flag must be home');
    g.put(id, {x: 0, z: 0}); g.step(); assert(f.carrier === id && own.carrier === foe.id, 'two carriers meet, both keep their flag');
    const h = game();
    for (let n = 1; n <= CAPS; n++) {
      h.news(); h.put(id, h.m.flags[3 - e.team].home); h.step(); h.put(id, h.m.flags[e.team].home); h.step();
      assert(h.m.caps[e.team] === n && h.ctf.caps[e.team - 1] === n && h.news() === `take ${3 - e.team} ${id}, cap ${3 - e.team} ${id}`, 'capture ' + n);
      assert(h.m.flags[3 - e.team].carrier === null && !h.P[id].flag, 'the flag is free again');
    }
    assert(h.m.ended && h.m.winner === id && h.P[id].style === CAPS * 500, 'match won');
  }
}

// old clients stop reading after the events; an old server sends no flags
function testOldAndNew() {
  const m = createMatch({seed: 5, arena: 0, mode: 2}); m.addPlayer({id: 0, name: 'A'});
  const snap = {...m.snapshotFor(-1), power: null}, full = new Uint8Array(encodeSnapshotShared(snap)), old = new Uint8Array(encodeSnapshotShared({...snap, ctf: null}));
  const look = 2 + snap.ents.length * 2;
  assert(full.length === old.length + 17 && old.slice(0, -look).every((b, i) => b === full[i]), 'only added at the end');
  assert(decode(old).ctf === null && decode(old).events.length === snap.events.length, 'old server');
  assert(flagNews(null, decode(full).ctf, []).length === 0, 'nothing to hear when you just came in');
  const ffa = createMatch({seed: 5, arena: 0, mode: 0}); ffa.addPlayer({id: 0, name: 'A'});
  assert(decode(encodeSnapshotShared(ffa.snapshotFor(-1))).ctf === null, 'other modes send nothing extra');
}

for (const t of [testCarrierKeepsIt, testDropAndReturn, testFallsDown, testCapture, testOldAndNew]) { t(); console.log('ok', t.name); }
