// Penghubung server: Firebase Admin (login + Firestore), pembungkus rute, batas pemakaian.
// firebase-admin dimuat saat dibutuhkan agar modul ini tetap bisa diuji tanpa paketnya.
import { randomBytes } from 'node:crypto';
import { ApiError, toApiError } from './soalService.js';
import { tahapDitugaskan } from './alurSoal.js';
import { STAFF, AUTHORS, parseList, initialRole, domainAllowed, rateDecision, shouldPromote, refundable, refundState } from './access.js';
import { KUOTA_DOC, bersihkanConfig, terapkanKuota } from './kuota.js';

export const num = (name, def) => { const n = Number(process.env[name]); return Number.isFinite(n) && n > 0 ? n : def; };
export const aiLimits = () => ({ perMinute: num('LIMIT_PER_MINUTE', 5), perDay: num('LIMIT_PER_DAY', 60) });
// Plafon pemakaian AI untuk SELURUH madrasah per hari (menjaga kuota gratis penyedia dan biaya). Bukan per pengguna.
export const GLOBAL_AI_ID = 'global_ai';
export const globalAiLimits = () => ({ perMinute: 1_000_000, perDay: num('LIMIT_GLOBAL_PER_DAY', 1000) });
// Peran Ustadz: batas dan kolam harian TERPISAH dari tim penyusun, supaya pemakaian ustadz tidak menghabiskan kuota tim.
export const GLOBAL_USTADZ_ID = 'global_ai_ustadz';
export const ustadzLimits = () => ({ perMinute: num('LIMIT_USTADZ_PER_MINUTE', 3), perDay: num('LIMIT_USTADZ_PER_DAY', 15) });
export const globalUstadzLimits = () => ({ perMinute: 1_000_000, perDay: num('LIMIT_USTADZ_GLOBAL_PER_DAY', 300) });
export const kitabUstadzLimits = () => ({ perMinute: num('LIMIT_USTADZ_KITAB_PER_MINUTE', 5), perDay: num('LIMIT_USTADZ_KITAB_PER_DAY', 50) });
/** Kolam plafon harian AI untuk satu peran: id dokumen rate/{id}, batas, dan batas per pengguna. Batas di sini = bawaan environment;
 *  batas yang dipakai saat menegakkan kuota (sudah memperhitungkan pengaturan admin di aplikasi) dihitung di enforceAi. */
export const aiPool = (role) => (role === 'ustadz'
  ? { id: GLOBAL_USTADZ_ID, global: globalUstadzLimits(), user: ustadzLimits(), pesan: 'Kuota AI harian untuk ustadz sudah habis. Coba lagi besok, atau minta admin menaikkan plafon ustadz di menu Dasbor.' }
  : { id: GLOBAL_AI_ID, global: globalAiLimits(), user: aiLimits(), pesan: 'Kuota AI harian seluruh madrasah sudah habis. Coba lagi besok, atau minta admin menaikkan plafon harian di menu Dasbor.' });
/** Nilai bawaan kuota dari environment (LIMIT_*), per kelompok kuota; dipakai bila admin belum mengaturnya dari aplikasi. */
export const bawaanKuotaEnv = () => ({
  tim: { perMinute: aiLimits().perMinute, perDay: aiLimits().perDay, globalPerDay: globalAiLimits().perDay },
  ustadz: { perMinute: ustadzLimits().perMinute, perDay: ustadzLimits().perDay, globalPerDay: globalUstadzLimits().perDay },
});
export const kitabLimitsFor = (role) => (role === 'ustadz' ? kitabUstadzLimits() : kitabLimits());
export const kitabLimits = () => ({ perMinute: num('LIMIT_KITAB_PER_MINUTE', 10), perDay: num('LIMIT_KITAB_PER_DAY', 200) });

/* ------------------------------------------------------------- Firebase Admin */
let fb = null;
export const __setFirebaseForTest = (x) => { fb = x; peranCache.clear(); kuotaCache = null; };

