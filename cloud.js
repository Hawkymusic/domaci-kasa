/* Účty a spoločná domácnosť (Firebase Auth + Firestore). Načíta sa, len keď je vyplnený firebase-config.js. */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js';
import * as A from 'https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js';
import * as F from 'https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js';

let auth, fs;
const uid = () => auth.currentUser.uid;
const hh = (hid, ...rest) => F.doc(fs, 'households', hid, ...rest);
const userDoc = () => F.doc(fs, 'users', uid());

export function connect(config, onUser) {
  const app = initializeApp(config);
  auth = A.getAuth(app);
  auth.languageCode = 'cs';
  fs = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  A.onAuthStateChanged(auth, onUser);
}

/* ---------- Prihlásenie ---------- */
// Firebase pozná len e-maily; obyčajné meno preto dostane neexistujúcu doménu (.invalid).
const toEmail = name => name.includes('@') ? name.trim()
  : name.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, '.') + '@domaci-kasa.invalid';
const remember = yes => A.setPersistence(auth, yes ? A.browserLocalPersistence : A.browserSessionPersistence);

export async function login(name, pass, keep) { await remember(keep); await A.signInWithEmailAndPassword(auth, toEmail(name), pass); }
export async function register(name, pass, keep) { await remember(keep); await A.createUserWithEmailAndPassword(auth, toEmail(name), pass); }
export const google = () => A.signInWithPopup(auth, new A.GoogleAuthProvider());
export const reset = email => A.sendPasswordResetEmail(auth, email.trim());

/** Odhlási a vymaže kópiu údajov zo zariadenia; neodoslané zápisy by sa stratili, preto na ne najprv počká. */
export async function logout() {
  await online(F.waitForPendingWrites(fs), 6000);
  await A.signOut(auth);
  await F.terminate(fs);
  await F.clearIndexedDbPersistence(fs).catch(console.error);
}
const online = (promise, ms = 15000) => Promise.race([promise,
  new Promise((_, no) => setTimeout(() => no(Object.assign(new Error('offline'), { code: 'unavailable' })), ms))]);

/* ---------- Domácnosť ---------- */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 31 znakov bez zameniteľných
function newCode() {
  let s = '';
  while (s.length < 10) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && s.length < 10) s += LETTERS[b % 31];
  return s;
}
/** cb({ hid: názov, … }) */
export const watchUser = (cb, err) => F.onSnapshot(userDoc(), { includeMetadataChanges: true }, s => {
  if (!s.exists() && s.metadata.fromCache && navigator.onLine) return; // počkáme na odpoveď servera
  // Nová domácnosť sa tu objaví ešte pred potvrdením servera; čítať ju skôr by pravidlá odmietli.
  if (s.metadata.hasPendingWrites) return;
  cb(s.data()?.households || {});
}, err);

export async function create({ name, meta, person, memberName }) {
  const hid = F.doc(F.collection(fs, 'households')).id, code = newCode(), b = F.writeBatch(fs);
  b.set(hh(hid), { ...meta, name, code, owner: uid() });
  b.set(F.doc(fs, 'codes', code), { hid });
  b.set(hh(hid, 'members', uid()), { code, name: memberName, person: person.id });
  b.set(hh(hid, 'persons', person.id), person);
  b.set(userDoc(), { households: { [hid]: name } }, { merge: true });
  await online(b.commit());
  return hid;
}
export async function join(text, memberName) {
  const code = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const found = code.length === 10 && await online(F.getDocFromServer(F.doc(fs, 'codes', code)));
  if (!found || !found.exists()) throw Object.assign(new Error('code'), { code: 'bad-code' });
  const { hid } = found.data();
  await online(F.setDoc(hh(hid, 'members', uid()), { code, name: memberName }, { merge: true }));
  const name = (await online(F.getDocFromServer(hh(hid)))).data().name;
  await online(F.setDoc(userDoc(), { households: { [hid]: name } }, { merge: true }));
  return hid;
}
export const setMyPerson = (hid, person) => F.updateDoc(hh(hid, 'members', uid()), { person });
function rotate(b, hid, oldCode) {
  const code = newCode();
  b.update(hh(hid), { code });
  b.delete(F.doc(fs, 'codes', oldCode));
  b.set(F.doc(fs, 'codes', code), { hid });
}
export function changeCode(hid, oldCode) { const b = F.writeBatch(fs); rotate(b, hid, oldCode); return online(b.commit()); }
/** Odobratý člen kód pozná, preto sa zároveň vymení. */
export function removeMember(hid, member, oldCode) {
  const b = F.writeBatch(fs);
  b.delete(hh(hid, 'members', member));
  rotate(b, hid, oldCode);
  return online(b.commit());
}
export const forget = hid => F.setDoc(userDoc(), { households: { [hid]: F.deleteField() } }, { merge: true });
export async function leave(hid) { await online(F.deleteDoc(hh(hid, 'members', uid()))); await forget(hid); }

/** Sleduje celú domácnosť; cb dostane surové údaje po každej zmene, prvýkrát až keď je všetko načítané. */
export function watch(hid, cb, err) {
  const parts = {}, names = ['members', 'persons', 'cats', 'recs'];
  const done = () => { if (parts.meta && names.every(n => parts[n])) cb(parts); };
  const stops = [F.onSnapshot(hh(hid), s => { if (s.exists()) { parts.meta = s.data(); done(); } }, err),
    ...names.map(n => F.onSnapshot(F.collection(fs, 'households', hid, n), s => { parts[n] = s.docs.map(d => ({ ...d.data(), id: d.id })); done(); }, err))];
  return () => stops.forEach(f => f());
}
/** ops = [[kolekcia, id, údaje|null], …], meta = zmenené polia domácnosti. Bez internetu počká v zariadení. */
export function push(hid, ops, meta) {
  const jobs = [];
  if (meta) jobs.push(F.updateDoc(hh(hid), meta));
  for (let i = 0; i < ops.length; i += 400) {
    const b = F.writeBatch(fs);
    for (const [col, id, data] of ops.slice(i, i + 400)) data ? b.set(hh(hid, col, id), data) : b.delete(hh(hid, col, id));
    jobs.push(b.commit());
  }
  return Promise.all(jobs);
}
