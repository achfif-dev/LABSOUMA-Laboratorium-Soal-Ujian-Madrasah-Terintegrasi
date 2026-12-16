// Logika murni untuk menyunting soal Draft langsung di "Pratinjau Word" Bank Soal (web/PratinjauBank.jsx).
// Dua jenis suntingan, keduanya tanpa DOM atau jaringan agar bisa diuji:
//   1. Suntingan Latin (sumber data): pertanyaan, opsi A-C, jawaban tertulis, kunci. Disimpan ke soal bila pengguna menekan Simpan.
//   2. Koreksi Pegon: teks Pegon dibuat mesin dari Latin, jadi Pegon TIDAK disimpan di soal. Koreksi pada tampilan Pegon diubah
//      menjadi entri kamus (kata Latin -> ejaan Pegon) supaya pratinjau dan berkas Word yang dibuat sesudahnya ikut benar.
import { terapkanSuntingan, galatButir, MEDAN_OPSI } from './pratinjauNaskah.js';

export { galatButir };

/** Hanya soal berstatus Draft milik pengguna (atau semua Draft bila admin) yang boleh disunting di pratinjau. Revisi/pending/approved lewat jalur biasa. */
export const bisaSuntingPratinjau = (q, canEdit) => !!q && q.status === 'draft' && (typeof canEdit !== 'function' || !!canEdit(q));

/** Menerapkan satu suntingan Latin ke soal (objek soal Firestore, bukan butir paket). Mengembalikan objek soal baru, atau yang sama bila tidak berubah. */
export function sunting(q, medan, nilai) {
  if (medan === 'hal') {
    const hal = String(nilai ?? '').slice(0, 20); // batas panjang di aturan Firestore
    return hal === String((q || {}).hal || '') ? q : { ...q, hal };
  }
  const r = terapkanSuntingan({ soal: q }, medan, nilai);
  return r && r.soal ? r.soal : q;
}

const sama = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Bidang soal yang berbeda antara `asli` dan `baru`, dalam bentuk yang siap ditulis ke Firestore: { pertanyaan?, opsi?, jawaban?, kunci? }.
 * Hanya empat bidang yang bisa disunting di pratinjau. `opsi` dikirim utuh (peta A-E), bukan per huruf.
 */
export function bidangBerubahPratinjau(asli, baru) {
  const out = {};
  if (String((asli || {}).pertanyaan || '') !== String((baru || {}).pertanyaan || '')) out.pertanyaan = String((baru || {}).pertanyaan || '');
  if (String((asli || {}).hal || '') !== String((baru || {}).hal || '').trim()) out.hal = String((baru || {}).hal || '').trim();
  const oa = { ...((asli || {}).opsi || {}) }; const ob = { ...((baru || {}).opsi || {}) };
  if (MEDAN_OPSI.some((k) => String(oa[k] || '') !== String(ob[k] || ''))) out.opsi = { ...oa, ...ob };
  if (String((asli || {}).jawaban || '') !== String((baru || {}).jawaban || '')) out.jawaban = String((baru || {}).jawaban || '');
  if (String((asli || {}).kunci || '') !== String((baru || {}).kunci || '')) out.kunci = String((baru || {}).kunci || '');
  return out;
}

/**
 * Dokumen pembaruan Firestore untuk satu soal. `lama` = isi soal terbaru di server (dibaca ulang sebelum menyimpan),
 * `perubahan` = hasil bidangBerubahPratinjau. Hasil uji jawab buta (`ai.buta`) hanya berlaku untuk isi yang diuji, jadi dikosongkan
 * bila pertanyaan, opsi, atau kunci berubah (sama dengan perilaku form Penyusunan). Mengembalikan null bila tidak ada yang perlu ditulis.
 * `updatedAt` diisi pemanggil (serverTimestamp).
 */
export function dokPembaruan(lama, perubahan) {
  const p = perubahan || {}; const d = {};
  for (const k of ['pertanyaan', 'jawaban', 'kunci', 'hal']) if (k in p && !sama(p[k], (lama || {})[k] ?? '')) d[k] = p[k];
  if ('opsi' in p && !sama(p.opsi, (lama || {}).opsi || {})) d.opsi = { ...((lama || {}).opsi || {}), ...p.opsi };
  if (!Object.keys(d).length) return null;
  const ai = (lama || {}).ai;
  if (ai && ai.buta && ('pertanyaan' in d || 'opsi' in d || 'kunci' in d)) d.ai = { ...ai, buta: '' };
  return d;
}