function serviceAccount() {
  const raw = String(process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (!raw) throw new ApiError(500, 'SERVER_NOT_CONFIGURED', 'Server belum dikonfigurasi: FIREBASE_SERVICE_ACCOUNT belum diisi.');
  try {
    return JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
  } catch {
    throw new ApiError(500, 'SERVER_NOT_CONFIGURED', 'FIREBASE_SERVICE_ACCOUNT bukan JSON atau base64 yang valid.');
  }
}

async function firebase() {
  if (fb) return fb;
  const [{ initializeApp, cert, getApps }, { getAuth }, { getFirestore, FieldValue }] = await Promise.all([
    import('firebase-admin/app'), import('firebase-admin/auth'), import('firebase-admin/firestore'),
  ]);
  const app = getApps()[0] || initializeApp({ credential: cert(serviceAccount()) });
  fb = { auth: getAuth(app), db: getFirestore(app), FieldValue };
  return fb;
}

/** Akses Firebase Admin untuk modul lain (mis. src/aiConfig.js). */
export const firestoreAdmin = () => firebase();


/* ------------------------------------------------- Cache peran + galat kuota */
// Setiap permintaan API dulu membaca users/{uid} (1 baca). Peran jarang berubah, jadi disimpan di memori instance sebentar
// (ROLE_CACHE_SECONDS, bawaan 60 detik; 0 = nonaktif). Konsekuensi: perubahan peran admin berlaku paling lambat sekitar satu menit.
// Bila Firestore gagal (mis. kuota baca harian habis), peran terakhir yang diketahui tetap dipakai sampai 10 menit supaya aplikasi tidak macet.
const peranCache = new Map(); // uid -> { at, data }
const TTL_PERAN_USANG_MS = 10 * 60 * 1000;
const MAKS_PERAN = 500;
const ttlPeran = () => { const n = Number(process.env.ROLE_CACHE_SECONDS); return (Number.isFinite(n) && n >= 0 ? n : 60) * 1000; };
export const kosongkanCachePeran = (uid) => { if (uid) peranCache.delete(uid); else peranCache.clear(); };

/* ------------------------------------------------- Pengaturan kuota dari aplikasi (config/kuota) */
// Satu dokumen kecil, dibaca paling sering sekali per menit per instance. Gagal baca (mis. kuota baca Firestore habis) TIDAK boleh
// mematikan AI: dipakai nilai terakhir yang diketahui, atau bawaan environment bila belum pernah terbaca; dicoba lagi 10 detik kemudian.
const TTL_KUOTA_MS = 60 * 1000;
let kuotaCache = null; // { at, cfg }
export const kosongkanCacheKuota = () => { kuotaCache = null; };
export async function kuotaConfig({ now = Date.now() } = {}) {
  if (kuotaCache && now - kuotaCache.at < TTL_KUOTA_MS) return kuotaCache.cfg;
  try {
    const { db } = await firebase();
    const snap = await denganBatasWaktu(db.doc(KUOTA_DOC).get());
    const cfg = bersihkanConfig(snap.exists ? snap.data() : null);
    kuotaCache = { at: now, cfg };
    return cfg;
  } catch (e) {
    console.error('[kuota] gagal membaca config/kuota, memakai nilai terakhir atau bawaan environment:', e?.code ?? e?.message);
    const cfg = kuotaCache ? kuotaCache.cfg : bersihkanConfig(null);
    kuotaCache = { at: now - TTL_KUOTA_MS + 10_000, cfg };
    return cfg;
  }
}
export const BATAS_WAKTU_FIRESTORE_MS = 9000; // di bawah batas fungsi Vercel: lebih baik galat 503 yang jelas daripada 504 tanpa pesan

/** Jalankan janji Firestore dengan batas waktu; lewat batas -> galat 503 yang menjelaskan kemungkinan penyebabnya. */
export function denganBatasWaktu(janji, ms = BATAS_WAKTU_FIRESTORE_MS) {
  let t;
  const habis = new Promise((_, tolak) => { t = setTimeout(() => tolak(new ApiError(503, 'FIRESTORE_LAMBAT', 'Database tidak menjawab tepat waktu. Kemungkinan kuota baca harian Firestore habis (reset sekitar pukul 15.00 WIB) atau jaringan sedang bermasalah. Coba lagi nanti.')), ms); });
  return Promise.race([janji, habis]).finally(() => clearTimeout(t));
}

/** Kuota Firestore habis (gRPC RESOURCE_EXHAUSTED = 8). */
export const kuotaHabis = (e) => e?.code === 8 || e?.code === 'resource-exhausted' || /RESOURCE_EXHAUSTED|Quota exceeded/i.test(String(e?.message || ''));

/** Dokumen users/{uid} dengan cache; mengembalikan data (atau null bila tidak ada). */
async function bacaPeran(uid, { now = Date.now() } = {}) {
  const c = peranCache.get(uid); const ttl = ttlPeran();
  if (c && now - c.at < ttl) return c.data;
  const { db } = await firebase();
  try {
    const snap = await denganBatasWaktu(db.doc(`users/${uid}`).get());
    const data = snap.exists ? snap.data() : null;
    if (ttl > 0) { peranCache.set(uid, { at: now, data }); if (peranCache.size > MAKS_PERAN) peranCache.delete(peranCache.keys().next().value); }
    return data;
  } catch (e) {
    if (c && now - c.at < TTL_PERAN_USANG_MS) { console.error('[auth] gagal membaca peran, memakai cache lama:', e?.code ?? e?.message); return c.data; }
    throw e;
  }
}

/* ------------------------------------------------------------- Autentikasi */
const AUTH_MSG = 'Sesi berakhir. Masuk lagi dengan akun Google Anda.';

export async function authenticate(req) {
  const m = /^Bearer (.+)$/.exec(req.headers?.authorization || '');
  if (!m) throw new ApiError(401, 'AUTH_REQUIRED', AUTH_MSG);
  const { auth } = await firebase();
  try {
    return await auth.verifyIdToken(m[1]);
  } catch {
    throw new ApiError(401, 'AUTH_REQUIRED', AUTH_MSG);
  }
}

/** Login valid DAN peran aktif (penyusun, editor, admin). */
export async function authenticateStaff(req) {
  const u = await authenticate(req);
  const d = await bacaPeran(u.uid);
  if (!d || !STAFF.includes(d.role)) {
    throw new ApiError(403, 'FORBIDDEN_ROLE', 'Akun Anda belum disetujui admin untuk memakai fitur ini.');
  }
  return u;
}

/** Login valid DAN peran pemakai alat AI (penyusun, editor, admin, ustadz). Mengembalikan token + `role`. */
export async function authenticateAuthor(req) {
  const u = await authenticate(req);
  const d = await bacaPeran(u.uid);
  const role = d ? d.role : null;
  if (!AUTHORS.includes(role)) {
    throw new ApiError(403, 'FORBIDDEN_ROLE', 'Akun Anda belum disetujui admin untuk memakai fitur ini.');
  }
  return { ...u, role };
}

/** Login valid DAN peran admin. */
export async function authenticateAdmin(req) {
  const u = await authenticate(req);
  const d = await bacaPeran(u.uid);
  if (!d || d.role !== 'admin') {
    throw new ApiError(403, 'FORBIDDEN_ROLE', 'Fitur ini hanya untuk admin.');
  }
  return u;
}

/** Login valid DAN peran editor atau admin (peninjau). */
export async function authenticateReviewer(req) {
  const u = await authenticate(req);
  const d = await bacaPeran(u.uid);
  if (!d || !['editor', 'admin'].includes(d.role)) {
    throw new ApiError(403, 'FORBIDDEN_ROLE', 'Fitur ini hanya untuk editor dan admin.');
  }
  return { ...u, role: d.role, tahapEditor: tahapDitugaskan(d), bolehSetujuiSendiri: d.bolehSetujuiSendiri === true };
}

/** Membuat/menyegarkan dokumen users/{uid}. Admin pertama berasal dari ADMIN_EMAILS. */
export async function ensureProfile(u) {
  if (!u.email || !u.email_verified) throw new ApiError(403, 'EMAIL_NOT_VERIFIED', 'Email akun Google Anda belum terverifikasi.');
  const domain = process.env.ALLOWED_EMAIL_DOMAIN || '';
  if (!domainAllowed(u.email, domain)) {
    throw new ApiError(403, 'DOMAIN_NOT_ALLOWED', `Hanya akun dengan email @${domain.replace(/^@/, '')} yang boleh masuk.`);
  }
  const wanted = initialRole(u.email, u.email_verified, parseList(process.env.ADMIN_EMAILS));
  const { db, FieldValue } = await firebase();
  const ref = db.doc(`users/${u.uid}`);
  await denganBatasWaktu(db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const profile = { email: u.email, name: u.name || u.email, photoURL: u.picture || '', lastLoginAt: FieldValue.serverTimestamp() };
    if (!snap.exists) tx.set(ref, { ...profile, role: wanted, createdAt: FieldValue.serverTimestamp() });
    else tx.update(ref, shouldPromote(snap.data().role, wanted) ? { ...profile, role: 'admin' } : profile);
  }));
  kosongkanCachePeran(u.uid);
}

