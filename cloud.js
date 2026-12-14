// Online-Speicherung mit Firebase (Anmeldung per E-Mail + Firestore-Datenbank).
// Wird von index.html nur geladen, wenn in firebase-config.js eine Konfiguration steht.
//
// Datenmodell in Firestore:
//   users/{uid}                 -> { goal: 50000 }            (Sparziel in Cent)
//   users/{uid}/entries/{id}    -> { type, amount, date, category, desc }
//
// Firebase kommt direkt vom offiziellen CDN (kein Build-Tool nötig).

const VERSION = '13.5.0';
const BASE = `https://www.gstatic.com/firebasejs/${VERSION}/`;
const MIGRATION_FLAG = 'budgetplaner-v1-migriert';

export async function startCloud(config, h) {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(BASE + 'firebase-app.js'),
    import(BASE + 'firebase-auth.js'),
    import(BASE + 'firebase-firestore.js')
  ]);

  const app = initializeApp(config);
  const auth = A.getAuth(app);
  auth.languageCode = 'de'; // E-Mails (z. B. Passwort zurücksetzen) auf Deutsch

  // Offline-Cache: Daten liegen zusätzlich auf dem Gerät, die App startet auch ohne Netz
  // und überträgt Änderungen automatisch, sobald wieder eine Verbindung da ist.
  let db;
  try {
    db = F.initializeFirestore(app, {
      localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() })
    });
  } catch (e) {
    console.warn('Offline-Cache nicht verfügbar, arbeite ohne:', e);
    db = F.getFirestore(app);
  }

  let uid = null;
  let unsubs = [];
  const entryRef = id => F.doc(db, 'users', uid, 'entries', id);
  const toData = e => ({
    type: e.type, amount: e.amount, date: e.date, category: e.category,
    desc: String(e.desc || '').slice(0, 60)
  });
  const report = p => p.catch(err => h.onError(err));

  // Lokale Daten (localStorage) beim ersten Anmelden einmalig hochladen.
  // Gleiche IDs -> kein Eintrag wird doppelt angelegt. Die lokalen Daten bleiben als Sicherung liegen.
  async function migrate(myUid) {
    if (localStorage.getItem(MIGRATION_FLAG)) return 0;
    const local = h.readLocal();
    if (!local.entries.length && !local.goal) return 0;

    for (let i = 0; i < local.entries.length; i += 400) {
      const batch = F.writeBatch(db);
      local.entries.slice(i, i + 400).forEach(e => batch.set(F.doc(db, 'users', myUid, 'entries', e.id), toData(e)));
      await batch.commit();
    }
    if (local.goal) {
      const userRef = F.doc(db, 'users', myUid);
      let cloudGoal = 0;
      try { const s = await F.getDoc(userRef); cloudGoal = s.exists() ? s.data().goal || 0 : 0; } catch (e) { /* offline */ }
      if (!cloudGoal) await F.setDoc(userRef, { goal: local.goal }, { merge: true });
    }
    localStorage.setItem(MIGRATION_FLAG, JSON.stringify({ uid: myUid, am: new Date().toISOString(), anzahl: local.entries.length }));
    return local.entries.length;
  }

  A.onAuthStateChanged(auth, user => {
    unsubs.forEach(u => u());
    unsubs = [];
    uid = user ? user.uid : null;
    h.onUser(user);
    if (!user) return;
    const myUid = user.uid;

    unsubs.push(F.onSnapshot(
      F.collection(db, 'users', myUid, 'entries'),
      { includeMetadataChanges: true },
      snap => h.onEntries(snap.docs.map(d => ({ id: d.id, ...d.data() })), snap.metadata),
      err => h.onError(err)
    ));
    unsubs.push(F.onSnapshot(
      F.doc(db, 'users', myUid),
      snap => h.onGoal(snap.exists() ? snap.data().goal : 0),
      err => h.onError(err)
    ));

    migrate(myUid).then(n => { if (n) h.onMigrated(n); }).catch(err => h.onError(err));
  });

  // Schreibvorgänge werden nicht abgewartet: Firestore zeigt sie sofort an
  // und überträgt sie im Hintergrund (auch nach einer Offline-Phase).
  return {
    putEntry(e) { if (uid) report(F.setDoc(entryRef(e.id), toData(e))); },
    removeEntry(id) { if (uid) report(F.deleteDoc(entryRef(id))); },
    putGoal(cents) { if (uid) report(F.setDoc(F.doc(db, 'users', uid), { goal: cents }, { merge: true })); },
    signIn: (email, pw) => A.signInWithEmailAndPassword(auth, email, pw),
    signUp: (email, pw) => A.createUserWithEmailAndPassword(auth, email, pw),
    resetPassword: email => A.sendPasswordResetEmail(auth, email),
    signOut: () => A.signOut(auth)
  };
}
