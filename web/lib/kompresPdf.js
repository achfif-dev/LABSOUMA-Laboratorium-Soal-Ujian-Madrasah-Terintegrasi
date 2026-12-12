// Memperkecil PDF kitab yang melebihi batas Cloudinary paket gratis (10 MB) SEBELUM diunggah. Berjalan sepenuhnya di peramban (tanpa server).
//
// Cara kerja: tiap halaman dirender (pdf.js) lalu disimpan sebagai gambar JPEG, dan semuanya dirangkai ulang menjadi PDF baru. Jumlah dan urutan halaman SAMA,
// jadi pemetaan halaman kitab -> halaman PDF tidak berubah. Resolusi dan mutu diturunkan bertahap (PRESET) sampai perkiraan ukuran muat; bila di tengah jalan
// ternyata melenceng, proses mengulang dengan preset berikutnya. Konsekuensi: teks di dalam PDF HASIL tidak bisa diseleksi/dicari (PDF jadi gambar halaman).
// Teks kitab di aplikasi (hasil impor) tidak terpengaruh, dan berkas asli di perangkat tidak diubah.
import { ErrorCloudinary, BATAS_BYTE_GRATIS } from './cloudinary.js';
import { muatPdfjs } from './bacaPdf.js';

export const MAKS_BYTE_ASAL = 100 * 1024 * 1024;     // PDF yang mau dikompres: maksimal 100 MB (memori ponsel)
export const MAKS_HALAMAN_KOMPRES = 3000;
export const TARGET_BYTE = Math.floor(BATAS_BYTE_GRATIS * 0.93); // sisakan ruang untuk struktur PDF dan selisih perkiraan
// Dari paling tajam ke paling kecil. `lebar` = lebar halaman hasil (piksel); `abuAbu` membuang warna (pindaian kitab umumnya hitam-putih).
export const PRESET = [
  { lebar: 1500, mutu: 0.74, abuAbu: false },
  { lebar: 1300, mutu: 0.66, abuAbu: false },
  { lebar: 1150, mutu: 0.6, abuAbu: true },
  { lebar: 1000, mutu: 0.52, abuAbu: true },
  { lebar: 850, mutu: 0.46, abuAbu: true },
  { lebar: 720, mutu: 0.4, abuAbu: true },
];
const SAMPEL = 5;          // halaman yang dirender untuk memperkirakan ukuran tiap preset
const OVERHEAD_HALAMAN = 450; // byte struktur PDF per halaman (perkiraan)

export const perluKompres = (ukuran, batas = BATAS_BYTE_GRATIS) => ukuran > batas;

/** Proyeksi ukuran akhir dari `terkumpul` byte untuk `selesai` halaman pertama, dari `total` halaman. */
export const proyeksiBytes = (terkumpul, selesai, total) => (selesai > 0 ? Math.round((terkumpul / selesai) * total) + total * OVERHEAD_HALAMAN : 0);

/** Indeks halaman (1-based) yang tersebar merata untuk sampel, menghindari sampul (halaman pertama). */
export function indeksSampel(total, banyak = SAMPEL) {
  const k = Math.min(banyak, total); const hasil = [];
  for (let i = 0; i < k; i++) { const n = Math.min(total, Math.max(1, Math.floor(((i + 0.5) / k) * total) + 1)); if (!hasil.includes(n)) hasil.push(n); }
  return hasil;
}

/**
 * Rangkai PDF dari gambar JPEG, satu gambar per halaman.
 * @param {{jpeg:Uint8Array, w:number, h:number, lebarPt:number, tinggiPt:number}[]} halaman  w/h = piksel gambar; lebarPt/tinggiPt = ukuran halaman (poin PDF)
 * @returns {{bagian:Uint8Array[], panjang:number}} potongan byte berurutan (bungkus dengan new Blob(bagian))
 */
