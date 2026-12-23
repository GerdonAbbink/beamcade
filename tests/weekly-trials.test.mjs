// Daily challenge and weekly trials: every one can be finished, pays style once, and starts again on time.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
function assert(cond, msg) { if (!cond) throw new Error(msg); }

const list = html.match(/const BADGES = \[[\s\S]*?\n\];\nconst NEED = .*\n/)[0];

// run the page's own daily challenge, trials and cards, with a clock and a storage we control
function page(day, store = {}) {
  const el = {innerHTML: '', classList: {toggle() {}}}, log = {bank: 0, said: []};
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [page.now])); } static now() { return page.now; } }
  page.now = +new Date(day + 'T12:00:00');
  const env = {
    $: () => el, esc: s => s, wkCheck: () => {}, wkTier: () => 0, wkInto: () => 0, wkSpan: () => 300, wkNeed: () => 300, WK_TIERS: 15, wk: {p: 0},
    ANAMES: ['A', 'B', 'C', 'D', 'E', 'F', 'G'], Date: Clock, player: {style: 1000}, addBank: n => { log.bank += n; }, announce: t => log.said.push(t), sfx: {ann() {}},
    localStorage: {getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }}
  };
  const week = html.match(/const weekOf = .*\n/)[0], body = html.match(/\/\/ daily challenge: same one for everybody[\s\S]*?(?=\/\/ keep the match across a page reload)/)[0], draw = html.match(/function drawTrials\(\) \{[\s\S]*?\n\}\n/)[0];
  const api = new Function(...Object.keys(env), 'let mode = 0, arena = 0;' + week + body + draw +
    'return {CH, TRIALS, chalAdd, chalMark, trialAdd, matchCount, drawTrials, cleanTrials, joinTrials, weekMap, bossOpen, set(m, a) { mode = m; arena = a; }, pick(id) { ch = CH.find(c => c.id === id); chal = {...chal, id, p: 0, done: false, got: []}; }, get ch() { return ch; }, get chal() { return chal; }, get tr() { return tr; }};')(...Object.values(env));
  return Object.assign(api, {el, log, store});
}
const cards = p => { p.drawTrials(); return [...p.el.innerHTML.matchAll(/trialhd"><b>(.*?)<\/b><span>(.*?)<\/span>/g)].map(m => m[1] + ' ' + m[2]); };

let p = page('2026-12-23');
assert(cards(p).length === 12 && html.includes('Trials (12)'), 'phone tab shows the right count: ' + cards(p));
assert(p.CH.length === 19 && new Set(p.CH.map(c => c.id)).size === 19 && p.TRIALS.length === 10, 'all challenges are there');
assert(p.CH.every(c => c.pay > 0) && new Set(p.CH.map(c => c.pay)).size > 3, 'every daily pays, not all the same');
assert(p.CH.filter(c => c.id === 'streak').every(c => c.n <= 5) && !p.TRIALS.some(t => t.id === 'streak'), 'streaks fit in a match to 10');
for (const c of p.CH) assert(new RegExp(`chal(Add|Mark)\\('${c.id}'|(ids = .*'${c.id}')|did\\.push\\('${c.id}'\\)`).test(html), 'something counts ' + c.id);
for (const t of p.TRIALS) assert(html.includes(`trialAdd('${t.id}'`), 'something counts ' + t.id);

// a daily pays once, also after a reload, and counts for the weekly one
p.pick('hill'); for (let i = 0; i < 12; i++) p.chalAdd('hill', 1);
assert(p.chal.done && p.log.bank === 1500 && p.tr.n.daily === 1, 'paid once: ' + p.log.bank);
p.pick('mix'); p.chalMark('mix', 'head'); p.chalMark('mix', 'head'); assert(p.chal.p === 1, 'two headshots are one kind');
p.chalMark('mix', 'air'); p.chalMark('mix', 'long'); assert(p.chal.done, 'one of each');
p = page('2026-12-23'); p.chalAdd(p.ch.id, 9999, true); const paid = p.log.bank; assert(paid === p.ch.pay, 'paid');
let q = page('2026-12-23', p.store); q.chalAdd(q.ch.id, 9999, true); assert(q.chal.done && q.log.bank === 0, 'not again after a reload');
q = page('2026-12-24', p.store); assert(!q.chal.done && q.ch.id !== p.ch.id && q.tr.n.daily === 1, 'new day: new daily, same week');
page.now = +new Date('2026-12-25T12:00:00'); q.drawTrials(); assert(q.ch.id !== p.CH[0] && q.chal.day === '2026-12-25', 'midnight with the game open');
page.now = +new Date('2026-12-28T00:01:00'); q.drawTrials(); assert(q.tr.n.daily === 0, 'Monday: back to 0');

// matches
p = page('2026-12-23');
p.set(6, 1); p.matchCount(true, 1, 1); assert(p.tr.n.maps === 0 && p.tr.n.wins === 0 && p.tr.n.style === 1000, 'training is not a match');
p.set(0, 1); p.matchCount(true, 1, 1); assert(p.tr.n.wins === 0 && p.tr.n.maps === 1, 'no win all alone');
p.matchCount(true, 1, 5); p.matchCount(false, 3, 5); assert(p.tr.n.wins === 1 && p.tr.n.maps === 1 && p.tr.n.modes === 1, 'same map counts once');
p.set(5, p.weekMap()); p.matchCount(true, 1, 1); assert(p.tr.n.wins === 2 && p.tr.n.mapw >= 1, 'a finished rail race is a win');
p.pick('last'); p.set(3, 0); p.matchCount(false, 2, 2); assert(!p.chal.done, 'second of two is no top 2'); p.matchCount(false, 2, 5); assert(p.chal.done, 'second of five');

// boss
p = page('2026-12-23'); p.trialAdd('boss', 1); assert(p.tr.n.boss === 0 && p.el.innerHTML !== undefined, 'locked');
for (const t of p.TRIALS) if (t.id !== 'boss') for (let i = 0; !p.tr.done.includes(t.id); i++) p.trialAdd(t.id, p.tr.got[t.id] ? i : 1);
assert(p.bossOpen() && p.log.said.includes('Boss trial is open'), 'boss opens'); for (let i = 0; i < 5; i++) p.trialAdd('boss', 1);
assert(p.log.bank === p.TRIALS.reduce((n, t) => n + t.pay, 0), 'every trial pays once');

// two devices in one week
const a = p.cleanTrials({w: 5, n: {kills: 10, head: 4}, got: {maps: [0, 1]}, done: ['wins']}), b = p.cleanTrials({w: 5, n: {kills: 7, head: 9}, got: {maps: [1, 2]}, done: []}), j = p.joinTrials(a, b);
assert(j.n.kills === 10 && j.n.head === 9 && j.n.maps === 3 && j.done.join() === 'wins', 'joined');
assert(p.cleanTrials('junk').n.kills === 0 && p.cleanTrials({n: {kills: 'x'}, got: 3, done: 4}).done.length === 0, 'broken save');

// Untouchable badge: 10 kills, and an old best streak of 10 or more has it right away
const load = html.match(/function loadBd\(\) \{[\s\S]*?\n\}\n/)[0];
const got = streak => new Function('localStorage', list + load + 'return loadBd().got.streak;')({getItem: () => JSON.stringify({stats: {streak}, got: {}})});
assert(/'Untouchable', 'A 10 kill streak'/.test(list) && got(12) && got(10) && !got(9), 'Untouchable at 10');
console.log('weekly trials ok');
