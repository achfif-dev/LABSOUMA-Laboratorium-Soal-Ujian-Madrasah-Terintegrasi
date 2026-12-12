import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Upload, Loader2, RefreshCw, Eye, EyeOff, AlertTriangle, Check, Pencil, Trash2 } from 'lucide-react';
import { bacaDokumenKitab, bolehVirtual, FORMAT_LABEL } from './lib/dokumenKitab.js';
import { bukaSimpananOcr, kunciBerkas } from './lib/simpananOcr.js';
import { KONKUREN_OCR_TERATUR, MAKS_PER_MENIT_OCR } from './lib/ocrPdf.js';
import { slugKitab, isianAwal, peringatanPratinjau, peringatanDuplikat, isianSiap, jalankanImpor, PILIHAN_BAHASA, nilaiBahasa, bahasaDariNilai } from './lib/imporKitab.js';
import { tampilanTeks, bahasaKitab, LABEL_BAHASA } from './lib/bahasa.js';
import IndeksGlobalPanel from './IndeksGlobalPanel.jsx';
import { STATUS_OTORITAS, LABEL_STATUS, AKIDAH, LABEL_AKIDAH, MAKS_CATATAN, normalOtoritas } from './lib/otoritas.js';
import { unggahPdf, periksaBerkasPdf, lanjutanDariHalaman, susunBagian, ErrorCloudinary, BATAS_BYTE_GRATIS } from './lib/cloudinary.js';
import { kompresPdf, perluKompres, MAKS_BYTE_ASAL } from './lib/kompresPdf.js';

// Impor perpustakaan kitab/buku dari banyak sumber (Arab maupun berhuruf Latin, mis. Indonesia/Jawa/Inggris; Pegon/Jawi tampil kanan ke kiri): .txt/.docx ekspor Syamilah, .docx/.txt/.html/.epub dengan penanda halaman, PDF berlapis teks, JSON halaman,
// atau berkas tanpa penanda sama sekali (halaman dibagi otomatis dan ditandai virtual). Admin saja. Berkas diparse di perangkat; yang dikirim ke server hanya
// halaman hasil parse (bukan berkas mentah). `Btn`, `ErrorBox`, `callApi`, `apiErr` dioper dari App.jsx (menghindari impor melingkar).
const STATUS = { siap: 'Siap', mengimpor: 'Belum selesai' };
const mb = (b) => (b / 1048576).toFixed(1).replace('.', ',');
const HAK = { 'belum-dicek': 'Hak cipta: belum dicek', 'domain-publik': 'Domain publik', izin: 'Berizin' };

// Jenis tulisan halaman untuk OCR AI: menentukan petunjuk yang diberikan ke AI dan pemeriksaan hasilnya.
const FIELD = 'mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2';
const MAZHAB_PILIHAN = [['', 'Tidak ditentukan'], ['syafii', "Syafi'i"], ['hanafi', 'Hanafi'], ['maliki', 'Maliki'], ['hanbali', 'Hanbali']];
const HAK_PILIHAN = [['belum-dicek', 'Belum dicek'], ['domain-publik', 'Domain publik'], ['izin', 'Berizin']];

