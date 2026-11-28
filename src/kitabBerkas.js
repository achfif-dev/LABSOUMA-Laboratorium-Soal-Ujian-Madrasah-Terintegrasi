// PDF asli kitab di Cloudinary: konfigurasi dan validasi sisi server. Aturan bersama dengan browser ada di web/lib/cloudinary.js.
//
// Server TIDAK pernah memegang berkas PDF maupun API secret Cloudinary. Server hanya (1) memberi tahu admin nama cloud dan upload preset (publik),
// (2) memvalidasi tautan yang dikirim klien: harus https://res.cloudinary.com/<cloud kita>/.../*.pdf, dan (3) menyimpannya di `kitab/{id}.berkasAsli`.
// Menghapus berkas dari Cloudinary tidak dilakukan aplikasi (unggah unsigned tidak boleh menghapus): hapus manual di Media Library.
import { ApiError } from './soalService.js';
import { RE_NAMA_CLOUD, RE_NAMA_PRESET, MAKS_BAGIAN, MAKS_LANJUTAN, MAKS_BYTE_SERVER, polaUrlPdf } from '../web/lib/cloudinary.js';

const MAKS_HALAMAN_KITAB = 5000; // sama dengan src/kitabImpor.js (tidak diimpor untuk menghindari impor melingkar)
const tolak = (kode, pesan, status = 422) => { throw new ApiError(status, kode, pesan); };

/** Konfigurasi publik untuk klien admin. `siap` = nama cloud dan preset sah. */
export function konfigCloudinary(env = process.env) {
  const cloudName = String(env.CLOUDINARY_CLOUD_NAME || '').trim();
  const uploadPreset = String(env.CLOUDINARY_UPLOAD_PRESET || '').trim();
  const folder = String(env.CLOUDINARY_FOLDER || '').trim();
  const siap = RE_NAMA_CLOUD.test(cloudName) && RE_NAMA_PRESET.test(uploadPreset);
  return { siap, cloudName: siap ? cloudName : '', uploadPreset: siap ? uploadPreset : '', folder: /^[A-Za-z0-9_/-]{1,100}$/.test(folder) ? folder : '' };
}

const bilangan = (v, min, maks, nama, { bawaan } = {}) => {
  if ((v === undefined || v === null) && bawaan !== undefined) return bawaan;
  if (!Number.isInteger(v) || v < min || v > maks) tolak('BERKAS_INVALID', `${nama} harus bilangan bulat ${min}-${maks}.`);
  return v;
};

/** Satu bagian (satu PDF) dari klien -> objek bersih. Bidang tak dikenal dibuang. */
export function validasiBagian(b, { cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || '').trim() } = {}) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) tolak('BERKAS_INVALID', 'Data PDF kosong.');
  if (typeof b.url !== 'string' || b.url.length > 500) tolak('BERKAS_INVALID', 'Tautan PDF tidak sah.');
  let pola;
  try { pola = polaUrlPdf(cloudName); } catch { tolak('BERKAS_INVALID', 'Nama cloud Cloudinary di server tidak sah (CLOUDINARY_CLOUD_NAME).'); }
  if (!pola.test(b.url)) tolak('BERKAS_URL_ASING', 'Tautan PDF harus berupa tautan PDF di cloud Cloudinary milik aplikasi ini (https://res.cloudinary.com/<cloud>/.../berkas.pdf).');
  const publicId = typeof b.publicId === 'string' ? b.publicId : '';
  if (publicId.length > 300 || !/^[A-Za-z0-9_\-./]*$/.test(publicId)) tolak('BERKAS_INVALID', 'Public ID tidak sah.');
  const seqAwal = bilangan(b.seqAwal, 0, MAKS_HALAMAN_KITAB - 1, 'Urutan awal');
  const jumlahSeq = bilangan(b.jumlahSeq, 1, MAKS_HALAMAN_KITAB - seqAwal, 'Jumlah halaman bagian');
  const lanjutan = Array.isArray(b.lanjutan) ? b.lanjutan : [];
  if (lanjutan.length > MAKS_LANJUTAN) tolak('BERKAS_INVALID', 'Daftar halaman lanjutan terlalu panjang.');
  const bersihLanjutan = [...new Set(lanjutan.map((q) => bilangan(q, seqAwal + 2, seqAwal + jumlahSeq, 'Halaman lanjutan')))].sort((x, y) => x - y);
  return {
    url: b.url, publicId, resourceType: b.resourceType === 'raw' ? 'raw' : 'image',
    bytes: bilangan(b.bytes, 1, MAKS_BYTE_SERVER, 'Ukuran berkas'),
    halamanPdf: b.halamanPdf === null || b.halamanPdf === undefined ? null : bilangan(b.halamanPdf, 1, 20000, 'Jumlah halaman PDF'),
    versi: b.versi === null || b.versi === undefined ? null : bilangan(b.versi, 1, 9_999_999_999_999, 'Versi'),
    nama: typeof b.nama === 'string' ? b.nama.slice(0, 200) : '',
    seqAwal, jumlahSeq, halPdfAwal: bilangan(b.halPdfAwal, 1, 20000, 'Halaman PDF awal', { bawaan: 1 }), lanjutan: bersihLanjutan,
    perkiraan: b.perkiraan === true, pemetaanBasi: b.pemetaanBasi === true,
  };
}

