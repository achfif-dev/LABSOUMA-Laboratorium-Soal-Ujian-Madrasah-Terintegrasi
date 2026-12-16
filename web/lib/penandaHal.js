// Nomor halaman dari teks materi (tempelan atau berkas) yang memuat penanda, dan halaman tiap kutipan.
// Penanda: "[ص 12]", "[ج 2 - ص 12]", "[hal. 12]", atau baris judul ekspor Syamilah yang berakhir "(ص: 12)".
// "[ص: 12]" sengaja TIDAK dihitung: itu rujukan ayat surat Shad (lihat penandaSisip.js).
const ANGKA = '[0-9٠-٩۰-۹]+';
const RE = new RegExp(`\\[\\s*(?:ج\\s*:?\\s*${ANGKA}\\s*[-–،,]?\\s*)?ص\\s*(${ANGKA})\\s*\\]|\\[\\s*(?:halaman|hlm|hal)\\.?\\s*(${ANGKA})\\s*\\]|^[^\\n]{0,80}\\(\\s*ص\\s*:\\s*(${ANGKA})\\s*\\)[ \\t]*$`, 'gmi');
const latin = (s) => s.replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0);

/** Pecah teks di tiap penanda: [{teks, hal}]. Teks sebelum penanda pertama ber-hal ''. Tanpa penanda: satu bagian. */
export function pecahPenanda(teks) {
  const t = String(teks || '');
  const hasil = []; let dari = 0; let hal = '';
  for (const m of t.matchAll(RE)) {
    const isi = t.slice(dari, m.index).trim();
    if (isi) hasil.push({ teks: isi, hal });
    hal = latin(m[1] || m[2] || m[3]); dari = m.index + m[0].length;
  }
  const ekor = t.slice(dari).trim();
  if (ekor) hasil.push({ teks: ekor, hal });
  return hasil;
}

/** "12" atau "12-14" dari penanda di teks; '' bila tidak ada. */
export function halDariTeks(teks) {
  const n = [...String(teks || '').matchAll(RE)].map((m) => Number(latin(m[1] || m[2] || m[3])));
  if (!n.length) return '';
  const a = Math.min(...n); const b = Math.max(...n);
  return a === b ? String(a) : `${a}-${b}`;
}

const polos = (s) => String(s || '').normalize('NFKD').replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Halaman tempat kutipan berada, hanya bila tepat satu nomor halaman yang memuatnya; selain itu ''. */
export function halKutipan(kutipan, halaman) {
  const k = polos(kutipan);
  if (k.length < 8) return '';
  const cocok = new Set((halaman || []).filter((p) => p.hal && ` ${polos(p.teks)} `.includes(` ${k} `)).map((p) => String(p.hal)));
  return cocok.size === 1 ? [...cocok][0] : '';
}
