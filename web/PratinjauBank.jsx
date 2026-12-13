import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import * as NK from './lib/naskah.js';
import * as NM from './lib/naskahMeta.js';
import { penandaNaskah } from './lib/penandaPengguna.js';
import { bacaPref, ejaanTersimpan } from './lib/dasar.js';
import { Label, ProfilCtx, Select, useCfg, usePegon } from './ui.jsx';
import KertasNaskah from './KertasNaskah.jsx';

/* ---------- Pratinjau Word dari Bank Soal ----------
 * Soal yang dipilih di Bank Soal ditata seperti naskah ujian Dauri (sama dengan berkas Word dari tab Export), teks soal dalam Pegon.
 * Hanya-baca: tidak mengubah soal, tidak mengunduh. Tingkat, kelas, mapel, dan Dauri diambil dari soal itu sendiri;
 * kop lain (baris, tahun ajaran, ejaan) dari pengaturan naskah yang tersimpan di Export; Penanda dari akun pengguna. */
export default function PratinjauBank({ soal, onTutup }) {
  const cfg = useCfg();
  const profil = React.useContext(ProfilCtx);
  const { P, gagal, ulang } = usePegon();
  const [pegon, setPegon] = useState(true);
  const [kunci, setKunci] = useState(false);
  const daftar = useMemo(() => (Array.isArray(soal) ? soal : []), [soal]);
  const idSoal = useMemo(() => NM.identitasSoal(daftar), [daftar]);
  const peringatan = NM.peringatanKeberagaman(idSoal);
  const meta = useMemo(() => {
    const dasar = { ...NK.META_AWAL, ...bacaPref('naskahMeta', {}) };
    dasar.penanda = penandaNaskah(profil.penanda, dasar.penanda);
    return NM.selaraskanDenganSoal(cfg, dasar, daftar);
  }, [cfg, daftar, profil.penanda]);
  const [dawr, setDawr] = useState(() => NK.dauriSah(meta.dawr));
  const naskah = useMemo(() => NK.susunNaskah(daftar, dawr), [daftar, dawr]);
  const ejaan = P ? P.ejaanSah(meta.ejaan || ejaanTersimpan()) : 'alqolam';
  const ubah = useMemo(() => (pegon && P ? (t) => P.convertTextEjaan(String(t || ''), ejaan).pegon : null), [pegon, P, ejaan]);
  const ragu = useMemo(() => (ubah ? NK.kataRagu(naskah, (t) => P.convertTextEjaan(String(t || ''), ejaan), { narasi: false }) : []), [ubah, naskah, P, ejaan]);

  useEffect(() => { // Esc menutup; halaman di belakang tidak ikut bergulir selama panel terbuka
    const tombol = (e) => { if (e.key === 'Escape') onTutup(); };
    window.addEventListener('keydown', tombol);
    const lama = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', tombol); document.body.style.overflow = lama; };
  }, [onTutup]);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-2 sm:p-6" role="dialog" aria-modal="true" aria-label="Pratinjau Word naskah ujian" onClick={(e) => { if (e.target === e.currentTarget) onTutup(); }}>
      <div className="mx-auto max-w-4xl space-y-3 rounded-2xl bg-surface p-3 shadow-2xl sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div><h2 className="text-base font-bold">Pratinjau Word ({daftar.length} soal)</h2>
            <p className="text-xs text-mute">Hanya tampilan. Untuk mengunduh berkas Word, kirim soal ke tab Export.</p></div>
          <button type="button" onClick={onTutup} aria-label="Tutup pratinjau" className="rounded-lg p-2 text-mute hover:bg-soft"><X size={18} /></button>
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
        {ragu.length > 0 && <p role="status" className="rounded-lg bg-warn-bg px-3 py-2 text-xs leading-relaxed text-warn"><b>{ragu.length} kata diragukan mesin Pegon:</b> {ragu.map((x) => x.kata).join(', ')}. Periksa di tab Pegonizer.</p>}
        {naskah.peringatan.map((t, i) => <p key={i} role="status" className="rounded-lg bg-warn-bg px-3 py-2 text-xs text-warn">{t}</p>)}
        {naskah.tidakDipakai.length > 0 && <p role="status" className="rounded-lg bg-warn-bg px-3 py-2 text-xs text-warn">{naskah.tidakDipakai.length} soal tidak masuk naskah: {naskah.tidakDipakai.slice(0, 3).map((x) => x.alasan).join('; ')}{naskah.tidakDipakai.length > 3 ? '…' : ''}</p>}
        <KertasNaskah naskah={naskah} meta={meta} ubah={ubah} kunci={kunci} />
      </div>
    </div>
  );
}