export function susunPdfDariJpeg(halaman) {
  if (!Array.isArray(halaman) || !halaman.length) throw new ErrorCloudinary('KOMPRES_GAGAL', 'Tidak ada halaman untuk disusun menjadi PDF.');
  const enc = new TextEncoder(); const bagian = []; const offset = []; let pos = 0;
  const tulis = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; bagian.push(b); pos += b.length; };
  const mulaiObj = (no) => { offset[no] = pos; tulis(`${no} 0 obj\n`); };
  const n = halaman.length; const noHal = (i) => 3 + i * 3;
  tulis('%PDF-1.4\n'); tulis(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  mulaiObj(1); tulis('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  mulaiObj(2); tulis(`<< /Type /Pages /Count ${n} /Kids [${halaman.map((_, i) => `${noHal(i)} 0 R`).join(' ')}] >>\nendobj\n`);
  const f = (x) => (Math.round(x * 100) / 100).toString();
  halaman.forEach((h, i) => {
    const p = noHal(i); const W = f(h.lebarPt); const H = f(h.tinggiPt);
    mulaiObj(p); tulis(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>\nendobj\n`);
    const isi = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    mulaiObj(p + 1); tulis(`<< /Length ${isi.length} >>\nstream\n${isi}\nendstream\nendobj\n`);
    mulaiObj(p + 2); tulis(`<< /Type /XObject /Subtype /Image /Width ${h.w} /Height ${h.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${h.jpeg.length} >>\nstream\n`);
    tulis(h.jpeg); tulis('\nendstream\nendobj\n');
  });
  const total = 3 + n * 3; const xref = pos;
  let tabel = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let no = 1; no < total; no++) tabel += `${String(offset[no]).padStart(10, '0')} 00000 n \n`;
  tulis(`${tabel}trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return { bagian, panjang: pos };
}

const keAbuAbu = (d) => { for (let i = 0; i < d.length; i += 4) { const y = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8; d[i] = d[i + 1] = d[i + 2] = y; } };

async function renderJpeg(doc, nomor, p, kanvas) {
  const hal = await doc.getPage(nomor);
  try {
    const dasar = hal.getViewport({ scale: 1 });
    const vp = hal.getViewport({ scale: Math.min(3, Math.max(0.3, p.lebar / dasar.width)) });
    kanvas.width = Math.ceil(vp.width); kanvas.height = Math.ceil(vp.height);
    const ctx = kanvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, kanvas.width, kanvas.height);
    await hal.render({ canvasContext: ctx, viewport: vp }).promise;
    if (p.abuAbu) { try { const g = ctx.getImageData(0, 0, kanvas.width, kanvas.height); keAbuAbu(g.data); ctx.putImageData(g, 0, 0); } catch { /* memori kurang: tetap berwarna */ } }
    const blob = await new Promise((r) => kanvas.toBlob(r, 'image/jpeg', p.mutu));
    if (!blob) throw new ErrorCloudinary('KOMPRES_GAGAL', `Halaman PDF ke-${nomor} gagal dijadikan gambar (memori peramban kurang?).`);
    return { jpeg: new Uint8Array(await blob.arrayBuffer()), w: kanvas.width, h: kanvas.height, lebarPt: dasar.width, tinggiPt: dasar.height };
  } finally { try { hal.cleanup(); } catch { /* abaikan */ } }
}

/**
 * Kompres PDF supaya muat di `batas` byte.
 * @param {File|Blob} berkas @param {{batas?:number, target?:number, onProgres?:(p:{tahap:string,persen:number,preset:number})=>void, batal?:()=>boolean, pustaka?:object}} [o]
 * @returns {Promise<{berkas:File, asal:number, hasil:number, halaman:number, preset:number, lebar:number}>}
 */
export async function kompresPdf(berkas, { batas = BATAS_BYTE_GRATIS, target = TARGET_BYTE, onProgres = () => {}, batal = () => false, pustaka = null } = {}) {
  if (!berkas || !(berkas.size > 0)) throw new ErrorCloudinary('BERKAS_KOSONG', 'Berkas kosong.');
  if (berkas.size > MAKS_BYTE_ASAL) throw new ErrorCloudinary('PDF_TERLALU_BESAR', `PDF ini terlalu besar untuk dikompres di peramban (maksimal ${Math.round(MAKS_BYTE_ASAL / 1048576)} MB). Pecah per jilid lalu unggah tiap jilid.`);
  const cek = () => { if (batal()) throw new ErrorCloudinary('DIBATALKAN', 'Pengompresan dibatalkan.'); };
  let doc; let kanvas;
  try {
    const lib = pustaka || await muatPdfjs();
    const buf = await berkas.arrayBuffer(); cek();
    try { doc = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise; }
    catch (e) { throw new ErrorCloudinary('PDF_RUSAK', e && e.name === 'PasswordException' ? 'PDF dilindungi kata sandi, tidak bisa dikompres.' : 'PDF tidak bisa dibuka untuk dikompres (rusak?).'); }
    const n = doc.numPages;
    if (n > MAKS_HALAMAN_KOMPRES) throw new ErrorCloudinary('PDF_TERLALU_BESAR', `PDF berisi ${n} halaman (maksimal ${MAKS_HALAMAN_KOMPRES}). Pecah per jilid.`);
    kanvas = document.createElement('canvas');

    // 1) Perkirakan ukuran tiap preset dari beberapa halaman contoh; mulai dari yang tertajam yang masih muat.
    let pi = PRESET.length - 1;
    const contoh = indeksSampel(n);
    for (let k = 0; k < PRESET.length; k++) {
      let jumlah = 0;
      for (const no of contoh) { cek(); jumlah += (await renderJpeg(doc, no, PRESET[k], kanvas)).jpeg.length; }
      onProgres({ tahap: 'perkiraan', persen: Math.round(((k + 1) / PRESET.length) * 100), preset: k });
      if (proyeksiBytes(jumlah, contoh.length, n) <= target) { pi = k; break; }
    }

    // 2) Kompres semua halaman; bila proyeksi melenceng jauh, ulang dengan preset yang lebih kecil.
    for (;;) {
      const p = PRESET[pi]; const hal = []; let byte = 0; let ulang = false;
      const cekDi = Math.min(n, Math.max(8, Math.ceil(n / 5)));
      for (let no = 1; no <= n; no++) {
        cek();
        const r = await renderJpeg(doc, no, p, kanvas); hal.push(r); byte += r.jpeg.length;
        onProgres({ tahap: 'kompres', persen: Math.round((no / n) * 100), preset: pi });
        if (no === cekDi && no < n && proyeksiBytes(byte, no, n) > target * 1.05) {
          if (pi < PRESET.length - 1) { pi++; ulang = true; break; }
          if (proyeksiBytes(byte, no, n) > batas * 1.15) throw new ErrorCloudinary('KOMPRES_GAGAL', `Walau sudah diperkecil sampai batas terendah, PDF ini masih jauh di atas ${Math.round(batas / 1048576)} MB (${n} halaman). Pecah per jilid lalu unggah tiap jilid.`);
        }
      }
      if (ulang) continue;
      const { bagian } = susunPdfDariJpeg(hal);
      const nama = String(berkas.name || 'kitab.pdf').replace(/\.pdf$/i, '') + '-kompres.pdf';
      const file = new File(bagian, nama, { type: 'application/pdf' });
      if (file.size > batas) throw new ErrorCloudinary('KOMPRES_GAGAL', `Setelah dikompres PDF masih ${(file.size / 1048576).toFixed(1)} MB (batas ${Math.round(batas / 1048576)} MB). Pecah per jilid lalu unggah tiap jilid.`);
      return { berkas: file, asal: berkas.size, hasil: file.size, halaman: n, preset: pi, lebar: p.lebar };
    }
  } finally {
    if (kanvas) { kanvas.width = 0; kanvas.height = 0; }
    if (doc) { try { doc.destroy(); } catch { /* abaikan */ } }
  }
}
