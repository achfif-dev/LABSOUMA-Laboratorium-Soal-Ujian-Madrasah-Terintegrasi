import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { HURUF_OPSI, META_AWAL, akhiriTanya, judulDauri, rujukanHalaman } from './lib/naskah.js';
import { bentukDari } from './lib/bentuk.js';
import { BATAS_SUNTING, bersihkanSuntingan, galatButir, opsiTampil } from './lib/pratinjauNaskah.js';

/* ---------- Pratinjau naskah Dauri yang bisa disunting langsung (seperti Word) ----------
 * Tata letak mengikuti naskahDocx.js: kop, judul bagian, "no- ( ) soal (أ- ب- ج-)", isian bertitik, uraian bergaris.
 * Sumber data tetap butir Latin di PaketDauri; ketikan masuk ke butir saat kursor keluar dari bagian itu (blur),
 * bukan tiap huruf, supaya kursor tidak melompat di HP (terutama keyboard Arab/IME). Enter = selesai, Esc = batal. */

// Satu bagian teks yang bisa diketik langsung. DOM dikelola sendiri (bukan oleh React) selama kursor di dalamnya.
export function Teks({ nilai, onSimpan, maks, label, disabled, className = '', warna = '', tempat = '…' }) {
  const el = useRef(null); const fokus = useRef(false);
  const awal = useRef(nilai); // React hanya pernah merender nilai awal; sesudahnya DOM disinkronkan manual di bawah
  useLayoutEffect(() => {
    const t = el.current;
    if (t && !fokus.current && t.textContent !== nilai) t.textContent = nilai;
  }, [nilai]);
  const selesai = () => {
    const t = el.current; if (!t) return;
    fokus.current = false;
    const v = bersihkanSuntingan(t.textContent, maks);
    if (v === nilai) { t.textContent = nilai; return; }
    if (onSimpan(v) === false) t.textContent = nilai; // ditolak pemanggil: kembalikan tampilan ke nilai terakhir yang sah
  };
  return (
    <span ref={el} role="textbox" aria-label={label} aria-multiline="false" contentEditable={!disabled} suppressContentEditableWarning
      dir="auto" spellCheck={false} data-tempat={tempat}
      className={`rounded-sm px-0.5 outline-none focus:bg-yellow-100 focus:ring-1 focus:ring-brand/60 empty:before:text-gray-400 empty:before:content-[attr(data-tempat)] ${warna} ${className}`}
      onFocus={() => { fokus.current = true; }}
      onBlur={selesai}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
        else if (e.key === 'Escape') { e.preventDefault(); e.currentTarget.textContent = nilai; e.currentTarget.blur(); }
      }}
      onPaste={(e) => { // tempel selalu sebagai teks polos satu baris
        e.preventDefault();
        const t = ((e.clipboardData || window.clipboardData).getData('text/plain') || '').replace(/\s*[\r\n]+\s*/g, ' ');
        if (typeof document.execCommand === 'function') document.execCommand('insertText', false, t);
      }}>{awal.current}</span>
  );
}

const Nomor = ({ no }) => <span className="font-bold">{no}-</span>;

/**
 * @param {object} p
 * @param {object} p.naskah          hasil NK.susunNaskah: { dawr, bagian:[{kode, judul, butir:[{no, q}]}], total, maks }
 * @param {Map}    p.lookup          uid -> butir hasil paket ({ soal, ... })
 * @param {(uid:string, medan:string, nilai:string)=>void} p.onUbah
 * @param {(uid:string)=>void} [p.onHapus]   tanpa ini tombol hapus tidak tampil
 * @param {(uid:string)=>void} [p.onDetail]  buka formulir rinci (kutipan, pembahasan, indikator); tanpa ini tombol pensil tidak tampil
 * @param {(uid:string)=>boolean} [p.bisa]   false = butir ini hanya-baca (mis. soal bukan Draft); bawaan: semua bisa disunting
 * @param {string} [p.catatanKaki]           ganti catatan di kaki kertas
 * @param {boolean} [p.kunci]                bila diberikan, tampilan kunci dikendalikan pemanggil (saklar bawaan disembunyikan); sertakan onKunci bila perlu
 * @param {(uid:string)=>string[]} p.peringatan
 * @param {(uid:string)=>React.ReactNode} p.renderDetail
 */
