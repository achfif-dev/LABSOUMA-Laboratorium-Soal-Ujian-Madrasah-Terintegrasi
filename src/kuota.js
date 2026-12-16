// Kuota AI yang bisa diatur admin dari aplikasi (tanpa mengubah environment variable dan Redeploy).
// Logika murni (mudah diuji); pembacaan/penulisan Firestore ada di src/platform.js dan src/rute/kuota.js.
//
// Dua lapis pengaturan:
//   1. Global per peran  -> dokumen config/kuota: { tim: {perMinute, perDay, globalPerDay}, ustadz: {...} }.
//      Bidang yang kosong memakai nilai bawaan dari environment (LIMIT_*), jadi aplikasi tetap jalan tanpa dokumen ini.
//   2. Per akun          -> field di users/{uid}: kuotaHarian (batas tetap pengganti bawaan peran) dan
//      kuotaBonus {dayKey, jumlah} (tambah/kurang HANYA untuk hari itu, WIB). Batas efektif = (kuotaHarian ?? bawaan peran) + bonus hari ini, minimal 0.
// Hitungan pemakaian tetap di rate/{id} (src/access.js rateDecision); modul ini hanya menentukan BATASnya.
import { ApiError } from './soalService.js';
import { dayKeyWib } from './access.js';

export const KUOTA_DOC = 'config/kuota';
export const PERAN_KUOTA = ['tim', 'ustadz'];
export const BIDANG_KUOTA = ['perMinute', 'perDay', 'globalPerDay'];
// Rentang nilai yang diterima. perDay/globalPerDay boleh 0 (menutup pemakaian AI); perMinute minimal 1.
export const RENTANG = { perMinute: [1, 1000], perDay: [0, 100_000], globalPerDay: [0, 1_000_000] };
export const MAKS_KUOTA_AKUN = 100_000;
export const MAKS_BONUS = 100_000;
const LABEL_BIDANG = { perMinute: 'batas per menit', perDay: 'batas harian per pengguna', globalPerDay: 'plafon harian kelompok' };

/** Peran -> kelompok kuota: ustadz punya kolam sendiri; penyusun, editor, admin (dan peran lain) masuk tim. */
export const peranKuota = (role) => (role === 'ustadz' ? 'ustadz' : 'tim');

const bulat = (v, [min, maks]) => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= maks ? v : undefined);

/**
 * Membaca dokumen config/kuota dengan toleran: nilai rusak/di luar rentang dibuang (jatuh ke bawaan environment),
 * supaya dokumen yang terlanjur salah tidak pernah menjatuhkan penegakan kuota.
 */
export function bersihkanConfig(raw) {
  const out = { tim: {}, ustadz: {} };
  for (const p of PERAN_KUOTA) {
    const src = raw && typeof raw === 'object' && raw[p] && typeof raw[p] === 'object' ? raw[p] : {};
    for (const f of BIDANG_KUOTA) { const v = bulat(src[f], RENTANG[f]); if (v !== undefined) out[p][f] = v; }
  }
  return out;
}

/**
 * Memeriksa perubahan dari admin (ketat). Bentuk: { tim: {perDay: 80, perMinute: null}, ustadz: {...} }.
 * Angka bulat dalam rentang = tetapkan; null = kembalikan ke bawaan environment. Mengembalikan patch yang sudah bersih.
 */
export function validasiPerubahanConfig(body) {
  const patch = {};
  for (const p of PERAN_KUOTA) {
    const src = body ? body[p] : undefined;
    if (src === undefined) continue;
    if (!src || typeof src !== 'object' || Array.isArray(src)) throw new ApiError(400, 'KUOTA_TIDAK_VALID', `Pengaturan ${p} harus berupa objek.`);
    for (const k of Object.keys(src)) if (!BIDANG_KUOTA.includes(k)) throw new ApiError(400, 'KUOTA_TIDAK_VALID', `Bidang "${k}" tidak dikenal.`);
    for (const f of BIDANG_KUOTA) {
      if (!(f in src)) continue;
      const v = src[f];
      if (v === null) { (patch[p] ||= {})[f] = null; continue; }
      const [min, maks] = RENTANG[f];
      if (bulat(v, RENTANG[f]) === undefined) throw new ApiError(400, 'KUOTA_TIDAK_VALID', `Nilai ${LABEL_BIDANG[f]} (${p === 'ustadz' ? 'ustadz' : 'tim'}) harus bilangan bulat ${min} sampai ${maks.toLocaleString('id-ID')}.`);
      (patch[p] ||= {})[f] = v;
    }
  }
  if (!Object.keys(patch).length) throw new ApiError(400, 'KUOTA_TIDAK_VALID', 'Tidak ada perubahan kuota yang dikirim.');
  return patch;
}

/** Menerapkan patch (null = hapus bidang) ke config lama; hasilnya sudah bersih. */
export function gabungConfig(lama, patch) {
  const baru = bersihkanConfig(lama);
  for (const p of Object.keys(patch)) for (const [f, v] of Object.entries(patch[p])) { if (v === null) delete baru[p][f]; else baru[p][f] = v; }
  return baru;
}

