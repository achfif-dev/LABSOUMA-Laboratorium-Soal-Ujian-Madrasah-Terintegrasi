// Kitab Arab yang disertai terjemahan/makna Pegon: tanpa arahan ini AI hanya memakai ibarat Arabnya.
const KHAS_PEGON = /[\u0686\u06A0\u06A4\u06AE\u06BD\u0762\u06D1\u06CF]/g;

export const adaPegon = (teks) => (String(teks || '').match(KHAS_PEGON) || []).length >= 3;

/** Blok arahan untuk prompt pengguna; '' bila teks tidak memuat Pegon (prompt lama tidak berubah). */
export const blokPegon = (teks) => (adaPegon(teks) ? `<arahan_pegon>
Teks kitab ini memuat ibarat Arab DAN terjemahan/makna atau keterangan berbahasa daerah beraksara Pegon. Keduanya adalah sumber sah.
- Baca Pegonnya lebih dulu untuk memahami maksud ibarat Arab, dan ikuti pemahaman itu.
- Keterangan, contoh, rincian, atau alasan yang HANYA ada di bagian Pegon boleh dan sebaiknya ikut diujikan.
- Kutipan tetap disalin persis dari teks (Arab atau Pegon), tanpa diubah.
- Pembahasan menyebut penjelasan dari bagian Pegon dalam Bahasa Indonesia bila relevan.
</arahan_pegon>

` : '');
