// Struktur halaman kitab (TABEL berkolom dan BAGAN berbentuk kotak + garis) di dalam `teks` halaman.
// Skema halaman tidak berubah: `teks` tetap satu string. Struktur ditulis sebagai blok bertanda yang TETAP TERBACA bila tidak dirender
// (pencarian, AI, dan penyunting teks melihat baris biasa), sedangkan pembaca kitab menggambarnya sebagai tabel/bagan sungguhan.
//
//   ⟦tabel⟧
//   sel │ sel │ sel                  satu baris tabel = satu baris teks, sel dipisah " │ " (U+2502); paragraf di dalam sel dipisah " ¶ "
//   ⟨k2⟩sel gabung kolom │ sel        awalan ⟨k2⟩ = lebar 2 kolom, ⟨b3⟩ = tinggi 3 baris, ⟨k2b3⟩ = keduanya
//   ⟨⟩                               baris tanpa sel sendiri (seluruhnya tertutup sel gabung baris di atasnya)
//   ⟦/tabel⟧
//
//   ⟦bagan⟧
//   teks kotak 1                     satu kotak = satu baris; paragraf di dalam kotak dipisah " ¶ "
//   teks kotak 2
//   ⟦peta 1000x640 k:x,y,w,h;x,y,w,h g:x1,y1,x2,y2;...⟧     geometri, SATU baris: k = kotak (urutan = baris teks di atasnya), g = garis
//   ⟦/bagan⟧
//
// Semua koordinat bilangan bulat dalam satuan relatif (lebar bagan = 1000). Penanda harus berdiri sendiri pada satu baris.
// Blok yang rusak (tak tertutup, jumlah kotak tak cocok dengan peta) dibaca sebagai teks biasa, tidak pernah membuang isi.
// Semua penanda aman terhadap NFKC (normalArab/normalCari tidak mengubahnya).

export const BUKA_TABEL = '⟦tabel⟧';
export const TUTUP_TABEL = '⟦/tabel⟧';
export const BUKA_BAGAN = '⟦bagan⟧';
export const TUTUP_BAGAN = '⟦/bagan⟧';
export const PISAH_SEL = '│';
export const PISAH_PARAGRAF_KOTAK = '¶';
const RE_PETA = /^⟦peta (\d{1,5})x(\d{1,5})(?: k:([-\d,;]*))?(?: g:([-\d,;]*))?⟧$/;
const RE_AWALAN = /^⟨(?:k(\d{1,2}))?(?:b(\d{1,2}))?⟩/;
const RE_TERLARANG = /[⟦⟧⟨⟩│¶]/g;

/** Teks satu sel/kotak: satu baris, spasi dirapikan, karakter penanda dibuang supaya isi buku tidak bisa menipu parser. */
export const bersihSel = (s) => String(s ?? '').replace(RE_TERLARANG, (c) => (c === '│' ? '|' : '')).replace(/[\s\u00a0]+/g, ' ').trim();

/** Teks satu kotak bagan: paragraf di dalamnya (dipisah ¶) dibersihkan satu per satu lalu disambung lagi dengan " ¶ ". */
export const bersihKotak = (s) => String(s ?? '').split(PISAH_PARAGRAF_KOTAK).map(bersihSel).filter(Boolean).join(` ${PISAH_PARAGRAF_KOTAK} `);

export const adaStruktur = (teks) => typeof teks === 'string' && (teks.includes(BUKA_TABEL) || teks.includes(BUKA_BAGAN));

const awalan = (c) => {
  const k = Number.isInteger(c.k) && c.k > 1 ? Math.min(c.k, 99) : 0; const b = Number.isInteger(c.b) && c.b > 1 ? Math.min(c.b, 99) : 0;
  return k || b ? `⟨${k ? `k${k}` : ''}${b ? `b${b}` : ''}⟩` : '';
};

/**
 * @param {{teks:string, k?:number, b?:number}[][]} baris  (teks sel boleh berisi beberapa paragraf yang dipisah ¶) sel yang SUDAH tanpa sel lanjutan gabung-baris (hanya sel yang berdiri sendiri).
 * @returns {string} blok, atau '' bila tidak ada teks sama sekali.
 */
export function bangunTabel(baris) {
  const garis = [];
  let adaTeks = false;
  for (const r of baris || []) {
    if (!r.length) { garis.push('⟨⟩'); continue; }
    const isi = r.map((c) => bersihKotak(c.teks));
    if (isi.some(Boolean)) adaTeks = true;
    else if (!r.some((c) => awalan(c))) continue; // baris kosong tanpa sel gabung: dibuang
    garis.push(r.map((c, i) => `${awalan(c)}${isi[i]}`).join(` ${PISAH_SEL} `));
  }
  return adaTeks ? [BUKA_TABEL, ...garis, TUTUP_TABEL].join('\n') : '';
}

