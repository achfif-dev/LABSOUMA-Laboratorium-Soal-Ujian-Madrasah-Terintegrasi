// POST /api/kuota (khusus admin): atur kuota AI dari aplikasi, tanpa mengubah environment variable dan Redeploy.
//   {aksi:'simpan-global', tim:{perMinute?, perDay?, globalPerDay?}, ustadz:{...}}  nilai null = kembali ke bawaan environment.
//   {aksi:'atur-akun', uid, kuotaHarian?: int|null, tambah?: int, kembalikan?: true}  batas tetap, tambah/kurang hari ini, atau reset satu akun.
// Pengaturan global disimpan di config/kuota (tertutup bagi klien, lihat firestore.rules); pengaturan akun di users/{uid}
// (klien tidak bisa mengubahnya: aturan users hanya mengizinkan field role, tahapEditor, bolehSetujuiSendiri, dan penanda).
import { route, authenticateAdmin, enforceRate, firestoreAdmin, denganBatasWaktu, kosongkanCachePeran, kosongkanCacheKuota } from '../platform.js';
import { ApiError } from '../soalService.js';
import { KUOTA_DOC, validasiPerubahanConfig, gabungConfig, validasiAturAkun, medanAturAkun, kuotaAkun } from '../kuota.js';
import { kosongkanCacheDasbor } from './admin-stats.js';

export default route(async (req) => {
  const u = await authenticateAdmin(req);
  const body = (req.body && typeof req.body === 'object') ? req.body : {};
  const aksi = body.aksi;
  if (aksi !== 'simpan-global' && aksi !== 'atur-akun') throw new ApiError(400, 'BAD_REQUEST', 'Aksi harus simpan-global atau atur-akun.');
  // Periksa isi dulu: permintaan yang ditolak karena salah isi tidak menghabiskan jatah ubah.
  const patch = aksi === 'simpan-global' ? validasiPerubahanConfig(body) : null;
  const akunBaru = aksi === 'atur-akun' ? validasiAturAkun(body) : null;
  await enforceRate(`${u.uid}_kuota`, { perMinute: 20, perDay: 300 }, { pesanHarian: 'Batas perubahan kuota harian tercapai. Lanjutkan besok.' });
  const { db } = await firestoreAdmin();
  const now = Date.now();

  if (patch) {
    const ref = db.doc(KUOTA_DOC);
    await denganBatasWaktu(db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      tx.set(ref, { ...gabungConfig(snap.exists ? snap.data() : null, patch), diubahOleh: u.uid, diubahAt: now });
    }));
    kosongkanCacheKuota(); // berlaku segera di instance ini; instance lain paling lambat sekitar satu menit
    kosongkanCacheDasbor();
    return { ok: true };
  }

  const ref = db.doc(`users/${akunBaru.uid}`);
  let setelah = null;
  await denganBatasWaktu(db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ApiError(404, 'AKUN_TIDAK_ADA', 'Akun tidak ditemukan.');
    const f = medanAturAkun(snap.data(), akunBaru, now, u.uid);
    tx.update(ref, f);
    setelah = { ...snap.data(), ...f };
  }));
  kosongkanCachePeran(akunBaru.uid);
  kosongkanCacheDasbor();
  const akun = kuotaAkun(setelah, now);
  return { ok: true, uid: akunBaru.uid, tetap: akun.tetap, bonus: akun.bonus };
});