/** Batas per pengguna di semua instance (Firestore: rate/{docId}). */
export async function enforceRate(docId, limits, { pesanHarian } = {}) {
  const { db } = await firebase();
  const ref = db.doc(`rate/${docId}`);
  await denganBatasWaktu(db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const d = rateDecision(snap.data(), Date.now(), limits);
    if (!d.ok) {
      const msg = d.code === 'RATE_LIMIT_DAILY'
        ? (pesanHarian || 'Kuota harian Anda untuk fitur ini habis. Coba lagi besok.')
        : `Terlalu banyak permintaan. Coba lagi dalam ${d.retryAfter} detik.`;
      throw new ApiError(429, d.code, msg, { retryAfter: d.retryAfter });
    }
    tx.set(ref, d.state);
  }));
}

/** Kuota AI: batas per pengguna lalu plafon harian kolam peran (tim atau ustadz). Bila plafon penuh, hitungan pengguna dikembalikan.
 *  Batas = pengaturan admin di aplikasi (config/kuota + pengaturan akun di users/{uid}) bila ada, selain itu bawaan environment. */
export async function enforceAi(uid, role) {
  const now = Date.now();
  const cfg = await kuotaConfig({ now });
  let akun = null;
  try { akun = await bacaPeran(uid, { now }); } catch { /* profil tak terbaca: pakai batas peran */ }
  const pool = terapkanKuota(aiPool(role), role, cfg, akun, now, bawaanKuotaEnv());
  await enforceRate(uid, pool.user, { pesanHarian: 'Kuota AI harian Anda habis. Coba lagi besok, atau minta admin menambah kuota akun Anda.' });
  try {
    await enforceRate(pool.id, pool.global, { pesanHarian: pool.pesan });
  } catch (e) { await refundRate(uid); throw e; }
}

