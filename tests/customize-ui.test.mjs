// Customize (#pCustom) grid layout, equal-width tabs, landscape media, live summary.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function mediaBlocks(src, query) {
  const out = [];
  let from = 0;
  while (from < src.length) {
    const i = src.indexOf(query, from);
    if (i < 0) break;
    const start = src.lastIndexOf('@media', i);
    const brace = src.indexOf('{', i);
    let depth = 0, j = brace;
    for (; j < src.length; j++) {
      if (src[j] === '{') depth++;
      else if (src[j] === '}') {
        depth--;
        if (depth === 0) { j++; break; }
      }
    }
    out.push(src.slice(start, j));
    from = j;
  }
  return out;
}

function testGridStructure() {
  const block = (html.match(/id="pCustom"[\s\S]*?id="pSettings"/) || [''])[0];
  assert(block, '#pCustom missing');
  assert(/class="cust-grid"/.test(block), '#pCustom must wrap controls in .cust-grid');
  assert(/class="cust-card full"[^>]*id="roomVisRow"/.test(block) || /id="roomVisRow"[^>]*class="cust-card full"/.test(block), 'Online Room bar must be .cust-card.full');
  assert(/id="custHostNote"/.test(block) && /ONLINE ROOM/.test(block), 'inline ONLINE ROOM badge');
  assert(/id="modeRow"/.test(block) && /id="mode"/.test(block), 'Mode row stays');
  assert(/Arena &amp; Environment/.test(block), 'left card header');
  assert(/Players &amp; AI/.test(block), 'right card header');
  assert(/id="wxNote"/.test(block) && /INDOOR/.test(block), 'inline INDOOR badge');
  assert(/id="tsNote"/.test(block), 'live summary keeps #tsNote');
  const ids = ['roomVis', 'arena', 'theme', 'mode', 'nightPick', 'wxPick', 'tcount', 'tsRow', 'botsRow', 'diff', 'trainNote', 'roundLen', 'roundRow', 'maxScore', 'maxRow', 'custPlay', 'arenaRow', 'themeRow', 'nightRow', 'wxRow', 'tcRow', 'diffRow', 'trainNote'];
  for (const id of ids) assert(new RegExp('id="' + id + '"').test(block), 'preserve #' + id);
  assert(/\.cust-grid\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(0,\s*1fr\)/.test(html), '.cust-grid 2-col');
  assert(/gap:\s*12px/.test(html) && /align-items:\s*start/.test(html), '.cust-grid gap/align');
}

function testUniformSegs() {
  assert(/#pCustom \.row,#pCustom label\.row\{[^}]*display:\s*grid/.test(html), 'pCustom rows are grid');
  assert(/grid-template-columns:\s*var\(--cust-lw,\s*108px\)\s+minmax\(0,\s*1fr\)/.test(html), 'label + control columns');
  assert(/#pCustom #tsRow,#pCustom #botsRow\{[^}]*grid-template-columns:\s*var\(--cust-lw,\s*108px\)\s+minmax\(0,\s*1fr\)\s+40px/.test(html), 'slider rows 3-col');
  assert(/#pCustom \.seg\{[^}]*display:\s*grid/.test(html) && /#pCustom \.seg\{[^}]*width:\s*100%/.test(html), 'pCustom .seg is full-width grid');
  const cols = {
    roomVis: 2, mode: 7, arena: 4, theme: 4, wxPick: 4, nightPick: 3, tcount: 3, diff: 4, maxScore: 4, roundLen: 3
  };
  for (const [id, n] of Object.entries(cols)) {
    const re = new RegExp('#pCustom #' + id + '[^{]*\\{[^}]*grid-template-columns:\\s*repeat\\(' + n + ',\\s*minmax\\(0,\\s*1fr\\)\\)');
    assert(re.test(html), '#' + id + ' must use repeat(' + n + ', minmax(0, 1fr))');
  }
}

function testLandscapeMedia() {
  const q = '@media (max-height:519px) and (min-width:680px)';
  const blocks = mediaBlocks(html, q).filter(b => /#pCustom/.test(b));
  assert(blocks.length === 1, 'exactly one landscape #pCustom media block, got ' + blocks.length);
  const b = blocks[0];
  assert(/--cust-lw:\s*74px/.test(b), 'landscape --cust-lw 74px');
  for (const n of [1, 2, 3]) assert(b.includes('#pCustom[data-step="' + n + '"]'), 'phone Customize shows step ' + n);
  assert(html.indexOf('\n#pCustom .seg button{') < html.indexOf('/* phone layout (G'), 'phone block comes after the base Customize rules, or it loses');
  assert(/\.cust-grid/.test(b) || /#pCustom .pbody/.test(b), 'landscape keeps card layout');
  assert(/#nightRow\{grid-column:1;grid-row:2\}/.test(b) && /:is\(#themeRow,#wxRow\)\{grid-column:2;grid-row:2\}/.test(b), 'phone: night sits beside Neon themes or weather on row 2');
  const rows = b.replace(/#menu #pCustom #nightRow\{grid-column:1;grid-row:2\}/, '').replace(/#menu #pCustom :is\(#themeRow,#wxRow\)\{grid-column:2;grid-row:2\}/, '');
  assert(!/#pCustom[^\n]*grid-row:\s*[1-6]/.test(rows), 'no hardcoded grid-row 1..6 hacks');
  assert(!/repeat\(4,\s*minmax\(0,\s*1fr\)\);\s*width:\s*min\(100%,\s*540px\)/.test(html), 'old 4-col landscape mode grid gone');
}

function testSummaryAndHost() {
  assert(/function drawCustSum\(/.test(html), 'drawCustSum missing');
  assert(/join\(' · '\)/.test(html), 'summary uses middot separators');
  assert(/hostCust = true/.test(html) && /Host Match/.test(html), 'host customize stays');
  assert(/wasQuick && !cust/.test(html), 'Quick Play restore stays');
  assert(/\$\('offlinePlay'\)/.test(html) && /panel\('pCustom'\)/.test(html), 'offline Play opens Customize');
}

const tests = [
  ['grid-structure', testGridStructure],
  ['uniform-segs', testUniformSegs],
  ['landscape-media', testLandscapeMedia],
  ['summary-host', testSummaryAndHost]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
