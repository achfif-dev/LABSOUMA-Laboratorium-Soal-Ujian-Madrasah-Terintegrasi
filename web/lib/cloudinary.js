// Menyimpan PDF asli kitab di Cloudinary (paket gratis) lewat unggah TANPA tanda tangan (unsigned upload preset). Sumber tunggal untuk browser dan server.
//
// Rancangan:
//  - Unggah berjalan di BROWSER admin langsung ke Cloudinary. Yang dibutuhkan hanya nama cloud dan nama upload preset: keduanya bukan rahasia
//    (diambil dari /api/cloudinary-client, mengikuti pola Client ID Google Drive). Tidak ada API secret di aplikasi ini.
//  - PDF TIDAK lewat Vercel (batas muatan fungsi Vercel Hobby 4,5 MB, dan tiap byte yang lewat fungsi memakai kuota).
//  - Server hanya menyimpan TAUTAN (url, publicId, ukuran, pemetaan halaman) di `kitab/{id}.berkasAsli`, setelah memvalidasi bahwa tautan itu milik cloud kita.
//  - Impor teks kitab tidak bergantung pada Cloudinary: bila unggah gagal, kitab tetap siap dibaca; PDF bisa diunggah ulang dari daftar kitab.
//
// Batas paket gratis (diperiksa 28 Nov 2026): berkas maksimal 10 MB (image maupun raw). Selain itu akun Free MEMBLOKIR pengiriman PDF secara bawaan;
// admin harus mencentang "Allow delivery of PDF and ZIP files" di Console > Settings > Security (lihat docs/CLOUDINARY.md).

export const BATAS_BYTE_GRATIS = 10 * 1024 * 1024; // 10 MB, dihitung Cloudinary dalam 1024*1024
export const MAKS_BAGIAN = 30;                       // satu kitab berjilid boleh punya beberapa PDF (satu per jilid)
export const MAKS_LANJUTAN = 2000;
export const MAKS_BYTE_SERVER = 100 * 1024 * 1024;   // plafon validasi server (akun berbayar punya batas lebih besar dari 10 MB)
export const RE_NAMA_CLOUD = /^[a-z0-9][a-z0-9_-]{1,59}$/i;
export const RE_NAMA_PRESET = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;

export class ErrorCloudinary extends Error {
  constructor(kode, pesan, status) { super(pesan); this.name = 'ErrorCloudinary'; this.kode = kode; this.status = status; }
}

const luputRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const megabita = (b) => (b / (1024 * 1024)).toLocaleString('id-ID', { maximumFractionDigits: 1 });

/** Pola tautan PDF yang sah untuk satu cloud: https://res.cloudinary.com/<cloud>/(image|raw)/upload/[v123/]<publicId>.pdf */
export function polaUrlPdf(cloudName) {
  if (typeof cloudName === 'string' && cloudName) {
    if (!RE_NAMA_CLOUD.test(cloudName)) throw new ErrorCloudinary('CLOUD_INVALID', 'Nama cloud Cloudinary tidak sah.');
    return new RegExp(`^https://res\\.cloudinary\\.com/${luputRegex(cloudName)}/(image|raw)/upload/(?:v\\d{1,12}/)?[A-Za-z0-9_\\-./]{1,300}\\.pdf$`, 'i');
  }
  // Nama cloud belum diatur di server: tetap hanya menerima host Cloudinary dan jalur unggahan, tidak host lain.
  return /^https:\/\/res\.cloudinary\.com\/[A-Za-z0-9_-]{2,60}\/(image|raw)\/upload\/(?:v\d{1,12}\/)?[A-Za-z0-9_\-./]{1,300}\.pdf$/i;
}

/** Periksa berkas pilihan pengguna SEBELUM diunggah. Melempar ErrorCloudinary berpesan Indonesia. */
export function periksaBerkasPdf(berkas, { batas = BATAS_BYTE_GRATIS } = {}) {
  if (!berkas || typeof berkas.name !== 'string') throw new ErrorCloudinary('BERKAS_KOSONG', 'Belum ada berkas yang dipilih.');
  if (!/\.pdf$/i.test(berkas.name)) throw new ErrorCloudinary('BUKAN_PDF', 'Hanya berkas .pdf yang bisa disimpan sebagai PDF asli.');
  if (berkas.type && berkas.type !== 'application/pdf') throw new ErrorCloudinary('BUKAN_PDF', 'Jenis berkas bukan PDF.');
  if (!(berkas.size > 0)) throw new ErrorCloudinary('BERKAS_KOSONG', 'Berkas kosong.');
  if (berkas.size > batas) {
    throw new ErrorCloudinary('PDF_TERLALU_BESAR', `PDF ini ${megabita(berkas.size)} MB, melebihi batas ${megabita(batas)} MB paket gratis Cloudinary. Kompres PDF-nya, atau pecah per jilid lalu impor tiap jilid dengan "tambah jilid". Impor teks tetap bisa dilakukan tanpa menyimpan PDF.`);
  }
  return true;
}

