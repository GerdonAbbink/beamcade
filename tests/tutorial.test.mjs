// Tutorial: every jump on the course fits the moves you have, steps come in order, and it pays and counts for nothing. Reads the real code from index.html.
import {readFileSync} from 'node:fs';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert(i >= 0 && j > i, 'found ' + a); return html.slice(i, j); };
const num = n => +html.match(new RegExp('\\b' + n + ' = (-?[\\d.]+)'))[1];
const {TROOF, TLEDGE, TUT_ROOMS, TUT_ROOFS, TUT_STEPS, TUT_START, tutPart} = new Function(cut('const TROOF', 'const tut = {') + cut('function tutPart(', 'function tutRoom(') + 'return {TROOF, TLEDGE, TUT_ROOMS, TUT_ROOFS, TUT_STEPS, TUT_START, tutPart};')();
const G = 24, RUN = 9.5, RAD = num('RAD'), JUMP = num('JUMP'), DASH = num('DASH'), PUSH = num('FLOOR_PUSH'), COMBO = num('COMBO_JUMP'), STEPUP = .6;
assert(html.includes(`G = ${G}; MAXS = ${RUN};`), 'normal gravity and speed');

// ledges: a jump is not enough, one shot is. Then one shot is not enough, a jump with a shot is
const jumpH = JUMP ** 2 / 2 / G, shotH = PUSH ** 2 / 2 / G, comboH = (PUSH + COMBO) ** 2 / 2 / G, high = TROOF - TLEDGE;
assert(TLEDGE > jumpH + STEPUP && TLEDGE < shotH - .5, 'first ledge needs a rail jump');
assert(high > shotH + STEPUP && high < comboH - 1, 'second ledge needs a jump and a shot');
// roofs: two gaps for a jump, two that need the dash. Your body hangs over the edge on both sides
const reach = 2 * JUMP / G * RUN + 2 * RAD, far = JUMP / G * RUN + JUMP / G * (RUN + DASH) + 2 * RAD;
const [a, b, c, d] = TUT_ROOFS, gaps = [a[1] + 10, b[1] - a[3], c[1] - b[3], c[0] - d[2]];
assert(gaps[0] < reach - 1.5 && gaps[1] < reach - 1.5, 'easy gaps fit a jump: ' + gaps);
assert(gaps[2] > reach && gaps[3] > reach && gaps[2] < far - 1.5 && gaps[3] < far - 1.5, 'wide gaps need the dash: ' + gaps);

// every ring stands in a part of the map its step may use, and the parts open one after the other
let last = 0;
for (const s of TUT_STEPS) {
  assert(s.room >= last && s.room < TUT_ROOMS.length, 'parts open in order'); last = s.room;
  assert(s.pc && s.tap && (s.hits || s.rings.length), s.name + ' has a text for mouse and touch, and a goal');
  for (const [x, , z] of s.rings || []) assert(tutPart(x, z) <= s.room, s.name + ' ring is on the course');
}
assert(tutPart(TUT_START[0], TUT_START[2]) === 0 && tutPart(0, 20) === 99, 'start is in the first part, the middle is no part');

// wiring
assert(html.includes('TRAINS = [6, 7, 8]') && /TRAINING = \(\) => mode >= 6/.test(html), 'in the training dialog, and pays nothing like the other trainings');
assert(html.indexOf('id="tutExit"') < html.indexOf('id="tutSet"') && html.includes('id="tutExit"'), 'Exit stands left of Settings');
assert(/if \(tut\.step >= 7 && player\.ground && p\.y < TROOF - 1\) return tutBack/.test(html), 'the ground below the roofs puts you back');
assert(/if \(old \|\| mh\.length \|\| rk\.lvl > 1 \|\| rk\.xp > 0 \|\| bank > 0/.test(html), 'only someone who never played starts here');
console.log('tutorial: all passed');
