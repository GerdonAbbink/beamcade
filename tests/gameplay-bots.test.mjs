// Easy bot nerf, bot kill-feed taunts, item spawn toasts, 90s rounds + Again.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  SK, MATCH, MATCH_SHORT, TICK_DT, createMatch,
  clampRoundLen, botTauntOk, pickBotTaunt, BOT_TAUNTS, TAUNT_GAP,
  itemSpawnLabel, coalesceItemSpawns
} from '../sim.js';
import {HostMatch} from '../p2p.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sim = fs.readFileSync(path.join(root, 'sim.js'), 'utf8');

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function testEasyNerf() {
  const easy = SK[0], normal = SK[1], hard = SK[2];
  assert(easy.err > normal.err * 2, 'Easy aim error much wider than Normal');
  assert(easy.react > normal.react * 2, 'Easy reaction delay much longer than Normal');
  assert(easy.turn < normal.turn, 'Easy turns slower');
  assert(easy.move < normal.move, 'Easy strafes less');
  assert(easy.think > normal.think, 'Easy target-acquisition slower');
  assert(easy.hold > 0 && normal.hold === 0 && hard.hold === 0, 'Easy fire hold; Normal/Hard unchanged');
  assert(normal.react === .38 && normal.err === .022 && hard.react === .22 && hard.err === .012, 'Normal/Hard skill stay put');
  assert(/react: 1\.28, err: \.105/.test(html) && /react: 1\.28, err: \.105/.test(sim), 'Easy SK mirrored in index.html and sim.js');
  assert(/skill\.hold/.test(sim) && /s\.hold/.test(html), 'fire hold wired in both bots');
  assert(/skill\.think/.test(sim) && /s\.think/.test(html), 'think delay wired in both bots');
}

function testBotTaunts() {
  assert(BOT_TAUNTS.length >= 6, 'taunt list');
  assert(pickBotTaunt(0) === BOT_TAUNTS[0], 'pick first taunt');
  assert(BOT_TAUNTS.includes(pickBotTaunt(99)), 'pick wraps');
  assert(!botTauntOk(false, true, 1, 10, -99), 'human killer no taunt');
  assert(botTauntOk(true, true, 1, 10, -99), 'bot kill on player taunts');
  assert(!botTauntOk(true, false, 2, 10, -99), 'bot-on-bot without streak stays quiet');
  assert(botTauntOk(true, false, 3, 10, -99), 'bot streak kill taunts');
  assert(!botTauntOk(true, true, 1, 10, 10 - TAUNT_GAP + 0.1), 'rate-limited inside gap');
  assert(botTauntOk(true, true, 1, 10, 10 - TAUNT_GAP), 'allowed after gap');
  assert(/class="taunt"/.test(html) && /botTauntOk/.test(html), 'kill feed taunt markup');
  assert(/#feed \.taunt/.test(html) && /white-space:nowrap/.test(html), 'taunt stays compact in feed');
}

function testItemSpawnAnnounce() {
  assert(itemSpawnLabel('over') === 'OVERCHARGE SPAWNED', 'overcharge label');
  assert(itemSpawnLabel('shield') === 'SHIELD SPAWNED', 'shield label');
  assert(itemSpawnLabel(null, true) === 'RARE POWER-UP IN CENTER', 'rare label');
  assert(coalesceItemSpawns(['over', 'shield', 'ghost']) === 'POWER-UPS ON THE MAP', 'coalesce many');
  assert(coalesceItemSpawns(['speed']) === 'SPEED BOOST SPAWNED', 'single spawn');
  assert(coalesceItemSpawns([], true) === 'RARE POWER-UP IN CENTER', 'rare wins coalesce');
  assert(/function noteItemSpawn/.test(html) && /function flushItemAnn/.test(html), 'HUD spawn helpers');
  assert(/POWER-UPS ON THE MAP/.test(html) && /itemAnn\.boot/.test(html), 'match-start coalesce');
  assert(/tone\(720, 1280/.test(html), 'subtle spawn chime');
}

function testQuickRounds() {
  assert(MATCH === 180 && MATCH_SHORT === 90, 'default 3:00, short 90s');
  assert(clampRoundLen(90) === 90 && clampRoundLen(180) === 180 && clampRoundLen(12) === 180, 'clamp keeps default');
  const def = createMatch({seed: 1, arena: 0, mode: 0});
  const quick = createMatch({seed: 1, arena: 0, mode: 0, matchLen: 90});
  assert(Math.abs(def.timeLeft - 180) < 1e-6, 'default match 180s');
  assert(Math.abs(quick.timeLeft - 90) < 1e-6, '90s match timer');
  for (let i = 0; i < Math.round(90 / TICK_DT) + 2; i++) quick.step();
  assert(quick.ended && quick.timeLeft <= 0, '90s round ends on timer');
  const host = new HostMatch({seed: 2, arena: 0, mode: 0, bots: false, matchLen: 90});
  assert(Math.abs(host.match.timeLeft - 90) < 1e-6, 'hosted 90s room');
  const hostDef = new HostMatch({seed: 2, arena: 0, mode: 0, bots: false});
  assert(Math.abs(hostDef.match.timeLeft - 180) < 1e-6, 'hosted default stays 180s');
  assert(host.welcomeFor(host.seats[0], {}).matchLen === 90, 'welcome carries matchLen');
  assert(/id="roundLen"/.test(html) && /data-r="90"/.test(html) && /data-r="180"/.test(html), 'round length control');
  assert(/id="qroundLen"/.test(html), 'Quick Play round length');
  assert(/timeLeft = mode === 6 \? TRAIN : mode === 7 \? PIXTIME : roundLen/.test(html), 'local timer uses roundLen');
}

function testAgainButton() {
  assert(/mode === 'over' \? 'Again'/.test(html), 'end screen Again label');
  assert(/function rematchNow\(/.test(html) && /function snapMatch\(/.test(html), 'instant rematch helpers');
  assert(/classList\.contains\('over'\)\) rematchNow\(\)/.test(html), 'Again click rematches immediately');
  assert(/wasQuick && !cust/.test(html), 'Quick Play restore stays');
  assert(/if \(window\.__mpOn\) return;/.test(html), 'Again does not start a local match in online rooms');
  assert(/id="scoreRematch">Again/.test(html), 'scoreboard Again');
}

const tests = [
  ['easy-nerf', testEasyNerf],
  ['bot-taunts', testBotTaunts],
  ['item-spawn', testItemSpawnAnnounce],
  ['quick-rounds', testQuickRounds],
  ['again-button', testAgainButton]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
