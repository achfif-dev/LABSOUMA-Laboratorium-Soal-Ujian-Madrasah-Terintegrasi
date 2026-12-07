// Pembaca .docx tanpa dependensi (browser dan Node): membuka ZIP lewat DecompressionStream, lalu mengambil paragraf dari word/document.xml.
// Hanya yang dibutuhkan impor kitab: teks per paragraf, tingkat judul (gaya Heading1..9), dan apakah paragraf seluruhnya tebal.
// Tabel dibaca per BARIS: sel-sel satu baris digabung menjadi satu paragraf (supaya bait nazham yang ditata tabel "syatr awal | * | syatr akhir" tidak terpecah).
// Tabel BUKAN bait (kolom data, bagan klasifikasi, sel gabung) dan BAGAN dari grup bentuk Word (kotak teks + garis penghubung) tidak diratakan: keduanya
// ditulis sebagai blok bertanda (lihat strukturTeks.js) yang digambar ulang oleh pembaca kitab. Kotak teks tunggal dibaca sebagai paragraf biasa.
// Tidak membaca tabel bersarang (kembali ke satu paragraf per sel), catatan kaki Word, gambar (foto), atau komentar (pada berkas Syamilah yang diuji, semuanya kosong).
import { ErrorSyamilah } from './syamilah.js';
import { bangunTabel, bangunBagan, normalisasiBagan, bersihSel, PISAH_PARAGRAF_KOTAK } from './strukturTeks.js';

const u32 = (dv, o) => dv.getUint32(o, true);
const u16 = (dv, o) => dv.getUint16(o, true);

// Batas ukuran isi SESUDAH dibuka: berkas ZIP kecil bisa mengembang ratusan kali lipat ("zip bomb") dan mematikan peramban ponsel.
// document.xml kitab tebal (ribuan halaman) kira-kira 30-60 MB; 150 MB memberi ruang lega.
export const MAKS_BYTE_DIBUKA = 150 * 1024 * 1024;
const terlaluBesar = (maks) => new ErrorSyamilah('DOCX_TERLALU_BESAR', `Isi berkas setelah dibuka melebihi ${Math.round(maks / 1048576)} MB, terlalu besar untuk dibaca di peramban. Pecah per jilid atau simpan sebagai .txt UTF-8.`);

async function inflasi(data, maks = MAKS_BYTE_DIBUKA) {
  if (typeof DecompressionStream === 'undefined') throw new ErrorSyamilah('DOCX_TIDAK_DIDUKUNG', 'Peramban ini belum bisa membuka .docx. Perbarui peramban, atau simpan kitab sebagai .txt UTF-8.');
  const pembaca = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const bagian = []; let total = 0;
  for (;;) {
    const { done, value } = await pembaca.read();
    if (done) break;
    total += value.byteLength;
    if (total > maks) { try { await pembaca.cancel(); } catch { /* abaikan */ } throw terlaluBesar(maks); }
    bagian.push(value);
  }
  const hasil = new Uint8Array(total); let o = 0;
  for (const c of bagian) { hasil.set(c, o); o += c.byteLength; }
  return hasil;
}