// Sunting data kitab tanpa menyentuh halaman: judul, nama Latin, pengarang, wafat, fan, mazhab, edisi, hak cipta. ID, bahasa, aksara, dan isi tidak bisa diubah di sini.
function FormUbahKitab({ k, Btn, onSimpan, onBatal, sibuk }) {
  const [f, setF] = useState({
    judul: k.judul || '', judulLatin: k.judulLatin || '', pengarang: k.pengarang || '', wafatH: k.wafatH == null ? '' : String(k.wafatH), fan: k.fan || '', mazhab: k.mazhab || '',
    penerbit: (k.edisi && k.edisi.penerbit) || '', muhaqqiq: (k.edisi && k.edisi.muhaqqiq) || '', cetakan: (k.edisi && k.edisi.cetakan) || '',
    hakCipta: k.hakCipta || 'belum-dicek', hakCiptaCatatan: k.hakCiptaCatatan || '',
  });
  const u = (p) => setF((x) => ({ ...x, ...p }));
  const wafat = f.wafatH.trim() === '' ? null : Number(f.wafatH);
  const wafatSah = wafat === null || (Number.isInteger(wafat) && wafat >= 1 && wafat <= 2000);
  const siap = f.judul.trim() && f.judulLatin.trim() && wafatSah;
  const kirim = () => onSimpan({
    judul: f.judul.trim(), judulLatin: f.judulLatin.trim(), pengarang: f.pengarang.trim(), wafatH: wafat, fan: f.fan.trim(), mazhab: f.mazhab,
    edisi: { penerbit: f.penerbit.trim(), muhaqqiq: f.muhaqqiq.trim(), cetakan: f.cetakan.trim() }, hakCipta: { status: f.hakCipta, catatan: f.hakCiptaCatatan.trim() },
  });
  const namaBerubah = f.judulLatin.trim() !== (k.judulLatin || '');
  return (
    <div className="w-full space-y-3 rounded-xl border border-line bg-soft p-3">
      <p className="text-sm font-semibold">Sunting data kitab <span className="font-normal text-mute">· {k.id}</span></p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm"><span className="font-semibold">Judul (tulisan asli) *</span><input className={FIELD} value={f.judul} maxLength={300} onChange={(e) => u({ judul: e.target.value })} /></label>
        <label className="text-sm"><span className="font-semibold">Nama kitab (Latin) *</span><input className={FIELD} value={f.judulLatin} maxLength={150} onChange={(e) => u({ judulLatin: e.target.value })} /></label>
        <label className="text-sm"><span className="font-semibold">Mushannif / pengarang</span><input className={FIELD} value={f.pengarang} maxLength={400} onChange={(e) => u({ pengarang: e.target.value })} /></label>
        <label className="text-sm"><span className="font-semibold">Tahun wafat (H)</span><input className={FIELD} inputMode="numeric" value={f.wafatH} maxLength={4} onChange={(e) => u({ wafatH: e.target.value.replace(/\D/g, '') })} placeholder="mis. 987" /></label>
        <label className="text-sm"><span className="font-semibold">Fan</span><input className={FIELD} value={f.fan} maxLength={80} onChange={(e) => u({ fan: e.target.value })} /></label>
        <label className="text-sm"><span className="font-semibold">Mazhab</span><select className={FIELD} value={f.mazhab} onChange={(e) => u({ mazhab: e.target.value })}>{MAZHAB_PILIHAN.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="text-sm"><span className="font-semibold">Penerbit</span><input className={FIELD} value={f.penerbit} maxLength={400} onChange={(e) => u({ penerbit: e.target.value })} /></label>
        <label className="text-sm"><span className="font-semibold">Muhaqqiq</span><input className={FIELD} value={f.muhaqqiq} maxLength={400} onChange={(e) => u({ muhaqqiq: e.target.value })} /></label>
        <label className="text-sm"><span className="font-semibold">Cetakan</span><input className={FIELD} value={f.cetakan} maxLength={400} onChange={(e) => u({ cetakan: e.target.value })} /></label>
        <label className="text-sm"><span className="font-semibold">Status hak cipta</span><select className={FIELD} value={f.hakCipta} onChange={(e) => u({ hakCipta: e.target.value })}>{HAK_PILIHAN.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="text-sm sm:col-span-2"><span className="font-semibold">Catatan hak cipta</span><input className={FIELD} value={f.hakCiptaCatatan} maxLength={600} onChange={(e) => u({ hakCiptaCatatan: e.target.value })} /></label>
      </div>
      {namaBerubah && <p role="alert" className="rounded-xl bg-warn-bg px-3 py-2 text-xs text-warn">Nama Latin berubah. Soal lama tetap memakai nama lama. Bila Konfigurasi punya katalog kitab dengan nama lama, samakan juga namanya di sana supaya batas materi (cakupan) tetap berlaku.</p>}
      <div className="flex flex-wrap gap-2">
        <Btn kind="primary" onClick={kirim} disabled={!siap || sibuk}>{sibuk ? <Loader2 size={15} className="spin" /> : <Check size={15} />}Simpan perubahan</Btn>
        <Btn kind="ghost" onClick={onBatal} disabled={sibuk}>Batal</Btn>
      </div>
    </div>);
}

function PilihAksaraOcr({ nilai, ubah }) {
  return (
    <label className="mt-2 flex flex-wrap items-center gap-2 text-xs">Jenis tulisan halaman:
      <select className="rounded-lg border border-line bg-surface px-2 py-1 text-sm text-ink" value={nilai} onChange={(e) => ubah(e.target.value)}>
        <option value="arab">Arab (kitab kuning)</option><option value="latin">Latin (Indonesia, Jawa, Sunda, Melayu, Inggris)</option><option value="pegon">Pegon / Jawi (aksara Arab, bahasa daerah)</option>
      </select>
    </label>
  );
}

export default function KitabImpor({ Btn, ErrorBox, callApi, apiErr, toast }) {
  const [daftar, setDaftar] = useState(null);
  const [sisa, setSisa] = useState(null);          // ID kitab yang induknya sudah dihapus (mis. lewat console) tetapi halamannya masih tersimpan
  const [disunting, setDisunting] = useState('');   // id kitab yang formnya terbuka
  const [sibukKitab, setSibukKitab] = useState('');  // id kitab yang sedang disimpan atau dihapus
  const [errDaftar, setErrDaftar] = useState(null);
  const [berkas, setBerkas] = useState('');
  const [hasil, setHasil] = useState(null);
  const [errParse, setErrParse] = useState('');
  const [isian, setIsian] = useState(null);
  const [idManual, setIdManual] = useState(false);
  const [progres, setProgres] = useState(null);
  const [errImpor, setErrImpor] = useState(null);
  const batalRef = useRef(false);
  const berkasRef = useRef(null);            // berkas terakhir dipilih, supaya bisa dibaca ulang (nomor awal diganti, atau mode halaman virtual)
  const [halAwal, setHalAwal] = useState('1');
  const [tawarVirtual, setTawarVirtual] = useState(false);
  const simpananRef = useRef(null); // titik simpan OCR berkas yang sedang diproses
  const [tawarHalamanWord, setTawarHalamanWord] = useState(0);   // jumlah pemisah halaman Word bila .docx tanpa penanda tetapi berhalaman
  const [membaca, setMembaca] = useState('');
  const [progresBaca, setProgresBaca] = useState(null);  // { tahap: 'teks' | 'ocr', n, total } selama PDF dibaca
  const [tawarOcr, setTawarOcr] = useState(null);        // jumlah halaman PDF tanpa teks bila seluruh PDF ternyata pindai
  const batalBacaRef = useRef(false);
  const [aksaraOcr, setAksaraOcr] = useState('arab');   // jenis tulisan halaman yang dibaca OCR: arab | latin | pegon
  const [urutLihat, setUrutLihat] = useState(1);   // halaman yang ditampilkan di pratinjau (urutan, bukan nomor cetak)
  const [cfgCld, setCfgCld] = useState(null);          // { siap, cloudName, uploadPreset, folder } dari /api/cloudinary-client; null = belum dimuat
  const [simpanPdf, setSimpanPdf] = useState(true);    // simpan juga PDF aslinya ke Cloudinary setelah impor teks selesai
  const [unggahStatus, setUnggahStatus] = useState(null); // { id, teks, persen, galat } unggahan PDF yang sedang atau baru saja berjalan
  const kendaliUnggahRef = useRef({});
  const sibuk = !!progres && progres.tahap !== 'gagal';

  // `segarkanBaca`: tombol Segarkan juga membuang ringkasan daftar kitab di server, supaya pembaca ikut melihat perubahan yang dibuat di luar aplikasi (mis. hapus lewat Firebase console). `cariSisa`: cari sisa kitab yang induknya sudah terhapus.
  const muatDaftar = async ({ segarkan = false, cariSisa = false } = {}) => {
    try {
      const r = await callApi('/api/kitab', { aksi: 'impor-daftar', ...(segarkan ? { segarkanBaca: true } : {}), ...(cariSisa ? { cariSisa: true } : {}) });
      setDaftar(r.kitab); setErrDaftar(null);
      if (cariSisa) { setSisa(r.sisa || []); if (!(r.sisa || []).length) toast('Tidak ada sisa kitab terhapus.'); }
    }
    catch (e) { setErrDaftar(apiErr(e)); }
  };
  useEffect(() => { muatDaftar(); }, []);
  useEffect(() => { callApi('/api/cloudinary-client', {}).then((r) => setCfgCld(r || { siap: false })).catch(() => setCfgCld({ siap: false })); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const baca = async (f, { virtual = false, ocr = false, kolom = 'auto', halamanWord = false } = {}) => {
    setErrParse(''); setHasil(null); setIsian(null); setProgres(null); setErrImpor(null); setIdManual(false); setTawarVirtual(false); setTawarHalamanWord(0); setTawarOcr(null);
    batalBacaRef.current = false; setProgresBaca(null);
    setMembaca(/\.pdf$/i.test(f.name) ? 'Membaca PDF...' : 'Membaca berkas...');
    try {
      const n = parseInt(halAwal, 10);
      const simpanan = ocr ? await bukaSimpananOcr(kunciBerkas(f, aksaraOcr)) : null; // titik simpan OCR: tab mati atau kuota habis tidak menghanguskan halaman yang sudah terbaca
      simpananRef.current = simpanan;
      const h = await bacaDokumenKitab({
        nama: f.name, buffer: await f.arrayBuffer(), virtual, halamanWord, halAwal: Number.isInteger(n) ? n : 1,
        onProgres: setProgresBaca, batal: () => batalBacaRef.current, kolom,
        ocr: ocr ? { mode: 'perlu', simpanan, konkuren: KONKUREN_OCR_TERATUR, maksPerMenit: MAKS_PER_MENIT_OCR, panggil: (gambar) => callApi('/api/kitab', { aksi: 'impor-ocr', gambar, aksara: aksaraOcr }) } : null, // OCR AI hanya atas permintaan admin: satu panggilan AI per halaman
      });
      setBerkas(f.name); setHasil(h); setIsian(isianAwal(h)); setUrutLihat(1);
    } catch (er) {
      setErrParse(er && er.message ? er.message : 'Berkas tidak bisa dibaca.'); setTawarVirtual(bolehVirtual(er)); setTawarHalamanWord(er && er.jedaHalaman >= 2 ? er.jedaHalaman + 1 : 0);
      setTawarOcr(er && er.kode === 'PDF_TANPA_TEKS' ? (er.halamanPerluOcr || 0) : null);
    }
    finally { setMembaca(''); setProgresBaca(null); }
  };
  const pilihBerkas = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    berkasRef.current = f; setBerkas(f.name);
    await baca(f);
  };

  const ubah = (p) => setIsian((s) => {
    const n = { ...s, ...p };
    if ('judulLatin' in p && !idManual) n.kitabId = slugKitab(p.judulLatin);
    return n;
  });

  // PDF asli di Cloudinary (paket gratis, unggah unsigned dari browser: docs/CLOUDINARY.md). Dijalankan SESUDAH impor teks selesai dan tidak pernah membatalkannya:
  // bila gagal, kitab tetap siap dan PDF bisa diunggah lagi dari daftar kitab.
  const cloudSiap = !!(cfgCld && cfgCld.siap);
  const simpanPdfAsli = async ({ file, kitabId, seqAwal = 0, jumlahSeq, halPdfAwal = 1, lanjutan = [], perkiraan = false }) => {
    kendaliUnggahRef.current = {};
    setUnggahStatus({ id: kitabId, teks: 'Mengunggah PDF ke Cloudinary...', persen: 0, galat: false });
    try {
      // PDF di atas 10 MB dikompres dulu di peramban (halaman dijadikan gambar; jumlah dan urutan halaman tetap). Berkas di perangkat tidak diubah.
      let kirim = file; let dikompres = null;
      if (perluKompres(file.size)) {
        const kd = kendaliUnggahRef.current; kd.batal = () => { kd.dihentikan = true; };
        setUnggahStatus({ id: kitabId, teks: `Mengompres PDF ${mb(file.size)} MB agar muat 10 MB (beberapa menit untuk kitab tebal; jangan tutup halaman)...`, persen: 0, galat: false });
        dikompres = await kompresPdf(file, {
          batal: () => !!kd.dihentikan,
          onProgres: (p) => setUnggahStatus((x) => (x ? { ...x, teks: p.tahap === 'perkiraan' ? `Memilih mutu kompresi untuk PDF ${mb(file.size)} MB...` : `Mengompres PDF ${mb(file.size)} MB (halaman demi halaman)...`, persen: p.tahap === 'perkiraan' ? 0 : p.persen } : x)),
        });
        kirim = dikompres.berkas; kendaliUnggahRef.current = {};
        setUnggahStatus({ id: kitabId, teks: `Mengunggah PDF ke Cloudinary (${mb(kirim.size)} MB)...`, persen: 0, galat: false });
      }
      const h = await unggahPdf({
        cloudName: cfgCld.cloudName, uploadPreset: cfgCld.uploadPreset, folder: cfgCld.folder, berkas: kirim, kendali: kendaliUnggahRef.current,
        publicId: `${kitabId}${seqAwal ? `-${seqAwal}` : ''}-${Date.now().toString(36)}`,
        onProgres: (p) => setUnggahStatus((x) => (x ? { ...x, persen: p.total ? Math.round((p.terkirim / p.total) * 100) : 0 } : x)),
      });
      setUnggahStatus((x) => (x ? { ...x, teks: 'Menautkan PDF ke kitab...', persen: 100 } : x));
      await callApi('/api/kitab', { aksi: 'impor-berkas', kitabId, berkas: susunBagian({ hasilUnggah: h, nama: file.name, seqAwal, jumlahSeq: Math.max(1, jumlahSeq), halPdfAwal, lanjutan, perkiraan }) });
      setUnggahStatus(null); toast(dikompres ? `PDF asli tersimpan di Cloudinary: dikompres dari ${mb(dikompres.asal)} MB menjadi ${mb(h.bytes)} MB (lebar halaman ${dikompres.lebar} px).` : `PDF asli tersimpan di Cloudinary (${mb(h.bytes)} MB).`);
      await muatDaftar({ segarkan: true });
      return true;
    } catch (e) {
      const pesan = e instanceof ErrorCloudinary ? e.message : ((apiErr(e) || {}).message || (e && e.message) || 'PDF gagal disimpan.');
      setUnggahStatus({ id: kitabId, teks: pesan, persen: 0, galat: true });
      return false;
    }
  };
  // Unggah PDF untuk kitab yang SUDAH diimpor (mis. kitab lama yang PDF-nya dulu tidak disimpan). Pemetaan halaman PDF bersifat perkiraan: urutan = halaman PDF + selisih.
  const pilihPdfUntukKitab = async (k, e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { periksaBerkasPdf(f, { batas: MAKS_BYTE_ASAL }); } catch (er) { toast(er.message.replace(/Kompres PDF-nya, atau pecah/, 'Pecah')); return; }
    let seqAwal = 0;
    if ((k.jumlahJuz || 1) > 1) {
      const aw = window.prompt('Kitab ini berjilid. Berapa halaman (urutan) kitab yang mendahului PDF ini?\n0 = PDF ini jilid pertama / memuat kitab dari awal. Untuk jilid kedua yang menyambung 400 halaman sebelumnya, isi 400.', '0');
      if (aw === null) return;
      seqAwal = Number.parseInt(aw, 10);
      if (!Number.isInteger(seqAwal) || seqAwal < 0 || seqAwal >= k.jumlahHalaman) { toast('Angka tidak sah.'); return; }
    }
    const awPdf = window.prompt('Halaman PDF yang memuat halaman urutan pertama bagian ini? Biasanya 1; isi 3 bila dua halaman pertama PDF hanya sampul.', '1');
    if (awPdf === null) return;
    const halPdfAwal = Number.parseInt(awPdf, 10);
    if (!Number.isInteger(halPdfAwal) || halPdfAwal < 1) { toast('Angka tidak sah.'); return; }
    await simpanPdfAsli({ file: f, kitabId: k.id, seqAwal, jumlahSeq: k.jumlahHalaman - seqAwal, halPdfAwal, perkiraan: true });
  };
  const lepasPdf = async (k) => {
    if (!window.confirm(`Lepas tautan PDF asli "${k.judulLatin}" dari kitab ini? Berkasnya di Cloudinary TIDAK ikut terhapus (hapus manual di Media Library bila perlu).`)) return;
    try {
      const r = await callApi('/api/kitab', { aksi: 'impor-berkas', kitabId: k.id, lepas: true });
      await muatDaftar({ segarkan: true });
      toast(`Tautan PDF dilepas.${(r.dilepas || []).length ? ` Berkas masih ada di Cloudinary: ${r.dilepas.map((x) => x.publicId || x.url).join(', ')}` : ''}`);
    } catch (er) { toast((apiErr(er) || {}).message || 'Gagal melepas tautan PDF.'); }
  };

  const impor = async () => {
    const dariBerkas = berkasRef.current; // diambil sekarang: setelah impor, layar direset
    const pakaiPdf = cloudSiap && simpanPdf && !!dariBerkas && /\.pdf$/i.test(dariBerkas.name) && dariBerkas.size <= MAKS_BYTE_ASAL;
    const seqAwalPdf = isian.tambah ? (((daftar || []).find((x) => x.id === isian.kitabId) || {}).jumlahHalaman || 0) : 0; // jilid tambahan: urutannya menyambung kitab yang ada
    const jumlahSeqPdf = hasil.halaman.length; const lanjutanPdf = lanjutanDariHalaman(hasil.halaman).map((q) => q + seqAwalPdf); const kitabIdPdf = isian.kitabId;
    batalRef.current = false; setErrImpor(null); setProgres({ tahap: 'mulai', tertulis: 0, total: hasil.halaman.length });
    try {
      const r = await jalankanImpor({ panggil: (b) => callApi('/api/kitab', b), hasil, isian, onProgres: setProgres, batal: () => batalRef.current });
      if (r.dibatalkan) { setProgres(null); toast(`Dibatalkan setelah ${r.tertulis} halaman. Pilih berkas yang sama lagi dan centang "lanjutkan" untuk meneruskan (kitab yang sudah siap tidak berubah).`); }
      else { setProgres(null); setHasil(null); setIsian(null); setBerkas(''); if (simpananRef.current) { simpananRef.current.hapus(); simpananRef.current = null; } toast(`Selesai: ${r.selesai.jumlah} halaman diimpor dan kitab aktif.`); if (pakaiPdf) await simpanPdfAsli({ file: dariBerkas, kitabId: kitabIdPdf, seqAwal: seqAwalPdf, jumlahSeq: jumlahSeqPdf, lanjutan: lanjutanPdf }); }
    } catch (e) { setProgres({ tahap: 'gagal' }); setErrImpor(apiErr(e)); }
    muatDaftar();
  };
  const aktifkan = async (k) => {
    try { await callApi('/api/kitab', { aksi: 'impor-aktif', kitabId: k.id, aktif: !k.aktif }); muatDaftar(); }
    catch (e) { toast((apiErr(e) || {}).message || 'Gagal mengubah status.'); }
  };

  const simpanUbah = async (k, kitab) => {
    setSibukKitab(k.id);
    try { await callApi('/api/kitab', { aksi: 'impor-ubah', kitabId: k.id, kitab }); setDisunting(''); await muatDaftar(); toast('Data kitab disimpan.'); }
    catch (e) { toast((apiErr(e) || {}).message || 'Gagal menyimpan data kitab.'); }
    finally { setSibukKitab(''); }
  };
  // Hapus permanen: kitab beserta SELURUH halaman, indeks cari, daftar isi, dan arsip koreksinya. `id` boleh sisa kitab yang induknya sudah tidak ada. Konfirmasi dengan mengetik ID.
  const hapusKitab = async (id, nama) => {
    const ketik = window.prompt(`HAPUS PERMANEN "${nama || id}" beserta seluruh halaman, daftar isi, dan koreksi teksnya? Tindakan ini tidak bisa dibatalkan.\n\nKetik ID kitab ("${id}") untuk melanjutkan:`);
    if (ketik === null) return;
    if (ketik.trim() !== id) { toast('ID tidak cocok. Penghapusan dibatalkan.'); return; }
    setSibukKitab(id);
    try {
      const r = await callApi('/api/kitab', { aksi: 'impor-hapus', kitabId: id, konfirmasi: id });
      setDisunting(''); setSisa((x) => (x ? x.filter((v) => v !== id) : x)); await muatDaftar();
      toast(`Kitab dihapus (${r.halamanDihapus} halaman).${r.soalTerkait ? ` ${r.soalTerkait}${r.soalTerkait >= 500 ? '+' : ''} soal masih menautkan kitab ini: teksnya tetap ada, tetapi tombol "Buka di kitab" pada soal itu tidak akan berfungsi.` : ''}${(r.pdfDitinggal || []).length ? ` PDF asli masih ada di Cloudinary (${r.pdfDitinggal.map((x) => x.publicId || x.url).join(', ')}): hapus manual di Media Library bila tidak diperlukan.` : ''}`);
    } catch (e) { toast((apiErr(e) || {}).message || 'Gagal menghapus kitab. Coba lagi: penghapusan bisa diulang.'); }
    finally { setSibukKitab(''); }
  };

  // Otoritas kitab: status ini diteruskan server ke prompt AI sebagai arahan haluan Aswaja (src/otoritas.js). Hanya admin; setiap perubahan diarsipkan server.
  const tetapkanOtoritas = async (k, ubah) => {
    const o = normalOtoritas(k.otoritas);
    try { await callApi('/api/kitab', { aksi: 'impor-otoritas', kitabId: k.id, otoritas: { status: o.status, akidah: o.akidah, catatan: o.catatan, ...ubah } }); muatDaftar(); toast('Otoritas kitab disimpan.'); }
    catch (e) { toast((apiErr(e) || {}).message || 'Gagal menyimpan otoritas kitab.'); }
  };
  const catatanOtoritas = (k) => {
    const baru = window.prompt(`Catatan ustadz tentang kitab ini (maks ${MAKS_CATATAN} karakter; dibaca AI sebagai arahan):`, normalOtoritas(k.otoritas).catatan);
    if (baru !== null) tetapkanOtoritas(k, { catatan: baru.slice(0, MAKS_CATATAN) });
  };

  // Pemeriksaan mutu menyisir seluruh teks kitab: dihitung sekali per hasil baca, bukan di tiap ketikan pada kolom isian.
  const pilihBahasa = isian ? isian.bahasa : null; const pilihAksara = isian ? isian.aksara : null;
  const peringatanIsi = useMemo(() => (hasil ? peringatanPratinjau(hasil, pilihBahasa ? { bahasa: pilihBahasa, aksara: pilihAksara } : null) : []), [hasil, pilihBahasa, pilihAksara]);
  const peringatan = hasil && isian ? [...peringatanDuplikat(hasil, isian, daftar), ...peringatanIsi] : peringatanIsi;
  const terhalang = peringatan.some((p) => p.tingkat === 'bad');
  const l = hasil && hasil.laporan;
  const pct = progres && progres.total ? Math.round((progres.tertulis / progres.total) * 100) : 0;

  return (
    <div className="fade-in space-y-4">
      <div className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm">
        <p className="font-semibold">Perpustakaan kitab</p>
        <details className="mt-1 text-mute"><summary className="font-semibold text-ink">Format yang didukung dan cara kerja impor</summary><p className="mt-1">Unggah ekspor Maktabah Syamilah (.txt UTF-8 atau .docx), PDF yang teksnya bisa disalin, EPUB, HTML, JSON halaman, atau berkas lain yang memuat penanda halaman [ص N] (kitab Arab) atau [hal. N] (buku berbahasa Indonesia, Jawa, Inggris, dan lain-lain). Bahasa dikenali otomatis dan bisa diubah sebelum impor. Berkas tanpa penanda halaman bisa dibagi otomatis (halaman virtual). Berkas dibaca di perangkat ini, lalu halaman dikirim per 100 ke server. Kitab baru aktif setelah jumlah halaman cocok.</p></details>
      </div>

      <IndeksGlobalPanel Btn={Btn} ErrorBox={ErrorBox} callApi={callApi} apiErr={apiErr} toast={toast} />

      {errDaftar && <ErrorBox e={errDaftar} />}
      {unggahStatus && (
        <div role={unggahStatus.galat ? 'alert' : 'status'} className={`rounded-2xl px-4 py-3 text-sm ${unggahStatus.galat ? 'bg-bad-bg text-bad' : 'bg-soft'}`}>
          <p className="flex flex-wrap items-center gap-2">
            {!unggahStatus.galat && <Loader2 size={15} className="spin" />}
            <span className="mr-auto min-w-0 break-words"><b>{unggahStatus.id}</b>: {unggahStatus.teks}{!unggahStatus.galat ? ` ${unggahStatus.persen}%` : ''}</span>
            {unggahStatus.galat ? <Btn kind="ghost" onClick={() => setUnggahStatus(null)}>Tutup</Btn> : <Btn kind="ghost" onClick={() => { const kd = kendaliUnggahRef.current; if (kd && kd.batal) kd.batal(); }}>Batalkan</Btn>}
          </p>
          {!unggahStatus.galat && <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface"><div className="h-full bg-brand transition-all" style={{ width: `${unggahStatus.persen}%` }} /></div>}
          {unggahStatus.galat && <p className="mt-1 text-xs">Teks kitab sudah siap dipakai; hanya PDF aslinya yang belum tersimpan. Unggah lagi lewat tombol "Unggah PDF" pada kitab ini di daftar di bawah.</p>}
        </div>)}
      <div className="rounded-2xl border border-line bg-surface">
        <div className="flex items-center gap-2 border-b border-line px-4 py-2">
          <p className="mr-auto text-sm font-semibold">Kitab tersimpan{daftar ? ` (${daftar.length})` : ''}</p>
          <Btn kind="ghost" onClick={() => muatDaftar({ segarkan: true })}><RefreshCw size={15} />Segarkan</Btn>
          <Btn kind="ghost" onClick={() => muatDaftar({ segarkan: true, cariSisa: true })}>Cari sisa terhapus</Btn>
        </div>
        {sisa && sisa.length > 0 && (
          <div role="alert" className="space-y-2 border-b border-line bg-warn-bg px-4 py-3 text-xs text-warn">
            <p className="font-semibold">Ditemukan {sisa.length} sisa kitab: dokumen induknya sudah dihapus (mis. lewat Firebase console), tetapi halamannya masih memakan ruang simpan.</p>
            <ul className="space-y-1">{sisa.map((id) => (
              <li key={id} className="flex items-center gap-2"><span className="mr-auto font-mono">{id}</span>
                <Btn kind="danger" onClick={() => hapusKitab(id, id)} disabled={sibukKitab === id}>{sibukKitab === id ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />}Bersihkan</Btn></li>))}</ul>
          </div>)}
        {!daftar ? <div className="flex justify-center py-6 text-mute"><Loader2 className="spin" /></div>
          : !daftar.length ? <p className="px-4 py-4 text-sm text-mute">Belum ada kitab di perpustakaan.</p>
          : <ul className="divide-y divide-line">{daftar.map((k) => (
            <li key={k.id} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
              <div className="mr-auto min-w-0">
                <p className="font-semibold">{k.judulLatin} <span className="font-normal text-mute">· {k.id}</span></p>
                {k.judul && k.judul !== k.judulLatin && <p {...tampilanTeks(k, 'truncate text-mute')}>{k.judul}</p>}
                <p className="text-xs text-mute">{LABEL_BAHASA[bahasaKitab(k)]} · {k.jumlahHalaman} halaman · rev. {k.revisi} · {STATUS[k.status] || k.status} · {k.aktif ? 'aktif' : 'tidak aktif'} · {HAK[k.hakCipta] || k.hakCipta}{k.koreksi > 0 ? ` · ${k.koreksi} koreksi teks oleh editor` : ''}{k.isiDisunting > 0 ? ` · daftar isi disunting ${k.isiDisunting} kali` : ''}{k.nomorDisunting > 0 ? ` · nomor halaman disesuaikan ${k.nomorDisunting} kali` : ''}</p>
              </div>
              {k.status === 'siap' && (
                <div className="flex w-full flex-wrap items-center gap-2 text-xs">
                  <label className="flex items-center gap-1">Otoritas:
                    <select className="rounded-lg border border-line bg-surface px-2 py-1 text-sm text-ink" value={normalOtoritas(k.otoritas).status} onChange={(e) => tetapkanOtoritas(k, { status: e.target.value })}>
                      {STATUS_OTORITAS.map((v) => <option key={v} value={v}>{LABEL_STATUS[v]}</option>)}
                    </select>
                  </label>
                  <label className="flex items-center gap-1">Akidah:
                    <select className="rounded-lg border border-line bg-surface px-2 py-1 text-sm text-ink" value={normalOtoritas(k.otoritas).akidah} onChange={(e) => tetapkanOtoritas(k, { akidah: e.target.value })}>
                      {AKIDAH.map((v) => <option key={v} value={v}>{LABEL_AKIDAH[v]}</option>)}
                    </select>
                  </label>
                  <button type="button" className="underline" onClick={() => catatanOtoritas(k)}>{normalOtoritas(k.otoritas).catatan ? 'Ubah catatan' : 'Tambah catatan'}</button>
                </div>)}
              {k.status === 'siap' && (cloudSiap || (k.berkas || []).length > 0) && (
                <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="font-semibold">PDF asli:</span>
                  {(k.berkas || []).length
                    ? k.berkas.map((b) => <a key={b.url} href={b.url} target="_blank" rel="noopener noreferrer" className="break-all underline">{b.nama || b.publicId || 'PDF'} ({mb(b.bytes)} MB){b.pemetaanBasi ? ' · nomor halaman perlu diperbarui' : ''}</a>)
                    : <span className="text-mute">belum disimpan</span>}
                  {cloudSiap && (
                    <label className="inline-flex cursor-pointer items-center gap-1 underline">
                      <Upload size={12} />{(k.berkas || []).length ? 'Ganti / tambah PDF' : 'Unggah PDF'}
                      <input type="file" accept=".pdf,application/pdf" className="hidden" onChange={(e) => pilihPdfUntukKitab(k, e)} disabled={!!unggahStatus && !unggahStatus.galat} />
                    </label>)}
                  {(k.berkas || []).length > 0 && <button type="button" className="underline" onClick={() => lepasPdf(k)}>Lepas</button>}
                </div>)}
              {k.status === 'siap' && <Btn kind="ghost" onClick={() => aktifkan(k)}>{k.aktif ? <><EyeOff size={15} />Sembunyikan</> : <><Eye size={15} />Aktifkan</>}</Btn>}
              <Btn kind="ghost" onClick={() => setDisunting(disunting === k.id ? '' : k.id)} disabled={sibukKitab === k.id}><Pencil size={15} />Sunting</Btn>
              <Btn kind="danger" onClick={() => hapusKitab(k.id, k.judulLatin)} disabled={sibukKitab === k.id}>{sibukKitab === k.id ? <Loader2 size={15} className="spin" /> : <Trash2 size={15} />}Hapus</Btn>
              {disunting === k.id && <FormUbahKitab k={k} Btn={Btn} sibuk={sibukKitab === k.id} onSimpan={(kitab) => simpanUbah(k, kitab)} onBatal={() => setDisunting('')} />}
            </li>))}</ul>}
      </div>

      <div className="rounded-2xl border border-line bg-surface px-4 py-4">
        <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-semibold shadow-sm hover:border-brand hover:bg-soft">
          <Upload size={15} />Pilih berkas kitab (.txt .docx .pdf .epub .html .json)
          <input type="file" accept=".txt,.docx,.pdf,.epub,.html,.htm,.xhtml,.json,text/plain,text/html,application/pdf,application/epub+zip,application/json,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="hidden" onChange={pilihBerkas} disabled={sibuk || !!membaca} />
        </label>
        {berkas && <span className="ml-2 break-all text-xs text-mute">{berkas}</span>}
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor="ki-awal" className="text-xs text-mute">Nomor cetak halaman pertama (PDF dan halaman virtual; biarkan 1 agar nomor cetak dibaca dari isi PDF bila ada)</label>
          <input id="ki-awal" type="number" min="0" max="99999" inputMode="numeric" className="field !w-24 !py-1.5" value={halAwal} onChange={(e) => setHalAwal(e.target.value)} disabled={sibuk || !!membaca} />
          {berkasRef.current && <Btn kind="ghost" className="!px-3 !py-1.5 !text-xs" onClick={() => baca(berkasRef.current)} disabled={sibuk || !!membaca}><RefreshCw size={13} />Baca ulang</Btn>}
        </div>
        {membaca && (
          <div role="status" className="mt-3 space-y-1 text-sm text-mute">
            <p className="flex items-center gap-2"><Loader2 size={15} className="spin" />{progresBaca ? (progresBaca.tahap === 'ocr' ? `OCR AI: ${progresBaca.n} dari ${progresBaca.total} halaman` : `Membaca teks PDF: halaman ${progresBaca.n} dari ${progresBaca.total}`) : membaca}</p>
            {progresBaca && progresBaca.total > 0 && <div className="h-2 overflow-hidden rounded-full bg-soft"><div className="h-full bg-brand transition-all" style={{ width: `${Math.round((progresBaca.n / progresBaca.total) * 100)}%` }} /></div>}
            {progresBaca && <Btn kind="ghost" className="!px-3 !py-1.5 !text-xs" onClick={() => { batalBacaRef.current = true; }}>Batalkan</Btn>}
          </div>)}
        {errParse && <p role="alert" className="mt-3 rounded-xl bg-bad-bg px-4 py-3 text-sm text-bad">{errParse}</p>}
        {tawarOcr !== null && berkasRef.current && !membaca && (
          <div className="mt-2 rounded-xl bg-warn-bg px-4 py-3 text-sm text-warn">
            <p>PDF ini berupa gambar pindai{tawarOcr ? ` (${tawarOcr} halaman tanpa teks)` : ''}. OCR AI membaca tiap halaman sebagai gambar: <b>satu panggilan AI per halaman</b>, dan hasilnya bisa keliru pada huruf dan harakat. Pemeriksa kutipan memakai teks ini sebagai rujukan, jadi periksa beberapa halaman sebelum kitab dipakai.</p>
            <PilihAksaraOcr nilai={aksaraOcr} ubah={setAksaraOcr} />
            <Btn kind="soft" className="mt-2 !text-xs" onClick={() => baca(berkasRef.current, { ocr: true })}>Baca dengan OCR AI{tawarOcr ? ` (${tawarOcr} halaman)` : ''}</Btn>
          </div>)}
        {tawarHalamanWord > 0 && berkasRef.current && !membaca && (
          <div className="mt-2 rounded-xl bg-warn-bg px-4 py-3 text-sm text-warn">
            <p>Dokumen Word ini tidak memuat penanda [ص N], tetapi punya sekitar <b>{tawarHalamanWord} halaman</b> menurut pemisah halaman Word (biasanya hasil konversi PDF ke Word). Satu halaman Word bisa dipakai sebagai satu halaman kitab; nomornya mengikuti urutan ditambah nomor awal di atas, bukan nomor cetak.</p>
            <Btn kind="soft" className="mt-2 !text-xs" onClick={() => baca(berkasRef.current, { halamanWord: true })} disabled={!!membaca}>Pakai pemisah halaman Word</Btn>
          </div>)}
        {tawarVirtual && berkasRef.current && (
          <div className="mt-2 rounded-xl bg-warn-bg px-4 py-3 text-sm text-warn">
            <p>Berkas ini tidak memuat nomor halaman cetak. Halaman bisa dibagi otomatis menurut panjang teks; nomornya <b>bukan</b> nomor cetak, jadi rujukan soal ke kitab ini harus dicocokkan dengan edisi cetak.</p>
            <Btn kind="soft" className="mt-2 !text-xs" onClick={() => baca(berkasRef.current, { virtual: true })} disabled={!!membaca}>Bagi halaman otomatis (halaman virtual)</Btn>
          </div>)}

        {hasil && isian && (
          <div className="mt-4 space-y-4">
            <div>
              <p className="text-xs text-mute">Format terbaca: {FORMAT_LABEL[hasil.format] || hasil.format}</p>
              <p {...tampilanTeks(isian, 'text-lg')}>{hasil.kitab.judul}</p>
              <p className="text-sm text-mute">{hasil.kitab.pengarang}</p>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              {[['Halaman', l.jumlahHalaman], ['Judul bab', l.judulTerdeteksi], ['Catatan kaki dibuang', l.catatanKakiDibuang], ['Rujukan takhrij dibuang', l.rujukanDibuang],
                ['Halaman cetak', `${l.halPertama}-${l.halTerakhir}`], ['Ukuran teks', `${Math.round(l.ukuranBytes / 1024)} KB`], ['Bahasa terdeteksi', LABEL_BAHASA[hasil.kitab.bahasa] || '-'],
                ...(isian.aksara === 'arab' ? [['Berharakat', hasil.kitab.berharakat ? 'ya' : 'tidak'], ['Matn terpisah', hasil.kitab.bentukMatn === 'pemisah-tatwil' ? 'ya' : 'tidak']] : [])]
                .map(([a, b]) => <div key={a} className="rounded-xl bg-soft px-3 py-2"><dt className="text-xs text-mute">{a}</dt><dd className="font-semibold">{b}</dd></div>)}
            </dl>
            {l.halamanPerluOcr && l.halamanPerluOcr.length > 0 && berkasRef.current && (
              <div className="space-y-2"><PilihAksaraOcr nilai={aksaraOcr} ubah={setAksaraOcr} /><Btn kind="soft" className="!text-xs" onClick={() => baca(berkasRef.current, { ocr: true })} disabled={sibuk || !!membaca}>Baca {l.halamanPerluOcr.length} halaman bermasalah dengan OCR AI (membaca ulang seluruh PDF)</Btn></div>)}
            {l.halamanDuaKolom > 0 && berkasRef.current && (
              <Btn kind="ghost" className="!text-xs" onClick={() => baca(berkasRef.current, { kolom: 'tutup' })} disabled={sibuk || !!membaca}>Baca ulang tanpa deteksi dua kolom (untuk nazham/syair)</Btn>)}
            {peringatan.map((p, i) => (
              <p key={i} role={p.tingkat === 'bad' ? 'alert' : undefined} className={`flex gap-2 rounded-xl px-4 py-3 text-sm ${p.tingkat === 'bad' ? 'bg-bad-bg text-bad' : 'bg-warn-bg text-warn'}`}><AlertTriangle size={16} className="mt-0.5 shrink-0" /><span>{p.teks}</span></p>
            ))}
            <details className="rounded-xl border border-line px-4 py-2 text-sm" open>
              <summary className="cursor-pointer font-semibold">Pratinjau halaman</summary>
              {(() => {
                const n = hasil.halaman.length; const u = Math.min(Math.max(1, urutLihat), n); const p = hasil.halaman[u - 1];
                const terpanjang = hasil.halaman.reduce((m, x, i) => (x.teks.length > hasil.halaman[m].teks.length ? i : m), 0) + 1;
                return (
                  <div className="mt-2 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-mute">
                      <label htmlFor="ki-lihat">Urutan</label>
                      <input id="ki-lihat" type="number" min="1" max={n} inputMode="numeric" className="field !w-20 !py-1" value={u} onChange={(e) => setUrutLihat(parseInt(e.target.value, 10) || 1)} />
                      <span>dari {n}</span>
                      {[['Awal', 1], ['Tengah', Math.ceil(n / 2)], ['Akhir', n], ['Terpanjang', terpanjang]].map(([label, v]) => (
                        <Btn key={label} kind="ghost" className="!px-2.5 !py-1 !text-xs" onClick={() => setUrutLihat(v)}>{label}</Btn>))}
                    </div>
                    <p className="text-xs text-mute">Hal. {p.hal} · juz {p.juz} · {p.teks.length.toLocaleString('id-ID')} karakter{p.bab ? <> · bab: <span {...tampilanTeks(isian)}>{p.bab}</span></> : null}</p>
                    <p {...tampilanTeks(isian, `max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-soft px-3 py-2 text-lg ${isian.aksara === 'arab' ? 'leading-loose' : 'leading-relaxed'}`)}>{p.teks.slice(0, 1500)}{p.teks.length > 1500 ? ' …' : ''}</p>
                    <p className="text-xs text-mute">Periksa beberapa halaman (awal, tengah, akhir): huruf utuh bersambung, urutan kata benar, dan tidak ada judul berjalan atau nomor halaman yang menempel.</p>
                  </div>);
              })()}
            </details>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm"><span className="font-semibold">Nama kitab (Latin) *</span>
                <input className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2" value={isian.judulLatin} onChange={(e) => ubah({ judulLatin: e.target.value })} placeholder="mis. Fathul Mu'in" />
                <span className="text-xs text-mute">Dipakai sebagai nama kitab di soal.</span></label>
              <label className="text-sm"><span className="font-semibold">ID kitab *</span>
                <input className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2" value={isian.kitabId} onChange={(e) => { setIdManual(true); ubah({ kitabId: e.target.value.toLowerCase() }); }} placeholder="fathul-muin" />
                <span className="text-xs text-mute">Huruf kecil, angka, tanda hubung. Tidak bisa diganti setelah impor.</span></label>
              <label className="text-sm"><span className="font-semibold">Bahasa dan aksara teks *</span>
                <select className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2" value={nilaiBahasa(isian)} onChange={(e) => ubah(bahasaDariNilai(e.target.value))}>
                  {PILIHAN_BAHASA.map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select>
                <span className="text-xs text-mute">Terdeteksi otomatis. Menentukan arah tampilan (Arab kanan ke kiri, Latin kiri ke kanan) dan petunjuk untuk AI saat menyusun soal.</span></label>
              <label className="text-sm"><span className="font-semibold">Mazhab</span>
                <select className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2" value={isian.mazhab} onChange={(e) => ubah({ mazhab: e.target.value })}>
                  <option value="">Tidak ditentukan</option><option value="syafii">Syafi'i</option><option value="hanafi">Hanafi</option><option value="maliki">Maliki</option><option value="hanbali">Hanbali</option></select></label>
              <label className="text-sm"><span className="font-semibold">Status hak cipta</span>
                <select className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2" value={isian.hakCipta} onChange={(e) => ubah({ hakCipta: e.target.value })}>
                  <option value="belum-dicek">Belum dicek</option><option value="domain-publik">Domain publik</option><option value="izin">Berizin</option></select></label>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isian.timpa} onChange={(e) => ubah({ timpa: e.target.checked, ...(e.target.checked ? { tambah: false } : {}) })} />Timpa bila kitab dengan ID ini sudah ada (halaman lama dihapus lebih dulu)</label>
            {isian.timpa && (() => { const ada = (daftar || []).find((k) => k.id === isian.kitabId); return ada && (ada.koreksi > 0 || ada.isiDisunting > 0 || ada.nomorDisunting > 0) ? <p role="alert" className="rounded-xl bg-warn-bg px-4 py-2 text-xs text-warn">Kitab ini sudah dikoreksi {ada.koreksi} kali dan daftar isinya disunting {ada.isiDisunting || 0} kali oleh editor/admin; nomor halamannya disesuaikan {ada.nomorDisunting || 0} kali. Menimpa mengganti seluruh teks, daftar isi, dan nomor halaman dengan isi berkas, jadi koreksi pada halaman, suntingan daftar isi, dan penyesuaian nomor halaman tidak ikut terbawa (riwayatnya tetap tersimpan di server). Pakai "tambah jilid" bila hanya ingin menambah halaman.</p> : null; })()}
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={!!isian.tambah} onChange={(e) => ubah({ tambah: e.target.checked, ...(e.target.checked ? { timpa: false } : {}) })} /><span>Tambahkan sebagai jilid berikutnya ke kitab dengan ID ini (halaman lama tidak disentuh; ID di atas harus kitab yang sudah siap).</span></label>
            {isian.tambah && (<label className="block text-sm">Nomor juz awal jilid ini (kosong = otomatis, melanjutkan juz terakhir)
              <input className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2" inputMode="numeric" value={isian.juzAwal} onChange={(e) => ubah({ juzAwal: e.target.value.replace(/\D/g, '').slice(0, 2) })} /></label>)}
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={!!isian.lanjut} onChange={(e) => ubah({ lanjut: e.target.checked })} /><span>Lanjutkan impor yang terputus (berkas dan pengaturan baca harus sama persis; halaman yang sudah tertulis dilewati). Untuk kitab yang sudah siap, centang juga \"timpa\".</span></label>

            {berkasRef.current && /\.pdf$/i.test(berkasRef.current.name) && (
              <div className="rounded-xl border border-line px-4 py-3 text-sm">
                {!cfgCld ? <p className="text-mute">Memeriksa pengaturan Cloudinary...</p>
                  : !cfgCld.siap ? <p className="text-mute">PDF aslinya tidak akan disimpan: Cloudinary belum diatur (isi CLOUDINARY_CLOUD_NAME dan CLOUDINARY_UPLOAD_PRESET di Vercel; lihat docs/CLOUDINARY.md). Teks kitab tetap diimpor.</p>
                  : berkasRef.current.size > MAKS_BYTE_ASAL ? <p role="alert" className="text-warn">PDF ini {mb(berkasRef.current.size)} MB, terlalu besar untuk dikompres di peramban (maksimal {mb(MAKS_BYTE_ASAL)} MB), jadi PDF aslinya tidak akan disimpan (teks kitab tetap diimpor). Pecah per jilid lalu impor tiap jilid dengan "tambah jilid".</p>
                  : <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={simpanPdf} onChange={(e) => setSimpanPdf(e.target.checked)} /><span>Simpan juga PDF aslinya ({mb(berkasRef.current.size)} MB) ke Cloudinary, supaya pembaca kitab bisa membuka halaman PDF asli. Diunggah setelah impor teks selesai; bila gagal, kitab tetap siap dan PDF bisa diunggah lagi dari daftar kitab.{perluKompres(berkasRef.current.size) && <b className="block text-warn"> Melebihi batas 10 MB: PDF akan dikompres otomatis dulu di peramban (halaman dijadikan gambar, teks di dalam PDF hasil tidak bisa diseleksi; teks kitab di aplikasi tetap utuh). Butuh beberapa menit untuk kitab tebal.</b>}</span></label>}
              </div>)}
            {progres && progres.tahap !== 'gagal' && (
              <div role="status" className="space-y-1">
                <div className="h-2 overflow-hidden rounded-full bg-soft"><div className="h-full bg-brand transition-all" style={{ width: `${pct}%` }} /></div>
                <p className="text-xs text-mute">{progres.tahap === 'mulai' ? 'Menyiapkan kitab...' : progres.tahap === 'selesai' ? 'Memeriksa jumlah halaman...' : `${progres.tertulis} dari ${progres.total} halaman`}</p>
              </div>
            )}
            {errImpor && <ErrorBox e={errImpor} />}
            <div className="flex flex-wrap gap-2">
              <Btn kind="primary" onClick={impor} disabled={sibuk || terhalang || !isianSiap(isian)}>{sibuk ? <Loader2 size={15} className="spin" /> : <Check size={15} />}Impor ke perpustakaan</Btn>
              {sibuk && <Btn kind="ghost" onClick={() => { batalRef.current = true; }}>Batalkan</Btn>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
