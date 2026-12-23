import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, doc, query, where, onSnapshot,
  writeBatch, updateDoc, deleteDoc, setDoc, getDocs } from 'firebase/firestore';

const DAYS14 = 14 * 864e5;
function idle() {
  try { const last = +localStorage.plSeen || Date.now(), mark = () => { localStorage.plSeen = Date.now(); }; if (Date.now() - last > DAYS14) { localStorage.removeItem('plSeen'); return true; } mark(); document.addEventListener('visibilitychange', mark); } catch { /* fără stocare locală */ }
  return false;
}
export function createStore() {
  if (!window.PL_FIREBASE || window.top !== window.self) return null; // nu pornește ascuns în alt site
  const app = initializeApp(window.PL_FIREBASE), auth = getAuth(app);
  const db = getFirestore(app);
  const rows = s => s.docs.map(d => ({ ...d.data(), id: d.id }));
  const strip = ({ id, activity, ...x }) => x;
  return {
    // După 14 zile fără folosire cere din nou login.
    onUser: cb => onAuthStateChanged(auth, u => { if (u && idle()) return signOut(auth); cb(u && { email: (u.email || '').toLowerCase(), name: u.displayName || '' }); }),
    login: () => { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return signInWithPopup(auth, p); },
    logout: () => signOut(auth),
    watch: (name, mine, cb, err) => onSnapshot(mine ? query(collection(db, name), where('agent', '==', mine)) : collection(db, name), s => cb(rows(s)), err),
    watchActivity: (id, cb, err) => onSnapshot(collection(db, 'companies', id, 'activity'), s => cb(rows(s)), err),
    newId: () => doc(collection(db, 'companies')).id,
    // Firma și intrarea din istoric se salvează împreună sau deloc.
    async saveCompany(id, patch, acts = [], isNew = false) {
      const b = writeBatch(db), ref = doc(db, 'companies', id);
      isNew ? b.set(ref, strip(patch)) : b.update(ref, strip(patch));
      for (const a of acts) b.set(doc(db, 'companies', id, 'activity', a.id), strip(a));
      await b.commit();
    },
    deleteActivity: (cid, id) => deleteDoc(doc(db, 'companies', cid, 'activity', id)),
    async deleteCompany(id) {
      const b = writeBatch(db);
      (await getDocs(collection(db, 'companies', id, 'activity'))).forEach(d => b.delete(d.ref));
      b.delete(doc(db, 'companies', id)); await b.commit();
    },
    put: (name, id, data) => setDoc(doc(db, name, id), strip(data)),
    patch: (name, id, data) => updateDoc(doc(db, name, id), data),
    remove: (name, id) => deleteDoc(doc(db, name, id)),
    async allActivity(ids, tick) {
      const out = {};
      for (let i = 0; i < ids.length; i += 20) {
        await Promise.all(ids.slice(i, i + 20).map(async id => { out[id] = rows(await getDocs(collection(db, 'companies', id, 'activity'))); }));
        tick?.(Math.min(i + 20, ids.length));
      }
      return out;
    }
  };
}
