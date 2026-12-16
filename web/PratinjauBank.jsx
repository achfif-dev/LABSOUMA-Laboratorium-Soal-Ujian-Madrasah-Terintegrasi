import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Save, Undo2, X } from 'lucide-react';
import * as NK from './lib/naskah.js';
import * as NM from './lib/naskahMeta.js';
import * as SB from './lib/suntingBank.js';
import { penandaNaskah } from './lib/penandaPengguna.js';
import { bacaPref, ejaanTersimpan } from './lib/dasar.js';
import { Btn, Label, ProfilCtx, Select, useCfg, usePegon } from './ui.jsx';
import KertasNaskah from './KertasNaskah.jsx';
import { PratinjauNaskah } from './PratinjauNaskah.jsx';

/* ---------- Pratinjau Word dari Bank Soal ----------
 * Soal yang dipilih di Bank Soal ditata seperti naskah ujian Dauri (sama dengan berkas Word dari tab Export).
 *
 * Soal berstatus Draft (yang boleh Anda ubah) bisa disunting langsung di sini, seperti di Paket Dauri:
 *   - Kolom "Latin" = sumber data. Ketik di situ; tersimpan ke soal bila menekan "Simpan".
 *   - Kolom "Pegon" = hasil mesin dari Latin, tetap tampil dan ikut berubah. Pegon tidak disimpan di soal, jadi bila ada kata Pegon yang
 *     salah, ketik perbaikannya langsung di kolom Pegon: koreksi itu masuk kamus Pegon perangkat ini (kata Latin -> ejaan), sehingga
 *     pratinjau dan berkas Word yang dibuat sesudahnya memakai ejaan yang sama.
 * Tanpa `onSimpan` komponen ini hanya-baca seperti sebelumnya (kecuali koreksi Pegon).
 *
 * Props:
 *   soal           daftar soal (objek Firestore { id, ... }) yang dipratinjau
 *   onTutup        menutup panel
 *   canEdit        (q) => boolean: soal ini boleh diubah pengguna (aturan Firestore tetap yang menentukan)
 *   onSimpan       async ([{ id, perubahan }]) => ({ ok: string[], gagal: [{ id, pesan }] }); tanpa ini tidak ada penyuntingan Latin
 *   onEditPenuh    (q) => void: buka form Penyusunan lengkap untuk soal itu (kutipan, pembahasan, dst.) */
