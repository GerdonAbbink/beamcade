# BeamCade P2P signaling Worker

Free-tier compatible: SQLite Durable Object `RoomDO` (`new_sqlite_classes`). STUN works with no secrets. TURN is optional.

```bash
cd cf-worker
npm install
npx wrangler login
# optional TURN (Cloudflare Realtime):
# npx wrangler secret put TURN_KEY_ID
# npx wrangler secret put TURN_API_TOKEN
npx wrangler deploy
```

Copy the `*.workers.dev` URL into the game Multiplayer screen (**P2P Host**) or open `?p2p=https://beamcade-p2p.<subdomain>.workers.dev`.

CORS origin is `ALLOWED_ORIGINS` in `wrangler.toml` (`https://gerdonabbink.github.io`).