/** Nomor urutan halaman (seq) yang merupakan lanjutan pecahan halaman cetak panjang (potongan.ke > 1): tidak punya halaman PDF sendiri. */
export function lanjutanDariHalaman(halaman) {
  const hasil = [];
  for (const h of Array.isArray(halaman) ? halaman : []) if (h && h.potongan && h.potongan.ke > 1 && Number.isInteger(h.seq)) hasil.push(h.seq);
  return hasil.slice(0, MAKS_LANJUTAN);
}

/** Bagian (satu PDF) yang memuat urutan `seq`, atau null. `seqAwal` = jumlah halaman kitab yang mendahului bagian ini. */
export function pilihBagian(berkas, seq) {
  if (!Array.isArray(berkas) || !Number.isInteger(seq)) return null;
  return berkas.find((b) => seq > b.seqAwal && seq <= b.seqAwal + b.jumlahSeq) || null;
}

/** Halaman PDF (mulai 1) untuk urutan `seq` di bagian ini; null bila di luar bagian atau pemetaannya sudah basi. */
export function halamanPdfDariSeq(bagian, seq) {
  if (!bagian || !Number.isInteger(seq) || seq <= bagian.seqAwal || seq > bagian.seqAwal + bagian.jumlahSeq || bagian.pemetaanBasi) return null;
  const lanjutan = Array.isArray(bagian.lanjutan) ? bagian.lanjutan : [];
  const dilewati = lanjutan.filter((q) => q > bagian.seqAwal && q <= seq).length;
  const n = (bagian.halPdfAwal || 1) + (seq - bagian.seqAwal - 1) - dilewati;
  const maks = bagian.halamanPdf > 0 ? bagian.halamanPdf : Infinity;
  return Math.min(Math.max(1, n), maks);
}

/** Tautan buka-di-tab-baru: peramban desktop membuka PDF pada halaman itu lewat #page=N. Peramban seluler sering mengunduh dan mengabaikan #page. */
export function urlBukaPdf(berkas, seq) {
  const b = pilihBagian(berkas, seq) || (Array.isArray(berkas) && berkas.length === 1 ? berkas[0] : null);
  if (!b) return null;
  const n = halamanPdfDariSeq(b, seq);
  return { url: n ? `${b.url}#page=${n}` : b.url, halamanPdf: n, perkiraan: !!b.perkiraan, basi: !!b.pemetaanBasi, bagian: b };
}

/** Satu halaman PDF dirender Cloudinary menjadi gambar JPG (cocok untuk HP). Hanya PDF yang diunggah sebagai `image`; memakai kredit transformasi. */
export function urlGambarHalaman(bagian, seq, { lebar = 1400 } = {}) {
  const n = halamanPdfDariSeq(bagian, seq);
  if (!n || !bagian || bagian.resourceType !== 'image') return null;
  const w = Math.min(2400, Math.max(300, Math.round(lebar)));
  return bagian.url.replace('/image/upload/', `/image/upload/pg_${n},w_${w},q_auto/`).replace(/\.pdf$/i, '.jpg');
}

/** Pesan galat Cloudinary (bahasa Inggris) -> petunjuk tindakan untuk admin. */
export function pesanGalatCloudinary(status, pesan) {
  const p = String(pesan || '');
  if (/preset.*not found|Upload preset must be whitelisted|Unknown API key/i.test(p)) return 'Upload preset tidak ditemukan atau belum "Unsigned". Periksa CLOUDINARY_UPLOAD_PRESET dan pastikan Signing Mode preset = Unsigned.';
  if (/cloud.*(not found|name)/i.test(p) || status === 404) return 'Nama cloud tidak ditemukan. Periksa CLOUDINARY_CLOUD_NAME (ada di Dashboard Cloudinary).';
  if (/file size too large|too large/i.test(p) || status === 413) return 'Ukuran PDF melebihi batas akun Cloudinary (paket gratis 10 MB).';
  if (/format.*not allowed|not allowed.*format|Invalid (image|file)|unsupported/i.test(p)) return 'Format PDF ditolak preset. Buka preset > Allowed formats dan tambahkan "pdf", atau kosongkan daftar format.';
  if (/disabled|suspended|quota|limit/i.test(p) || status === 420 || status === 429) return 'Kuota atau batas laju akun Cloudinary tercapai. Coba lagi nanti atau periksa penggunaan di Dashboard.';
  if (status === 401 || status === 403) return 'Cloudinary menolak unggahan (tidak berwenang). Pastikan preset bertipe Unsigned dan akun tidak ditangguhkan.';
  return `Cloudinary menolak unggahan${p ? `: ${p}` : '.'}`;
}

