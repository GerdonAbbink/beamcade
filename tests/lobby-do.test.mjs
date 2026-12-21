// Public lobby directory: register/list/prune/unregister. Private rooms never list.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {LobbyDirectory, LOBBY_STALE_MS} from '../cf-worker/src/lobby.js';
import {RoomHub} from '../cf-worker/src/signal.js';
import {LobbyDO} from '../cf-worker/src/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wrangler = fs.readFileSync(path.join(root, 'cf-worker/wrangler.toml'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'cf-worker/src/index.js'), 'utf8');

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function fakeState(init = {}) {
  const store = {...init};
  return {
    storage: {
      get: async k => store[k],
      put: async (k, v) => { store[k] = v; }
    },
    blockConcurrencyWhile: async fn => fn()
  };
}

function testDirectory() {
  const dir = new LobbyDirectory();
  assert(dir.list().length === 0, 'empty');
  const pub = dir.register({
    code: 'beam-aa11', hostName: 'Ada', map: 'Neon', players: 1, maxPlayers: 8, bots: true, isPublic: true
  }, 1000);
  assert(pub && pub.code === 'BEAM-AA11', 'register public');
  const priv = dir.register({
    code: 'BEAM-PRIV', hostName: 'Bea', map: 'Playroom', players: 1, isPublic: false
  }, 1000);
  assert(priv == null, 'private register rejected');
  assert(dir.list(1000).every(r => r.code !== 'BEAM-PRIV'), 'private never listed');
  dir.register({code: 'BEAM-AA11', hostName: 'Ada', map: 'Neon', players: 2, bots: true, isPublic: true}, 2000);
  assert(dir.list(2000)[0].players === 2, 'update players');
  dir.unregister('beam-aa11');
  assert(dir.list(2000).length === 0, 'unregister');
}

function testPrune() {
  const dir = new LobbyDirectory();
  dir.register({code: 'BEAM-OLD1', hostName: 'Ada', isPublic: true, players: 1}, 1000);
  dir.register({code: 'BEAM-NEW1', hostName: 'Cy', isPublic: true, players: 1}, 1000 + LOBBY_STALE_MS - 10);
  const live = dir.list(1000 + LOBBY_STALE_MS + 5);
  assert(live.length === 1 && live[0].code === 'BEAM-NEW1', 'stale pruned');
}

function testPrivateHostMeta() {
  const hub = new RoomHub();
  hub.hello({id: 'h1'}, {role: 'host', name: 'Ada', code: 'BEAM-PRIV', isPublic: false, arena: 1, bots: true});
  assert(hub.meta.isPublic === false, 'private meta');
  hub.hello({id: 'h2'}, {role: 'host', name: 'Cy', code: 'BEAM-PUB1', isPublic: true, map: 'Neon', bots: false});
}

async function testLobbyDo() {
  const dob = new LobbyDO(fakeState(), {});
  await dob.state.blockConcurrencyWhile(async () => {});
  let res = await dob.fetch(new Request('https://lobby/register', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({code: 'BEAM-PUB1', hostName: 'Ada', map: 'Neon', players: 1, bots: true, isPublic: true})
  }));
  let data = await res.json();
  assert(data.listed === true, 'do register public');

  res = await dob.fetch(new Request('https://lobby/register', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({code: 'BEAM-PRIV', hostName: 'Bea', map: 'Ice', players: 1, isPublic: false})
  }));
  data = await res.json();
  assert(data.listed === false, 'do private not listed');

  res = await dob.fetch(new Request('https://lobby/list'));
  data = await res.json();
  assert(data.lobbies.length === 1 && data.lobbies[0].code === 'BEAM-PUB1', 'list public only');
  assert(!data.lobbies.some(r => r.code === 'BEAM-PRIV'), 'private absent from GET list');

  await dob.fetch(new Request('https://lobby/unregister', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({code: 'BEAM-PUB1'})
  }));
  res = await dob.fetch(new Request('https://lobby/list'));
  data = await res.json();
  assert(data.lobbies.length === 0, 'unregister clears');
}

function testWorkerFiles() {
  assert(/class_name = "LobbyDO"/.test(wrangler), 'LobbyDO binding');
  assert(/tag = "v2"/.test(wrangler) && /new_sqlite_classes = \["LobbyDO"\]/.test(wrangler), 'v2 sqlite migration');
  assert(/class LobbyDO/.test(worker) && /\/lobbies/.test(worker), 'worker lobbies route');
  assert(/isPublic/.test(worker) && /syncLobby/.test(worker), 'RoomDO syncs public rooms');
}

const tests = [
  ['directory', testDirectory],
  ['prune', testPrune],
  ['private-meta', testPrivateHostMeta],
  ['lobby-do', testLobbyDo],
  ['worker-files', testWorkerFiles]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
