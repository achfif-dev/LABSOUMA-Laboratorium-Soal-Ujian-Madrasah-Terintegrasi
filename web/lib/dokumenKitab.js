// Pintu masuk impor kitab: mengenali format berkas lalu memanggil parser yang tepat. Semua parser menghasilkan bentuk yang sama:
// { kitab, halaman, daftarIsi, laporan } (lihat docs/SKEMA-KITAB.md). Format yang dikenali:
//  - .txt ekspor Syamilah: baris "<judul>(ص: N)"                         -> parseSyamilah
//  - .docx ekspor Syamilah, atau .txt/.docx lain dengan penanda "[ص N]" -> parsePenandaSisip
// Berkas tanpa penanda halaman (mis. hasil convert PDF) sengaja ditolak kecuali admin memilih halaman virtual: membagi halaman dengan menebak membuat rujukan halaman salah.
// Bahasa tidak membatasi: kitab Arab, buku/kitab berhuruf Latin (Indonesia, Jawa, Sunda, Melayu, Inggris, dst.), dan Pegon/Jawi sama-sama diterima.
// Penanda halaman Latin yang dikenali: "[hal. N]", "[hlm N]", "[halaman N]", "[page N]", "[p. N]", "[jilid 2, hal. 5]" (lihat penandaSisip.js).
import { parseSyamilah, ErrorSyamilah } from './syamilah.js';
import { bacaDocx } from './docx.js';
import { parsePenandaSisip, paragrafDariTeks } from './penandaSisip.js';
import { pecahHalamanPanjang } from './pecahHalaman.js';
import { gabungBaitHasil } from './bait.js';
import { parseEpub, parseHtml, parseJson, parseTeksBebas, parseDocxBebas, parseDocxHalaman, jumlahJedaHalaman } from './sumberLain.js';
import { bacaPdfKitab } from './pdfKitab.js';
import { aksaraDominan, tebakBahasa, aksaraBawaan } from './bahasa.js';

export const FORMAT_LABEL = {
  'txt-syamilah': 'Ekspor .txt Syamilah',
  'docx-penanda-sisip': 'Dokumen Word (.docx) dengan penanda halaman [ص N]',
  'txt-penanda-sisip': 'Teks dengan penanda halaman [ص N]',
  pdf: 'PDF dengan lapisan teks (halaman PDF + nomor awal)',
  'pdf-ocr': 'PDF dibaca dengan OCR AI (sebagian atau seluruh halaman)',
  epub: 'EPUB dengan penanda halaman cetak',
  'epub-virtual': 'EPUB tanpa penanda halaman (halaman virtual)',
  'epub-ocr': 'EPUB hasil pindai Internet Archive (satu berkas per lembar, teks OCR)',
  html: 'HTML dengan penanda halaman',
  'html-virtual': 'HTML tanpa penanda halaman (halaman virtual)',
  json: 'JSON halaman',
  'docx-virtual': 'Dokumen Word tanpa penanda halaman (halaman virtual)',
  'docx-halaman': 'Dokumen Word dengan pemisah halaman Word (halaman Word = halaman kitab)',
  'teks-virtual': 'Teks tanpa penanda halaman (halaman virtual)',
};
export const EKSTENSI_DIKENAL = ['.txt', '.docx', '.pdf', '.epub', '.html', '.htm', '.xhtml', '.json'];
export const PESAN_TANPA_PENANDA = 'Penanda halaman tidak ditemukan. Format yang dikenali: (1) ekspor .txt Syamilah (baris berakhiran "(ص: N)"); (2) berkas .docx atau .txt yang memuat penanda "[ص N]" (kitab Arab) atau "[hal. N]" (buku berhuruf Latin) di dalam teks. Bila berkasnya tidak punya penanda sama sekali, pilih "Bagi halaman otomatis": halaman dibuat menurut panjang teks dan ditandai virtual (bukan nomor cetak).';

const tanpaPenanda = (e) => (e instanceof ErrorSyamilah && e.kode === 'TANPA_PENANDA' ? new ErrorSyamilah('TANPA_PENANDA', PESAN_TANPA_PENANDA) : e);

/** @param {{nama?:string, buffer?:ArrayBuffer, teks?:string, virtual?:boolean, halamanWord?:boolean, halAwal?:number, bacaPdf?:Function, bukaPdf?:Function, onProgres?:Function, batal?:()=>boolean, ocr?:object, kolom?:'auto'|'tutup', paragraf?:boolean}} berkas  `buffer` untuk .docx/.pdf/.epub; teks/HTML/JSON boleh `teks` atau `buffer`. `halAwal` = nomor cetak halaman pertama (PDF, halaman virtual).
 *  Khusus PDF: `onProgres({tahap,n,total})` dan `batal()` untuk pembacaan panjang; `ocr: { mode:'perlu'|'semua', panggil }` membaca halaman pindai/rusak dengan OCR AI (lihat pdfKitab.js). */
export async function bacaDokumenKitab(berkas) { return tetapkanBahasa(pecahHalamanPanjang(gabungBaitHasil(await bacaMentah(berkas)))); }