/**
 * Kotak dan garis mentah (satu ruang koordinat, satuan apa pun) -> bagan ternormalisasi (lebar 1000, bilangan bulat, urutan baca atas ke bawah).
 * @param {{x:number,y:number,w:number,h:number,teks:string}[]} kotak
 * @param {{x1:number,y1:number,x2:number,y2:number}[]} garis
 * @returns {{lebar:number,tinggi:number,kotak:object[],garis:object[]}|null}
 */
export function normalisasiBagan(kotak, garis = []) {
  const k = (kotak || []).filter((b) => b && bersihKotak(b.teks) && b.w > 0 && b.h > 0 && [b.x, b.y, b.w, b.h].every(Number.isFinite));
  if (k.length < 2) return null;
  const g = (garis || []).filter((l) => l && [l.x1, l.y1, l.x2, l.y2].every(Number.isFinite));
  const xs = [...k.flatMap((b) => [b.x, b.x + b.w]), ...g.flatMap((l) => [l.x1, l.x2])];
  const ys = [...k.flatMap((b) => [b.y, b.y + b.h]), ...g.flatMap((l) => [l.y1, l.y2])];
  const x0 = Math.min(...xs); const y0 = Math.min(...ys);
  const lebarAsli = Math.max(...xs) - x0; const tinggiAsli = Math.max(...ys) - y0;
  if (!(lebarAsli > 0) || !(tinggiAsli >= 0)) return null;
  const s = 1000 / lebarAsli; const r = (v) => Math.round(v);
  const kotakN = k.map((b) => ({ x: r((b.x - x0) * s), y: r((b.y - y0) * s), w: Math.max(1, r(b.w * s)), h: Math.max(1, r(b.h * s)), teks: bersihKotak(b.teks) }))
    // urutan baca: baris atas dulu (dikelompokkan per 40 satuan), dalam baris dari kanan ke kiri (Arab)
    .sort((a, b) => Math.round(a.y / 40) - Math.round(b.y / 40) || b.x - a.x);
  const garisN = g.map((l) => ({ x1: r((l.x1 - x0) * s), y1: r((l.y1 - y0) * s), x2: r((l.x2 - x0) * s), y2: r((l.y2 - y0) * s) }))
    .filter((l) => l.x1 !== l.x2 || l.y1 !== l.y2);
  return { lebar: 1000, tinggi: Math.max(1, r(tinggiAsli * s)), kotak: kotakN, garis: garisN };
}

export function bangunBagan(bagan) {
  if (!bagan || !Array.isArray(bagan.kotak) || bagan.kotak.length < 2) return '';
  const baris = bagan.kotak.map((b) => bersihKotak(b.teks));
  if (baris.some((t) => !t)) return '';
  const k = bagan.kotak.map((b) => `${b.x},${b.y},${b.w},${b.h}`).join(';');
  const g = (bagan.garis || []).map((l) => `${l.x1},${l.y1},${l.x2},${l.y2}`).join(';');
  return [BUKA_BAGAN, ...baris, `⟦peta ${bagan.lebar}x${bagan.tinggi} k:${k}${g ? ` g:${g}` : ''}⟧`, TUTUP_BAGAN].join('\n');
}

const angka = (s, n) => {
  const a = String(s || '').split(';').filter(Boolean).map((x) => x.split(',').map(Number));
  return a.every((p) => p.length === n && p.every(Number.isFinite)) ? a : null;
};

function bacaTabel(baris) {
  return baris.map((b) => {
    if (b.trim() === '⟨⟩') return [];
    return b.split(` ${PISAH_SEL} `).map((sel) => {
      const m = RE_AWALAN.exec(sel);
      const isi = (m ? sel.slice(m[0].length) : sel).split(` ${PISAH_PARAGRAF_KOTAK} `).map((t) => t.trim()).filter(Boolean);
      return { teks: isi, k: m && m[1] ? +m[1] : 1, b: m && m[2] ? +m[2] : 1 }; // teks = daftar paragraf di dalam sel
    });
  });
}

function bacaBagan(baris) {
  const i = baris.length - 1; const m = RE_PETA.exec(baris[i] || '');
  if (!m) return null;
  const teks = baris.slice(0, i); const k = angka(m[3], 4); const g = m[4] ? angka(m[4], 4) : [];
  if (!k || !g || k.length !== teks.length || teks.length < 2) return null;
  return {
    lebar: +m[1], tinggi: +m[2],
    kotak: k.map(([x, y, w, h], n) => ({ x, y, w, h, teks: teks[n].split(` ${PISAH_PARAGRAF_KOTAK} `).map((t) => t.trim()).filter(Boolean) })),
    garis: g.map(([x1, y1, x2, y2]) => ({ x1, y1, x2, y2 })),
  };
}