export function PratinjauNaskah({ naskah, lookup, meta, onUbah, onHapus, onDetail, peringatan, renderDetail, bisa, catatanKaki, kunci: kunciLuar, onKunci, disabled = false }) {
  const [kunciDalam, setKunciDalam] = useState(true);
  const kunci = kunciLuar === undefined ? kunciDalam : !!kunciLuar; // terkendali bila pemanggil memberi `kunci` (saklar ada di pemanggil)
  const setKunci = onKunci || setKunciDalam;
  const m = useMemo(() => ({ ...META_AWAL, ...(meta || {}) }), [meta]);
  const info = [m.mapelLatin || m.mapelNama || '', m.kitab || '', m.kelasNama ? `Kelas ${m.kelasNama}` : ''].filter(Boolean).join(' · ');

  const baris = (bg, { no, q }) => {
    if (!q) return <li key={`k${bg.kode}${no}`} className="list-none py-1 text-gray-400"><Nomor no={no} /> <span className="text-sm">(nomor ini masih kosong)</span></li>;
    const uid = q._uid; const r = lookup.get(uid); const b = bentukDari(q);
    const mati = disabled || (typeof bisa === 'function' && !bisa(uid));
    const galat = galatButir(q); const catatan = peringatan ? peringatan(uid) : [];
    const sunting = (medan) => (v) => onUbah(uid, medan, v);
    const merah = kunci ? 'text-red-600' : '';
    const aksi = (onDetail || onHapus) && !mati ? (
      <span className="ml-1 inline-flex shrink-0 gap-0.5 align-middle print:hidden" dir="ltr">
        {onDetail && <button type="button" onClick={() => onDetail(uid)} aria-label={`Sunting rinci nomor ${no} (kutipan, pembahasan)`} className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-black"><Pencil size={13} /></button>}
        {onHapus && <button type="button" onClick={() => onHapus(uid)} aria-label={`Hapus nomor ${no}`} className="rounded p-1 text-gray-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={13} /></button>}
      </span>
    ) : null;
    let isi;
    if (bg.kode === 'a') {
      isi = (
        <p className="leading-[2.4]">
          <Nomor no={no} /> (&nbsp;&nbsp;&nbsp;&nbsp;) <Teks nilai={q.pertanyaan || ''} maks={BATAS_SUNTING.pertanyaan} label={`Kalimat soal nomor ${no}`} tempat="tulis soal" disabled={mati} onSimpan={sunting('pertanyaan')} />{' '}
          (
          {opsiTampil(q).map((k, i, arr) => (
            <React.Fragment key={k}>
              {kunci
                ? <button type="button" disabled={mati} onClick={() => onUbah(uid, 'kunci', k)} aria-pressed={q.kunci === k} aria-label={`Jadikan opsi ${HURUF_OPSI[k]} kunci jawaban nomor ${no}`} className={`rounded px-0.5 font-bold ${q.kunci === k ? 'bg-red-100 text-red-600 ring-1 ring-red-400' : 'text-gray-500 hover:bg-gray-100'}`}>{HURUF_OPSI[k]}-</button>
                : <span className="font-bold">{HURUF_OPSI[k]}-</span>}
              <Teks nilai={(q.opsi || {})[k] || ''} maks={BATAS_SUNTING.opsi} label={`Opsi ${HURUF_OPSI[k]} nomor ${no}`} tempat="opsi" disabled={mati} warna={q.kunci === k ? merah : ''} onSimpan={sunting(k)} />
              {i < arr.length - 1 ? ' ' : ''}
            </React.Fragment>
          ))}
          ){kunci && <span className="mr-2 text-red-600"> {rujukanHalaman(q)}</span>}{aksi}
        </p>
      );
    } else {
      const garis = bg.kode === 'b' ? 'border-dotted' : 'border-solid';
      const soal = bg.kode === 'c' ? akhiriTanya(q.pertanyaan) : q.pertanyaan;
      isi = (
        <div>
          <p className="flex flex-wrap items-baseline gap-x-1 leading-[2.4]">
            <Nomor no={no} />
            <Teks nilai={q.pertanyaan || ''} maks={BATAS_SUNTING.pertanyaan} label={`Kalimat soal nomor ${no}`} tempat="tulis soal" disabled={mati} onSimpan={sunting('pertanyaan')} />
            {bg.kode === 'c' && soal !== (q.pertanyaan || '') && <span aria-hidden="true">؟</span>}
            {kunci && <Teks nilai={q.jawaban || ''} maks={BATAS_SUNTING.jawaban} label={`Jawaban nomor ${no}`} tempat="tulis jawaban" disabled={mati} warna="text-red-600" onSimpan={sunting('jawaban')} />}
            <span aria-hidden="true" className={`mx-1 min-w-[2rem] flex-1 self-end border-b-2 ${garis} border-black`} />
            {kunci && <span className="text-red-600">{rujukanHalaman(q)}</span>}{aksi}
          </p>
        </div>
      );
    }
    return (
      <li key={uid} className={`list-none rounded-md py-0.5 ${galat.length ? 'border-r-4 border-red-400 bg-red-50/40 pr-2' : ''}`} data-bentuk={b}>
        {isi}
        {!mati && (
          <label dir="ltr" className="mb-1 flex items-center gap-2 font-sans text-xs text-gray-500 print:hidden">Halaman kitab
            <input className="w-24 rounded border border-gray-300 bg-white px-2 py-1 text-black" maxLength={20} inputMode="numeric" placeholder="belum ada" aria-label={`Halaman kitab nomor ${no}`} value={q.hal || ''} onChange={(e) => onUbah(uid, 'hal', e.target.value)} />
          </label>
        )}
        {(galat.length > 0 || catatan.length > 0) && (
          <div dir="ltr" className="mb-1 space-y-0.5 font-sans text-xs leading-snug">
            {galat.map((g, i) => <p key={`g${i}`} className="text-red-700">⛔ {g}</p>)}
            {catatan.map((c, i) => <p key={`c${i}`} className="text-amber-700">⚠ {c}</p>)}
          </div>
        )}
        {renderDetail && r ? renderDetail(uid) : null}
      </li>
    );
  };

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-mute">
        {kunciLuar === undefined && <label className="inline-flex items-center gap-2 font-semibold text-ink"><input type="checkbox" className="h-4 w-4 accent-[var(--brand)]" checked={kunci} onChange={(e) => setKunci(e.target.checked)} />Tampilkan kunci (merah)</label>}
        <span>Ketuk teks mana saja untuk menyunting. Selesai = ketuk di luar atau Enter; Esc membatalkan.{kunci ? ' Ketuk huruf opsi untuk mengganti kunci.' : ''}</span>
      </div>
      <div className="overflow-x-auto rounded-xl bg-gray-200 p-2 sm:p-4">
        <article dir="rtl" lang="ar" aria-label="Pratinjau naskah ujian" className="mx-auto w-full max-w-[820px] rounded bg-white px-3 py-4 font-ar text-[1.15rem] text-black shadow-lg sm:px-8 sm:py-6 sm:text-[1.3rem]">
          <header className="mb-3 border-b-4 border-double border-black pb-2 text-center font-sans font-bold">
            <p className="text-base sm:text-lg">{judulDauri(naskah.dawr)}</p>
            <p className="text-base sm:text-lg">{m.baris1}</p>
            <p className="text-xs">&quot; {m.baris2} &nbsp;السنة الدراسة {m.tahun} هـ &quot;</p>
            {info && <p dir="auto" className="mt-1 text-xs font-normal text-gray-600">{info}</p>}
          </header>
          {naskah.bagian.map((bg) => (
            <section key={bg.kode} className="mb-4">
              <h3 className="mb-1 text-[1em] font-bold">{bg.judul}</h3>
              <ol className="m-0 p-0">{bg.butir.map((x) => baris(bg, x))}</ol>
            </section>
          ))}
          <footer dir="ltr" className="mt-4 border-t border-gray-300 pt-2 text-center font-sans text-[11px] leading-snug text-gray-500">
            <p><b>{m.penanda}</b></p>
            <p>{catatanKaki || 'Tampilan teks Latin (data sumber). Berkas Word dari tab Export ditulis Pegon bila opsi Pegon menyala, jadi tampilannya bisa berbeda.'}</p>
            <p>Total nilai {naskah.total} dari {naskah.maks}.</p>
          </footer>
        </article>
      </div>
    </div>
  );
}

export default PratinjauNaskah;