/** Cuplikan teks untuk mendeteksi bahasa: 30 halaman pertama dan 30 halaman dari tengah (sampul/pengantar saja tidak menentukan). */
const cuplikan = (halaman) => {
  const n = halaman.length; const idx = new Set();
  for (let i = 0; i < Math.min(30, n); i++) idx.add(i);
  for (let i = Math.floor(n / 2); i < Math.min(n, Math.floor(n / 2) + 30); i++) idx.add(i);
  return [...idx].map((i) => halaman[i].teks).join('\n');
};
/**
 * Isi `kitab.aksara` dan `kitab.bahasa` dari isi teks sebagai SARAN awal (admin bisa mengubahnya di layar impor). Nilai yang sudah ada tidak ditimpa.
 * Murni: mengembalikan hasil baru, masukan tidak diubah.
 */
export function tetapkanBahasa(hasil) {
  const contoh = cuplikan(hasil.halaman || []);
  const aksara = hasil.kitab.aksara || aksaraDominan(contoh) || 'arab';
  const bahasa = hasil.kitab.bahasa || (aksara === 'arab' ? 'ar' : tebakBahasa(contoh));
  return { ...hasil, kitab: { ...hasil.kitab, aksara, bahasa }, laporan: { ...hasil.laporan, aksara, bahasa } };
}
export { aksaraBawaan };
/** Sama dengan bacaDokumenKitab, tetapi hasilnya bisa dipakai ulang: `err.kode === 'TANPA_PENANDA'` berarti berkas sah tetapi tanpa nomor halaman; ulangi dengan `{ virtual: true }`. */
export const bolehVirtual = (e) => e instanceof ErrorSyamilah && e.kode === 'TANPA_PENANDA';

async function bacaMentah({ nama = '', buffer, teks, virtual = false, halamanWord = false, halAwal = 1, bacaPdf = null, bukaPdf = null, onProgres, batal, ocr = null, kolom, paragraf }) {
  const ada = (re) => re.test(nama);
  const awal = Number.isInteger(halAwal) && halAwal >= 0 && halAwal <= 99999 ? halAwal : 1;
  const halAwalEksplisit = awal !== 1; // nilai bawaan 1 = admin tidak mengisi: nomor cetak boleh dibaca dari isi PDF (parsePdf)
  const teksBerkas = () => teks ?? new TextDecoder('utf-8').decode(buffer);
  if (ada(/\.pdf$/i)) {
    if (!buffer) throw new ErrorSyamilah('PDF_RUSAK', 'Isi berkas PDF tidak terbaca.');
    const h = await bacaPdfKitab({ nama, buffer, halAwal: awal, halAwalEksplisit, bacaPdf, bukaPdf, onProgres, batal, ocr, ...(kolom ? { kolom } : {}), ...(paragraf === undefined ? {} : { paragraf }) });
    return h; // h.format = 'pdf' atau 'pdf-ocr'
  }
  if (ada(/\.epub$/i)) {
    if (!buffer) throw new ErrorSyamilah('EPUB_RUSAK', 'Isi berkas EPUB tidak terbaca.');
    try { return await parseEpub(buffer, { halAwal: awal, virtual }); } catch (e) { throw tanpaPenanda(e); }
  }
  if (ada(/\.(x?html?)$/i)) { try { return parseHtml(teksBerkas(), { halAwal: awal, virtual }); } catch (e) { throw tanpaPenanda(e); } }
  if (ada(/\.json$/i)) return parseJson(teksBerkas());
  if (ada(/\.docx$/i)) {
    if (!buffer) throw new ErrorSyamilah('DOCX_RUSAK', 'Isi berkas .docx tidak terbaca.');
    const paragraf = await bacaDocx(buffer);
    try { return { ...parsePenandaSisip(paragraf, { jenis: 'syamilah-docx' }), format: 'docx-penanda-sisip' }; }
    catch (e) {
      if (bolehVirtual(e) && halamanWord && jumlahJedaHalaman(paragraf) >= 1) return parseDocxHalaman(paragraf, { halAwal: awal });
      if (virtual && bolehVirtual(e)) return parseDocxBebas(paragraf, { virtual: true, halAwal: awal });
      const er = tanpaPenanda(e);
      if (bolehVirtual(e)) er.jedaHalaman = jumlahJedaHalaman(paragraf); // UI menawarkan "pakai pemisah halaman Word" bila >= 2
      throw er;
    }
  }
  const isi = teksBerkas();
  try { return { ...parseSyamilah(isi), format: 'txt-syamilah' }; } catch (e) { if (!(e instanceof ErrorSyamilah) || e.kode !== 'TANPA_PENANDA') throw e; }
  try { return { ...parsePenandaSisip(paragrafDariTeks(isi), { jenis: 'teks-penanda' }), format: 'txt-penanda-sisip' }; }
  catch (e) { if (virtual && bolehVirtual(e)) return parseTeksBebas(paragrafDariTeks(isi), { virtual: true, halAwal: awal }); throw tanpaPenanda(e); }
}