/* ---------- Koreksi Pegon -> entri kamus ---------- */

const HURUF_ARAB = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿‌‍]/;
const ARAB_INTI = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿‌‍]+(?:-[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿‌‍]+)*/;
// Tanda baca Arab dan Latin yang melekat di ujung kata dan bukan bagian ejaan.
const TANDA_ARAB = /[،؛؟٪-٭۔]/g;
const pecah = (s) => String(s || '').trim().split(/\s+/).filter(Boolean);

/** Inti Pegon satu token: huruf Arab saja (tanda baca di ujung dibuang). '' bila tidak ada huruf Arab. */
export function intiArab(token) {
  const t = String(token || '').replace(TANDA_ARAB, '');
  const m = t.match(ARAB_INTI);
  return m ? m[0] : '';
}

/** Kunci kamus dari satu token Latin: huruf kecil a-z, apostrof, tanda hubung. '' bila token memuat angka atau tidak berhuruf. */
export function kunciLatin(token) {
  const t = String(token || '').toLowerCase().replace(/^[^a-z’'ʼ]+|[^a-z’'ʼ]+$/g, '');
  return /^[a-z’'ʼ-]{1,40}$/.test(t) && /[a-z]/.test(t) ? t : '';
}

/**
 * Membandingkan Pegon buatan mesin (`pegonAsli`) dengan hasil ketikan pengguna (`pegonBaru`) kata demi kata, lalu memetakan kata yang
 * berubah ke kata Latin pada posisi yang sama. Syarat: jumlah kata Latin, Pegon mesin, dan Pegon baru sama (penambahan atau pengurangan kata
 * berarti isi soal yang diubah, dan itu harus lewat sisi Latin). Mengembalikan:
 *   { ok: true, entri: [{ latin, arab }] }      (entri kosong bila tidak ada kata yang berubah)
 *   { ok: false, pesan }                        (tidak bisa dipetakan; tidak ada yang boleh disimpan)
 * Entri yang kembar (kata Latin sama, ejaan baru berbeda-beda) ditolak: satu kata Latin hanya punya satu ejaan di kamus.
 */
export function koreksiPegon(latin, pegonAsli, pegonBaru) {
  const L = pecah(latin); const A = pecah(pegonAsli); const B = pecah(pegonBaru);
  if (!B.length) return { ok: false, pesan: 'Teks Pegon tidak boleh dikosongkan. Ubah isi soal lewat kolom Latin.' };
  if (L.length !== A.length) return { ok: false, pesan: 'Kata Latin dan Pegon tidak bisa dipasangkan satu-satu untuk kalimat ini. Koreksi lewat tab Pegonizer (kelola kamus tambahan).' };
  if (B.length !== A.length) return { ok: false, pesan: 'Jumlah kata Pegon berubah. Di sini hanya ejaan kata yang bisa dikoreksi; untuk menambah atau mengurangi kata, ubah kalimat Latinnya.' };
  const entri = []; const lihat = new Map();
  for (let i = 0; i < A.length; i++) {
    const a = intiArab(A[i]); const b = intiArab(B[i]);
    if (a === b) continue;
    if (!b) return { ok: false, pesan: `Kata ke-${i + 1} tidak berisi huruf Arab. Tulis ejaan Pegon yang benar.` };
    const k = kunciLatin(L[i]);
    if (!k) return { ok: false, pesan: `Kata “${L[i]}” tidak bisa dimasukkan ke kamus (hanya huruf a-z). Koreksi lewat tab Pegonizer.` };
    if (lihat.has(k) && lihat.get(k) !== b) return { ok: false, pesan: `Kata “${k}” muncul dua kali dengan ejaan baru yang berbeda. Samakan dulu ejaannya.` };
    if (!lihat.has(k)) { lihat.set(k, b); entri.push({ latin: k, arab: b }); }
  }
  return { ok: true, entri };
}

export const adaHurufArab = (s) => HURUF_ARAB.test(String(s || ''));