/** Ambil satu berkas dari ZIP (metode simpan atau deflate). Mengembalikan Uint8Array, atau null bila tidak ada. */
export async function bacaBerkasZip(buffer, nama, { maks = MAKS_BYTE_DIBUKA } = {}) {
  const b = new Uint8Array(buffer); const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(dv, i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new ErrorSyamilah('DOCX_RUSAK', 'Berkas bukan .docx yang valid (bukan arsip ZIP).');
  let n = u16(dv, e + 10); let p = u32(dv, e + 16);
  const dec = new TextDecoder();
  for (; n > 0 && p + 46 <= b.length && u32(dv, p) === 0x02014b50; n--) {
    const metode = u16(dv, p + 10); const ukuranKompres = u32(dv, p + 20); const ukuranAsli = u32(dv, p + 24); const lh = u32(dv, p + 42);
    const pn = u16(dv, p + 28); const px = u16(dv, p + 30); const pk = u16(dv, p + 32);
    const nm = dec.decode(b.subarray(p + 46, p + 46 + pn));
    if (nm === nama) {
      if (ukuranKompres === 0xffffffff || lh === 0xffffffff) throw new ErrorSyamilah('DOCX_RUSAK', 'Berkas terlalu besar (ZIP64 tidak didukung).');
      if (u32(dv, lh) !== 0x04034b50) throw new ErrorSyamilah('DOCX_RUSAK', 'Berkas .docx rusak (header lokal).');
      const mulai = lh + 30 + u16(dv, lh + 26) + u16(dv, lh + 28);
      const data = b.subarray(mulai, mulai + ukuranKompres);
      if (ukuranAsli !== 0xffffffff && ukuranAsli > maks) throw terlaluBesar(maks); // ukuran yang diumumkan arsip; tetap dijaga lagi saat membuka karena bisa dipalsukan
      if (metode === 0) { if (data.length > maks) throw terlaluBesar(maks); return data; }
      if (metode === 8) return inflasi(data, maks);
      throw new ErrorSyamilah('DOCX_RUSAK', `Metode kompresi ZIP ${metode} tidak didukung.`);
    }
    p += 46 + pn + px + pk;
  }
  return null;
}

/** Daftar nama berkas di dalam ZIP (array string; kosong bila bukan ZIP). Dipakai pembaca EPUB untuk memastikan arsipnya sah sebelum diurai. */
export function namaBerkasZip(buffer) {
  const b = new Uint8Array(buffer); if (b.length < 22) return [];
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(dv, i) === 0x06054b50) { e = i; break; }
  if (e < 0) return [];
  const hasil = []; const dec = new TextDecoder();
  let n = u16(dv, e + 10); let p = u32(dv, e + 16);
  for (; n > 0 && p + 46 <= b.length && u32(dv, p) === 0x02014b50; n--) {
    const pn = u16(dv, p + 28); const px = u16(dv, p + 30); const pk = u16(dv, p + 32);
    hasil.push(dec.decode(b.subarray(p + 46, p + 46 + pn)));
    p += 46 + pn + px + pk;
  }
  return hasil;
}

const ENTITAS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const dekode = (s) => s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (m, k) => {
  if (k[0] === '#') { const c = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10); return Number.isFinite(c) && c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : m; }
  return k in ENTITAS ? ENTITAS[k] : m;
});
const RE_PARAGRAF = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
const RE_RUN = /<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g;
const RE_TEKS = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\s*\/>|<w:br\s+w:type="page"\s*\/?>|<w:br\s*\/>/g;
const TEBAL = /<w:b(?:\s+w:val="(?:1|true|on)")?\s*\/>/;

// Word menyimpan kotak teks dua kali: `mc:Choice` (bentuk modern) dan `mc:Fallback` (salinan untuk Word lama). Hanya Choice yang dibaca, supaya teksnya tidak ganda.
const buangFallback = (xml) => xml.replace(/<mc:Fallback\b[^>]*>[\s\S]*?<\/mc:Fallback>/g, '');
const SEKSI_BERIKUT = /<w:sectPr\b[\s\S]*?<\/w:sectPr>/;
const JEDA = { teks: '', tingkat: 0, tebal: false, jeda: true };

/**
 * document.xml -> [{ teks, tingkat, tebal }]. `tingkat` 0 = paragraf biasa, 1..9 = Heading1..9.
 * Pemisah halaman Word (`w:br w:type="page"`, `w:pageBreakBefore`, akhir seksi "halaman berikutnya") menjadi entri `{ teks:'', jeda:true }`:
 * dokumen hasil konversi PDF ke Word biasanya tidak punya penanda `[ص N]`, tetapi punya pemisah halaman asli.
 */
const RE_TABEL = /<w:tbl(?=[\s>])|<\/w:tbl>/g;
const RE_BARIS = /<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g;
const RE_SEL = /<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g;
// Sel yang hanya berisi penanda tengah bait (* ٭ ⁎ ✱ ...): bait sudah punya pemisah syatr sendiri, jadi tidak perlu ditambah.
const RE_PENANDA_SYATR = /^[*٭⁎∗✱✲﹡＊•·]+$/;

