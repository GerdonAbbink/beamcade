# BeamCade P2P signaling Worker

Free-tier compatible: SQLite Durable Objects `RoomDO` + `LobbyDO` (`new_sqlite_classes`, migration `v2`). STUN works with no secrets. TURN is optional.

Public rooms register in the global `LobbyDO`. `GET /lobbies` lists active public rooms and drops entries older than 45s or whose host left. Private rooms never appear.

```bash
cd cf-worker
npm install
npx wrangler login
# optional TURN (Cloudflare Realtime):
# npx wrangler secret put TURN_KEY_ID
# npx wrangler secret put TURN_API_TOKEN
npx wrangler deploy
```

The game uses the default Worker URL, or `?p2p=https://beamcade-p2p.<subdomain>.workers.dev`. After this change, run `npx wrangler deploy` so `LobbyDO` and `/lobbies` go live.

CORS origin is `ALLOWED_ORIGINS` in `wrangler.toml` (`https://gerdonabbink.github.io`).
