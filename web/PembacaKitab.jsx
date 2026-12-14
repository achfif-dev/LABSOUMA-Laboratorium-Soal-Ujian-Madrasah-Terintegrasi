import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeCheck, BookOpen, ChevronLeft, ChevronRight, Copy, FileText, Hash, List, Loader2, Maximize2, Minimize2, Minus, Pencil, Plus, RefreshCw, Scissors, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { buatPemuat, bagianTeks, labelEntri, rentangBab } from './lib/perpus.js';
import { UKURAN_HURUF, LEBAR_BACA, gabungBait, pengaturanBaca, simpanPengaturanBaca, entriAktif, saringEntri, kursorSah, teksSalinan, labelSumberJenis } from './lib/pembaca.js';
import { TeksBerstruktur } from './StrukturTeks.jsx';
import { adaStruktur } from './lib/strukturTeks.js';
import { siapkanKueri, regexSorot, potongSorot, potongCuplikan, MODE_CARI } from './lib/cariKitab.js';
import { SIMPANAN } from './PemilihKitab.jsx';
import { tampilanTeks, kitabArab } from './lib/bahasa.js';
import PenyuntingHalaman from './PenyuntingHalaman.jsx';
import DaftarIsiEditor from './DaftarIsiEditor.jsx';
import PenyuntingNomor from './PenyuntingNomor.jsx';
import PenandaBatasCetak, { TeksBertanda } from './PenandaBatasCetak.jsx';
import AlatTeksKitab from './AlatTeksKitab.jsx';
import { bersihkanPilihan, kirimanDariCakupan, susunCakupan, urutanDariSimpul } from './lib/pilihanBaca.js';
import { adaTanda, tambahTanda, hapusTanda, usulHal, awalDi } from './lib/batasCetak.js';
import { urlBukaPdf, urlGambarHalaman } from './lib/cloudinary.js';
import { persenKursor, kursorDariPosisi } from './lib/gesek.js';
import useGesekHalaman from './useGesekHalaman.js';
import { keAwalHalaman } from './lib/gulir.js';

