# BeamCade

One beam. One hit. One more round.

A fast neon arena shooter that runs in the browser. Everyone carries the same one-hit beam gun.

**Play:** https://gerdonabbink.github.io/beamcade/

Install it as an app: open the link, then use your browser's Install option (on iPhone: Share, then Add to Home Screen). After the first load it also plays offline.

Multiplayer defaults to P2P Host (Cloudflare Worker `https://beamcade-p2p.gerdon262.workers.dev`). Open Multiplayer, Host Room (Customize, then Host Match), and share the `BEAM-XXXX` code. Friends Join Room with that code. Quick Play joins or hosts the shared `PUBLIC-1` room.

Dev overrides (no UI fields): `?p2p=https://your-worker.workers.dev` for a custom signaling Worker, `?server=https://your-host` for dedicated-server rooms. Dedicated server setup: `server/VPS-INSTALL.md`. Custom Worker: `cf-worker/DEPLOY.md`.
