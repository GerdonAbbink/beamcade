// Public lobby directory. Pure JS — unit-testable without Cloudflare APIs.

export const LOBBY_STALE_MS = 45000;
export const LOBBY_MAX_PLAYERS = 8;

export function normalizeLobbyCode(code) {
  return String(code || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16);
}

export function lobbyEntry(raw = {}, now = Date.now()) {
  const code = normalizeLobbyCode(raw.code);
  if (!code) return null;
  return {
    code,
    hostName: String(raw.hostName || raw.name || 'Player').slice(0, 20),
    map: String(raw.map || 'Neon').slice(0, 24),
    players: Math.max(1, Math.min(LOBBY_MAX_PLAYERS, raw.players == null ? 1 : raw.players | 0)),
    maxPlayers: Math.max(1, Math.min(LOBBY_MAX_PLAYERS, raw.maxPlayers == null ? LOBBY_MAX_PLAYERS : raw.maxPlayers | 0)),
    bots: raw.bots !== false,
    mode: Math.max(0, Math.min(6, raw.mode == null ? 0 : raw.mode | 0)),
    isPublic: raw.isPublic === true,
    updatedAt: raw.updatedAt == null ? now : +raw.updatedAt
  };
}

export class LobbyDirectory {
  constructor(rows = []) {
    this.rooms = new Map();
    for (const row of rows || []) {
      if (row && row.isPublic === true) this.register(row, row.updatedAt);
    }
  }

  snapshot() {
    return [...this.rooms.values()];
  }

  prune(now = Date.now(), staleMs = LOBBY_STALE_MS) {
    for (const [code, row] of [...this.rooms.entries()]) {
      if (!row || now - (row.updatedAt || 0) > staleMs) this.rooms.delete(code);
    }
    return this.snapshot();
  }

  register(raw, now = Date.now()) {
    // Falsy isPublic (omitted or private) is never listed. A public room that
    // flips private is removed immediately.
    if (!raw || raw.isPublic !== true) {
      if (raw && raw.code) this.unregister(raw.code);
      return null;
    }
    const entry = lobbyEntry({...raw, isPublic: true}, now);
    if (!entry || entry.isPublic !== true) return null;
    entry.updatedAt = now;
    this.rooms.set(entry.code, entry);
    return entry;
  }

  unregister(code) {
    const key = normalizeLobbyCode(code);
    if (!key) return false;
    return this.rooms.delete(key);
  }

  list(now = Date.now(), staleMs = LOBBY_STALE_MS) {
    this.prune(now, staleMs);
    for (const [code, row] of [...this.rooms.entries()]) {
      if (!row || row.isPublic !== true) this.rooms.delete(code);
    }
    return this.snapshot()
      .filter(r => r && r.isPublic === true)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }
}