// Pembaca kitab penuh: dipakai untuk MEMBACA saja, tanpa membuat soal. Layar lebar (menutupi seluruh jendela), huruf Arab besar yang bisa diatur,
// daftar isi yang bisa dicari, lompat ke nomor cetak, dan penyorotan rentang halaman yang dirujuk soal (tautan balik dari Bank Soal/Review).
// Pencarian teks (panel samping, tab "Cari teks"; pintasan "/"): mencari di seluruh kitab tanpa harakat, hasil berupa cuplikan, kata disorot di halaman.
// Membaca lewat server (aksi perpus-*), jadi semua peran pemakai alat, termasuk ustadz, bisa membuka; hanya kitab berstatus siap dan aktif yang terbaca.
// `Btn`, `ErrorBox`, `callApi`, `apiErr` dioper dari App.jsx (menghindari impor melingkar). `awal` = { kitabId, dari, sampai } dari tautan soal atau #baca/...
// `onPosisi({ kitabId, seq })` dipanggil saat halaman berganti, agar alamat (#baca/kitab/40) selalu bisa dibagikan atau dimuat ulang.
// `bisaKoreksi` (editor dan admin) menampilkan tombol "Koreksi teks" per halaman: memperbaiki teks yang keliru (mis. hasil OCR AI) setelah dicocokkan dengan kitab asli
// (web/PenyuntingHalaman.jsx; server src/kitabKoreksi.js memeriksa peran sendiri, jadi prop ini hanya mengatur tampilan).
// Prop yang sama menampilkan tombol "Nomor hal." per halaman: menyamakan nomor halaman cetak dengan kitab cetak yang dipegang madrasah (web/PenyuntingNomor.jsx; server src/kitabNomor.js).
// Tombol "Tandai hal. cetak": menandai kalimat tempat tiap halaman cetak dimulai (web/PenandaBatasCetak.jsx; server src/kitabBatas.js); admin menerapkannya menjadi halaman baru.
// `bisaAdmin` hanya mengatur tampilan pilihan khusus admin di sana (server memeriksa peran sendiri).
// Alat AI (web/AlatTeksKitab.jsx, tombol "Alat AI"): terjemah, analisis, ekstrak fakta, dan kirim ke Penyusunan Soal atas teks yang diblok di halaman (atau seluruh halaman yang tampil bila tidak ada blok).
// Blok disimpan di state (selectionchange) supaya tidak hilang saat tombol diketuk (di HP, mengetuk tombol meruntuhkan blok). Tampil hanya bila `onKirimSoal` diberikan; `konteksSoal` = { tingkat, mapel, bentuk, level } dari form Penyusunan Soal; `katalog` = kitab di Konfigurasi.
// Pindah halaman: tombol Sebelumnya/Berikutnya, panah papan ketik, seret garis posisi baca (lepas = pindah; ketuk garis = lompat), dan di layar sentuh geser halaman ke samping
// seperti membuka lembaran (web/useGesekHalaman.js; aturan murni di web/lib/gesek.js; arah mengikuti kitab: Arab, jari ke kanan = halaman berikutnya).
// Prop yang sama menampilkan "Sunting daftar isi" / "Buat daftar isi" di tab Daftar isi (web/DaftarIsiEditor.jsx; server src/kitabIsi.js).
export default function PembacaKitab({ Btn, ErrorBox, callApi, apiErr, awal = null, onPosisi = () => {}, bisaKoreksi = false, bisaAdmin = false, tabAktif = true, onKirimSoal = null, konteksSoal = {}, formTerisi = false, katalog = [] }) {
  const pem = useMemo(() => buatPemuat((b) => callApi('/api/kitab', b), SIMPANAN), []);
  const [pref, setPref] = useState(pengaturanBaca);
  const [daftar, setDaftar] = useState(SIMPANAN.daftar);
  const [kitabId, setKitabId] = useState(awal ? awal.kitabId : '');
  const [isi, setIsi] = useState(null);
  const [kursor, setKursorRaw] = useState(awal ? awal.dari : 1);
  const [sorot, setSorot] = useState(awal ? { dari: awal.dari, sampai: awal.sampai } : null); // rentang rujukan soal
  const [halaman, setHalaman] = useState([]);
  const [halInput, setHalInput] = useState('');
  const [kembar, setKembar] = useState([]);
  const [info, setInfo] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [lebarLayar, setLebarLayar] = useState(false);   // true = menutupi seluruh jendela
  const [alatBuka, setAlatBuka] = useState(false);         // HP: pengaturan tampilan (hal. cetak, huruf, lebar, jumlah halaman, salin) tersembunyi sampai dibuka
  const [panelIsi, setPanelIsi] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 1024);
  const [saring, setSaring] = useState('');
  const [tabSamping, setTabSamping] = useState('isi');     // 'isi' | 'cari'
  const [qCari, setQCari] = useState('');
  const [modeCari, setModeCari] = useState('frasa');
  const [hasilCari, setHasilCari] = useState(null);        // { total, hasil[], adaLagi, kata, mode, q }
  const [infoCari, setInfoCari] = useState('');
  const [cariBusy, setCariBusy] = useState(false);
  const [kataSorot, setKataSorot] = useState(null);        // { kata[], mode }: kata yang disorot di teks halaman
  const [sunting, setSunting] = useState(null);          // urutan halaman yang sedang dikoreksi (satu per satu)
  const [batas, setBatas] = useState(null);             // null = mode tandai batas halaman cetak tertutup; objek { tanda, rev, kotor, muat, usang, hal, juz }
  const [nomorBuka, setNomorBuka] = useState(false);   // true = penyunting nomor halaman cetak terbuka di atas halaman
  const [suntingIsi, setSuntingIsi] = useState(false);   // true = penyunting daftar isi terbuka (menggantikan panel samping; halaman kitab tetap tampil)
  const [pilihan, setPilihan] = useState(null);         // { teks, seqs[] }: blok teks terakhir di halaman (bertahan sampai dihapus, berganti halaman, atau ganti kitab)
  const [panelAi, setPanelAi] = useState(false);       // panel Alat AI terbuka
  const kursorRef = useRef(kursor); kursorRef.current = kursor;
  const kotorRef = useRef(false);                        // true = ada ketikan koreksi yang belum disimpan
  const kotorIsiRef = useRef(false);                     // true = ada suntingan daftar isi yang belum disimpan. Terpisah dari kotorRef: berpindah halaman TIDAK boleh menanyakan ini, karena penyunting daftar isi dipakai sambil membuka halaman kitab
  const urut = useRef(0);
  const tampilRef = useRef({ kitabId: '', kursor: 0 }); // halaman yang terakhir tampil: pembeda "pindah halaman" dari muat ulang biasa
  const gulirRef = useRef(false);                       // true = sesudah halaman baru digambar, gulir ke awalnya
  const urutCari = useRef(0);
  const cariRef = useRef(null);
  const areaRef = useRef(null);
  const barRef = useRef(null);
  const seretRef = useRef(false);                       // true = jari/mouse sedang menyeret garis posisi baca
  const [pratinjau, setPratinjau] = useState(null);       // urutan yang ditunjuk selama garis diseret (halaman baru dibuka saat dilepas, bukan tiap geseran)
  const gagal = (e) => { const x = apiErr(e); if (x) setErr(x); };
  // Semua perpindahan halaman lewat sini: koreksi yang belum disimpan tidak hilang diam-diam (ada konfirmasi), dan penyunting ditutup saat halaman berganti.
  const BUANG = 'Perubahan teks belum disimpan. Tinggalkan halaman ini dan buang perubahan?';
  const setKursor = useCallback((v) => {
    const nilai = typeof v === 'function' ? v(kursorRef.current) : v;
    if (nilai === kursorRef.current) return;
    if (kotorRef.current && !window.confirm(BUANG)) return;
    kotorRef.current = false; setSunting(null); setKursorRaw(nilai);
  }, []);
  const bolehTinggal = () => !kotorRef.current || window.confirm(BUANG);
  const bolehKeluarKitab = () => bolehTinggal() && (!kotorIsiRef.current || window.confirm('Suntingan daftar isi belum disimpan. Buang suntingan?'));
  const ubahPref = (p) => setPref((s) => { const n = { ...s, ...p }; simpanPengaturanBaca(n); return n; });

  // Tautan baru dari luar (mis. tombol "Buka di kitab" pada kartu soal) mengganti kitab dan halaman yang dibuka.
  useEffect(() => {
    if (!awal) return;
    setKitabId(awal.kitabId); setKursor(awal.dari); setSorot({ dari: awal.dari, sampai: awal.sampai }); setInfo(''); setKembar([]);
  }, [awal && awal.kitabId, awal && awal.dari, awal && awal.sampai]);

  // Simpanan daftar bertahan selama halaman terbuka: selalu cocokkan ulang ke server saat layar dibuka (satu pembacaan murah), agar kitab yang dihapus atau diubah admin tidak tampil basi.
  useEffect(() => { pem.daftar(true).then(setDaftar).catch((e) => { if (!SIMPANAN.daftar) gagal(e); }); }, []);
  useEffect(() => {
    setPilihan(null); setIsi(null); setHalaman([]); setKembar([]); setSaring(''); setSunting(null); setSuntingIsi(false); kotorRef.current = false; kotorIsiRef.current = false;
    urutCari.current++; setHasilCari(null); setKataSorot(null); setInfoCari(''); setCariBusy(false); // hasil kitab sebelumnya tidak berlaku
    if (!kitabId) return;
    setErr(null);
    pem.isi(kitabId).then(setIsi).catch(gagal);
  }, [kitabId]);

  const total = isi ? isi.kitab.jumlahHalaman : 0;
  const jumlah = pref.lembar === 2 ? 2 : 1;
  useEffect(() => {
    if (!isi) return;
    const n = ++urut.current; setBusy(true);
    pem.halaman(kitabId, kursor, kursor + jumlah - 1, total).then((h) => {
      if (n !== urut.current) return;
      setHalaman(h); setErr(null);
      onPosisi({ kitabId, seq: kursor });
      setPref((s) => { const n = { ...s, terakhir: { ...s.terakhir, [kitabId]: kursor } }; simpanPengaturanBaca(n); return n; });
      const lalu = tampilRef.current; tampilRef.current = { kitabId, kursor };
      if (lalu.kitabId === kitabId && lalu.kursor !== kursor) gulirRef.current = true; // tombol, garis posisi, geser, panah, daftar isi, hasil cari, nomor cetak
      pem.halaman(kitabId, kursor + jumlah, kursor + jumlah + 4, total).catch(() => { /* muat awal halaman berikutnya: gagal tidak mengganggu */ });
    }).catch(gagal).finally(() => { if (n === urut.current) setBusy(false); });
  }, [isi, kursor, jumlah]);

  // Dijalankan setelah halaman baru ada di layar (bukan saat tombol diketuk), agar tinggi dokumen sudah sesuai teks barunya.
  useEffect(() => { if (!gulirRef.current) return; gulirRef.current = false; if (tabAktif) keAwalHalaman(areaRef.current); }, [halaman]);
  const kitab = isi && isi.kitab;
  // Blok teks -> state (ditunda sebentar: saat gagang blok diseret, peristiwa datang berentet). Hanya blok di dalam isi halaman yang dihitung; blok yang runtuh TIDAK menghapus pilihan.
  useEffect(() => {
    if (!tabAktif || !onKirimSoal || !kitabId || sunting !== null || batas) return undefined;
    let t = 0;
    const baca = () => {
      const sel = typeof window !== 'undefined' && window.getSelection ? window.getSelection() : null; const area = areaRef.current;
      if (!sel || sel.isCollapsed || !sel.rangeCount || !area || !area.contains(sel.anchorNode) || !area.contains(sel.focusNode)) return;
      const teks = bersihkanPilihan(sel.toString()); if (!teks) return;
      const seq = (n) => { const el = n && (n.nodeType === 1 ? n : n.parentElement); const a = el && el.closest ? el.closest('[data-seq]') : null; return a ? a.getAttribute('data-seq') : null; };
      setPilihan({ teks, seqs: urutanDariSimpul(seq(sel.anchorNode), seq(sel.focusNode)) }); setPanelAi(true);
    };
    const tunda = () => { clearTimeout(t); t = setTimeout(baca, 250); };
    document.addEventListener('selectionchange', tunda);
    return () => { clearTimeout(t); document.removeEventListener('selectionchange', tunda); };
  }, [tabAktif, onKirimSoal, kitabId, sunting, batas]);
  useEffect(() => { setPilihan(null); }, [kursor, jumlah, pref.bagian]); // pilihan berlaku untuk halaman yang tampil saat memblok
  const cakupan = useMemo(() => susunCakupan({ pilihan, halaman, bagian: pref.bagian === 'matn' || pref.bagian === 'syarah' ? pref.bagian : 'semua' }), [pilihan, halaman, pref.bagian]);
  const arab = kitabArab(kitab); // kitab berhuruf Arab dibaca kanan ke kiri; buku berhuruf Latin kiri ke kanan (arah halaman, panah papan ketik, tombol)
  const tk = (ekstra) => tampilanTeks(kitab, ekstra);
  useEffect(() => { setBatas(null); }, [kitabId]);
  // Mengetuk kalimat: tanda baru di awal kalimat itu (nomor dari kolom, atau nomor tanda sebelumnya + 1); mengetuk kalimat yang sudah bertanda menghapusnya.
  const ketukBaris = (p, b) => setBatas((s) => {
    if (!s || !s.muat) return s;
    if (adaTanda(s.tanda, p.seq, b.mulai)) return { ...s, tanda: hapusTanda(s.tanda, p.seq, b.mulai), kotor: true };
    const ketik = Number.parseInt(s.hal, 10); const hal = Number.isInteger(ketik) ? ketik : usulHal(s.tanda, p.seq, b.mulai, p.hal);
    const juz = Number.parseInt(s.juz, 10);
    return { ...s, tanda: tambahTanda(s.tanda, { seq: p.seq, off: b.mulai, hal, ...(Number.isInteger(juz) && juz > 0 ? { juz } : {}), awal: awalDi(p.teks, b.mulai) }), kotor: true, hal: String(Math.min(99999, hal + 1)) };
  });
  // Setelah batas halaman cetak diterapkan: urutan halaman berganti, jadi baca ulang daftar isi dan halaman dari awal.
  const selesaiBatas = async () => {
    setBatas(null);
    try { const i = await pem.isi(kitabId); setIsi(i); kursorRef.current = 1; setKursorRaw(1); setHalaman(await pem.halaman(kitabId, 1, jumlah, i.kitab.jumlahHalaman)); setInfo('Halaman kitab disusun ulang menurut batas halaman cetak.'); setErr(null); } catch (e) { gagal(e); }
  };
  // Setelah nomor disesuaikan: simpanan sudah ditempel (web/lib/perpus.js), jadi cukup menyusun ulang halaman dan daftar isi yang tampil.
  const selesaiNomor = async (r) => {
    try {
      if (r && r.sesuaiCetak) { // peringatan "halaman virtual" dihapus server: samakan salinan di simpanan
        const c = SIMPANAN.isi.get(kitabId); if (c) SIMPANAN.isi.set(kitabId, { ...c, kitab: { ...c.kitab, halamanVirtual: false } });
        if (SIMPANAN.daftar) SIMPANAN.daftar = SIMPANAN.daftar.map((k) => (k.id === kitabId ? { ...k, halamanVirtual: false } : k));
      }
      const c = SIMPANAN.isi.get(kitabId); if (c) setIsi(c);
      setHalaman(await pem.halaman(kitabId, kursorRef.current, kursorRef.current + jumlah - 1, total));
      setErr(null);
    } catch (e) { gagal(e); }
  };
  const geser = useCallback((d) => { setInfo(''); setSorot((s) => s); setKursor((k) => kursorSah(k + d * jumlah, total, jumlah)); }, [total, jumlah]);
  const gesek = useGesekHalaman({ areaRef, aktif: tabAktif && !!kitabId && sunting === null && !batas && !nomorBuka, arab, bisaMaju: kursor + jumlah - 1 < total, bisaMundur: kursor > 1, geser });
  useEffect(() => { gesek.selesaiMuat(); }, [halaman]); // lembaran baru masuk setelah halaman berikutnya tampil
  // Garis posisi baca bisa diseret: pratinjau selama menyeret, buka halaman saat dilepas (satu pemuatan, bukan ratusan).
  const dariTitik = (e) => { const r = barRef.current.getBoundingClientRect(); return kursorDariPosisi(e.clientX, r.left, r.width, total, jumlah); };
  const barMulai = (e) => {
    if (!total || (e.pointerType === 'mouse' && e.button !== 0)) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* tanpa tangkapan: tetap jalan selama pointer di atas garis */ }
    seretRef.current = true; setPratinjau(dariTitik(e));
  };
  const barGerak = (e) => { if (seretRef.current) setPratinjau(dariTitik(e)); };
  const barLepas = (e) => {
    if (!seretRef.current) return;
    seretRef.current = false; const n = dariTitik(e); setPratinjau(null);
    if (n !== kursorRef.current) { setInfo(''); setKursor(n); }
  };
  const barBatal = () => { seretRef.current = false; setPratinjau(null); };
  const bisaPisah = kitab && kitab.bentukMatn === 'pemisah-tatwil' && halaman.some((p) => p.batasMatn !== null);
  const bagian = bisaPisah ? pref.bagian : 'semua';

  // Pintasan papan ketik. Arah baca Arab: halaman berikutnya ada di KIRI; buku Latin: di KANAN. Tidak aktif saat mengetik di kolom isian.
  useEffect(() => {
    if (!tabAktif) return undefined; // tab disembunyikan (tetap terpasang): pintasan papan ketik tidak boleh jalan di tab lain
    const tekan = (e) => {
      const t = e.target; if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === (arab ? 'ArrowLeft' : 'ArrowRight')) { e.preventDefault(); geser(1); }
      else if (e.key === (arab ? 'ArrowRight' : 'ArrowLeft')) { e.preventDefault(); geser(-1); }
      else if (e.key === 'Escape' && lebarLayar) setLebarLayar(false);
      else if (e.key === '/' && kitabId) { e.preventDefault(); bukaCari(); }
      else if (e.key === '+' || e.key === '=') ubahPref({ ukuran: Math.min(UKURAN_HURUF.length - 1, pref.ukuran + 1) });
      else if (e.key === '-') ubahPref({ ukuran: Math.max(0, pref.ukuran - 1) });
    };
    window.addEventListener('keydown', tekan); return () => window.removeEventListener('keydown', tekan);
  }, [geser, lebarLayar, pref.ukuran, kitabId, arab, tabAktif]);
  // Layar lebar menutupi halaman: kunci gulir badan dokumen selama aktif.
  useEffect(() => {
    if (!lebarLayar || !tabAktif) return undefined;
    const lama = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = lama; };
  }, [lebarLayar, tabAktif]);

  const cari = async () => {
    const n = parseInt(halInput, 10); setInfo(''); setKembar([]);
    if (!Number.isInteger(n)) { setInfo('Ketik nomor halaman cetak (angka).'); return; }
    setBusy(true);
    try {
      const r = await pem.cariHal(kitabId, n);
      if (!r.length) setInfo(`Tidak ada halaman bernomor ${n} di kitab ini.`);
      else if (r.length === 1 || r.every((p) => p.potongan)) { setSorot(null); setKursor(kursorSah(r[0].seq, total, jumlah)); }
      else { setKembar(r); setInfo(`Nomor ${n} dipakai ${r.length} halaman di kitab ini. Pilih salah satu.`); }
    } catch (e) { gagal(e); } finally { setBusy(false); }
  };
  const bukaCari = () => { setPanelIsi(true); setTabSamping('cari'); setTimeout(() => { if (cariRef.current) { cariRef.current.focus(); cariRef.current.select(); } }, 0); };
  // Server membangun indeks kitab lama bertahap (sekali saja); selama `siap` false, panggil lagi. Panggilan usang (kitab/kueri berganti) dibuang lewat urutCari.
  const jalankanCari = async (lewati = 0) => {
    const k = siapkanKueri(qCari);
    if (!k.q) { setInfoCari('Ketik kata yang dicari (minimal satu huruf atau angka).'); return; }
    const n = ++urutCari.current; setCariBusy(true); setInfoCari('');
    if (!lewati) setHasilCari(null);
    try {
      for (let i = 0; i < 600; i++) {
        const r = await pem.cari(kitabId, { q: qCari, mode: modeCari, lewati });
        if (n !== urutCari.current) return;
        if (r.siap) {
          setHasilCari((lama) => (lewati && lama ? { ...r, hasil: [...lama.hasil, ...r.hasil] } : r));
          setKataSorot({ kata: r.kata, mode: r.mode });
          if (!r.total) setInfoCari('Tidak ada halaman yang memuat kata itu. Coba kata lebih pendek, atau mode "Semua kata".');
          return;
        }
        setInfoCari(`Menyiapkan pencarian kitab ini (sekali saja): ${r.kemajuan.selesai}/${r.kemajuan.total} bagian...`);
      }
      setInfoCari('Persiapan pencarian belum selesai. Coba lagi sebentar lagi.');
    } catch (e) { if (n === urutCari.current) gagal(e); }
    finally { if (n === urutCari.current) setCariBusy(false); }
  };
  const bukaHasil = (r) => { setSorot(null); setInfo(''); setKursor(kursorSah(r.seq, total, jumlah)); };
  const salin = async () => {
    try { await navigator.clipboard.writeText(teksSalinan(kitab, halaman, bagian)); setInfo('Teks halaman disalin.'); }
    catch { setInfo('Peramban tidak mengizinkan menyalin otomatis. Blok teksnya lalu salin manual.'); }
  };

  const px = UKURAN_HURUF[pref.ukuran] || UKURAN_HURUF[3];
  const lebar = LEBAR_BACA[pref.lebar] || LEBAR_BACA.sedang;
  const entri = isi ? isi.entri : [];
  const aktif = entriAktif(entri, kursor);
  const daftarTampil = useMemo(() => saringEntri(entri, saring), [entri, saring]);
  const babInfo = isi && aktif >= 0 ? rentangBab(entri, aktif, total) : null;
  const terakhir = pref.terakhir || {};
  const pesanVirtual = kitab && kitab.halamanVirtual;
  const reSorot = useMemo(() => (kataSorot ? regexSorot(kataSorot.kata, kataSorot.mode) : null), [kataSorot]);
  const hasilLama = hasilCari ? hasilCari.hasil : [];
  const hasilSebelum = [...hasilLama].reverse().find((r) => r.seq < kursor) || null;
  const hasilBerikut = hasilLama.find((r) => r.seq > kursor + jumlah - 1) || null;

  const bungkus = lebarLayar ? 'fixed inset-0 z-40 flex flex-col bg-bg' : 'space-y-2 sm:space-y-3';

  // ---------- Layar pilih kitab ----------
  if (!kitabId) {
    return (
      <div className="fade-in space-y-4">
        <div className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm">
          <p className="flex items-center gap-2 font-semibold"><BookOpen size={17} />Baca Kitab</p>
          <p className="mt-1 text-mute">Baca kitab dari perpustakaan dengan huruf besar dan layar lebar, tanpa membuat soal. Kitab diimpor admin di Kelola &gt; Perpustakaan.</p>
          <Btn kind="ghost" className="mt-2 !px-3 !py-1.5 !text-xs" onClick={() => { setErr(null); pem.daftar(true).then(setDaftar).catch(gagal); }}><RefreshCw size={14} />Segarkan daftar</Btn>
        </div>
        {err && <ErrorBox e={err} />}
        {!daftar && !err && <p className="flex items-center gap-2 text-sm text-mute"><Loader2 size={15} className="spin" />Memuat daftar kitab...</p>}
        {daftar && !daftar.length && <p className="rounded-xl bg-soft px-4 py-3 text-sm text-mute">Perpustakaan masih kosong. Admin bisa mengimpor kitab di Kelola &gt; Perpustakaan.</p>}
        {daftar && daftar.length > 0 && (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {daftar.map((k) => (
              <li key={k.id}>
                <button type="button" onClick={() => { setSorot(null); setKursor(terakhir[k.id] || 1); setKitabId(k.id); }}
                  className="flex h-full w-full flex-col gap-1 rounded-2xl border border-line bg-surface px-4 py-3 text-left shadow-sm transition hover:border-brand hover:bg-soft">
                  {k.judul && k.judul !== k.judulLatin && <span {...tampilanTeks(k, 'text-xl')}>{k.judul}</span>}
                  <span className="text-sm font-semibold">{k.judulLatin}</span>
                  {k.pengarang && <span {...tampilanTeks(k, 'text-sm text-mute')}>{k.pengarang}</span>}
                  <span className="mt-auto pt-1 text-xs text-mute">{k.jumlahHalaman} halaman{k.fan ? ` · ${k.fan}` : ''}{terakhir[k.id] ? ` · terakhir dibaca urutan ${terakhir[k.id]}` : ''}</span>
                </button>
              </li>))}
          </ul>
        )}
      </div>
    );
  }

  // ---------- Pembaca ----------
  return (
    <div className={`fade-in ${bungkus}`} data-layar-lebar={lebarLayar ? '' : undefined}>
      <div className={`flex flex-wrap items-center gap-1.5 rounded-2xl border border-line bg-surface px-2 py-1.5 shadow-sm sm:gap-2 sm:px-3 sm:py-2 ${lebarLayar ? 'm-2 mb-0' : ''}`} role="toolbar" aria-label="Alat pembaca kitab">
        <Btn kind="ghost" className="!px-3 !py-1.5 !text-xs" onClick={() => { if (!bolehKeluarKitab()) return; setKitabId(''); setSorot(null); onPosisi({ kitabId: '', seq: 0 }); }} aria-label="Kembali ke daftar kitab"><X size={16} /><span className="hidden sm:inline">Kitab lain</span></Btn>
        {kitab && <p className="min-w-0 flex-1 truncate text-sm font-semibold sm:hidden" title={kitab.judulLatin}>{kitab.judulLatin}</p>}
        <Btn kind="ghost" className="!px-3 !py-1.5 !text-xs" onClick={() => { if (panelIsi && tabSamping === 'isi') setPanelIsi(false); else { setPanelIsi(true); setTabSamping('isi'); } }} aria-pressed={panelIsi && tabSamping === 'isi'}><List size={16} /><span className="hidden sm:inline">Daftar isi</span></Btn>
        <Btn kind="ghost" className="!px-3 !py-1.5 !text-xs" onClick={bukaCari} aria-pressed={panelIsi && tabSamping === 'cari'} aria-keyshortcuts="/" title="Cari teks di kitab ini (/)"><Search size={16} /><span className="hidden sm:inline">Cari teks</span></Btn>
        {onKirimSoal && <Btn kind="ghost" className="!px-3 !py-1.5 !text-xs" onClick={() => setPanelAi((v) => !v)} aria-pressed={panelAi} title="Terjemah, analisis, ekstrak fakta, dan buat soal dari teks yang diblok"><Sparkles size={16} /><span className="hidden sm:inline">Alat AI</span></Btn>}
        <Btn kind="ghost" className="!px-2.5 !py-1.5 !text-xs sm:!hidden" onClick={() => setAlatBuka((v) => !v)} aria-expanded={alatBuka} aria-label="Pengaturan tampilan" title="Pengaturan tampilan"><SlidersHorizontal size={16} /></Btn>
        <Btn kind="ghost" className="!px-2.5 !py-1.5 !text-xs sm:!hidden" onClick={() => setLebarLayar((v) => !v)} aria-pressed={lebarLayar} aria-label={lebarLayar ? 'Tutup layar lebar' : 'Layar lebar'} title={lebarLayar ? 'Tutup layar lebar' : 'Layar lebar'}>{lebarLayar ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</Btn>
        {/* Pengaturan: di HP berupa panel yang dibuka tombol di atas; di layar lebar (sm+) menyatu di baris yang sama (sm:contents). */}
        <div className={`${alatBuka ? 'mt-1 flex' : 'hidden'} w-full flex-wrap items-center gap-2 border-t border-line pt-2 sm:contents`}>
        <div className="flex items-center gap-1.5">
          <label htmlFor="bk-hal" className="text-xs text-mute">Hal. cetak</label>
          <input id="bk-hal" type="number" min="0" inputMode="numeric" className="field !w-20 !py-1.5" value={halInput} onChange={(e) => setHalInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); cari(); } }} />
          <Btn kind="ghost" className="!px-3 !py-1.5 !text-xs" onClick={cari} disabled={busy || !halInput} aria-label="Cari nomor halaman"><Search size={14} /></Btn>
        </div>
        <div className="flex items-center gap-1.5" role="group" aria-label="Ukuran huruf">
          <Btn kind="ghost" className="!px-2.5 !py-1.5 !text-xs" onClick={() => ubahPref({ ukuran: Math.max(0, pref.ukuran - 1) })} disabled={pref.ukuran <= 0} aria-label="Perkecil huruf"><Minus size={14} /></Btn>
          <span className="min-w-[3.2rem] text-center text-xs text-mute" aria-live="polite">{px}px</span>
          <Btn kind="ghost" className="!px-2.5 !py-1.5 !text-xs" onClick={() => ubahPref({ ukuran: Math.min(UKURAN_HURUF.length - 1, pref.ukuran + 1) })} disabled={pref.ukuran >= UKURAN_HURUF.length - 1} aria-label="Perbesar huruf"><Plus size={14} /></Btn>
        </div>
        <label className="flex items-center gap-1.5 text-xs text-mute">Lebar
          <select aria-label="Lebar kolom baca" className="field !w-auto !py-1.5" value={pref.lebar} onChange={(e) => ubahPref({ lebar: e.target.value })}>
            {Object.entries(LEBAR_BACA).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
        <label className="flex items-center gap-1.5 text-xs text-mute">Tampil
          <select aria-label="Jumlah halaman per tampilan" className="field !w-auto !py-1.5" value={jumlah} onChange={(e) => { ubahPref({ lembar: Number(e.target.value) }); }}>
            <option value={1}>1 halaman</option><option value={2}>2 halaman</option></select></label>
        {bisaPisah && (
          <label className="flex items-center gap-1.5 text-xs text-mute">Bagian
            <select aria-label="Bagian halaman" className="field !w-auto !py-1.5" value={pref.bagian} onChange={(e) => ubahPref({ bagian: e.target.value })}>
              <option value="semua">Matn + syarah</option><option value="matn">Matn saja</option><option value="syarah">Syarah saja</option></select></label>)}
        <div className="flex items-center gap-1.5 sm:ml-auto">
          <Btn kind="ghost" className="!px-3 !py-1.5 !text-xs" onClick={salin} disabled={!halaman.length} aria-label="Salin teks halaman"><Copy size={14} />Salin</Btn>
          <div className="hidden sm:block">
            <Btn kind="soft" className="!px-3 !py-1.5 !text-xs" onClick={() => setLebarLayar((v) => !v)} aria-pressed={lebarLayar}>
              {lebarLayar ? <><Minimize2 size={14} />Tutup layar lebar</> : <><Maximize2 size={14} />Layar lebar</>}</Btn>
          </div>
        </div>
        </div>
      </div>

      {err && <div className={lebarLayar ? 'mx-2' : ''}><ErrorBox e={err} /></div>}
      {pesanVirtual && <p role="note" className={`rounded-xl bg-warn-bg px-4 py-2 text-xs text-warn ${lebarLayar ? 'mx-2 mt-2' : ''}`}>Halaman kitab ini dibagi otomatis saat diimpor, jadi nomor halamannya bukan nomor cetak. Rujukan soal ke kitab ini sebaiknya dicocokkan dengan edisi cetak.</p>}
      {kitab && (kitab.sumberJenis === 'pdf-ocr' || kitab.sumberJenis === 'epub-ocr') && halaman.some((x) => x.ocr && !x.diverifikasi) && <p role="note" className={`rounded-xl bg-warn-bg px-4 py-2 text-xs text-warn ${lebarLayar ? 'mx-2 mt-2' : ''}`}>Halaman ini hasil OCR dari kitab pindai: huruf dan harakat bisa keliru. Bandingkan dengan kitab cetak sebelum dijadikan rujukan soal.{bisaKoreksi ? ' Bila menemukan yang salah, klik "Koreksi teks" pada halaman.' : ' Temuan yang salah bisa disampaikan ke editor atau admin untuk dikoreksi.'}</p>}
      {kitab && !pesanVirtual && (kitab.sumberJenis === 'pdf' || kitab.sumberJenis === 'pdf-ocr') && <p role="note" className={`rounded-xl bg-soft px-4 py-2 text-xs text-soft-ink ${lebarLayar ? 'mx-2 mt-2' : ''}`}>Kitab ini diimpor dari PDF: nomor halaman mengikuti urutan PDF ditambah nomor awal yang diisi admin ({labelSumberJenis(kitab.sumberJenis)}).</p>}
      {kataSorot && hasilCari && hasilCari.total > 0 && halaman.length > 0 && (
        <p role="status" className={`flex flex-wrap items-center gap-2 rounded-xl bg-soft px-4 py-2 text-xs text-soft-ink ${lebarLayar ? 'mx-2 mt-2' : ''}`}>
          <b>Pencarian:</b> <span dir="auto" {...(arab ? { lang: 'ar' } : {})} className={`${arab ? 'ar ' : ''}text-sm`}>{hasilCari.q}</span> · {hasilCari.total.toLocaleString('id-ID')} halaman
          <button type="button" className="rounded-lg px-2 py-0.5 underline disabled:opacity-40 disabled:no-underline" disabled={!hasilSebelum} onClick={() => hasilSebelum && bukaHasil(hasilSebelum)}>Hasil sebelumnya</button>
          <button type="button" className="rounded-lg px-2 py-0.5 underline disabled:opacity-40 disabled:no-underline" disabled={!hasilBerikut} onClick={() => hasilBerikut && bukaHasil(hasilBerikut)}>Hasil berikutnya</button>
          <button type="button" className="ml-auto underline" onClick={() => setKataSorot(null)}>Hilangkan sorotan kata</button>
        </p>)}
      {sorot && halaman.length > 0 && (
        <p role="status" className={`flex flex-wrap items-center gap-2 rounded-xl bg-soft px-4 py-2 text-xs text-soft-ink ${lebarLayar ? 'mx-2 mt-2' : ''}`}>
          <b>Rujukan soal:</b> urutan {sorot.dari}{sorot.sampai > sorot.dari ? `–${sorot.sampai}` : ''} disorot.
          {kursor !== sorot.dari && <button type="button" className="underline" onClick={() => setKursor(kursorSah(sorot.dari, total, jumlah))}>Kembali ke halaman rujukan</button>}
          <button type="button" className="ml-auto underline" onClick={() => setSorot(null)}>Hilangkan sorotan</button>
        </p>)}

      {/* Saat menyunting daftar isi, penyunting menggantikan panel samping dan halaman kitab TETAP tampil di sebelahnya (di bawahnya pada layar sempit), supaya halaman yang tepat mudah ditetapkan. */}
      <div className={`grid min-h-0 gap-3 ${lebarLayar ? 'flex-1 p-2' : ''} ${bisaKoreksi && suntingIsi ? 'lg:grid-cols-[minmax(0,30rem)_minmax(0,1fr)]' : panelIsi ? 'lg:grid-cols-[18rem_minmax(0,1fr)]' : ''}`}>
        {bisaKoreksi && suntingIsi && isi && (
          <div className={`min-h-0 overflow-auto ${lebarLayar ? '' : 'max-h-[85vh] lg:sticky lg:top-2 lg:self-start'}`}>
            <DaftarIsiEditor key={isi.rev || 0} kitab={kitab} kitabId={kitabId} isi={isi} arab={arab} kursor={kursor} total={total} pem={pem} Btn={Btn} ErrorBox={ErrorBox} apiErr={apiErr}
              halamanAktif={halaman.map((x) => ({ seq: x.seq, hal: x.hal, juz: x.juz }))}
              onLihat={(seq) => setKursor(kursorSah(seq, total, jumlah))}
              ambilTerpilih={() => { const sel = typeof window !== 'undefined' && window.getSelection ? window.getSelection() : null; const area = areaRef.current; return sel && !sel.isCollapsed && area && area.contains(sel.anchorNode) ? sel.toString() : ''; }}
              onKotor={(v) => { kotorIsiRef.current = v; }}
              onSimpan={(r) => { setIsi((x) => ({ ...x, entri: r.entri, rev: r.rev })); kotorIsiRef.current = false; setSuntingIsi(false); setInfo(r.tidakBerubah ? 'Tidak ada perubahan untuk disimpan.' : 'Daftar isi disimpan. Pemilih bab dan pembaca langsung memakai daftar baru.'); }}
              onBatal={() => { kotorIsiRef.current = false; setSuntingIsi(false); }}
              onMuatUlang={() => { pem.simpanan.isi.delete(kitabId); kotorIsiRef.current = false; pem.isi(kitabId).then((x) => { setIsi(x); setSuntingIsi(false); setInfo('Daftar isi dimuat ulang dari server.'); }).catch(gagal); }} />
          </div>)}
        {panelIsi && !(bisaKoreksi && suntingIsi) && (
          <aside aria-label="Panel samping" className={`flex min-h-0 flex-col rounded-2xl border border-line bg-surface ${lebarLayar ? '' : 'max-h-[70vh]'}`}>
            <div className="flex gap-1 border-b border-line p-1.5" role="tablist" aria-label="Isi panel samping">
              {[['isi', 'Daftar isi'], ['cari', 'Cari teks']].map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={tabSamping === id} onClick={() => (id === 'cari' ? bukaCari() : setTabSamping('isi'))}
                  className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold ${tabSamping === id ? 'bg-soft text-soft-ink' : 'text-mute hover:bg-soft'}`}>{label}</button>))}
            </div>
            {tabSamping === 'cari' ? (
              <div className="flex min-h-0 flex-1 flex-col" role="tabpanel" aria-label="Cari teks">
                <form className="space-y-2 border-b border-line p-2" onSubmit={(e) => { e.preventDefault(); jalankanCari(0); }} role="search">
                  <div className="flex gap-1.5">
                    <input ref={cariRef} dir="auto" {...(arab ? { lang: 'ar' } : {})} type="search" aria-label="Kata yang dicari di seluruh kitab" className={`field ${arab ? 'ar ' : ''}!py-1.5 !text-base`} placeholder="Cari kata atau kalimat..." maxLength={200}
                      value={qCari} onChange={(e) => setQCari(e.target.value)} />
                    <Btn type="submit" kind="soft" className="!px-3 !py-1.5 !text-xs" disabled={cariBusy || !qCari.trim()} aria-label="Cari">{cariBusy ? <Loader2 size={14} className="spin" /> : <Search size={14} />}</Btn>
                  </div>
                  <label className="flex items-center gap-1.5 text-xs text-mute">Mode
                    <select aria-label="Mode pencarian" className="field !w-auto !py-1 !text-xs" value={modeCari} onChange={(e) => setModeCari(e.target.value)}>
                      {MODE_CARI.map((m) => <option key={m} value={m}>{m === 'frasa' ? 'Frasa persis' : 'Semua kata'}</option>)}</select></label>
                  <p className="text-[11px] leading-snug text-mute">Harakat dan variasi huruf (أ/ا، ة/ه، ى/ي) diabaikan. Awalan seperti ال dan بال ikut ditemukan.</p>
                </form>
                <div className="min-h-0 flex-1 overflow-auto p-1.5 text-sm" aria-live="polite">
                  {infoCari && <p className="flex items-center gap-2 p-2 text-xs text-mute">{cariBusy && <Loader2 size={13} className="spin" />}{infoCari}</p>}
                  {hasilCari && hasilCari.total > 0 && <p className="px-2 pb-1 text-xs text-mute">{hasilCari.total.toLocaleString('id-ID')} halaman memuat kata ini{hasilCari.adaLagi ? ` (menampilkan ${hasilLama.length} pertama)` : ''}.</p>}
                  <ul>
                    {hasilLama.map((r) => {
                      const babRes = entri[entriAktif(entri, r.seq)];
                      return (
                        <li key={r.seq}>
                          <button type="button" onClick={() => bukaHasil(r)} aria-current={r.seq >= kursor && r.seq <= kursor + jumlah - 1 ? 'true' : undefined}
                            className={`w-full rounded-lg px-2 py-1.5 ${arab ? 'text-right' : 'text-left'} leading-snug hover:bg-soft ${r.seq >= kursor && r.seq <= kursor + jumlah - 1 ? 'bg-soft' : ''}`}>
                            <span {...tk('block text-base')}>
                              {r.awalTerpotong ? '… ' : ''}{potongCuplikan(r, hasilCari.kata, hasilCari.mode).map((x, i) => (x.m ? <mark key={i} className="rounded bg-warn-bg px-0.5 text-ink">{x.t}</mark> : <React.Fragment key={i}>{x.t}</React.Fragment>))}{r.akhirTerpotong ? ' …' : ''}
                            </span>
                            <span className="block text-left text-[11px] text-mute">hal. {r.hal} · juz {r.juz}{r.jumlah > 1 ? ` · ${r.jumlah}×` : ''}{babRes ? <> · <span {...tk()}>{babRes.judul.slice(0, 40)}</span></> : null}</span>
                          </button>
                        </li>);
                    })}
                  </ul>
                  {hasilCari && hasilCari.adaLagi && (
                    <div className="p-2"><Btn kind="ghost" className="!px-3 !py-1.5 !text-xs" onClick={() => jalankanCari(hasilLama.length)} disabled={cariBusy}>Muat hasil berikutnya</Btn></div>)}
                </div>
              </div>
            ) : (
              <>
                <div className="border-b border-line p-2">
                  <input aria-label="Cari judul di daftar isi" className="field !py-1.5 !text-sm" placeholder="Cari judul bab..." value={saring} onChange={(e) => setSaring(e.target.value)} />
                </div>
                {bisaKoreksi && isi && (
                  <div className="border-b border-line p-2">
                    <Btn kind="soft" className="w-full !px-3 !py-1.5 !text-xs" onClick={() => { if (!bolehTinggal()) return; kotorRef.current = false; setSunting(null); setSuntingIsi(true); }}>
                      {entri.length ? 'Sunting daftar isi' : 'Buat daftar isi'}</Btn>
                  </div>)}
                {!isi ? <p className="flex items-center gap-2 p-3 text-xs text-mute"><Loader2 size={13} className="spin" />Memuat daftar isi...</p>
                  : !entri.length ? <p className="p-3 text-xs text-mute">Kitab ini tidak punya daftar isi terdeteksi. Pakai kolom Hal. cetak untuk berpindah, atau tab Cari teks.{bisaKoreksi ? ' Sebagai editor atau admin, Anda bisa membuatnya dengan tombol di atas.' : ''}</p>
                  : (
                    <ul className="min-h-0 flex-1 overflow-auto p-1.5 text-sm">
                      {daftarTampil.map(({ e, i }) => (
                        <li key={i}>
                          <button type="button" onClick={() => { setSorot(null); setKursor(kursorSah(e.seq, total, jumlah)); setInfo(''); }} aria-current={i === aktif ? 'true' : undefined}
                            className={`w-full rounded-lg px-2 py-1.5 ${arab ? 'text-right' : 'text-left'} leading-snug hover:bg-soft ${i === aktif ? 'bg-soft font-semibold text-soft-ink' : ''}`}>
                            <span {...tk('block text-base')}>{`${'– '.repeat(Math.max(0, (e.level || 1) - 1))}${e.judul}`}</span>
                            <span className="block text-left text-[11px] text-mute">hal. {e.hal}</span>
                          </button>
                        </li>))}
                      {!daftarTampil.length && <li className="p-3 text-xs text-mute">Tidak ada judul yang cocok.</li>}
                    </ul>)}
              </>
            )}
          </aside>)}

        <section ref={areaRef} aria-label="Isi kitab" aria-busy={busy} style={{ touchAction: 'pan-y pinch-zoom' }} className={`min-h-0 min-w-0 rounded-2xl border border-line bg-surface ${lebarLayar ? 'overflow-auto' : ''}`}>
          {kitab && (
            <div className="flex flex-wrap items-baseline gap-x-3 border-b border-line px-3 py-1.5 sm:px-4 sm:py-2">
              <span {...tk('text-base sm:text-lg')}>{kitab.judul}</span>
              <span className="hidden text-xs text-mute sm:inline">{kitab.judulLatin}</span>
              {babInfo && entri[aktif] && <span className="text-xs text-mute">· bab: <span {...tk()}>{entri[aktif].judul}</span></span>}
            </div>)}
          {bisaKoreksi && nomorBuka && kitab && (
            <div className="p-2 sm:p-3">
              <PenyuntingNomor key={kitabId} kitab={kitab} kitabId={kitabId} total={total} kursor={kursor} pem={pem} Btn={Btn} ErrorBox={ErrorBox} apiErr={apiErr} admin={bisaAdmin} onSelesai={selesaiNomor} onTutup={() => setNomorBuka(false)} />
            </div>)}
          {bisaKoreksi && batas && kitab && (
            <div className="p-2 sm:p-3">
              <PenandaBatasCetak key={kitabId} kitab={kitab} kitabId={kitabId} total={total} pem={pem} Btn={Btn} ErrorBox={ErrorBox} apiErr={apiErr} admin={bisaAdmin} batas={batas} onUbah={setBatas} onTutup={() => setBatas(null)}
                onLompat={(seq) => { setSorot(null); setKursor(kursorSah(seq, total, jumlah)); }} onSelesai={selesaiBatas} />
            </div>)}
          {!halaman.length && (busy || !isi) && <p className="flex items-center gap-2 p-6 text-sm text-mute"><Loader2 size={16} className="spin" />Memuat halaman...</p>}
          {halaman.length > 0 && (
            <div data-gesek-isi dir={arab ? 'rtl' : 'ltr'} className={`mx-auto flex gap-4 px-1.5 py-3 sm:px-4 sm:py-5 ${jumlah === 2 ? 'max-w-none flex-col xl:flex-row' : lebar.kelas}`}>
              {halaman.map((p) => {
                const disorot = sorot && p.seq >= sorot.dari && p.seq <= sorot.sampai;
                const teks = gabungBait(bagianTeks(p, bagian));
                return (
                  <article key={p.seq} data-seq={p.seq} aria-label={`Halaman ${p.hal}`} className={`min-w-0 flex-1 rounded-xl px-2 py-2 sm:px-4 sm:py-3 ${disorot ? 'bg-soft ring-2 ring-brand' : ''}`}>
                    <header dir="ltr" className="mb-2 flex select-none flex-wrap items-center gap-x-3 gap-y-1 border-b border-line pb-1.5 text-xs text-mute">
                      <b className="text-ink">Hal. {p.hal}</b><span>juz {p.juz}</span><span className="hidden sm:inline">urutan {p.seq}/{total}</span>
                      {p.potongan && <span>bagian {p.potongan.ke}/{p.potongan.dari}</span>}
                      {p.nomorAnomali && <span className="text-warn">nomor cetak {p.nomorAnomali}</span>}
                      {(() => { // PDF asli di Cloudinary (kitab.berkas dari server): buka di tab baru pada halaman PDF yang sesuai; versi gambar cocok untuk HP
                        const pdf = urlBukaPdf(kitab.berkas, p.seq); if (!pdf) return null;
                        const gambar = urlGambarHalaman(pdf.bagian, p.seq);
                        const ket = pdf.basi ? 'nomor halaman PDF belum dipetakan ulang' : (pdf.perkiraan ? 'nomor halaman PDF perkiraan' : '');
                        return (<>
                          <a href={pdf.url} target="_blank" rel="noopener noreferrer" title={ket || 'Buka PDF asli di tab baru'} className="inline-flex items-center gap-1 underline"><FileText size={12} />PDF asli{pdf.halamanPdf ? ` hal. ${pdf.halamanPdf}${pdf.perkiraan ? '?' : ''}` : ''}</a>
                          {gambar && <a href={gambar} target="_blank" rel="noopener noreferrer" title="Halaman PDF ini sebagai gambar (cocok untuk HP)" className="underline">gambar</a>}
                        </>);
                      })()}
                      {p.diverifikasi && <span className="inline-flex items-center gap-1 rounded-full bg-ok-bg px-2 py-0.5 font-semibold text-ok"><BadgeCheck size={12} /><span className="sm:hidden">terverifikasi</span><span className="hidden sm:inline">dicocokkan dengan kitab asli</span></span>}
                      {p.dikoreksi && <span className="rounded-full bg-soft px-2 py-0.5 text-soft-ink">dikoreksi</span>}
                      {disorot && <span className="ml-auto rounded-full bg-brand px-2 py-0.5 font-semibold text-brand-fg">rujukan soal</span>}
                      {bisaKoreksi && <button type="button" onClick={() => { setBatas(null); setNomorBuka(true); }} className={`${disorot ? '' : 'ml-auto '}inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 font-semibold text-ink hover:border-brand hover:bg-soft`} aria-label={`Sesuaikan nomor halaman ${p.hal}`}><Hash size={12} /><span className="hidden sm:inline">Nomor hal.</span></button>}
                      {bisaKoreksi && <button type="button" onClick={() => { setNomorBuka(false); setBatas((s) => s || { tanda: [], rev: 0, kotor: false, muat: false, usang: false, hal: '', juz: '' }); }} className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 font-semibold text-ink hover:border-brand hover:bg-soft" aria-label="Tandai batas halaman cetak" aria-pressed={!!batas}><Scissors size={12} /><span className="hidden sm:inline">Tandai hal. cetak</span></button>}
                      {bisaKoreksi && sunting !== p.seq && <button type="button" onClick={() => { if (sunting !== null && !bolehTinggal()) return; kotorRef.current = false; setSunting(p.seq); }} className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 font-semibold text-ink hover:border-brand hover:bg-soft" aria-label={`Koreksi teks halaman ${p.hal}`}><Pencil size={12} /><span className="hidden sm:inline">Koreksi teks</span></button>}
                    </header>
                    {bisaKoreksi && sunting === p.seq ? (
                      <PenyuntingHalaman key={`${p.seq}:${p.rev || 0}`} p={p} kitab={kitab} kitabId={kitabId} arab={arab} px={px} pem={pem} Btn={Btn} ErrorBox={ErrorBox} apiErr={apiErr}
                        onKotor={(v) => { kotorRef.current = v; }} onBatal={() => { kotorRef.current = false; setSunting(null); }}
                        onSimpan={(hb, tanpaUbah) => { setHalaman((l) => l.map((x) => (x.seq === hb.seq ? hb : x))); kotorRef.current = false; setSunting(null); setInfo(tanpaUbah ? 'Tidak ada perubahan untuk disimpan.' : 'Koreksi disimpan. Pencarian dan pemilih kitab memakai teks baru.'); }}
                        onMuatUlang={async () => { pem.lupakan(kitabId, p.seq); kotorRef.current = false; setSunting(null); try { setHalaman(await pem.halaman(kitabId, kursor, kursor + jumlah - 1, total)); setErr(null); } catch (e) { gagal(e); } }} />
                    ) : bisaKoreksi && batas ? (
                      <TeksBertanda p={p} tanda={batas.tanda} arab={arab} px={px} bahasa={kitab && kitab.bahasa && kitab.bahasa !== 'lain' ? kitab.bahasa : (arab ? 'ar' : undefined)} onKetuk={ketukBaris} />
                    ) : (
                    <div {...(kitab && kitab.bahasa && kitab.bahasa !== 'lain' ? { lang: kitab.bahasa } : (arab ? { lang: 'ar' } : {}))} className={`${arab ? 'ar text-right' : 'text-left'} whitespace-pre-wrap break-words`} style={{ fontSize: `${px}px`, lineHeight: arab ? 2.15 : 1.75 }}>
                      {teks ? (adaStruktur(teks) ? <TeksBerstruktur teks={teks} reSorot={reSorot} arab={arab} /> : potongSorot(teks, reSorot).map((x, i) => (x.m ? <mark key={i} className="rounded bg-warn-bg px-0.5 text-ink">{x.t}</mark> : <React.Fragment key={i}>{x.t}</React.Fragment>)))
                        : <span className="text-sm text-mute" dir="ltr">(halaman tanpa teks pada bagian ini)</span>}
                    </div>
                    )}
                  </article>);
              })}
            </div>)}
        </section>
      </div>

      {/* Bilah pindah halaman menempel di bawah layar (HP dan PC). Di PC, saat panel Alat AI terbuka, dibiarkan diam agar panel tidak menutupi teks. */}
      <div className={lebarLayar ? 'm-2 mt-0 space-y-2' : `sticky bottom-2 z-10 space-y-2 ${panelAi && onKirimSoal ? 'sm:static' : ''}`}>
      {onKirimSoal && panelAi && kitab && !batas && sunting === null && (
        <AlatTeksKitab Btn={Btn} callApi={callApi} apiErr={apiErr} kitab={kitab} kitabId={kitabId} cakupan={cakupan} arab={arab} konteks={konteksSoal} formTerisi={formTerisi}
          onHapusPilihan={() => { setPilihan(null); try { window.getSelection().removeAllRanges(); } catch { /* tidak ada blok */ } }}
          onKirim={(o) => { const k = kirimanDariCakupan({ kitab, kitabId, cakupan, katalog, babNama: babInfo && entri[aktif] ? entri[aktif].judul : '' }); if (!k) { setInfo('Belum ada teks untuk dikirim.'); return; } onKirimSoal({ ...o, kiriman: k }); }} />)}
      <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-2 py-1.5 shadow-sm sm:px-3 sm:py-2">
        <Btn kind="ghost" className="!px-3 !py-1.5 !text-xs" onClick={() => geser(-1)} disabled={busy || kursor <= 1} aria-label="Halaman sebelumnya" aria-keyshortcuts={arab ? 'ArrowRight' : 'ArrowLeft'} title={arab ? 'Halaman sebelumnya (→)' : 'Halaman sebelumnya (←)'}>{arab ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}<span className="hidden sm:inline">Sebelumnya</span></Btn>
        <div className="min-w-0 flex-1">
          {(() => { const pos = pratinjau ?? kursor; const pct = persenKursor(pos, total); return (
            <div ref={barRef} role="slider" tabIndex={total ? 0 : -1} aria-label="Posisi baca: seret untuk pindah halaman" aria-disabled={!total} aria-valuemin={1} aria-valuemax={total || 1} aria-valuenow={pos} aria-valuetext={`Urutan ${pos} dari ${total}`}
              onPointerDown={barMulai} onPointerMove={barGerak} onPointerUp={barLepas} onPointerCancel={barBatal}
              onKeyDown={(e) => { if (e.key === 'Home') { e.preventDefault(); setInfo(''); setKursor(1); } else if (e.key === 'End') { e.preventDefault(); setInfo(''); setKursor(kursorSah(total, total, jumlah)); } }}
              style={{ touchAction: 'none' }} className={`relative -my-2 select-none rounded-full py-3 outline-none focus-visible:ring-2 focus-visible:ring-brand ${total ? 'cursor-pointer' : ''}`}>
              <div className="h-1.5 overflow-hidden rounded-full bg-soft"><div className={`h-full bg-brand ${pratinjau === null ? 'transition-all' : ''}`} style={{ width: `${pct}%` }} /></div>
              <span aria-hidden="true" className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full border-2 border-surface bg-brand shadow ${pratinjau === null ? 'transition-all' : 'scale-125'}`} style={{ left: `calc(${pct}% - ${(pct * 0.16).toFixed(2)}px)` }} />
            </div>); })()}
          <p className="mt-1 text-center text-xs text-mute">{pratinjau !== null ? <>Lepas untuk membuka urutan <b className="text-ink">{pratinjau}</b>/{total}</> : halaman.length ? <>Hal. <b className="text-ink">{halaman.length > 1 ? `${halaman[0].hal}–${halaman[halaman.length - 1].hal}` : halaman[0].hal}</b> · urutan {kursor}/{total}</> : `Urutan ${kursor}/${total}`}{info ? ` · ${info}` : ''}</p>
        </div>
        <Btn kind="ghost" className="!px-3 !py-1.5 !text-xs" onClick={() => geser(1)} disabled={busy || kursor + jumlah - 1 >= total} aria-keyshortcuts={arab ? 'ArrowLeft' : 'ArrowRight'} aria-label="Halaman berikutnya" title={arab ? 'Halaman berikutnya (←, arah baca Arab)' : 'Halaman berikutnya (→)'}><span className="hidden sm:inline">Berikutnya</span>{arab ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}</Btn>
      </div>
      </div>
      {kembar.length > 0 && (
        <div className={`flex flex-wrap items-center gap-2 ${lebarLayar ? 'mx-2 mb-2' : ''}`} role="group" aria-label="Pilih halaman bernomor kembar">
          {kembar.map((p) => <Btn key={p.seq} kind="soft" className="!px-3 !py-1.5 !text-xs" onClick={() => { setSorot(null); setKursor(kursorSah(p.seq, total, jumlah)); setKembar([]); setInfo(''); }}>Urutan {p.seq}{p.bab ? ` · ${p.bab.slice(0, 24)}` : ''}</Btn>)}
        </div>)}
    </div>
  );
}
