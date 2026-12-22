// Public lobby directory: register/list/prune/unregister. Private rooms never list.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {LobbyDirectory, LOBBY_STALE_MS} from '../cf-worker/src/lobby.js';
import {RoomHub} from '../cf-worker/src/signal.js';
import worker, {LobbyDO} from '../cf-worker/src/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wrangler = fs.readFileSync(path.join(root, 'cf-worker/wrangler.toml'), 'utf8');
const workerSrc = fs.readFileSync(path.join(root, 'cf-worker/src/index.js'), 'utf8');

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
  assert(pub.mode === 0, 'missing mode defaults to 0');
  const priv = dir.register({
    code: 'BEAM-PRIV', hostName: 'Bea', map: 'Playroom', players: 1, isPublic: false
  }, 1000);
  assert(priv == null, 'private register rejected');
  assert(dir.list(1000).every(r => r.code !== 'BEAM-PRIV'), 'private never listed');
  dir.register({code: 'BEAM-AA11', hostName: 'Ada', map: 'Neon', players: 2, bots: true, isPublic: true}, 2000);
  assert(dir.list(2000)[0].players === 2, 'update players');
  dir.unregister('beam-aa11');
  assert(dir.list(2000).length === 0, 'unregister');
  assert(dir.register({code: 'BEAM-MISS', hostName: 'Ada', players: 1}, 3000) == null, 'omitted isPublic rejected');
  assert(!dir.list(3000).some(r => r.code === 'BEAM-MISS'), 'omitted isPublic not listed');
  dir.register({code: 'BEAM-FLIP', hostName: 'Ada', isPublic: true, players: 1}, 3000);
  assert(dir.list(3000).some(r => r.code === 'BEAM-FLIP' && r.isPublic === true), 'public before flip');
  assert(dir.register({code: 'BEAM-FLIP', isPublic: false}, 4000) == null, 'flip to private rejected');
  assert(!dir.list(4000).some(r => r.code === 'BEAM-FLIP'), 'public flip removed');
  const seeded = new LobbyDirectory([
    {code: 'BEAM-PUB9', isPublic: true, hostName: 'Ada', players: 1, updatedAt: 1000},
    {code: 'BEAM-PRIV', isPublic: false, hostName: 'Bea', players: 1, updatedAt: 1000},
    {code: 'BEAM-NONE', hostName: 'Cy', players: 1, updatedAt: 1000}
  ]);
  const seededList = seeded.list(1000);
  assert(seededList.length === 1 && seededList[0].code === 'BEAM-PUB9' && seededList[0].isPublic === true, 'storage load keeps explicit public only');
  const modeDir = new LobbyDirectory();
  const withMode = modeDir.register({
    code: 'BEAM-MD01', hostName: 'Ada', map: 'Neon', mode: 2, players: 3, maxPlayers: 8, bots: true, isPublic: true
  }, 1100);
  assert(withMode && withMode.mode === 2, 'lobby stores mode');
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
  const pub = new RoomHub();
  pub.hello({id: 'h2'}, {role: 'host', name: 'Cy', code: 'BEAM-PUB1', isPublic: true, map: 'Neon', bots: false});
  assert(pub.meta.isPublic === true, 'explicit public meta');
  pub.route('h2', {t: 'meta', meta: {isPublic: false, map: 'Ice'}});
  assert(pub.meta.isPublic === false, 'meta flip to private');
  pub.route('h2', {t: 'meta', meta: {map: 'Neon'}});
  assert(pub.meta.isPublic === false, 'meta without isPublic stays private');
  const omitted = new RoomHub();
  omitted.hello({id: 'h3'}, {role: 'host', name: 'Ada', code: 'BEAM-DEF'});
  assert(omitted.meta.isPublic === false, 'hello without isPublic is private');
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

  res = await dob.fetch(new Request('https://lobby/register', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({code: 'BEAM-PUB1', hostName: 'Ada', map: 'Neon', players: 1, bots: true, isPublic: true})
  }));
  res = await dob.fetch(new Request('https://lobby/register', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({code: 'BEAM-PUB1', hostName: 'Ada', isPublic: false})
  }));
  data = await res.json();
  assert(data.listed === false, 'do private flip not listed');
  res = await dob.fetch(new Request('https://lobby/list'));
  data = await res.json();
  assert(!data.lobbies.some(r => r.code === 'BEAM-PUB1'), 'do private flip removed');

  res = await dob.fetch(new Request('https://lobby/register', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({code: 'BEAM-MISS', hostName: 'Cy', players: 1})
  }));
  data = await res.json();
  assert(data.listed === false, 'do omitted isPublic not listed');
  res = await dob.fetch(new Request('https://lobby/lobbies'));
  data = await res.json();
  assert(!data.lobbies.some(r => r.code === 'BEAM-MISS' || r.isPublic !== true), 'GET list explicit public only');
}

async function testGetLobbiesRoute() {
  const env = {
    LOBBY: {
      idFromName: () => 'global',
      get: () => ({
        fetch: async () => new Response(JSON.stringify({ok: true, lobbies: [
          {code: 'BEAM-PUB1', isPublic: true, players: 1},
          {code: 'BEAM-PRIV', isPublic: false, players: 1},
          {code: 'BEAM-MISS', players: 1}
        ]}), {status: 200, headers: {'Content-Type': 'application/json'}})
      })
    }
  };
  const res = await worker.fetch(new Request('https://beam.test/lobbies'), env);
  const data = await res.json();
  assert(data.lobbies.length === 1 && data.lobbies[0].code === 'BEAM-PUB1' && data.lobbies[0].isPublic === true, 'GET /lobbies public only');
}

function testWorkerFiles() {
  assert(/class_name = "LobbyDO"/.test(wrangler), 'LobbyDO binding');
  assert(/tag = "v2"/.test(wrangler) && /new_sqlite_classes = \["LobbyDO"\]/.test(wrangler), 'v2 sqlite migration');
  assert(/class LobbyDO/.test(workerSrc) && /\/lobbies/.test(workerSrc), 'worker lobbies route');
  assert(/isPublic !== true/.test(workerSrc) && /syncLobby/.test(workerSrc), 'RoomDO registers only explicit public');
  assert(/payload\.isPublic === true/.test(workerSrc), 'syncLobby requires isPublic true');
}

const tests = [
  ['directory', testDirectory],
  ['prune', testPrune],
  ['private-meta', testPrivateHostMeta],
  ['lobby-do', testLobbyDo],
  ['get-lobbies', testGetLobbiesRoute],
  ['worker-files', testWorkerFiles]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
