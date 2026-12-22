# BeamCade multiplayer VPS install

Copy-paste guide for a Linux VPS that already exists (Hetzner CX23 or similar). The game client stays on GitHub Pages (`https://gerdonabbink.github.io/beamcade/`). This server is the authoritative Node.js process.

**This box already runs PM2.** Use PM2, not systemd. Game rooms live in memory, so run **one** Node process (`instances: 1`, `exec_mode: 'fork'`). Cluster mode would split rooms across workers and break matchmaking.

Replace `mp.example.com` with your hostname. Point a DNS **A** (and **AAAA** if you have IPv6) record at the VPS before asking Caddy or Nginx for certificates.

---

## 1. Update the OS

```bash
sudo apt update
sudo apt upgrade -y
sudo apt install -y curl git ca-certificates gnupg ufw
```

Reboot if the kernel was updated:

```bash
sudo reboot
```

---

## 2. Upgrade Node.js to 22 LTS

Pick **one** path: NodeSource `apt` **or** `nvm`. Then refresh PM2 so it runs on the new Node.

### Path A — NodeSource apt (simplest on a server)

```bash
# if an older NodeSource list is already present, this replaces it
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v    # should print v22.x
npm -v
```

If `apt` still shows Node 18/20, remove the old package first:

```bash
sudo apt remove -y nodejs
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
hash -r
node -v
```

### Path B — nvm (if the VPS already uses nvm)

```bash
export NVM_DIR="$HOME/.nvm"
# install nvm if missing:
# curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
. "$NVM_DIR/nvm.sh"
nvm install 22
nvm alias default 22
nvm use 22
node -v    # v22.x
```

If PM2 was installed under a previous nvm Node, reinstall the PM2 CLI against Node 22:

```bash
npm install -g pm2
```

### Refresh PM2 on the new Node

```bash
pm2 update
pm2 -v
node -v
```

`pm2 update` resurrects the daemon against the Node binary currently on `PATH`. Confirm with `pm2 info beamcade-mp` after the app is started (section 7).

---

## 3. Clone the repo and install server deps

```bash
sudo mkdir -p /opt/beamcade
sudo chown "$USER":"$USER" /opt/beamcade
git clone https://github.com/GerdonAbbink/beamcade.git /opt/beamcade
cd /opt/beamcade
git checkout main   # or the branch / tag you deploy
cd server
npm ci --omit=dev
npm update --omit=dev
```

`sim.js` and `protocol.js` live in the repo root; the server imports them as `../sim.js` and `../protocol.js`. Keep the whole repo, not only `server/`.

---

## 4. Configure `.env`

```bash
cd /opt/beamcade/server
cp .env.example .env
nano .env
```

Minimum:

```
PORT=8787
HOST=127.0.0.1
ALLOWED_ORIGINS=https://gerdonabbink.github.io,http://localhost:8080,http://127.0.0.1:8080
```

`HOST=127.0.0.1` keeps the game port off the public internet; Caddy or Nginx terminates TLS and proxies to it.

### World high scores: the Firebase key

The server writes the world high scores. For that it needs a key. Without a key everything still works, but nobody gets a world score.