/** Mengembalikan satu hitungan kuota (dipakai saat AI gagal di sisi server). Tidak pernah melempar galat. */
export async function refundRate(docId) {
  try {
    const { db } = await firebase();
    const ref = db.doc(`rate/${docId}`);
    await db.runTransaction(async (tx) => {
      const next = refundState((await tx.get(ref)).data(), Date.now());
      if (next) tx.set(ref, next);
    });
  } catch (e) { console.error('[rate] gagal mengembalikan kuota:', e?.code ?? e?.message); }
}

/** Jalankan `fn`; bila gagal karena masalah server/AI, kuota `docId` dikembalikan lalu galat dilempar ulang. */
export async function withRefund(docId, fn, extraIds = []) {
  try { return await fn(); } catch (e) {
    if (refundable(e)) { await refundRate(docId); for (const id of extraIds) await refundRate(id); }
    throw e;
  }
}

/* ------------------------------------------------------------------ Rute */
/** Galat Firebase/Firestore (kode gRPC atau pesan khas) -> pesan yang menunjuk penyebabnya. */
export function firebaseError(e) {
  const code = e?.code;
  const msg = String(e?.message || '');
  if (kuotaHabis(e)) {
    return new ApiError(503, 'FIRESTORE_QUOTA', 'Kuota baca/tulis harian Firestore (paket gratis) sudah habis. Aplikasi pulih otomatis setelah kuota direset (sekitar pukul 15.00 WIB), atau admin dapat beralih ke paket Blaze dengan batas anggaran.', { retryAfter: 900 });
  }
  if (code === 5 || code === 'not-found' || /NOT_FOUND/.test(msg)) {
    return new ApiError(500, 'FIRESTORE_NOT_FOUND', 'Database Firestore belum dibuat atau berada di proyek lain. Buat Firestore di Firebase Console (Build > Firestore Database > Create database) dan pastikan kunci akun layanan berasal dari proyek yang sama.');
  }
  if (code === 7 || code === 'permission-denied' || /PERMISSION_DENIED|has not been used|is disabled/.test(msg)) {
    return new ApiError(500, 'FIRESTORE_PERMISSION', 'Akun layanan tidak diizinkan memakai Firestore. Aktifkan "Cloud Firestore API" di Google Cloud Console untuk proyek ini, lalu coba lagi.');
  }
  if (/app\/invalid-credential|invalid_grant|Failed to parse private key|Invalid PEM|DECODER/.test(msg + ' ' + code)) {
    return new ApiError(500, 'SERVER_CREDENTIAL', 'Kunci akun layanan (FIREBASE_SERVICE_ACCOUNT) tidak valid atau sudah dihapus. Buat kunci baru dan perbarui di Vercel.');
  }
  if (/Cannot find (package|module)/.test(msg)) {
    return new ApiError(500, 'SERVER_DEPENDENCY', 'Paket firebase-admin tidak terpasang di server. Pastikan package.json ikut ter-push dan deploy ulang.');
  }
  return null;
}

