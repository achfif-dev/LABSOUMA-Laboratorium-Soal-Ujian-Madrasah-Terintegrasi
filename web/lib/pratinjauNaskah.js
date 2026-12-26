// Logika murni untuk pratinjau naskah Paket Dauri yang bisa disunting langsung (mirip Word).
// Dipakai web/PratinjauNaskah.jsx dan tes. Tidak menyentuh DOM atau jaringan.
//
// Prinsip: suntingan TIDAK PERNAH ditolak diam-diam. Nilai yang diketik selalu masuk ke butir; masalahnya
// ditampilkan lewat galatButir() dan penyimpanan paket (PaketDauri.simpan) tetap memblokir butir yang belum layak.
// Kutipan kitab, pembahasan, dan indikator tidak disunting di sini: kutipan harus dicocokkan ke teks sumber,
// jadi tetap lewat formulir rinci (EditButirPaket).
import { bentukDari, periksaSoal, punyaOpsi } from './bentuk.js';
import { adaRujukanTeks } from './paket.js';

export const BATAS_SUNTING = Object.freeze({ pertanyaan: 600, opsi: 200, jawaban: 600 });
export const MEDAN_OPSI = Object.freeze(['A', 'B', 'C']);

/** Membersihkan teks hasil ketik/tempel dari contentEditable: satu baris, tanpa karakter kontrol, spasi rapi, dibatasi panjangnya. */
export const bersihkanSuntingan = (mentah, maks = 600) => String(mentah ?? '')
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u200B\uFEFF]/g, '')
  .replace(/\s*[\r\n\u2028\u2029]+\s*/g, ' ')
  .replace(/[ \t\u00A0]{2,}/g, ' ')
  .trim()
  .slice(0, maks);

const batas = (medan) => (MEDAN_OPSI.includes(medan) ? BATAS_SUNTING.opsi : BATAS_SUNTING[medan]);

/**
 * Menerapkan satu suntingan ke satu butir hasil paket ({ soal, ... }).
 * medan: 'pertanyaan' | 'A' | 'B' | 'C' | 'jawaban' | 'kunci'.
 * Mengembalikan objek butir BARU (ditandai `diedit`), atau butir yang sama bila tidak ada perubahan atau medan tidak berlaku untuk bentuknya.
 */
export function terapkanSuntingan(r, medan, nilai) {
  if (!r || !r.soal) return r;
  const q = r.soal; const b = bentukDari(q); const adaOpsi = punyaOpsi(b);
  let soal = null;
  if (medan === 'hal') { // nomor halaman butir paket disimpan di segmenHal
    const h = String(nilai ?? '').slice(0, 20);
    return h === String(r.segmenHal || '') ? r : { ...r, segmenHal: h, diedit: true };
  }
  if (medan === 'pertanyaan') {
    const v = bersihkanSuntingan(nilai, batas(medan));
    if (v !== String(q.pertanyaan || '')) soal = { ...q, pertanyaan: v };
  } else if (MEDAN_OPSI.includes(medan)) {
    if (!adaOpsi) return r;
    const v = bersihkanSuntingan(nilai, batas(medan));
    if (v !== String((q.opsi || {})[medan] || '')) soal = { ...q, opsi: { ...(q.opsi || {}), [medan]: v } };
  } else if (medan === 'jawaban') {
    if (adaOpsi) return r;
    const v = bersihkanSuntingan(nilai, batas(medan));
    if (v !== String(q.jawaban || '')) soal = { ...q, jawaban: v };
  } else if (medan === 'kunci') {
    if (!adaOpsi || !MEDAN_OPSI.includes(nilai) || nilai === q.kunci) return r;
    soal = { ...q, kunci: nilai };
  } else return r;
  return soal ? { ...r, soal, diedit: true } : r;
}

/** Masalah yang menghalangi butir disimpan (sama dengan pemeriksaan di PaketDauri.simpan). Daftar kosong = layak. */
export function galatButir(q) {
  if (!q) return [];
  const adaOpsi = punyaOpsi(bentukDari(q));
  const g = periksaSoal({ ...q, rubrik: 'x' });
  const rujukan = [q.pertanyaan, ...(adaOpsi ? MEDAN_OPSI.map((k) => (q.opsi || {})[k]) : [q.jawaban])].some(adaRujukanTeks);
  if (rujukan) g.push('Memuat rujukan seperti “menurut kitab/teks”. Tulis sebagai pertanyaan langsung.');
  return g;
}

/** Opsi yang tampil di pratinjau: tiga tempat (أ ب ج) seperti template, termasuk yang masih kosong agar bisa diisi langsung. */
export const opsiTampil = (q) => (q && punyaOpsi(bentukDari(q)) ? [...MEDAN_OPSI] : []);
