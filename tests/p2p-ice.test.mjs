// /ice STUN fallback and optional Cloudflare TURN credentials.
import worker from '../cf-worker/src/index.js';
import {iceServers, PUBLIC_STUN, TURN_TTL, turnUrl} from '../cf-worker/src/ice.js';

function assert(cond, msg) { if (!cond) throw new Error(msg); }

async function testStunOnly() {
  const ice = await iceServers({}, async () => { throw new Error('should not fetch'); });
  assert(ice.turn === false, 'no turn without secrets');
  const urls = ice.iceServers.map(s => s.urls);
  assert(urls.includes('stun:stun.cloudflare.com:3478'), 'cloudflare stun');
  assert(urls.includes('stun:stun.l.google.com:19302'), 'google stun');
}

async function testTurnOk() {
  let saw = null;
  const ice = await iceServers({TURN_KEY_ID: 'kid', TURN_API_TOKEN: 'tok'}, async (url, opt) => {
    saw = {url, opt};
    return {
      ok: true,
      json: async () => ({
        iceServers: [
          {urls: ['stun:stun.cloudflare.com:3478']},
          {urls: ['turn:turn.cloudflare.com:3478?transport=udp'], username: 'u', credential: 'c'}
        ]
      })
    };
  });
  assert(saw && saw.url === turnUrl('kid'), 'turn url');
  assert(saw.opt.headers.Authorization === 'Bearer tok', 'bearer token');
  assert(JSON.parse(saw.opt.body).ttl === TURN_TTL && TURN_TTL === 3600, 'ttl 3600');
  assert(ice.turn === true, 'turn enabled');
  assert(ice.iceServers.some(s => s.username === 'u' && s.credential === 'c'), 'turn creds');
  assert(ice.iceServers.some(s => s.urls === 'stun:stun.l.google.com:19302'), 'google stun kept');
}

async function testTurnFail() {
  const ice = await iceServers({TURN_KEY_ID: 'kid', TURN_API_TOKEN: 'tok'}, async () => ({ok: false, status: 500, json: async () => ({})}));
  assert(ice.turn === false, 'api fail falls back');
  assert(ice.iceServers.length === PUBLIC_STUN.length, 'stun only');
}

async function testTurnThrow() {
  const ice = await iceServers({TURN_KEY_ID: 'kid', TURN_API_TOKEN: 'tok'}, async () => { throw new Error('net'); });
  assert(ice.turn === false && ice.iceServers[0].urls.indexOf('stun:') === 0, 'throw falls back');
}

async function testWorkerHealthIce() {
  const env = {ALLOWED_ORIGINS: 'https://gerdonabbink.github.io'};
  const health = await worker.fetch(new Request('https://example/health', {headers: {Origin: 'https://gerdonabbink.github.io'}}), env);
  assert(health.status === 200, 'health status');
  assert(health.headers.get('Access-Control-Allow-Origin') === 'https://gerdonabbink.github.io', 'health cors');
  const body = await health.json();
  assert(body.ok === true && body.mode === 'p2p-signaling', 'health body');

  const ice = await worker.fetch(new Request('https://example/ice'), env);
  const iceBody = await ice.json();
  assert(Array.isArray(iceBody.iceServers) && iceBody.iceServers.length >= 2, 'worker ice stun');
}

const tests = [
  ['stun-only', testStunOnly],
  ['turn-ok', testTurnOk],
  ['turn-fail', testTurnFail],
  ['turn-throw', testTurnThrow],
  ['worker-health-ice', testWorkerHealthIce]
];

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok  ' + name); }
  catch (e) { failed++; console.error('fail  ' + name + ': ' + e.stack); }
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log(tests.length + ' passed');
