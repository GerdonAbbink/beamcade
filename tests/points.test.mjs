// What pays what: training nothing, a win, a new level, a badge, and XP from challenges. Runs the page's own code.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {mpMatchXp} from '../p2p.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const cut = re => { const m = html.match(re); assert(m, 'not found: ' + re); return m[0]; };

function page(mode = 0) {
  const log = {bank: 0, cards: []}, store = {};
  const env = {
    $: () => ({}), announce() {}, tone() {}, say() {}, drawRank() {}, saveShop() {}, drawBadges() {}, oddRoom: () => false, mode, log,
    chalPop: (...a) => log.cards.push(a), addBank: n => { log.bank += n; }, weekOf: () => 5,
    wkRewards: () => Array.from({length: 15}, (_, i) => ({style: (i + 1) * 1500})), wkGive: rw => '+' + rw.style + ' style',
    localStorage: {getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }}
  };
  const src = 'const TRAINING = () => mode === 6 || mode === 7;' +
    cut(/const RANKS = [\s\S]*?\nfunction addXP\(n\) \{[\s\S]*?\n\}\n/) +
    cut(/function prizeXP\(n\) \{[\s\S]*?\n\}\n/) + cut(/const WK_TIERS = 15[\s\S]*?(?=wkSave\(\);\ntry)/) +
    cut(/const wkTier = .*\n/) + cut(/function weekAdd\(n\) \{[\s\S]*?\n\}\n/) +
    cut(/const BADGES = \[[\s\S]*?\n\];\n/) + cut(/const NEED = [\s\S]*?(?=function drawBadges)/);
  return new Function(...Object.keys(env), src + 'return {addXP, prizeXP, winPay, earn, get rk() { return rk; }, get wk() { return wk; }, get lv() { return lastLvPay; }, log};')(...Object.values(env));
}

let p = page();
assert(p.winPay(true, 5) === 1000 && p.winPay(false, 5) === 0 && p.winPay(true, 1) === 0, 'a win pays, not all alone');
assert(page(5).winPay(true, 1) === 1000 && page(6).winPay(true, 1) === 0 && page(7).winPay(true, 5) === 0, 'race pays, training not');

p.addXP(799); assert(p.log.bank === 0 && p.lv === 0, 'no new level');
p.addXP(1); assert(p.rk.lvl === 2 && p.log.bank === 2000 && p.lv === 2000, 'level 2');
p.addXP(1); assert(p.log.bank === 2000 && p.lv === 0, 'paid once');
p.addXP(1080 + 1400); assert(p.rk.lvl === 4 && p.log.bank === 2000 + 3000 + 4000, 'two levels at once: ' + p.log.bank);

p = page(); p.prizeXP(300);
assert(p.rk.xp === 300 && p.wk.p === 300 && !p.log.cards.length, 'challenge XP counts for level and track');
p.prizeXP(600); assert(p.log.cards.map(c => c[0]).join() === 'Level up,Weekly tier 1' && p.log.cards[0][2] === 2000, 'new level and tier get a card: ' + p.log.cards);

p = page(); p.earn('air'); p.earn('air'); assert(p.log.bank === 5000 && p.log.cards.length === 1, 'a badge pays once');

for (const mode of [6, 7]) assert(mpMatchXp({mode, score: 30, style: 5000, won: true}) === 0, 'online training: no XP');
const end = cut(/lastWin = winPay\(won, rank\.length\);[\s\S]*?weekAdd\(lastXP\);/);
assert(/if \(!TRAINING\(\)\) addBank\(player\.style \+ lastWin\)/.test(end) && /if \(TRAINING\(\)\) addXP\(0\)/.test(end), 'offline training pays nothing');
assert(end.indexOf('matchCount(') < end.indexOf('lastEndPre ='), 'challenges pay before the end screen starts counting');
console.log('points ok');