export default function PratinjauBank({ soal, onTutup, canEdit, onSimpan, onEditPenuh }) {
  const cfg = useCfg();
  const profil = React.useContext(ProfilCtx);
  const { P, gagal, ulang } = usePegon();
  const [pegon, setPegon] = useState(true);
  const dasar = useMemo(() => (Array.isArray(soal) ? soal : []), [soal]);
  const dasarPerId = useMemo(() => new Map(dasar.map((q) => [q.id, q])), [dasar]);
  // canEdit dibuat ulang tiap render induk; lewat ref agar daftar soal yang boleh disunting hanya dihitung ulang saat datanya berubah.
  const canEditRef = useRef(canEdit); canEditRef.current = canEdit;
  const bisaSimpan = !!onSimpan;
  const idBisa = useMemo(() => new Set(bisaSimpan ? dasar.filter((q) => SB.bisaSuntingPratinjau(q, canEditRef.current)).map((q) => q.id) : []), [dasar, bisaSimpan]);
  const bisaEdit = idBisa.size > 0;
  const [kunci, setKunci] = useState(bisaEdit); // saat menyunting, kunci (merah) tampil dulu supaya kunci jawaban ikut diperiksa
  const [tampil, setTampil] = useState('dua'); // 'dua' = Latin + Pegon, 'latin', 'pegon'
  const [suntingan, setSuntingan] = useState({}); // id -> soal hasil suntingan (salinan penuh), belum tentu tersimpan
  const [simpanBusy, setSimpanBusy] = useState(false);
  const [pesan, setPesan] = useState(null); // { jenis: 'ok' | 'warn' | 'bad', teks }
  const [kamusVer, setKamusVer] = useState(0); // naik tiap koreksi Pegon agar hasil mesin dihitung ulang

  // Soal yang tampil = hasil suntingan bila ada, selain itu soal aslinya. `_uid` dipakai PratinjauNaskah untuk menunjuk butir.
  const daftar = useMemo(() => dasar.map((q) => ({ ...(suntingan[q.id] || q), _uid: q.id })), [dasar, suntingan]);
  // Yang benar-benar belum tersimpan: selisih terhadap soal di bank (setelah tersimpan, soal di bank ikut berubah dan selisihnya hilang sendiri).
  const belumTersimpan = useMemo(() => {
    const hasil = [];
    for (const q of dasar) {
      const s = suntingan[q.id]; if (!s || !idBisa.has(q.id)) continue;
      const perubahan = SB.bidangBerubahPratinjau(q, s);
      if (Object.keys(perubahan).length) hasil.push({ id: q.id, perubahan, soal: s });
    }
    return hasil;
  }, [dasar, suntingan, idBisa]);
  const adaBelum = belumTersimpan.length > 0;

  const idSoal = useMemo(() => NM.identitasSoal(daftar), [daftar]);
  const peringatan = NM.peringatanKeberagaman(idSoal);
  const meta = useMemo(() => {
    const awal = { ...NK.META_AWAL, ...bacaPref('naskahMeta', {}) };
    awal.penanda = penandaNaskah(profil.penanda, awal.penanda);
    return NM.selaraskanDenganSoal(cfg, awal, dasar);
  }, [cfg, dasar, profil.penanda]);
  const [dawr, setDawr] = useState(() => NK.dauriSah(meta.dawr));
  const naskah = useMemo(() => NK.susunNaskah(daftar, dawr), [daftar, dawr]);
  const ejaan = P ? P.ejaanSah(meta.ejaan || ejaanTersimpan()) : 'alqolam';
  // eslint-disable-next-line react-hooks/exhaustive-deps -- kamusVer sengaja dipakai: kamus Pegon berubah di dalam mesin (bukan state React)
  const ubah = useMemo(() => (pegon && P ? (t) => P.convertTextEjaan(String(t || ''), ejaan).pegon : null), [pegon, P, ejaan, kamusVer]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ragu = useMemo(() => (ubah ? NK.kataRagu(naskah, (t) => P.convertTextEjaan(String(t || ''), ejaan), { narasi: false }) : []), [ubah, naskah, P, ejaan, kamusVer]);
  const lookup = useMemo(() => new Map(daftar.map((q) => [q.id, { soal: q }])), [daftar]);
  const tidakBisa = dasar.length - idBisa.size;

  // Menutup: bila ada suntingan Latin yang belum disimpan, tanya dulu (suntingan hilang bila panel ditutup).
  const tutup = useCallback(() => {
    if (adaBelum && !window.confirm(`${belumTersimpan.length} soal punya suntingan yang belum disimpan. Tutup tanpa menyimpan?`)) return;
    onTutup();
  }, [adaBelum, belumTersimpan.length, onTutup]);
  const tutupRef = useRef(tutup); tutupRef.current = tutup;
  useEffect(() => { // Esc menutup; halaman di belakang tidak ikut bergulir selama panel terbuka
    // Esc di dalam kolom suntingan hanya membatalkan ketikan (Teks memanggil preventDefault), jangan sampai menutup seluruh panel.
    const tombol = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) tutupRef.current(); };
    window.addEventListener('keydown', tombol);
    const lama = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', tombol); document.body.style.overflow = lama; };
  }, []);
  useEffect(() => { // cegah tab tertutup tanpa sengaja saat ada suntingan belum tersimpan
    if (!adaBelum) return undefined;
    const h = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [adaBelum]);

  /* ---- Suntingan Latin ---- */
  const ubahLatin = useCallback((uid, medan, nilai) => {
    if (!idBisa.has(uid)) return;
    setPesan(null);
    setSuntingan((s) => {
      const lama = s[uid] || dasarPerId.get(uid); if (!lama) return s;
      const baru = SB.sunting(lama, medan, nilai);
      return baru === lama ? s : { ...s, [uid]: baru };
    });
  }, [idBisa, dasarPerId]);

  const batalkanSemua = () => { if (!adaBelum || window.confirm('Buang semua suntingan yang belum disimpan?')) { setSuntingan({}); setPesan(null); } };

  const simpan = async () => {
    if (!onSimpan || !adaBelum || simpanBusy) return;
    const bermasalah = belumTersimpan.filter((x) => SB.galatButir(x.soal).length);
    if (bermasalah.length && !window.confirm(`${bermasalah.length} soal masih punya masalah (ditandai merah di bawah nomornya, mis. opsi kosong). Tetap simpan sebagai Draft?`)) return;
    setSimpanBusy(true); setPesan(null);
    try {
      const h = await onSimpan(belumTersimpan.map(({ id, perubahan }) => ({ id, perubahan })));
      const ok = (h && h.ok) || []; const bad = (h && h.gagal) || [];
      if (bad.length) setPesan({ jenis: 'bad', teks: `${ok.length} soal tersimpan, ${bad.length} gagal: ${bad.slice(0, 3).map((x) => x.pesan).join('; ')}${bad.length > 3 ? '…' : ''} Suntingan yang gagal tetap ada di sini.` });
      else setPesan({ jenis: 'ok', teks: `${ok.length} soal Draft tersimpan.` });
    } catch (e) {
      setPesan({ jenis: 'bad', teks: (e && e.message) || 'Gagal menyimpan. Periksa koneksi lalu coba lagi. Suntingan Anda masih ada di sini.' });
    } finally { setSimpanBusy(false); }
  };

  /* ---- Koreksi Pegon -> kamus ---- */
  const koreksi = useCallback((latin, pegonSekarang, pegonBaru) => {
    if (!P) return false;
    const r = SB.koreksiPegon(latin, pegonSekarang, pegonBaru);
    if (!r.ok) { setPesan({ jenis: 'bad', teks: r.pesan }); return false; }
    if (!r.entri.length) { setPesan({ jenis: 'warn', teks: 'Tidak ada ejaan kata yang berubah (tanda baca mengikuti kalimat Latin).' }); return false; }
    for (const e of r.entri) {
      const h = P.kamus.tambahArab(e.latin, e.arab);
      if (!h.ok) { setPesan({ jenis: 'bad', teks: `Kata “${e.latin}” tidak bisa disimpan ke kamus: ${h.pesan}` }); return false; }
    }
    setKamusVer((v) => v + 1);
    // Periksa hasilnya: kadang aturan imbuhan mesin tetap menulis ejaan lain meski kata sudah ada di kamus.
    const rapi = String(latin || '').replace(/\s+/g, ' ').trim();
    let sesudah = '';
    try { sesudah = P.convertTextEjaan(rapi, ejaan).pegon; } catch (e) { sesudah = ''; }
    const beda = SB.koreksiPegon(rapi, sesudah, pegonBaru);
    const daftarKata = r.entri.map((e) => e.latin).join(', ');
    if (beda.ok && beda.entri.length) setPesan({ jenis: 'warn', teks: `Kata ${daftarKata} dimasukkan ke kamus, tetapi mesin masih menulis ejaan lain pada kalimat ini (aturan imbuhan). Periksa di tab Pegonizer.` });
    else setPesan({ jenis: 'ok', teks: `Koreksi Pegon disimpan ke kamus perangkat ini: ${daftarKata}. Pratinjau dan berkas Word dari perangkat ini memakainya. Agar dipakai semua pengguna, editor/admin bisa membagikannya lewat Pegonizer › Kelola kamus tambahan.` });
    return true;
  }, [P, ejaan]);
  const suntingPegon = useMemo(() => (P && pegon ? { onKoreksi: koreksi } : null), [P, pegon, koreksi]);

  const bukaPenuh = useCallback((uid) => {
    const q = dasarPerId.get(uid); if (!q || !onEditPenuh) return;
    if (adaBelum && !window.confirm('Ada suntingan yang belum disimpan. Membuka form lengkap menutup pratinjau dan membuang suntingan itu. Lanjutkan?')) return;
    onTutup(); onEditPenuh(q);
  }, [dasarPerId, onEditPenuh, adaBelum, onTutup]);

  const lebar = bisaEdit && tampil === 'dua' ? 'max-w-7xl' : 'max-w-4xl';
  const warnaPesan = { ok: 'bg-ok-bg text-ok', warn: 'bg-warn-bg text-warn', bad: 'bg-bad-bg text-bad' };
  const tombolTampil = (nilai, label) => (
    <button type="button" aria-pressed={tampil === nilai} onClick={() => setTampil(nilai)}
      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${tampil === nilai ? 'bg-brand text-white' : 'border border-line hover:bg-soft'}`}>{label}</button>
  );

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-2 sm:p-6" role="dialog" aria-modal="true" aria-label="Pratinjau Word naskah ujian" onClick={(e) => { if (e.target === e.currentTarget) tutup(); }}>
      <div className={`mx-auto ${lebar} space-y-3 rounded-2xl bg-surface p-3 shadow-2xl sm:p-5`}>
        <div className="sticky top-0 z-20 -mx-3 -mt-3 space-y-2 rounded-t-2xl bg-surface px-3 pb-2 pt-3 shadow-sm sm:-mx-5 sm:-mt-5 sm:px-5 sm:pt-5">
          <div className="flex items-start justify-between gap-3">
            <div><h2 className="text-base font-bold">Pratinjau Word ({daftar.length} soal)</h2>
              <p className="text-xs text-mute">{bisaEdit
                ? `${idBisa.size} soal Draft bisa disunting langsung: ketik Latin di kolom Latin, Pegon mengikuti. Kata Pegon yang salah dikoreksi di kolom Pegon.${tidakBisa ? ` ${tidakBisa} soal lain hanya dibaca (bukan Draft atau bukan milik Anda).` : ''}`
                : 'Soal bukan Draft atau bukan milik Anda, jadi isinya hanya dibaca. Kata Pegon yang salah tetap bisa dikoreksi. Untuk mengunduh berkas Word, kirim soal ke tab Export.'}</p></div>
            <button type="button" onClick={tutup} aria-label="Tutup pratinjau" className="rounded-lg p-2 text-mute hover:bg-soft"><X size={18} /></button>
          </div>
          {bisaEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <Btn kind="primary" onClick={simpan} disabled={!adaBelum || simpanBusy}>{simpanBusy ? <Loader2 size={15} className="spin" /> : <Save size={15} />}{adaBelum ? `Simpan ${belumTersimpan.length} soal` : 'Tidak ada perubahan'}</Btn>
              {adaBelum && <Btn kind="ghost" onClick={batalkanSemua} disabled={simpanBusy}><Undo2 size={15} />Buang suntingan</Btn>}
              <span className="mr-auto" />
              <div className="flex gap-1" role="group" aria-label="Tampilan">{tombolTampil('dua', 'Latin + Pegon')}{tombolTampil('latin', 'Latin')}{tombolTampil('pegon', 'Pegon')}</div>
            </div>
          )}
          {pesan && <p role="status" aria-live="polite" className={`rounded-lg px-3 py-2 text-xs leading-relaxed ${warnaPesan[pesan.jenis] || warnaPesan.warn}`}>{pesan.teks}</p>}
        </div>
        <div className="flex flex-wrap items-end gap-x-5 gap-y-2 text-sm">
          <label className="inline-flex items-center gap-2 font-semibold"><input type="checkbox" className="h-4 w-4 accent-[var(--brand)]" checked={pegon} onChange={(e) => setPegon(e.target.checked)} />Tulis soal dalam Pegon</label>
          <label className="inline-flex items-center gap-2 font-semibold"><input type="checkbox" className="h-4 w-4 accent-[var(--brand)]" checked={kunci} onChange={(e) => setKunci(e.target.checked)} />Tampilkan kunci (merah)</label>
          <div className="min-w-[180px]"><Label htmlFor="pb-dauri">Dauri</Label>
            <Select id="pb-dauri" value={String(dawr)} onChange={(v) => setDawr(NK.dauriSah(v))}>{NK.DAFTAR_DAURI.map((d) => <option key={d.dawr} value={d.dawr}>{d.label}</option>)}</Select></div>
        </div>
        {pegon && !P && !gagal && <p className="rounded-lg bg-soft px-3 py-2 text-xs text-soft-ink" aria-busy="true">Memuat mesin Pegon… sementara teks tampil Latin.</p>}
        {pegon && gagal && <p role="alert" className="rounded-lg bg-bad-bg px-3 py-2 text-xs text-bad">Mesin Pegon gagal dimuat. <button type="button" className="font-semibold underline" onClick={ulang}>Coba lagi</button></p>}
        {peringatan && <p role="status" className="rounded-lg bg-warn-bg px-3 py-2 text-xs leading-relaxed text-warn">{peringatan}</p>}
        {ragu.length > 0 && <p role="status" className="rounded-lg bg-warn-bg px-3 py-2 text-xs leading-relaxed text-warn"><b>{ragu.length} kata diragukan mesin Pegon:</b> {ragu.map((x) => x.kata).join(', ')}. {suntingPegon ? 'Koreksi langsung di kolom Pegon, atau periksa di tab Pegonizer.' : 'Periksa di tab Pegonizer.'}</p>}
        {naskah.peringatan.map((t, i) => <p key={i} role="status" className="rounded-lg bg-warn-bg px-3 py-2 text-xs text-warn">{t}</p>)}
        {naskah.tidakDipakai.length > 0 && <p role="status" className="rounded-lg bg-warn-bg px-3 py-2 text-xs text-warn">{naskah.tidakDipakai.length} soal tidak masuk naskah: {naskah.tidakDipakai.slice(0, 3).map((x) => x.alasan).join('; ')}{naskah.tidakDipakai.length > 3 ? '…' : ''}</p>}
        {bisaEdit && (
          <details className="rounded-lg border border-line px-3 py-2 text-sm">
            <summary className="cursor-pointer font-semibold">Halaman kitab per soal{(() => { const n = daftar.filter((q) => idBisa.has(q.id) && !String(q.hal || '').trim()).length; return n ? ` · ${n} belum diisi` : ''; })()}</summary>
            <div className="mt-2 space-y-2">
              {daftar.map((q, i) => (idBisa.has(q.id) ? (
                <label key={q.id} className="flex items-center gap-2 text-xs">
                  <span className="min-w-0 flex-1 truncate">{i + 1}. {q.pertanyaan}</span>
                  <input className="field !w-24 !py-1.5" maxLength={20} placeholder="hal." aria-label={`Halaman kitab soal ${i + 1}`} value={q.hal || ''} disabled={simpanBusy} onChange={(e) => ubahLatin(q.id, 'hal', e.target.value)} />
                </label>
              ) : null))}
            </div>
          </details>
        )}
        <div className={bisaEdit && tampil === 'dua' ? 'grid items-start gap-4 lg:grid-cols-2' : ''}>
          {bisaEdit && tampil !== 'pegon' && (
            <section aria-label="Sunting soal dalam Latin" className="min-w-0">
              <h3 className="mb-1 text-sm font-bold">Latin <span className="font-normal text-mute">(sumber data, disimpan ke soal)</span></h3>
              <PratinjauNaskah naskah={naskah} lookup={lookup} meta={meta} kunci={kunci} onKunci={setKunci}
                onUbah={ubahLatin} bisa={(uid) => idBisa.has(uid)} onDetail={onEditPenuh ? bukaPenuh : undefined}
                peringatan={() => []} disabled={simpanBusy}
                catatanKaki="Tampilan teks Latin (data sumber). Pegon dibuat mesin dari teks ini dan tidak disimpan di soal." />
            </section>
          )}
          {(!bisaEdit || tampil !== 'latin') && (
            <section aria-label="Pratinjau Pegon" className="min-w-0">
              {bisaEdit && <h3 className="mb-1 text-sm font-bold">Pegon <span className="font-normal text-mute">(hasil mesin dari Latin; ketuk kata yang salah untuk mengoreksi)</span></h3>}
              {!bisaEdit && suntingPegon && <p className="mb-1 text-xs text-mute">Ketuk teks Pegon yang salah untuk mengoreksinya; koreksi masuk kamus Pegon perangkat ini, bukan mengubah soal.</p>}
              <KertasNaskah naskah={naskah} meta={meta} ubah={ubah} kunci={kunci} sunting={suntingPegon} />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