/** Daftar bagian -> larik bersih (maks MAKS_BAGIAN). Kosong/undefined -> []. */
export function validasiBerkasAsli(daftar, opsi) {
  if (daftar === undefined || daftar === null) return [];
  if (!Array.isArray(daftar)) tolak('BERKAS_INVALID', 'Daftar PDF asli harus berupa larik.');
  if (daftar.length > MAKS_BAGIAN) tolak('BERKAS_INVALID', `Satu kitab maksimal ${MAKS_BAGIAN} PDF.`);
  return daftar.map((b) => validasiBagian(b, opsi));
}

/** Pasang atau ganti satu bagian: bagian dengan `seqAwal` sama diganti, selain itu ditambahkan. Hasil terurut menurut seqAwal. */
export function pasangBagian(daftar, bagian) {
  const sisa = (Array.isArray(daftar) ? daftar : []).filter((x) => x.seqAwal !== bagian.seqAwal);
  if (sisa.length + 1 > MAKS_BAGIAN) tolak('BERKAS_INVALID', `Satu kitab maksimal ${MAKS_BAGIAN} PDF.`);
  return [...sisa, bagian].sort((a, b) => a.seqAwal - b.seqAwal);
}

/** Bagian-bagian berkasAsli dipakai ulang bila urutan halaman kitab BERUBAH (mis. penerapan batas halaman cetak): tautan tetap, pemetaan halaman tidak lagi dipercaya. */
export const tandaiBasi = (daftar) => (Array.isArray(daftar) ? daftar.map((b) => ({ ...b, pemetaanBasi: true })) : []);

/** Geser urutan semua bagian (dipakai saat jilid tambahan ditambahkan di belakang kitab yang sudah ada). */
export const geserBagian = (daftar, offset) => (Array.isArray(daftar) ? daftar.map((b) => ({ ...b, seqAwal: b.seqAwal + offset, lanjutan: (b.lanjutan || []).map((q) => q + offset) })) : []);

/** Bentuk untuk klien: tanpa pengunggah. Dipakai pembaca kitab dan layar admin. */
export const ringkasBerkas = (daftar) => (Array.isArray(daftar) ? daftar.map((b) => ({
  url: b.url, publicId: b.publicId || '', resourceType: b.resourceType || 'image', bytes: b.bytes || 0, halamanPdf: b.halamanPdf ?? null, nama: b.nama || '',
  seqAwal: b.seqAwal, jumlahSeq: b.jumlahSeq, halPdfAwal: b.halPdfAwal || 1, lanjutan: b.lanjutan || [], perkiraan: b.perkiraan === true, pemetaanBasi: b.pemetaanBasi === true,
})) : []);
