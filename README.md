# BeamCade

One beam. One hit. One more round.

A fast neon arena shooter that runs in the browser. Everyone carries the same one-hit beam gun.

**Play:** https://gerdonabbink.github.io/beamcade/

Install it as an app: open the link, then use your browser's Install option (on iPhone: Share, then Add to Home Screen). After the first load it also plays offline.

Dedicated-server multiplayer: run `server/` (see `server/VPS-INSTALL.md`), then set the Server URL on the Multiplayer screen or open `?server=https://your-host`.

P2P Host multiplayer: pick **P2P Host (Cloudflare)** on the Multiplayer screen (default Worker `https://beamcade-p2p.gerdon262.workers.dev`), Host Room, and share the `BEAM-xxx` code. Override with `?p2p=https://your-worker.workers.dev` or `localStorage` key `beamcade-p2p-url`. To deploy your own Worker, see `cf-worker/DEPLOY.md`.
