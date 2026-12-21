// ICE server list for BeamCade P2P. STUN always; TURN if secrets + API succeed.

export const PUBLIC_STUN = [
  {urls: 'stun:stun.cloudflare.com:3478'},
  {urls: 'stun:stun.l.google.com:19302'}
];

export const TURN_TTL = 3600;

export function turnUrl(keyId) {
  return 'https://rtc.live.cloudflare.com/v1/turn/keys/' + encodeURIComponent(keyId) + '/credentials/generate-ice-servers';
}

export function normalizeIceServers(raw) {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const out = [];
  for (const s of list) {
    if (!s) continue;
    if (typeof s === 'string') { out.push({urls: s}); continue; }
    if (s.urls) out.push(s);
  }
  return out;
}

export function mergeStun(servers) {
  const have = new Set();
  for (const s of servers || []) {
    const urls = Array.isArray(s.urls) ? s.urls : [s.urls];
    for (const u of urls) if (u) have.add(String(u));
  }
  const extra = PUBLIC_STUN.filter(s => !have.has(s.urls));
  return extra.concat(servers || []);
}

export async function iceServers(env = {}, fetchFn = fetch) {
  const stun = {iceServers: PUBLIC_STUN.slice(), turn: false};
  const keyId = env && env.TURN_KEY_ID;
  const token = env && env.TURN_API_TOKEN;
  if (!keyId || !token) return stun;
  try {
    const res = await fetchFn(turnUrl(keyId), {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ttl: TURN_TTL})
    });
    if (!res || !res.ok) return stun;
    const data = await res.json().catch(() => ({}));
    const turn = normalizeIceServers(data.iceServers || data.ice_servers);
    if (!turn.length) return stun;
    return {iceServers: mergeStun(turn), turn: true};
  } catch (e) {
    return stun;
  }
}
