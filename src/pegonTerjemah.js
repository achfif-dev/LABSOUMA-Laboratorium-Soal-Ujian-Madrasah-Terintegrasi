// Kitab Arab yang disertai terjemahan/makna Pegon: tanpa arahan ini AI hanya memakai ibarat Arabnya.
const KHAS_PEGON = /[\u0686\u068A\u069F\u06A0\u06A4\u06AC\u06AE\u06AF\u06B3\u06BD\u0762\u06D1\u06CF]/g;

export const adaPegon = (teks) => (String(teks || '').match(KHAS_PEGON) || []).length >= 3;

/** Tambahan instruksi sistem: arahan di pesan pengguna saja kalah oleh aturan "teks Arab" pada instruksi sistem. */
export const sistemPegon = (teks) => (adaPegon(teks) ? `

TEKS BERPEGON (berlaku di atas aturan yang menyebut "teks Arab"): keterangan beraksara Pegon di <teks_kitab> adalah sumber yang sama sahnya dengan ibarat Arab, bukan gangguan. Jangan menolaknya. Bila Pegon memuat penjelasan, contoh, atau rincian, soal HARUS memanfaatkannya, bukan hanya mengambil dari ibarat Arab. Bila diminta beberapa butir, sebagian harus berasal dari keterangan Pegon. Kutipan boleh disalin dari bagian Pegon.` : '');

/** Blok arahan untuk prompt pengguna; '' bila teks tidak memuat Pegon (prompt lama tidak berubah). */
export const blokPegon = (teks) => (adaPegon(teks) ? `<arahan_pegon>
Teks kitab ini memuat ibarat Arab DAN terjemahan/makna atau keterangan berbahasa daerah beraksara Pegon. Keduanya adalah sumber sah.
- Baca Pegonnya lebih dulu untuk memahami maksud ibarat Arab, dan ikuti pemahaman itu.
- Keterangan, contoh, rincian, atau alasan yang HANYA ada di bagian Pegon boleh dan sebaiknya ikut diujikan.
- Kutipan tetap disalin persis dari teks (Arab atau Pegon), tanpa diubah.
- Pembahasan menyebut penjelasan dari bagian Pegon dalam Bahasa Indonesia bila relevan.
</arahan_pegon>

` : '');