/** Batas efektif satu kelompok: nilai dari aplikasi bila ada, selain itu bawaan environment. `bawaan` = { perMinute, perDay, globalPerDay }. */
export const batasDasar = (peran, cfg, bawaan) => ({ ...bawaan[peran], ...((cfg && cfg[peran]) || {}) });

/** Pengaturan kuota per akun dari dokumen users/{uid}: batas tetap (atau null) dan tambahan/kurangan hari ini. */
export function kuotaAkun(userDoc, now) {
  const d = userDoc && typeof userDoc === 'object' ? userDoc : {};
  const tetap = bulat(d.kuotaHarian, [0, MAKS_KUOTA_AKUN]) ?? null;
  const b = d.kuotaBonus;
  const bonus = b && typeof b === 'object' && b.dayKey === dayKeyWib(now) && Number.isInteger(b.jumlah)
    ? Math.max(-MAKS_BONUS, Math.min(MAKS_BONUS, b.jumlah)) : 0;
  return { tetap, bonus };
}

/** Batas harian efektif satu akun. */
export const batasAkun = (perDayPeran, akun) => Math.max(0, (akun.tetap ?? perDayPeran) + akun.bonus);

/**
 * Kolam AI (hasil aiPool) dengan batas yang sudah memperhitungkan pengaturan aplikasi dan pengaturan akun.
 * `bawaan` = nilai environment per kelompok (platform.bawaanKuotaEnv()).
 */
export function terapkanKuota(pool, role, cfg, userDoc, now, bawaan) {
  const d = batasDasar(peranKuota(role), cfg, bawaan);
  return {
    ...pool,
    user: { perMinute: d.perMinute, perDay: batasAkun(d.perDay, kuotaAkun(userDoc, now)) },
    global: { ...pool.global, perDay: d.globalPerDay },
  };
}

const UID_RE = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * Memeriksa perubahan kuota satu akun: { uid, kuotaHarian?: int|null, tambah?: int, kembalikan?: true }.
 *  - kuotaHarian: batas harian TETAP akun ini (null = ikut bawaan peran).
 *  - tambah: tambahan (positif) atau kurangan (negatif) untuk HARI INI saja; menumpuk dengan tambahan hari ini sebelumnya.
 *  - kembalikan: hapus batas tetap dan tambahan hari ini sekaligus.
 */
export function validasiAturAkun(body) {
  const b = body && typeof body === 'object' ? body : {};
  if (typeof b.uid !== 'string' || !UID_RE.test(b.uid)) throw new ApiError(400, 'KUOTA_TIDAK_VALID', 'Akun yang dituju tidak valid.');
  const ada = ['kuotaHarian', 'tambah', 'kembalikan'].filter((k) => b[k] !== undefined);
  if (!ada.length) throw new ApiError(400, 'KUOTA_TIDAK_VALID', 'Tidak ada perubahan kuota yang dikirim.');
  if (b.kembalikan !== undefined) {
    if (b.kembalikan !== true || ada.length > 1) throw new ApiError(400, 'KUOTA_TIDAK_VALID', '"kembalikan" tidak boleh digabung dengan perubahan lain.');
    return { uid: b.uid, kembalikan: true };
  }
  const out = { uid: b.uid };
  if (b.kuotaHarian !== undefined) {
    if (b.kuotaHarian !== null && bulat(b.kuotaHarian, [0, MAKS_KUOTA_AKUN]) === undefined) throw new ApiError(400, 'KUOTA_TIDAK_VALID', `Batas harian akun harus bilangan bulat 0 sampai ${MAKS_KUOTA_AKUN.toLocaleString('id-ID')}, atau kosong untuk ikut bawaan peran.`);
    out.kuotaHarian = b.kuotaHarian;
  }
  if (b.tambah !== undefined) {
    if (typeof b.tambah !== 'number' || !Number.isInteger(b.tambah) || b.tambah === 0 || Math.abs(b.tambah) > MAKS_BONUS) throw new ApiError(400, 'KUOTA_TIDAK_VALID', `Tambahan kuota hari ini harus bilangan bulat bukan nol (negatif untuk mengurangi), paling banyak ${MAKS_BONUS.toLocaleString('id-ID')}.`);
    out.tambah = b.tambah;
  }
  return out;
}

/** Field users/{uid} yang ditulis untuk perubahan akun (null = tidak ada pengaturan). `oleh` = uid admin. */
export function medanAturAkun(userDoc, p, now, oleh) {
  const f = { kuotaDiubahOleh: oleh, kuotaDiubahAt: now };
  if (p.kembalikan) { f.kuotaHarian = null; f.kuotaBonus = null; return f; }
  if (p.kuotaHarian !== undefined) f.kuotaHarian = p.kuotaHarian;
  if (p.tambah) {
    const baru = Math.max(-MAKS_BONUS, Math.min(MAKS_BONUS, kuotaAkun(userDoc, now).bonus + p.tambah));
    f.kuotaBonus = baru === 0 ? null : { dayKey: dayKeyWib(now), jumlah: baru };
  }
  return f;
}
