// Clean pages: Settings, Profile, Weekly and Quick play share one look, and the match end is title, table and two bars.
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const tag = id => { const m = html.match(new RegExp('<[^>]*id="' + id + '"[^>]*>')); assert(m, 'missing #' + id); return m[0]; };

for (const id of ['setTabs', 'profTabs', 'wkTabs', 'lookCats']) assert(/class="seg tabs"/.test(tag(id)), id + ' uses the shared tab row');

// every tab has its page
const tabs = (id, key) => [...html.slice(html.indexOf('id="' + id + '"')).split('</div>')[0].matchAll(new RegExp('data-' + key + '="(\\w+)"', 'g'))].map(m => m[1]);
const set = tabs('setTabs', 'tab'), prof = tabs('profTabs', 'ptab');
assert(set.join() === 'controls,video,audio,crosshair', 'settings tabs: ' + set);
for (const t of set) assert(html.includes('data-pane="' + t + '"'), 'settings page for ' + t);
assert(prof.join() === 'overview,looks,medals,history', 'profile tabs: ' + prof);
for (const t of prof) assert(html.includes('data-in="' + t + '"'), 'profile page for ' + t);

// Off and On are two buttons
for (const id of ['dringSeg', 'fpsSeg', 'hideRoomSeg', 'setFs']) {
  const row = html.slice(html.indexOf('id="' + id + '"')).split('</div>')[0];
  assert(/data-on="0">Off</.test(row) && /data-on="1">On</.test(row), id + ' has Off and On');
}

// a selector list that lost its last line hides nothing and eats the next rule
assert(/#menu\.over #pMain #pwaPrompt\{display:none\}/.test(html), 'match end hides the home page boxes');
assert(/title: '', style: player\.style,/.test(html), 'a round snapshot always has a title and style, also for the pixel range');

console.log('clean-pages: all passed');
