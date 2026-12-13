// Pemisah halaman PERKIRAAN untuk pratinjau naskah bergaya Word (kertas F4). Word menentukan sendiri batas halaman saat berkas dibuka,
// jadi ini hanya gambaran urutan dan kepadatan; tidak dipakai untuk membuat berkas. Murni, tanpa DOM.
import { teksSoal, jawabanKunci, kutipanKunci } from './naskah.js';
import { opsiTerpakai } from './bentuk.js';

export const KAPASITAS_HALAMAN_AWAL = 22; // baris pada halaman pertama (kop memakai tempat)
export const KAPASITAS_HALAMAN = 30;      // baris pada halaman berikutnya
export const HURUF_PER_BARIS = 58;        // perkiraan huruf Arab/Pegon 16 pt dalam satu baris isi

const panjang = (s) => String(s || '').length;

/** Perkiraan jumlah baris satu butir. `ubah` (opsional) = alih aksara Pegon, supaya panjang yang dihitung sama dengan yang tampil. */
export function barisButir(bg, q, { ubah = null, narasi = false, kunci = false, perBaris = HURUF_PER_BARIS } = {}) {
  if (!q) return 1;
  const u = (t) => { if (typeof ubah !== 'function') return String(t || ''); try { const r = ubah(String(t || '')); return typeof r === 'string' && r ? r : String(t || ''); } catch (e) { return String(t || ''); } };
  let len = panjang(u(teksSoal(q, { narasi }))) + 8;
  if (bg.kode === 'a') len += opsiTerpakai(q).reduce((n, k) => n + panjang(u((q.opsi || {})[k])) + 4, 4);
  else if (kunci) len += panjang(u(jawabanKunci(q).teks));
  let baris = Math.max(1, Math.ceil(len / perBaris));
  if (kunci) { const d = kutipanKunci(q); if (d) baris += Math.max(1, Math.ceil(panjang(d) / (perBaris * 1.2))); }
  return baris;
}

/**
 * Membagi naskah ke halaman. Setiap halaman: { nomor, baris: [{ jenis: 'judul'|'butir', bg, no?, q? }], terpakai }.
 * Judul bagian tidak pernah ditinggal sendirian di dasar halaman (pindah ke halaman berikutnya bersama butir pertamanya).
 */
export function bagiHalaman(naskah, opsi = {}) {
  const awal = opsi.kapasitasAwal || KAPASITAS_HALAMAN_AWAL; const lanjut = opsi.kapasitas || KAPASITAS_HALAMAN;
  const halaman = [{ nomor: 1, baris: [], terpakai: 0 }];
  const kapasitas = () => (halaman.length === 1 ? awal : lanjut);
  const baru = () => { halaman.push({ nomor: halaman.length + 1, baris: [], terpakai: 0 }); return halaman[halaman.length - 1]; };
  const taruh = (h, baris, biaya) => { h.baris.push(baris); h.terpakai += biaya; };
  ((naskah && naskah.bagian) || []).forEach((bg, i) => {
    let h = halaman[halaman.length - 1];
    const biayaJudul = (i > 0 ? 2 : 1);
    const pertama = bg.butir[0] ? barisButir(bg, bg.butir[0].q, opsi) : 1;
    if (h.terpakai > 0 && h.terpakai + biayaJudul + pertama > kapasitas()) h = baru();
    taruh(h, { jenis: 'judul', bg, jarak: i > 0 && h.terpakai > 0 }, biayaJudul);
    for (const { no, q } of bg.butir) {
      const b = barisButir(bg, q, opsi);
      if (h.terpakai > 0 && h.terpakai + b > kapasitas()) h = baru();
      taruh(h, { jenis: 'butir', bg, no, q }, b);
    }
  });
  return halaman;
}