/** Pecah XML dokumen menjadi segmen berurutan: { tabel: false, xml } atau { tabel: true, xml, bersarang }. Tabel dikenali lewat hitungan kedalaman. */
function pecahTabel(xml) {
  const hasil = []; let dalam = 0; let awal = 0; let mulaiTabel = -1; let bersarang = false;
  for (const m of xml.matchAll(RE_TABEL)) {
    if (m[0][1] === '/') { // </w:tbl>
      if (dalam === 0) continue;
      dalam--;
      if (dalam === 0) { hasil.push({ tabel: true, xml: xml.slice(mulaiTabel, m.index + m[0].length), bersarang }); awal = m.index + m[0].length; bersarang = false; }
    } else {
      if (dalam === 0) { if (m.index > awal) hasil.push({ tabel: false, xml: xml.slice(awal, m.index) }); mulaiTabel = m.index; } else bersarang = true;
      dalam++;
    }
  }
  if (dalam > 0) return [{ tabel: false, xml }]; // tabel tidak tertutup: jangan menebak, baca apa adanya
  if (awal < xml.length) hasil.push({ tabel: false, xml: xml.slice(awal) });
  return hasil.length ? hasil : [{ tabel: false, xml }];
}

const RE_PH = /\uE000\d+\uE001/g; // penanda tempat gambar/kotak teks yang sudah diambil (lihat ekstrakGambar)
/** Teks polos SATU paragraf (tab dan pindah baris menjadi spasi). */
function teksParagraf(p) {
  let t = '';
  for (const m of p.matchAll(RE_TEKS)) t += m[1] !== undefined ? dekode(m[1]) : ' ';
  return t.replace(RE_PH, '');
}
/** Teks polos satu sel (paragraf banyak diberi spasi). */
function teksPolos(xml) {
  return xml.split('</w:p>').map(teksParagraf).join(' ').replace(/[ \t]+/g, ' ').trim();
}

/**
 * Satu baris tabel -> satu paragraf. Sel kosong dibuang. Dua sel terisi = satu bait (syatr awal, syatr akhir): disambung " * " supaya
 * pembaca tahu batas dua syatr. Bila salah satu sel sudah berisi penanda (*), atau selnya 3+ (mis. "syatr | * | syatr"), cukup disambung spasi.
 * Urutan sel = urutan di XML (pada tabel RTL sel pertama berada di kanan, sama dengan urutan baca Arab).
 */
export function barisTabelKeTeks(sel) {
  const isi = sel.map(teksPolos).filter(Boolean);
  if (isi.length < 2) return isi[0] || '';
  if (isi.length === 2 && !isi.some((x) => RE_PENANDA_SYATR.test(x))) return `${isi[0]} * ${isi[1]}`;
  return isi.join(' ');
}

// Tabel bait (nazham): perilaku lama, satu baris tabel = satu baris teks.
function paragrafSyair(xmlTabel) {
  const hasil = [];
  for (const tr of xmlTabel.match(RE_BARIS) || []) {
    const teks = barisTabelKeTeks(tr.match(RE_SEL) || []);
    if (teks) hasil.push({ teks, tingkat: 0, tebal: false });
  }
  return hasil;
}

const RE_GABUNG_KOLOM = /<w:gridSpan\s+w:val="(\d+)"/;
const RE_GABUNG_BARIS = /<w:vMerge(?:\s+w:val="([^"]*)")?\s*\/?>/;
function selTabel(tc) {
  const pr = (/<w:tcPr>[\s\S]*?<\/w:tcPr>/.exec(tc) || [''])[0];
  const gk = RE_GABUNG_KOLOM.exec(pr); const gb = RE_GABUNG_BARIS.exec(pr);
  const paras = tc.split('</w:p>').map((p) => teksParagraf(p).replace(/[ \t]+/g, ' ').trim()).filter(Boolean);
  // `teks` (spasi) dipakai klasifikasi dan jalur bait; `par` (dipisah ¶) dipakai tabel terstruktur supaya daftar di dalam sel tetap berbaris
  return { teks: paras.join(' '), par: paras.join(` ${PISAH_PARAGRAF_KOTAK} `), k: gk ? Math.min(99, Math.max(1, +gk[1])) : 1, vm: gb ? (gb[1] === 'restart' ? 'mulai' : 'lanjut') : null };
}

