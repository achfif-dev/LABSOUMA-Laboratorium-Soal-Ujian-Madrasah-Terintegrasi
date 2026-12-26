import React, { useMemo, useState } from 'react';
import { Check, Loader2, Send } from 'lucide-react';
import { AutoArea, Btn, Draft, Label, Select, useDraftSync } from './ui.jsx';
import { Bt, LEVEL } from './lib/dasar.js';

const MEDAN = ['bentuk', 'level', 'bab', 'juz', 'hal', 'stimulus', 'pertanyaan', 'jawaban', 'rubrik', 'kunci', 'pembahasan', 'indikator'];
const awalDari = (q) => ({
  ...Object.fromEntries(MEDAN.map((k) => [k, String(q[k] ?? '')])),
  bentuk: Bt.bentukDari(q), level: q.level || 'L1',
  opsi: Object.fromEntries(['A', 'B', 'C', 'D', 'E'].map((k) => [k, String((q.opsi || {})[k] || '')])),
});

/**
 * Menyunting satu soal di tempat soal itu tampil (kartu Bank Soal, Pratinjau Word, Soal Saya), tanpa pindah ke tab Penyusunan.
 * onSimpan(isi, kirim) => Promise<boolean>. Teks rujukan kitab dan alat AI tetap di form lengkap (onFormLengkap).
 */
export default function SuntingSoal({ q, onSimpan, onBatal, onFormLengkap, bisaKirim = false }) {
  const awal = useMemo(() => awalDari(q), []); // eslint-disable-line react-hooks/exhaustive-deps
  const kunciDraf = 'sunting:' + q.id;
  const asal = JSON.stringify(awal);
  // Draf perangkat: pindah tab atau halaman termuat ulang tidak membuang ketikan. Dipakai hanya bila soal asalnya belum berubah.
  const [d, setD] = useState(() => { const s = Draft.read(kunciDraf); return s && s.asal === asal ? s.d : awal; });
  const [busy, setBusy] = useState(false);
  const ubah = JSON.stringify(d) !== asal;
  useDraftSync(kunciDraf, { asal, d }, !ubah);
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  const adaOpsi = Bt.punyaOpsi(d.bentuk);
  // Ganti bentuk (pindah bagian): jawaban benar ikut terbawa.
  const pindah = (bentuk) => setD((x) => {
    const lama = Bt.punyaOpsi(x.bentuk); const baru = Bt.punyaOpsi(bentuk);
    if (lama && !baru) return { ...x, bentuk, jawaban: x.jawaban || x.opsi[x.kunci] || '' };
    if (!lama && baru && !x.opsi.A) return { ...x, bentuk, opsi: { ...x.opsi, A: x.jawaban }, kunci: 'A' };
    return { ...x, bentuk };
  });
  const galat = Bt.periksaSoal(Bt.selaraskan(d));
  const id = 'ss-' + q.id;
  const area = (k, label, rows = 2) => (
    <div><Label htmlFor={id + k}>{label}</Label><AutoArea id={id + k} rows={rows} className="field" value={d[k]} onChange={(e) => set(k, e.target.value)} /></div>
  );
  const baris = (k, label, maks) => (
    <div><Label htmlFor={id + k}>{label}</Label><input id={id + k} className="field" maxLength={maks} value={d[k]} onChange={(e) => set(k, e.target.value)} /></div>
  );
  const selesai = () => { Draft.remove(kunciDraf); onBatal(); };
  const simpan = async (kirim) => {
    if (busy) return;
    setBusy(true);
    try { if (await onSimpan(Bt.selaraskan(d), kirim)) selesai(); } finally { setBusy(false); }
  };
  return (
    <div dir="ltr" className="space-y-3 rounded-xl border border-brand/40 bg-surface p-3 text-left font-sans text-base leading-normal text-ink">
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label htmlFor={id + 'bentuk'}>Bentuk soal (bagian)</Label><Select id={id + 'bentuk'} value={d.bentuk} onChange={pindah}>
          {Object.values(Bt.BENTUK).map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
        </Select></div>
        <div><Label htmlFor={id + 'level'}>Level</Label><Select id={id + 'level'} value={d.level} onChange={(v) => set('level', v)}>
          {LEVEL.map((l) => <option key={l.v} value={l.v}>{l.label}</option>)}
        </Select></div>
      </div>
      {(d.stimulus || d.level !== 'L1') && area('stimulus', 'Stimulus / kasus')}
      {area('pertanyaan', 'Kalimat soal')}
      {adaOpsi && d.bentuk !== 'benarsalah' && Bt.kunciOpsi(d.bentuk).map((k) => (
        <div key={k}><Label htmlFor={id + 'o' + k}>Opsi {k}</Label>
          <AutoArea id={id + 'o' + k} rows={1} className="field" value={d.opsi[k]} onChange={(e) => setD((x) => ({ ...x, opsi: { ...x.opsi, [k]: e.target.value } }))} /></div>
      ))}
      {adaOpsi
        ? <div className="max-w-[180px]"><Label htmlFor={id + 'kunci'}>Kunci</Label><Select id={id + 'kunci'} value={d.kunci} onChange={(v) => set('kunci', v)}>
            <option value="">Pilih kunci</option>
            {Bt.kunciOpsi(d.bentuk).map((k) => <option key={k} value={k}>{d.bentuk === 'benarsalah' ? (k === 'A' ? 'Benar' : 'Salah') : k}</option>)}
          </Select></div>
        : area('jawaban', d.bentuk === 'uraian' ? 'Jawaban model' : 'Jawaban isian')}
      {d.bentuk === 'uraian' && area('rubrik', 'Pedoman penskoran', 3)}
      {area('pembahasan', 'Pembahasan / dalil', 3)}
      {area('indikator', 'Indikator')}
      <div className="grid grid-cols-3 gap-3">{baris('hal', 'Halaman', 20)}{baris('juz', 'Juz', 20)}{baris('bab', 'Bab', 120)}</div>
      {galat.length > 0 && <ul className="space-y-0.5 text-xs text-warn">{galat.map((g) => <li key={g}>{g}</li>)}</ul>}
      <div className="flex flex-wrap gap-2">
        <Btn kind="primary" disabled={!ubah || busy || !d.pertanyaan.trim()} onClick={() => simpan(false)}>{busy ? <Loader2 size={15} className="spin" /> : <Check size={15} />}Simpan</Btn>
        {bisaKirim && <Btn kind="soft" disabled={busy || galat.length > 0} onClick={() => simpan(true)}><Send size={15} />Simpan &amp; kirim ke editor</Btn>}
        <Btn kind="ghost" disabled={busy} onClick={() => { if (!ubah || window.confirm('Buang suntingan soal ini?')) selesai(); }}>Batal</Btn>
        {onFormLengkap && <Btn kind="ghost" disabled={busy} onClick={() => { if (!ubah || window.confirm('Suntingan yang belum disimpan di sini akan dibuang. Buka form lengkap?')) { selesai(); onFormLengkap(); } }}>Teks kitab &amp; alat AI</Btn>}
      </div>
    </div>
  );
}
