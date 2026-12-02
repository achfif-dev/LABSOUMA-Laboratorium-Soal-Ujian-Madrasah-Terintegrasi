// Bait nazham yang terpecah menjadi "syatr awal \n * \n syatr akhir" (tiap sel tabel Word, kolom PDF, atau baris HTML/teks yang terpisah) disatukan kembali.
// Dipakai di dua tempat: saat impor semua format (bacaDokumenKitab) dan saat tampil di pembaca (data lama yang sudah tersimpan terpecah).
// Aturan sengaja sempit: hanya baris yang SEMUANYA penanda tengah bait (* ٭ ⁎ ∗ ✱ ✲ ﹡ ＊, boleh beruntun seperti ***), diapit dua baris berisi teks biasa.
const SRC_PENANDA = '[*٭⁎∗✱✲﹡＊]+';
const RE_ADA = /[*٭⁎∗✱✲﹡＊]/;
const RE_BARIS_PENANDA = new RegExp(`^[ \\t]*${SRC_PENANDA}[ \\t]*$`);

export function gabungBait(teks) {
  const t = String(teks ?? '');
  if (!RE_ADA.test(t)) return t;
  const baris = t.split('\n'); const hasil = [];
  for (let i = 0; i < baris.length; i++) {
    const sebelum = hasil.length ? hasil[hasil.length - 1] : null;
    const sesudah = baris[i + 1];
    if (RE_BARIS_PENANDA.test(baris[i]) && sebelum !== null && sebelum.trim() && !RE_BARIS_PENANDA.test(sebelum) && sesudah !== undefined && sesudah.trim() && !RE_BARIS_PENANDA.test(sesudah)) {
      hasil[hasil.length - 1] = `${sebelum.trimEnd()} * ${sesudah.trimStart()}`; i++; continue;
    }
    hasil.push(baris[i]);
  }
  return hasil.join('\n');
}

/** Hasil parser -> hasil baru dengan bait disatukan di setiap halaman. Halaman berpembagi matn/syarah (batasMatn bukan null) tidak disentuh karena offsetnya akan bergeser. */
export function gabungBaitHasil(hasil) {
  if (!hasil || !Array.isArray(hasil.halaman)) return hasil;
  let disatukan = 0;
  const halaman = hasil.halaman.map((h) => {
    if (h.batasMatn !== null && h.batasMatn !== undefined) return h;
    const baru = gabungBait(h.teks);
    if (baru === h.teks) return h;
    disatukan++; return { ...h, teks: baru };
  });
  return disatukan ? { ...hasil, halaman, laporan: { ...hasil.laporan, baitDisatukan: disatukan } } : hasil;
}
