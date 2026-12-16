import { useState } from 'react';
import { Btn, Section } from './ui.jsx';
import { Loader2, Minus, Plus, RotateCcw, SlidersHorizontal } from 'lucide-react';

/* ---------- Atur kuota AI dari aplikasi (Dasbor admin) ----------
 * Dua bagian: (1) PengaturanKuota: batas global per kelompok (tim, ustadz); (2) AturAkun: batas satu akun (tetap, tambah/kurang hari ini, reset).
 * Server: /api/kuota (src/rute/kuota.js). Rentang di bawah harus sama dengan RENTANG di src/kuota.js (dijaga test/kuotaAtur.test.js). */
export const RENTANG_KUOTA = { perMinute: [1, 1000], perDay: [0, 100000], globalPerDay: [0, 1000000] };
export const MAKS_KUOTA_AKUN = 100000;
export const MAKS_BONUS = 100000;

const PERAN = [['tim', 'Tim (penyusun, editor, admin)'], ['ustadz', 'Ustadz']];
const BIDANG = [
  ['perDay', 'Batas per pengguna / hari', 'Jatah AI tiap akun dalam kelompok ini, direset pukul 00.00 WIB.'],
  ['perMinute', 'Batas per pengguna / menit', 'Mencegah klik beruntun dalam satu menit.'],
  ['globalPerDay', 'Plafon harian kelompok', 'Total permintaan semua akun kelompok ini per hari; bila penuh, semuanya ditolak sampai besok.'],
];

/** "12" -> 12; kosong/desimal/di luar rentang -> null. */
export const bacaAngka = (teks, [min, maks]) => {
  const s = String(teks ?? '').trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= maks ? n : null;
};

/** Nilai formulir awal dari `pengaturan` (hasil /api/admin-stats). */
export const formAwal = (pengaturan) => Object.fromEntries(PERAN.flatMap(([p]) => BIDANG.map(([f]) => [`${p}.${f}`, String(pengaturan && pengaturan[p] ? pengaturan[p][f] : '')])));

/** Bandingkan formulir dengan nilai efektif: kembalikan { patch } untuk bidang yang berubah, atau { galat } bila ada isian tidak valid. */
export function rakitPerubahan(pengaturan, form) {
  const patch = {};
  for (const [p] of PERAN) {
    for (const [f, label] of BIDANG) {
      const teks = String(form[`${p}.${f}`] ?? '').trim();
      if (teks === String(pengaturan[p][f])) continue;
      const n = bacaAngka(teks, RENTANG_KUOTA[f]);
      if (n === null) return { galat: `${label} (${p === 'ustadz' ? 'Ustadz' : 'Tim'}) harus bilangan bulat ${RENTANG_KUOTA[f][0]} sampai ${RENTANG_KUOTA[f][1].toLocaleString('id-ID')}.` };
      (patch[p] ||= {})[f] = n;
    }
  }
  return { patch };
}

/** Bidang yang saat ini diatur dari aplikasi, dalam bentuk patch "kembali ke bawaan server" (null). */
export function patchKembalikan(pengaturan, peran) {
  const out = {};
  for (const [f] of BIDANG) if (pengaturan[peran].diatur && pengaturan[peran].diatur[f]) out[f] = null;
  return Object.keys(out).length ? { [peran]: out } : null;
}

