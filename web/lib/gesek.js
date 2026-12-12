// Gestur pindah halaman kitab: seret garis posisi baca dan geser (swipe) halaman seperti membuka lembaran di HP.
// Murni (tanpa React/DOM) supaya mudah diuji; dipakai web/useGesekHalaman.js dan web/PembacaKitab.jsx.
import { kursorSah } from './pembaca.js';

export const AMBANG_KUNCI = 10;     // px gerak sebelum arah gestur dikunci (mendatar = geser halaman, menurun = gulir biasa)
export const AMBANG_MIN = 64;       // px minimal agar geseran dianggap membuka lembaran
export const AMBANG_LEBAR = 0.22;   // atau 22% lebar halaman, mana yang lebih besar
export const AMBANG_LAJU = 0.5;     // px/ms: sentakan cepat cukup dengan jarak lebih pendek
export const JARAK_SENTAK = 40;     // jarak minimal untuk sentakan cepat

/** Persen (0-100) posisi `k` pada garis; urutan 1 = 0%, urutan terakhir = 100%. */
export const persenKursor = (k, total) => (total > 1 ? Math.min(100, Math.max(0, ((k - 1) / (total - 1)) * 100)) : 0);

/** Urutan halaman yang ditunjuk x (piksel layar) pada garis selebar `lebar` yang berawal di `kiri`. */
export function kursorDariPosisi(x, kiri, lebar, total, jumlah = 1) {
  if (!(lebar > 0) || !(total > 0)) return 1;
  const f = Math.min(1, Math.max(0, (x - kiri) / lebar));
  return kursorSah(1 + Math.round(f * (total - 1)), total, jumlah);
}

/** Kunci arah gestur setelah gerak cukup jauh: 'x' (geser halaman), 'y' (gulir biasa), atau null (belum jelas). */
export function kunciSumbu(dx, dy) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < AMBANG_KUNCI) return null;
  return Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
}

/**
 * Hasil geseran: +1 = halaman berikutnya, -1 = sebelumnya, 0 = batal (kurang jauh).
 * Kitab Arab dibaca kanan ke kiri, jadi lembaran berikutnya ada di KIRI: jari bergerak ke kanan (dx > 0) = berikutnya.
 * Buku Latin: jari bergerak ke kiri (dx < 0) = berikutnya.
 */
export function arahGesek({ dx, dy = 0, lebar = 0, durasi = 0, arab = false }) {
  const ax = Math.abs(dx);
  if (ax < Math.abs(dy) * 1.5) return 0;
  const jauh = ax >= Math.max(AMBANG_MIN, (lebar || 0) * AMBANG_LEBAR);
  const cepat = ax >= JARAK_SENTAK && durasi > 0 && ax / durasi >= AMBANG_LAJU;
  if (!jauh && !cepat) return 0;
  const ke = dx > 0 ? 1 : -1;      // arah jari
  return arab ? ke : -ke;
}