/** Galat polos tanpa status/nama SDK AI = masalah sisi server sendiri.
 * Bawaan: pesan umum + kode rujukan (detail hanya di log server, supaya detail internal tidak bocor ke klien).
 * Set DEBUG_ERRORS=1 di environment untuk menampilkan ringkasan pesan asli saat melacak masalah. */
export function serverError(e, ref = '', env = process.env) {
  if (!e || typeof e !== 'object' || e.status || /^API/.test(String(e.name || ''))) return null;
  const msg = String(e.message || '').replace(/\s+/g, ' ').slice(0, 220);
  if (!msg) return null;
  if (String(env.DEBUG_ERRORS || '') === '1') return new ApiError(500, 'SERVER_ERROR', `Galat di server: ${msg}`);
  return new ApiError(500, 'SERVER_ERROR', `Galat di server${ref ? ` (kode ${ref})` : ''}. Coba lagi; bila berulang, sampaikan kode ini ke admin.`);
}

export function sendError(res, e) {
  const ref = randomBytes(3).toString('hex'); // kode pendek untuk mencocokkan pesan klien dengan log server
  const err = e instanceof ApiError ? e : (firebaseError(e) || serverError(e, ref) || toApiError(e));
  if (!(e instanceof ApiError)) console.error(`[api] error tak terduga (kode ${ref}):`, e?.code ?? e?.status, e?.message); // jangan bocorkan ke klien
  if (err.retryAfter) res.setHeader('Retry-After', String(err.retryAfter));
  return res.status(err.status).json({ error: { code: err.code, message: err.message, ...(err.retryAfter ? { retryAfter: err.retryAfter } : {}) } });
}

/** Membungkus handler: metode, tanpa cache, galat seragam. `fn(req)` mengembalikan objek JSON. */
export const route = (fn, { method = 'POST' } = {}) => async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== method) { res.setHeader('Allow', method); throw new ApiError(405, 'METHOD_NOT_ALLOWED', `Gunakan metode ${method}.`); }
    return res.status(200).json(await fn(req));
  } catch (e) {
    return sendError(res, e);
  }
};
