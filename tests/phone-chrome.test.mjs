// Phone landscape: no #bcChrome header, Settings on the dock, fullscreen in Settings.
import {readFileSync} from 'node:fs';

function assert(cond, msg) { if (!cond) throw new Error(msg); }
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const css = html.slice(html.indexOf('<style>'), html.lastIndexOf('</style>'));
const phone = css.slice(css.indexOf('/* phone layout (G'));
const query = '@media (max-height:519px) and (min-width:680px)';

assert(phone.includes(query), 'phone query present');
assert(/#menu > #bcChrome\{display:none\}/.test(phone), 'phone hides #bcChrome');
assert(/grid-template-rows:minmax\(0,1fr\)/.test(phone), '#menu is 1 row on phone');
assert(/#menu > #bcDock\{[^}]*grid-row:1/.test(phone), '#bcDock grid-row 1');
assert(/#menu#menu#menu > \.card\{grid-column:-2 \/ -1;grid-row:1/.test(phone), 'card grid-row 1');
assert(/id="bcChrome"/.test(html) && /id="bcBank"/.test(html) && /id="bcRank"/.test(html) && /id="bcScreen"/.test(html), '#bcChrome stays in DOM');
assert(/function drawChrome\(/.test(html) && /\$\('bcBank'\)/.test(html) && /\$\('bcRank'\)/.test(html), 'drawChrome still writes bank/rank');

const dock = html.slice(html.indexOf('<nav id="bcDock">'), html.indexOf('</nav>', html.indexOf('<nav id="bcDock">')));
const labels = [...dock.matchAll(/<span>([^<]+)<\/span>/g)].map(m => m[1]);
assert(labels.join(',') === 'PLAY,ONLINE,WEEKLY,SHOP,ME,SETTINGS', 'dock labels: ' + labels.join(','));
assert(/data-p="pSettings" class="phonly" aria-label="Settings"/.test(dock), 'SETTINGS button after ME');
assert(dock.indexOf('data-p="pProfile"') < dock.indexOf('data-p="pSettings"'), 'SETTINGS follows ME');
assert(/#menu > #bcDock button\{[^}]*font-size:10px;letter-spacing:\.02em/.test(phone), 'dock labels fit 76px rail');
assert(/#menu > #bcDock button\.phonly\{display:flex!important\}/.test(phone), 'SETTINGS uses flex on phone');
assert(/for \(const b of document\.querySelectorAll\('#bcDock \[data-p\], #navRail \[data-p\]'\)\) b\.classList\.toggle\('on', b\.dataset\.p === id/.test(html), 'dock highlight uses data-p');

assert(/id="shopBank"/.test(html) && /\$\('shopBank'\)/.test(html), 'shop shows style bank without chrome');
assert(/STYLE BANK/.test(html) && /Style to spend/.test(html), 'profile still shows style');
assert(/id="rank"/.test(html), 'home still shows rank');

assert(/id="bcFs"/.test(html), '#bcFs stays in chrome for desktop');
assert(/id="setFsRow"/.test(html) && /id="setFs"/.test(html), 'settings fullscreen control');
assert(/setRow\.hidden = !\(canFs && !standalone\(\) && landPhone\(\)\)/.test(html), 'settings FS gated');
assert(/#bcDock\{display:none\}/.test(css), 'desktop hides dock');
assert(/@media \(min-width:900px\) and \(min-height:520px\)\{\s*#bcDock\{display:none\}/.test(css), 'desktop 1280x800 dock off');
assert(/beamcade-v102/.test(sw), 'sw v102');

console.log('phone-chrome: all passed');