/**
 * Unggah satu PDF ke Cloudinary dengan upload preset unsigned. Memakai XMLHttpRequest karena fetch tidak punya kemajuan unggah.
 * @param {object} o
 * @param {string} o.cloudName @param {string} o.uploadPreset @param {File|Blob} o.berkas
 * @param {string} [o.publicId] nama dasar berkas di Cloudinary (tanpa .pdf); dibersihkan @param {string} [o.folder] bila preset tidak menetapkan folder
 * @param {(p:{terkirim:number,total:number})=>void} [o.onProgres] @param {{batal?:boolean}} [o.kendali] isi `batal=true` untuk membatalkan
 * @param {Function} [o.XHR] pembuat XMLHttpRequest (untuk uji)
 * @returns {Promise<{url:string, publicId:string, bytes:number, halamanPdf:number|null, resourceType:string, versi:number|null}>}
 */
export function unggahPdf({ cloudName, uploadPreset, berkas, publicId = '', folder = '', onProgres = () => {}, kendali = null, XHR = (typeof XMLHttpRequest !== 'undefined' ? XMLHttpRequest : null) }) {
  return new Promise((selesai, gagal) => {
    if (!RE_NAMA_CLOUD.test(String(cloudName || ''))) return gagal(new ErrorCloudinary('CLOUD_INVALID', 'Nama cloud Cloudinary belum diatur di server (CLOUDINARY_CLOUD_NAME).'));
    if (!RE_NAMA_PRESET.test(String(uploadPreset || ''))) return gagal(new ErrorCloudinary('PRESET_INVALID', 'Upload preset Cloudinary belum diatur di server (CLOUDINARY_UPLOAD_PRESET).'));
    try { periksaBerkasPdf(berkas); } catch (e) { return gagal(e); }
    if (!XHR) return gagal(new ErrorCloudinary('TANPA_XHR', 'Peramban ini tidak mendukung unggah berkas.'));
    const fd = new FormData();
    fd.append('file', berkas);
    fd.append('upload_preset', uploadPreset);
    const dasar = String(publicId || '').toLowerCase().replace(/\.pdf$/i, '').replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
    if (dasar) fd.append('public_id', dasar);
    if (folder && /^[A-Za-z0-9_/-]{1,100}$/.test(folder)) fd.append('folder', folder);
    fd.append('tags', 'labsouma,kitab');
    const x = new XHR();
    x.open('POST', `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`);
    x.upload && (x.upload.onprogress = (e) => { if (e && e.lengthComputable) onProgres({ terkirim: e.loaded, total: e.total }); });
    x.onerror = () => gagal(new ErrorCloudinary('JARINGAN', 'Tidak bisa menghubungi Cloudinary. Periksa sambungan internet.'));
    x.onabort = () => gagal(new ErrorCloudinary('DIBATALKAN', 'Unggahan dibatalkan.'));
    x.ontimeout = () => gagal(new ErrorCloudinary('JARINGAN', 'Unggahan ke Cloudinary kehabisan waktu.'));
    x.onload = () => {
      let j = null;
      try { j = JSON.parse(x.responseText); } catch { /* bukan JSON */ }
      if (x.status >= 200 && x.status < 300 && j && typeof j.secure_url === 'string') {
        const url = j.secure_url;
        if (!polaUrlPdf(cloudName).test(url)) return gagal(new ErrorCloudinary('URL_ANEH', 'Cloudinary membalas dengan tautan yang bukan PDF di cloud ini. Pastikan preset mengizinkan format pdf.'));
        return selesai({ url, publicId: String(j.public_id || ''), bytes: Number(j.bytes) || berkas.size, halamanPdf: Number.isInteger(j.pages) && j.pages > 0 ? j.pages : null, resourceType: j.resource_type === 'raw' ? 'raw' : 'image', versi: Number.isInteger(j.version) ? j.version : null });
      }
      return gagal(new ErrorCloudinary('DITOLAK', pesanGalatCloudinary(x.status, j && j.error && j.error.message), x.status));
    };
    if (kendali) kendali.batal = () => x.abort();
    x.send(fd);
  });
}

/** Bagian berkasAsli (bentuk yang dikirim ke server) dari hasil unggah + pemetaan halaman. */
export function susunBagian({ hasilUnggah, nama = '', seqAwal = 0, jumlahSeq, halPdfAwal = 1, lanjutan = [], perkiraan = false }) {
  return {
    url: hasilUnggah.url, publicId: hasilUnggah.publicId, bytes: hasilUnggah.bytes, halamanPdf: hasilUnggah.halamanPdf, resourceType: hasilUnggah.resourceType, versi: hasilUnggah.versi,
    nama: String(nama || '').slice(0, 200), seqAwal, jumlahSeq, halPdfAwal, lanjutan: lanjutan.slice(0, MAKS_LANJUTAN), perkiraan: !!perkiraan,
  };
}