/**
 * Teks halaman -> segmen berurutan: { jenis:'teks', teks } | { jenis:'tabel', baris } | { jenis:'bagan', lebar, tinggi, kotak, garis }.
 * Penanda yang tak berpasangan atau isi blok yang tak cocok dibiarkan sebagai segmen teks biasa.
 */
export function pecahStruktur(teks) {
  const t = String(teks ?? '');
  if (!adaStruktur(t)) return [{ jenis: 'teks', teks: t }];
  const baris = t.split('\n'); const hasil = []; let biasa = [];
  const lepas = () => { if (biasa.length) { hasil.push({ jenis: 'teks', teks: biasa.join('\n') }); biasa = []; } };
  for (let i = 0; i < baris.length; i++) {
    const tanda = baris[i].trim();
    const penutup = tanda === BUKA_TABEL ? TUTUP_TABEL : tanda === BUKA_BAGAN ? TUTUP_BAGAN : null;
    if (penutup) {
      let j = i + 1; while (j < baris.length && baris[j].trim() !== penutup) { if (baris[j].trim() === BUKA_TABEL || baris[j].trim() === BUKA_BAGAN) { j = baris.length; break; } j++; }
      if (j < baris.length) {
        const isi = baris.slice(i + 1, j);
        const blok = penutup === TUTUP_TABEL ? (isi.length ? { jenis: 'tabel', baris: bacaTabel(isi) } : null) : (() => { const b = bacaBagan(isi); return b ? { jenis: 'bagan', ...b } : null; })();
        if (blok) { lepas(); hasil.push(blok); i = j; continue; }
        // isi rusak: tampilkan sebagai teks (tanpa penanda dan tanpa baris geometri)
        biasa.push(...isi.filter((x) => !RE_PETA.test(x.trim())).map((x) => x.split(` ${PISAH_PARAGRAF_KOTAK} `).join(' ')));
        i = j; continue;
      }
    }
    biasa.push(baris[i]);
  }
  lepas();
  return hasil.length ? hasil : [{ jenis: 'teks', teks: t }];
}

/** Teks halaman tanpa penanda dan geometri: untuk pencarian, AI, salinan, dan pemeriksaan kutipan. Teks tanpa struktur dikembalikan apa adanya. */
export function teksPolos(teks, { pemisahSel = ' | ' } = {}) {
  const t = String(teks ?? '');
  if (!adaStruktur(t)) return t;
  const hasil = []; let dalam = null;
  for (const b of t.split('\n')) {
    const tanda = b.trim();
    if (!dalam && (tanda === BUKA_TABEL || tanda === BUKA_BAGAN)) { dalam = tanda === BUKA_TABEL ? 'tabel' : 'bagan'; continue; }
    if (dalam && (tanda === TUTUP_TABEL || tanda === TUTUP_BAGAN)) { dalam = null; continue; }
    if (dalam === 'tabel') { if (tanda === '⟨⟩') continue; hasil.push(b.split(` ${PISAH_SEL} `).map((s) => s.replace(RE_AWALAN, '').split(` ${PISAH_PARAGRAF_KOTAK} `).join(' / ')).join(pemisahSel)); continue; }
    if (dalam === 'bagan') { if (RE_PETA.test(tanda)) continue; hasil.push(b.split(` ${PISAH_PARAGRAF_KOTAK} `).join(' / ')); continue; }
    hasil.push(b);
  }
  return hasil.join('\n');
}

/** Rentang [mulai, akhir) tiap blok TERTUTUP di `teks` (dari awal baris penanda buka sampai akhir baris penanda tutup). Pemecah halaman dilarang memotong di dalamnya. */
export function rentangBlok(teks) {
  const t = String(teks ?? ''); if (!adaStruktur(t)) return [];
  const hasil = []; let pos = 0; let buka = null;
  for (const b of t.split('\n')) {
    const tanda = b.trim();
    if (buka === null && (tanda === BUKA_TABEL || tanda === BUKA_BAGAN)) buka = { mulai: pos, penutup: tanda === BUKA_TABEL ? TUTUP_TABEL : TUTUP_BAGAN };
    else if (buka !== null && tanda === buka.penutup) { hasil.push({ mulai: buka.mulai, akhir: pos + b.length }); buka = null; }
    pos += b.length + 1;
  }
  return hasil;
}
