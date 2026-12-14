// Gulir ke awal teks setelah pindah halaman di Baca Kitab. Murni (tanpa React) supaya mudah diuji; dipakai web/PembacaKitab.jsx.

export const JARAK_ATAS = 8;        // px ruang di antara bilah atas yang menempel dan awal halaman
export const BATAS_NYAMAN = 0.35;   // awal halaman yang sudah tampil di 35% teratas jendela tidak digeser (menghindari layar "melonjak")

/**
 * Posisi gulir jendela agar awal halaman tampil tepat di bawah bilah atas, atau null bila tidak perlu menggulir.
 * `atas` = getBoundingClientRect().top kotak bacaan, `gulir` = window.scrollY, `bilah` = tinggi bilah atas yang menempel, `tinggi` = tinggi jendela.
 */
export function tujuanGulir({ atas, gulir = 0, bilah = 0, tinggi = 0 }) {
  const batas = bilah + JARAK_ATAS;
  if (atas >= batas - 1 && atas <= Math.max(batas, tinggi * BATAS_NYAMAN)) return null;
  const y = Math.max(0, Math.round(gulir + atas - batas));
  return Math.abs(y - gulir) < 2 ? null : y;
}

/** Gulir kotak bacaan (layar lebar) dan jendela (mode biasa) ke awal halaman yang baru dibuka. */
export function keAwalHalaman(area) {
  if (!area || typeof window === 'undefined') return;
  const diam = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const behavior = diam ? 'instant' : 'smooth';
  if (area.scrollTo) area.scrollTo({ top: 0, behavior: 'instant' });
  if (area.closest('[data-layar-lebar]')) return; // layar lebar menutupi jendela: cukup kotak bacaannya
  const bar = document.querySelector('[data-bilah-atas]');
  const bilah = bar ? bar.offsetHeight + (parseFloat(window.getComputedStyle(bar).top) || 0) : 0;
  const y = tujuanGulir({ atas: area.getBoundingClientRect().top, gulir: window.scrollY, bilah, tinggi: window.innerHeight });
  if (y !== null) window.scrollTo({ top: y, behavior });
}
