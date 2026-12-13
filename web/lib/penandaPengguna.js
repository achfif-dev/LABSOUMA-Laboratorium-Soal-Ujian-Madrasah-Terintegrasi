// Penanda (kaki halaman naskah ujian) milik tiap pengguna, disimpan di users/{uid}.penanda (aturan Firestore: hanya field ini yang boleh diubah sendiri).
// Murni tanpa dependensi agar bisa diuji. Batas panjang HARUS sama dengan firestore.rules (size() <= 40).
export const BATAS_PENANDA = 40;

/** Membersihkan masukan: karakter kendali dibuang, spasi berlebih dirapikan, dipotong sesuai batas. */
export const bersihkanPenanda = (v) => String(v == null ? '' : v)
  .replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, BATAS_PENANDA);

/** Penanda yang dipakai naskah: milik pengguna bila sudah diatur, kalau tidak nilai bawaan/draf yang sedang terisi. */
export const penandaNaskah = (penandaPengguna, cadangan = '') => bersihkanPenanda(penandaPengguna) || String(cadangan || '');
