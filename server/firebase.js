// Optional Firebase Admin. Missing credentials => guest / unranked, never throws.

let admin = null;
let ready = false;
let tried = false;

function envKey() {
  const k = process.env.FIREBASE_PRIVATE_KEY;
  return k ? k.replace(/\\n/g, '\n') : '';
}

export function firebaseConfigured() {
  return !!(
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && envKey())
  );
}

export async function initFirebase() {
  if (tried) return ready;
  tried = true;
  if (!firebaseConfigured()) {
    console.log('[firebase] not configured — guest / unranked mode');
    return false;
  }
  try {
    const mod = await import('firebase-admin');
    admin = mod.default || mod;
    if (!admin.apps.length) {
      if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
        admin.initializeApp({credential: admin.credential.applicationDefault()});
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
    console.log('[firebase] admin ready');
    return true;
  } catch (e) {
    console.warn('[firebase] init failed, continuing unranked:', e.message);
    ready = false;
    return false;
  }
}

export async function verifyIdToken(token) {
  if (!token || !ready || !admin) return null;
  try {
    const decoded = await admin.auth().verifyIdToken(token);
    return {uid: decoded.uid, name: decoded.name || decoded.email || 'Player'};
  } catch (e) {
    return null;
  }
}

export async function writeRankedResult(result) {
  if (!ready || !admin || !result) return false;
  try {
    const db = admin.firestore();
    const batch = db.batch();
    const matchRef = db.collection('mp_matches').doc();
    batch.set(matchRef, {
      ...result,
      t: admin.firestore.FieldValue.serverTimestamp()
    });
    for (const p of result.players || []) {
      if (!p.uid) continue;
      const ref = db.collection('ranked').doc(p.uid);
      batch.set(ref, {
        uid: p.uid,
        name: p.name || 'Player',
        kills: admin.firestore.FieldValue.increment(p.score || 0),
        deaths: admin.firestore.FieldValue.increment(p.deaths || 0),
        matches: admin.firestore.FieldValue.increment(1),
        wins: admin.firestore.FieldValue.increment(p.win ? 1 : 0),
        t: admin.firestore.FieldValue.serverTimestamp()
      }, {merge: true});
    }
    await batch.commit();
    return true;
  } catch (e) {
    console.warn('[firebase] ranked write failed:', e.message);
    return false;
  }
}
