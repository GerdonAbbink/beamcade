// Optional Firebase Admin: checks who a player is and writes the world high scores.
// Without a key everybody plays as a guest and no world score is written. Never throws.
import fs from 'node:fs';

let admin = null;
let ready = false;
let tried = false;

const KEY_FILE = new URL('./firebase-key.json', import.meta.url); // put the key here, git never sees it
const VERIFY_MS = 4000; // a slow Google may not keep a player out of the match
const MAX_SCORE = 100000;

function envKey() {
  const k = process.env.FIREBASE_PRIVATE_KEY;
  return k ? k.replace(/\\n/g, '\n') : '';
}

export function firebaseConfigured() {
  return !!(
    process.env.GOOGLE_APPLICATION_CREDENTIALS || fs.existsSync(KEY_FILE) ||
    (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && envKey())
  );
}

export async function initFirebase() {
  if (tried) return ready;
  tried = true;
  if (!firebaseConfigured()) {
    console.log('[firebase] no key: everybody is a guest, no world scores');
    return false;
  }
  try {
    const mod = await import('firebase-admin');
    admin = mod.default || mod;
    if (!admin.apps.length) {
      if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
        admin.initializeApp({credential: admin.credential.applicationDefault()});
      } else if (fs.existsSync(KEY_FILE)) {
        admin.initializeApp({credential: admin.credential.cert(JSON.parse(fs.readFileSync(KEY_FILE, 'utf8')))});
      } else {
        admin.initializeApp({
          credential: admin.credential.cert({
            projectId: process.env.FIREBASE_PROJECT_ID,
            clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
            privateKey: envKey()
          })
        });
      }
    }
    ready = true;
    console.log('[firebase] key ok: world scores are on');
    return true;
  } catch (e) {
    console.warn('[firebase] init failed, no world scores:', e.message);
    ready = false;
    return false;
  }
}

export function firebaseReady() { return ready; }

export async function verifyIdToken(token) {
  if (!token || !ready || !admin) return null;
  let timer;
  try {
    const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout')), VERIFY_MS); });
    const d = await Promise.race([admin.auth().verifyIdToken(token), late]);
    if (d.firebase && d.firebase.sign_in_provider === 'anonymous') return null;
    // first name only, and never the email: this name goes on a public board
    return {uid: d.uid, name: String(d.name || 'Player').split(' ')[0].slice(0, 20) || 'Player'};
  } catch (e) {
    console.warn('[firebase] sign-in not accepted, playing as guest:', e.code || e.message);
    return null;
  } finally { clearTimeout(timer); }
}

// The world board's week: Monday 00:00 in Amsterdam, for every player. Same function as in index.html
const AMS = new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/Amsterdam', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23'});
export function worldWeek(t) {
  const at = x => Object.fromEntries(AMS.formatToParts(x).map(p => [p.type, +p.value]));
  const n = at(t), d = new Date(Date.UTC(n.year, n.month - 1, n.day));
  const mon = d.getTime() - (d.getUTCDay() + 6) % 7 * 864e5;
  return at(mon - 72e5).hour === 0 ? mon - 72e5 : mon - 36e5; // summer time or winter time
}

// Keep each player's best style, for this week and for all time. v: 1 = written by the game server.
export async function writeWorldScores({mode, arena, players}) {
  if (!ready || !admin) return false;
  const db = admin.firestore(), week = String(worldWeek(Date.now())), best = new Map();
  for (const p of players) {
    const s = Math.floor(p.style || 0);
    if (!p.uid || !(s > 0) || s > MAX_SCORE) continue;
    if (!best.has(p.uid) || best.get(p.uid).s < s) best.set(p.uid, {s, name: p.name || 'Player'});
  }
  let ok = true;
  await Promise.all([...best].flatMap(([uid, b]) => [db.doc(`weeks/${week}/scores/${uid}`), db.doc(`alltime/${uid}`)].map(ref =>
    db.runTransaction(async tx => {
      const cur = await tx.get(ref);
      if (cur.exists && cur.data().s >= b.s) return;
      tx.set(ref, {s: b.s, name: b.name, m: mode, a: arena, t: admin.firestore.FieldValue.serverTimestamp(), v: 1});
    }).catch(e => { ok = false; console.warn('[firebase] world score not saved:', e.message); })
  )));
  return ok;
}