/** Sel gabung baris (vMerge): sel "mulai" mendapat tinggi `b`, sel "lanjut" dibuang dari baris. */
function hitungGabungBaris(baris) {
  const pos = baris.map((r) => { let c = 0; return r.map((s) => { const p = c; c += s.k; return p; }); });
  const hasil = baris.map(() => []);
  baris.forEach((r, i) => r.forEach((s, j) => {
    if (s.vm === 'lanjut') return;
    let b = 1;
    if (s.vm === 'mulai') {
      for (let n = i + 1; n < baris.length; n++) { const jj = pos[n].indexOf(pos[i][j]); if (jj >= 0 && baris[n][jj].vm === 'lanjut') b++; else break; }
    }
    hasil[i].push({ teks: s.par, k: s.k, b: Math.min(b, 99) });
  }));
  return hasil;
}

// Sel tengah bait "syatr | ۞ | syatr": pendek dan tanpa huruf atau angka (۞ ۝ * ✱ • dst.), bukan hanya daftar penanda yang dikenal.
const penandaTengah = (t) => RE_PENANDA_SYATR.test(t) || (t.length <= 4 && !/[\p{L}\p{N}]/u.test(t));

/**
 * Bait atau tabel? Bait: >= 80% baris (tanpa sel gabung) berbentuk "syatr | penanda | syatr" atau dua sel panjang. Tabel dua kolom yang sel-selnya
 * pendek (rata-rata < 3 kata) atau separuhnya berlabel "istilah : contoh" bukan bait. Kolom 4+, sel gabung, atau satu kolom banyak baris = tabel.
 */
export function jenisTabel(baris) {
  const isi = baris.map((r) => r.filter((s) => s.teks)).filter((r) => r.length);
  if (!isi.length) return 'kosong';
  if (baris.some((r) => r.some((s) => s.k > 1 || s.vm))) return 'struktur';
  if (Math.max(...isi.map((r) => r.length)) === 1) return isi.length === 1 ? 'teks' : 'struktur';
  const dua = isi.filter((r) => r.length === 2).flat();
  const kataRata = dua.length ? dua.reduce((n, s) => n + s.teks.split(/\s+/).length, 0) / dua.length : 0;
  const titikDua = dua.length ? dua.filter((s) => s.teks.includes(':')).length / dua.length : 0;
  const berlabel = dua.length > 0 && (kataRata < 3 || titikDua >= 0.5);
  const syair = (r) => (r.length === 3 && penandaTengah(r[1].teks)) || (r.length === 2 && !berlabel);
  return isi.filter(syair).length >= 0.8 * isi.length ? 'syair' : 'struktur';
}

function paragrafTabel(xmlTabel) {
  const baris = (xmlTabel.match(RE_BARIS) || []).map((tr) => (tr.match(RE_SEL) || []).map(selTabel));
  const jenis = jenisTabel(baris);
  if (jenis === 'kosong') return [];
  if (jenis === 'struktur') {
    const teks = bangunTabel(hitungGabungBaris(baris));
    if (teks) return [{ teks, tingkat: 0, tebal: false, blok: 'tabel' }];
  }
  return paragrafSyair(xmlTabel);
}

/* ------------------------------------------------------------------ gambar bentuk: kotak teks dan bagan */

const PH_AWAL = '\uE000'; const PH_AKHIR = '\uE001';
const RE_BATAS_GAMBAR = /<w:drawing(?=[\s>])|<\/w:drawing>|<w:pict(?=[\s>])|<\/w:pict>/g;

/**
 * Mengambil setiap <w:drawing>/<w:pict> tingkat atas (dihitung kedalamannya: ada gambar di dalam kotak teks) dan menggantinya dengan penanda tempat
 * di dalam run yang sama, sehingga paragraf pemuatnya tetap utuh. Tanpa ini, paragraf di dalam kotak teks terbaca sebagai paragraf tersendiri dan
 * paragraf pemuatnya terpotong.
 */
