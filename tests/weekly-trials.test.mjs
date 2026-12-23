// Weekly Trials cards: every trial can be finished, so no kill streak (matches end at 15 frags).
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
function assert(cond, msg) { if (!cond) throw new Error(msg); }

// run the page's own drawTrials with a saved streak from an older version
const list = html.match(/const BADGES = \[[\s\S]*?\n\];\nconst NEED = .*\n/)[0], draw = html.match(/function drawTrials\(\) \{[\s\S]*?\n\}\n/)[0];
const el = {innerHTML: ''}, env = {
  $: () => el, esc: s => s, wkCheck: () => {}, wkTier: () => 0, wkInto: () => 0, wkSpan: () => 300, wkNeed: () => 300, WK_TIERS: 15, wk: {p: 0},
  ch: {t: 'Get 3 midair kills', n: 3}, chal: {p: 0, done: false}, bd: {stats: {streak: 12, midair: 4}, got: {}}
};
new Function(...Object.keys(env), list + draw + 'drawTrials();')(...Object.values(env));
const titles = [...el.innerHTML.matchAll(/trialhd"><b>(.*?)<\/b>/g)].map(m => m[1]);
assert(titles.join() === 'DAILY CHALLENGE,WEEKLY TRACK,MIDAIR MASTER,HEAD HUNTER,RAIL RIDER', titles.join());
assert(!/streak/i.test(el.innerHTML), 'no kill streak trial');
assert(el.innerHTML.includes('4/35'), 'other progress stays');
assert(html.includes(`Trials (${titles.length})`), 'phone tab shows the right count');

// Untouchable badge: 10 kills, and an old best streak of 10 or more has it right away
const load = html.match(/function loadBd\(\) \{[\s\S]*?\n\}\n/)[0];
const got = streak => new Function('localStorage', list + load + 'return loadBd().got.streak;')({getItem: () => JSON.stringify({stats: {streak}, got: {}})});
assert(/'Untouchable', 'A 10 kill streak'/.test(list) && got(12) && got(10) && !got(9), 'Untouchable at 10');
console.log('weekly trials ok');