export function PengaturanKuota({ pengaturan, onSimpan, sibuk }) {
  const [form, setForm] = useState(() => formAwal(pengaturan));
  const [sidik, setSidik] = useState(pengaturan);
  const [galat, setGalat] = useState('');
  // Nilai server berubah (setelah simpan/segarkan): isi ulang formulir dari nilai terbaru.
  if (sidik !== pengaturan && JSON.stringify(sidik) !== JSON.stringify(pengaturan)) { setSidik(pengaturan); setForm(formAwal(pengaturan)); setGalat(''); }
  const hasil = rakitPerubahan(pengaturan, form);
  const kotor = !hasil.galat && Object.keys(hasil.patch).length > 0;
  const simpan = () => { if (hasil.galat) { setGalat(hasil.galat); return; } setGalat(''); onSimpan(hasil.patch, 'Kuota AI disimpan. Berlaku segera (paling lambat sekitar satu menit di semua server).'); };
  return (
    <Section title="Atur kuota AI" icon={SlidersHorizontal} lipat>
      <p className="mb-3 text-xs leading-relaxed text-mute">
        Ubah batas kuota langsung dari sini, tanpa mengubah variabel di Vercel dan tanpa Redeploy. Nilai yang belum diubah dari aplikasi memakai bawaan server (LIMIT_*).
        Batas satu akun tertentu diatur lewat tombol <b>Atur</b> di daftar pemakaian di bawah.
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        {PERAN.map(([p, label]) => {
          const adaDiatur = !!patchKembalikan(pengaturan, p);
          return (
            <div key={p} className="space-y-3 rounded-xl border border-line p-4">
              <p className="text-sm font-semibold">{label}</p>
              {BIDANG.map(([f, judul, bantu]) => {
                const id = `kuota-${p}-${f}`;
                return (
                  <div key={f}>
                    <label htmlFor={id} className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                      <span>{judul}</span>
                      <span className={`rounded-full px-2 py-0.5 ${pengaturan[p].diatur[f] ? 'bg-soft text-soft-ink' : 'bg-surface text-mute ring-1 ring-inset ring-line'}`}>{pengaturan[p].diatur[f] ? 'Diatur dari aplikasi' : 'Bawaan server'}</span>
                    </label>
                    <input id={id} type="number" inputMode="numeric" min={RENTANG_KUOTA[f][0]} max={RENTANG_KUOTA[f][1]} className="field mt-1" value={form[`${p}.${f}`]} onChange={(e) => setForm((x) => ({ ...x, [`${p}.${f}`]: e.target.value }))} />
                    <p className="mt-1 text-xs text-mute">{bantu} Bawaan server: <b className="text-ink">{pengaturan[p].bawaan[f]}</b>.</p>
                  </div>
                );
              })}
              {adaDiatur && (
                <Btn kind="ghost" disabled={sibuk} onClick={() => onSimpan(patchKembalikan(pengaturan, p), `Kuota ${label} dikembalikan ke bawaan server.`)}><RotateCcw size={15} />Kembalikan ke bawaan server</Btn>
              )}
            </div>
          );
        })}
      </div>
      {(galat || hasil.galat) && <p role="alert" className="mt-3 rounded-xl bg-bad-bg px-4 py-3 text-sm text-bad">{galat || hasil.galat}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Btn kind="primary" disabled={sibuk || !kotor} onClick={simpan}>{sibuk ? <Loader2 size={15} className="spin" /> : null}Simpan kuota</Btn>
        {!kotor && !hasil.galat && <span className="text-xs text-mute">Belum ada perubahan.</span>}
      </div>
    </Section>
  );
}

/** Panel kecil untuk satu akun: batas harian tetap, tambah/kurangi kuota hari ini, atau kembalikan ke bawaan peran. */
export function AturAkun({ r, onAtur, sibuk }) {
  const [tetap, setTetap] = useState(r.tetap === null || r.tetap === undefined ? '' : String(r.tetap));
  const [jumlah, setJumlah] = useState('10');
  const [galat, setGalat] = useState('');
  const bawaan = r.bawaan ?? r.batas;
  const adaPengaturan = (r.tetap !== null && r.tetap !== undefined) || !!r.bonus;
  const kirim = (body, pesan) => { setGalat(''); onAtur({ uid: r.uid, ...body }, pesan); };
  const simpanTetap = () => {
    if (tetap.trim() === '') { kirim({ kuotaHarian: null }, `Batas ${r.nama} mengikuti bawaan peran.`); return; }
    const n = bacaAngka(tetap, [0, MAKS_KUOTA_AKUN]);
    if (n === null) { setGalat(`Batas harian harus bilangan bulat 0 sampai ${MAKS_KUOTA_AKUN.toLocaleString('id-ID')}.`); return; }
    kirim({ kuotaHarian: n }, `Batas harian ${r.nama} diatur ke ${n}.`);
  };
  const ubahHariIni = (tanda) => {
    const n = bacaAngka(jumlah, [1, MAKS_BONUS]);
    if (n === null) { setGalat(`Jumlah harus bilangan bulat 1 sampai ${MAKS_BONUS.toLocaleString('id-ID')}.`); return; }
    kirim({ tambah: tanda * n }, `Kuota ${r.nama} hari ini ${tanda > 0 ? 'ditambah' : 'dikurangi'} ${n}.`);
  };
  return (
    <div className="space-y-3 rounded-xl bg-soft/50 p-3 text-sm" aria-label={'Atur kuota ' + r.nama}>
      <p className="text-xs text-mute">
        Batas efektif sekarang <b className="text-ink">{r.batas}</b> per hari = {r.tetap !== null && r.tetap !== undefined ? `batas tetap ${r.tetap}` : `bawaan peran ${bawaan}`}{r.bonus ? ` ${r.bonus > 0 ? '+' : '−'} ${Math.abs(r.bonus)} (khusus hari ini)` : ''}.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[8rem] flex-1">
          <label htmlFor={'tetap-' + r.uid} className="text-xs font-semibold">Batas harian tetap akun ini</label>
          <input id={'tetap-' + r.uid} type="number" inputMode="numeric" min={0} max={MAKS_KUOTA_AKUN} className="field mt-1" placeholder={`ikut bawaan (${bawaan})`} value={tetap} onChange={(e) => setTetap(e.target.value)} />
        </div>
        <Btn kind="soft" disabled={sibuk} onClick={simpanTetap}>Simpan batas</Btn>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[8rem] flex-1">
          <label htmlFor={'jumlah-' + r.uid} className="text-xs font-semibold">Tambah atau kurangi kuota hari ini</label>
          <input id={'jumlah-' + r.uid} type="number" inputMode="numeric" min={1} max={MAKS_BONUS} className="field mt-1" value={jumlah} onChange={(e) => setJumlah(e.target.value)} />
        </div>
        <Btn kind="soft" disabled={sibuk} onClick={() => ubahHariIni(1)} aria-label={'Tambah kuota hari ini ' + r.nama}><Plus size={15} />Tambah</Btn>
        <Btn kind="soft" disabled={sibuk} onClick={() => ubahHariIni(-1)} aria-label={'Kurangi kuota hari ini ' + r.nama}><Minus size={15} />Kurangi</Btn>
      </div>
      {adaPengaturan && <Btn kind="ghost" disabled={sibuk} onClick={() => kirim({ kembalikan: true }, `Kuota ${r.nama} dikembalikan ke bawaan peran.`)}><RotateCcw size={15} />Kembalikan ke bawaan peran</Btn>}
      {galat && <p role="alert" className="text-xs text-bad">{galat}</p>}
      <p className="text-xs text-mute">Tambah/kurangi hanya berlaku hari ini (WIB) dan menumpuk dengan perubahan sebelumnya; besok kembali ke batas tetap atau bawaan peran. Batas tetap berlaku sampai diubah lagi.</p>
    </div>
  );
}