function ekstrakGambar(xml) {
  const gambar = []; let hasil = ''; let pos = 0; let dalam = 0; let mulai = -1;
  for (const m of xml.matchAll(RE_BATAS_GAMBAR)) {
    if (m[0][1] !== '/') { if (dalam === 0) mulai = m.index; dalam++; continue; }
    if (dalam === 0) continue;
    dalam--;
    if (dalam === 0) {
      hasil += xml.slice(pos, mulai) + `<w:t>${PH_AWAL}${gambar.length}${PH_AKHIR}</w:t>`;
      gambar.push(xml.slice(mulai, m.index + m[0].length)); pos = m.index + m[0].length;
    }
  }
  if (dalam > 0 || !gambar.length) return { xml, gambar: [] }; // tidak seimbang: baca apa adanya
  return { xml: hasil + xml.slice(pos), gambar };
}

// Pohon XML minimal (hanya untuk potongan gambar yang kecil): nama, atribut, anak, dan posisi isi supaya isi mentah bisa diambil.
const RE_TAG = /<(\/?)([A-Za-z][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
const RE_ATTR = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
function pohon(xml) {
  const akar = { n: '#', a: {}, c: [], isi: 0, akhir: xml.length, xml };
  const tumpuk = [akar];
  for (const m of xml.matchAll(RE_TAG)) {
    const atas = tumpuk[tumpuk.length - 1];
    if (m[1]) { if (tumpuk.length > 1 && atas.n === m[2]) { atas.akhir = m.index; tumpuk.pop(); } continue; }
    const a = {}; for (const x of m[3].matchAll(RE_ATTR)) a[x[1]] = x[2] ?? x[3];
    const node = { n: m[2], a, c: [], isi: m.index + m[0].length, akhir: -1, xml };
    atas.c.push(node);
    if (m[4]) node.akhir = node.isi; else tumpuk.push(node);
  }
  return akar;
}
const anak = (node, nama) => (node ? node.c.find((x) => x.n === nama) || null : null);
function cari(node, nama) { for (const c of node.c) { if (c.n === nama) return c; const d = cari(c, nama); if (d) return d; } return null; }
/** Semua node `nama` di bawah `node` tanpa masuk ke dalam node bernama sama (kotak teks tidak bersarang dihitung ganda). */
function semua(node, nama, hasil = []) { for (const c of node.c) { if (c.n === nama) hasil.push(c); else semua(c, nama, hasil); } return hasil; }
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const isiMentah = (node) => node.xml.slice(node.isi, Math.max(node.isi, node.akhir));

/** Paragraf berisi dari satu <w:txbxContent>. Teks sesudah >= 3 paragraf kosong beruntun dibuang: sisa teks yang meluap keluar kotak dan tidak tampak di Word. */
export function paragrafKotak(rawXml) {
  const { xml } = ekstrakGambar(rawXml); // gambar di dalam kotak tidak dibaca ulang di sini
  const hasil = []; let kosong = 0; let adaIsi = false;
  for (const p of xml.split('</w:p>')) {
    const t = teksParagraf(p).replace(/[ \t]+/g, ' ').trim();
    if (!t) { kosong++; continue; }
    if (adaIsi && kosong >= 3) break;
    hasil.push(t); adaIsi = true; kosong = 0;
  }
  return hasil;
}

const NOL = { ax: 1, bx: 0, ay: 1, by: 0 };
function xfrmGrup(grup) {
  const sp = anak(grup, 'wpg:grpSpPr'); const f = sp && anak(sp, 'a:xfrm'); if (!f) return null;
  const off = anak(f, 'a:off'); const ext = anak(f, 'a:ext'); const co = anak(f, 'a:chOff'); const ce = anak(f, 'a:chExt');
  if (!off || !ext) return null;
  return { x: num(off.a.x), y: num(off.a.y), cx: num(ext.a.cx), cy: num(ext.a.cy), chX: num(co && co.a.x), chY: num(co && co.a.y), chCx: num(ce && ce.a.cx), chCy: num(ce && ce.a.cy) };
}
/** Ruang anak sebuah grup -> ruang induknya, digabung dengan transformasi induk `M`. */
function komposisi(M, f) {
  if (!f) return M;
  const sx = f.chCx > 0 ? f.cx / f.chCx : 1; const sy = f.chCy > 0 ? f.cy / f.chCy : 1;
  return { ax: M.ax * sx, bx: M.ax * (f.x - f.chX * sx) + M.bx, ay: M.ay * sy, by: M.ay * (f.y - f.chY * sy) + M.by };
}
const RE_GARIS = /^(line|straightConnector1|bentConnector\d|curvedConnector\d)$/;

function bentuk(w, M, kotak, garis) {
  const sp = anak(w, 'wps:spPr'); const f = sp && anak(sp, 'a:xfrm'); if (!f) return;
  const off = anak(f, 'a:off'); const ext = anak(f, 'a:ext'); if (!off || !ext) return;
  const x = M.ax * num(off.a.x) + M.bx; const y = M.ay * num(off.a.y) + M.by; const lebar = M.ax * num(ext.a.cx); const tinggi = M.ay * num(ext.a.cy);
  const tx = anak(w, 'wps:txbx'); const isi = tx ? cari(tx, 'w:txbxContent') : null;
  const paras = isi ? paragrafKotak(isiMentah(isi)) : [];
  if (paras.length) { kotak.push({ x, y, w: lebar, h: tinggi, teks: paras.join(` ${PISAH_PARAGRAF_KOTAK} `) }); return; }
  const geom = anak(sp, 'a:prstGeom'); const prst = geom ? geom.a.prst || '' : '';
  if (!anak(w, 'wps:cNvCnPr') && !RE_GARIS.test(prst)) return; // bentuk polos tanpa teks (hiasan): dilewati
  let x1 = x; let y1 = y; let x2 = x + lebar; let y2 = y + tinggi;
  if (f.a.flipH === '1' || f.a.flipH === 'true') [x1, x2] = [x2, x1];
  if (f.a.flipV === '1' || f.a.flipV === 'true') [y1, y2] = [y2, y1];
  if (/^bentConnector/.test(prst) && x1 !== x2 && y1 !== y2) { const xm = (x1 + x2) / 2; garis.push({ x1, y1, x2: xm, y2: y1 }, { x1: xm, y1, x2: xm, y2 }, { x1: xm, y1: y2, x2, y2 }); } else garis.push({ x1, y1, x2, y2 });
}
function jalanGrup(grup, M, kotak, garis) {
  for (const c of grup.c) {
    if (c.n === 'wpg:grpSp') jalanGrup(c, komposisi(M, xfrmGrup(c)), kotak, garis);
    else if (c.n === 'wps:wsp') bentuk(c, M, kotak, garis);
    else if (c.c.length) jalanGrup(c, M, kotak, garis); // pembungkus lain (mc:Choice, dst.): turun tanpa mengubah transformasi
  }
}

/** Satu <w:drawing>/<w:pict> -> paragraf: bagan (grup dengan >= 2 kotak bertulisan) sebagai satu blok, selain itu teks kotak sebagai paragraf biasa. */
function isiGambar(xmlGambar) {
  const akar = pohon(xmlGambar);
  const grup = cari(akar, 'wpg:wgp');
  if (grup) {
    const kotak = []; const garis = [];
    jalanGrup(grup, komposisi(NOL, xfrmGrup(grup)), kotak, garis);
    const bagan = normalisasiBagan(kotak, garis); const teks = bagan ? bangunBagan(bagan) : '';
    if (teks) return [{ teks, tingkat: 0, tebal: false, blok: 'bagan' }];
  }
  const hasil = [];
  for (const isi of semua(akar, 'w:txbxContent')) for (const t of paragrafKotak(isiMentah(isi))) hasil.push({ teks: bersihSel(t), tingkat: 0, tebal: false });
  return hasil.filter((x) => x.teks);
}

/** Ganti penanda tempat di paragraf hasil dengan isi gambarnya: teks sebelum, isi gambar, lalu teks sesudah (urutan baca dokumen). */
function sebarGambar(paragraf, gambar) {
  const hasil = []; const cache = new Map();
  const isi = (i) => { if (!cache.has(i)) cache.set(i, isiGambar(gambar[i] || '')); return cache.get(i); };
  for (const p of paragraf) {
    if (!p.teks || !p.teks.includes(PH_AWAL)) { hasil.push(p); continue; }
    let akhir = 0;
    for (const m of p.teks.matchAll(RE_PH)) {
      const depan = p.teks.slice(akhir, m.index); if (depan.trim()) hasil.push({ ...p, teks: depan });
      hasil.push(...isi(+m[0].slice(1, -1))); akhir = m.index + m[0].length;
    }
    const sisa = p.teks.slice(akhir); if (sisa.trim()) hasil.push({ ...p, teks: sisa });
  }
  return hasil;
}

export function paragrafDariXml(xml) {
  const { xml: bersih, gambar } = ekstrakGambar(buangFallback(xml));
  const hasil = [];
  for (const seg of pecahTabel(bersih)) {
    if (seg.tabel && !seg.bersarang) { hasil.push(...paragrafTabel(seg.xml)); continue; }
    hasil.push(...paragrafBiasa(seg.xml));
  }
  return gambar.length ? sebarGambar(hasil, gambar) : hasil;
}

function paragrafBiasa(xml) {
  const hasil = [];
  for (const p of xml.match(RE_PARAGRAF) || []) {
    const gaya = /<w:pStyle\s+w:val="Heading(\d)"/.exec(p);
    const ppr = (/<w:pPr>[\s\S]*?<\/w:pPr>/.exec(p) || [''])[0];
    if (/<w:pageBreakBefore\b(?![^>]*w:val="(?:0|false|off)")/.test(ppr)) hasil.push({ ...JEDA });
    let teks = ''; let tebalChar = 0; let total = 0; let adaJeda = false;
    const tutupParagraf = () => { hasil.push({ teks, tingkat: gaya ? Number(gaya[1]) : 0, tebal: total > 0 && tebalChar / total >= 0.95 }); teks = ''; tebalChar = 0; total = 0; };
    for (const r of p.match(RE_RUN) || []) {
      let t = '';
      for (const m of r.matchAll(RE_TEKS)) {
        if (m[1] !== undefined) t += dekode(m[1]);
        else if (m[0].startsWith('<w:tab')) t += '\t';
        else if (/w:type/.test(m[0])) { // pemisah halaman di tengah paragraf: tutup bagian sebelumnya, lanjutkan di halaman berikutnya
          if (t) { teks += t; const n0 = t.replace(/\s/g, '').length; total += n0; if (TEBAL.test((/<w:rPr>[\s\S]*?<\/w:rPr>/.exec(r) || [''])[0])) tebalChar += n0; t = ''; }
          if (teks) tutupParagraf();
          hasil.push({ ...JEDA }); adaJeda = true;
        } else t += '\n';
      }
      if (!t) continue;
      teks += t; const n = t.replace(/\s/g, '').length; total += n;
      if (TEBAL.test((/<w:rPr>[\s\S]*?<\/w:rPr>/.exec(r) || [''])[0])) tebalChar += n;
    }
    if (teks || !adaJeda) tutupParagraf();
    const seksi = SEKSI_BERIKUT.exec(ppr);
    if (seksi && !/<w:type\s+w:val="continuous"/.test(seksi[0])) hasil.push({ ...JEDA });
  }
  return hasil;
}

/** ArrayBuffer .docx -> paragraf. */
export async function bacaDocx(buffer, opsi = {}) {
  const data = await bacaBerkasZip(buffer, 'word/document.xml', opsi);
  if (!data) throw new ErrorSyamilah('DOCX_RUSAK', 'Berkas ini bukan dokumen Word (word/document.xml tidak ditemukan).');
  return paragrafDariXml(new TextDecoder('utf-8').decode(data));
}