1. Open the [service accounts of beamcade-valtrix](https://console.cloud.google.com/iam-admin/serviceaccounts?project=beamcade-valtrix) and click **Create service account**. Name: `beamcade-scores`.
2. Role: **Cloud Datastore User**. This role can read and write the database and nothing else. Click **Done**.
3. Open the new account > **Keys** > **Add key** > **Create new key** > **JSON**. A file downloads.
4. Copy the file to the server as `/opt/beamcade/server/firebase-key.json`. From your PC:

   ```bash
   scp Downloads/beamcade-valtrix-*.json USER@SERVER:/opt/beamcade/server/firebase-key.json
   ```

5. On the server:

   ```bash
   chmod 600 /opt/beamcade/server/firebase-key.json
   pm2 restart beamcade-mp
   curl -sS http://127.0.0.1:8787/health   # must say "scores":true
   ```

Delete the file from your Downloads after that. Never put the key in git, in a chat or in a note. Git ignores this file name. If the key leaks, delete it on the same **Keys** page and make a new one.

`GOOGLE_APPLICATION_CREDENTIALS` (path to the file) or `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` work too, when they are in the environment of the process.

The first WebSocket frame may include a Firebase ID token. Tokens never go in the URL.

---

## 5. Firewall (UFW)

Only SSH and HTTP/HTTPS. Do **not** open 8787 publicly.

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable
sudo ufw status
```

---

## 6. Reverse proxy: TLS + `wss://`

Use **Caddy** or **Nginx**, whichever the VPS already runs. Both terminate Let's Encrypt HTTPS and upgrade WebSockets.

### 6a. Caddy (automatic HTTPS)

```bash
sudo apt install -y caddy
sudo nano /etc/caddy/Caddyfile
```

Exact `Caddyfile`:

```
mp.example.com {
	encode gzip
	reverse_proxy 127.0.0.1:8787
}
```

Caddy proxies WebSocket upgrades by default. Reload:

```bash
sudo systemctl reload caddy
```

### 6b. Nginx snippet (if Nginx is already the edge)

```bash
sudo apt install -y nginx certbot python3-certbot-nginx
sudo nano /etc/nginx/sites-available/beamcade-mp
```

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 80;
    listen [::]:80;
    server_name mp.example.com;

    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }
}
```

```bash
sudo ln -sf /etc/nginx/sites-available/beamcade-mp /etc/nginx/sites-enabled/beamcade-mp
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d mp.example.com
```

Certbot rewrites the server block for 443. Confirm the `Upgrade` / `Connection` headers are still present on the TLS server.

---

## 7. PM2 process (`server/ecosystem.config.cjs`)

The repo already ships a fork-mode, single-instance file:

```js
// instances: 1, exec_mode: 'fork'  — do not switch to cluster
```

Load `.env` into the process. PM2 does not read `.env` by itself; export it or use `env_file` via a tiny wrapper. Easiest:

```bash
cd /opt/beamcade/server
set -a
. ./.env
set +a
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup    # run the command it prints, once
```

Or put the same keys in the `env` block of `ecosystem.config.cjs` (never commit secrets).

Useful commands:

```bash
pm2 status
pm2 logs beamcade-mp
pm2 restart beamcade-mp
pm2 stop beamcade-mp
```

If you previously ran this app under systemd, disable that unit so two copies do not bind `:8787`:

```bash
sudo systemctl disable --now beamcade-mp.service 2>/dev/null || true
```

---

## 8. Health check and WebSocket verification

On the VPS:

```bash
curl -sS http://127.0.0.1:8787/health
# {"ok":true,"rooms":0,"tickHz":60,"snapHz":30,"scores":true}   scores: world high scores are on
```

Through TLS:

```bash
curl -sS https://mp.example.com/health
curl -sS -X POST https://mp.example.com/matchmake -H 'content-type: application/json' -d '{"mode":0}'
curl -sS -X POST https://mp.example.com/rooms -H 'content-type: application/json' -d '{"mode":0}'
```

WebSocket (needs `npm i -g wscat` or use the repo test):

```bash
npx --yes wscat -c wss://mp.example.com/ws
```

After connect, send a JSON hello (the live client sends a binary hello; the server accepts both as the first frame):

```json
{"t":"hello","name":"Probe","mode":0}
```

You should get a binary welcome/snapshot stream. Close with Ctrl+C.

From a laptop, the automated suite (starts its own local server):

```bash
cd /opt/beamcade/server && npm ci
node ../tests/protocol.test.mjs
node ../tests/sim-parity.test.mjs
node ../tests/mp-e2e.test.mjs
```

---

## 9. Deploy a new commit

```bash
cd /opt/beamcade
git fetch origin
git checkout main
git pull origin main
cd server
npm ci --omit=dev
npm update --omit=dev
set -a; . ./.env; set +a
pm2 restart beamcade-mp
pm2 logs beamcade-mp --lines 50
curl -sS http://127.0.0.1:8787/health
```

Keep `instances: 1`. After a Node upgrade, run `pm2 update` again, then `pm2 restart beamcade-mp`.

---

## 10. Connect the BeamCade client

GitHub Pages build: `https://gerdonabbink.github.io/beamcade/`

1. Open **Multiplayer**.
2. Set **Server URL** to `https://mp.example.com` (stored in `localStorage` as `beamcade-server`).
3. Or open `https://gerdonabbink.github.io/beamcade/?server=https://mp.example.com`.
4. Pick a mode, then **Quick Play**, **Create Private Room** (copy the `BEAM-…` code), or **Join Room**.

The service worker does not cache `/health`, `/matchmake`, `/rooms`, `/ws`, or cross-origin game-server traffic.

Local dev:

```bash
cd server && npm ci && PORT=8787 HOST=127.0.0.1 node index.js
# client Server URL: http://127.0.0.1:8787
```
