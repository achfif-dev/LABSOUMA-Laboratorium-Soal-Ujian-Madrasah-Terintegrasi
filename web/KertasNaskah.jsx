import React, { useMemo } from 'react';
import { HURUF_OPSI, META_AWAL, akhiriTanya, jawabanKunci, judulDauri, kutipanKunci, rujukanHalaman, teksSoal } from './lib/naskah.js';
import { opsiTerpakai } from './lib/bentuk.js';
import { bagiHalaman } from './lib/halamanKertas.js';

/* ---------- Pratinjau naskah ujian bergaya Word (hanya-baca) ----------
 * Menampilkan naskah seperti berkas Word yang akan diunduh: kertas F4 kanan-ke-kiri, kop, judul bagian, "no- ( ) soal (أ- ب- ج-)",
 * isian bertitik, uraian bergaris, Penanda di kaki tiap halaman, dan teks soal dalam Pegon bila `ubah` diberikan.
 * Tata letak mengikuti naskahDocx.js. Batas halaman hanya perkiraan (Word menentukan sendiri). Untuk menyunting soal, pakai PratinjauNaskah (Paket Dauri). */

// Teks isi: Pegon/Arab mengalir kanan-ke-kiri; teks Latin (soal belum di-Pegon-kan) diisolasi agar tanda baca tidak melompat.
const Isi = ({ children, merah = false }) => <bdi className={merah ? 'text-red-600' : ''}>{children}</bdi>;

function Butir({ bg, no, q, ubah, narasi, kunci }) {
  const tulis = (t) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); if (!s || typeof ubah !== 'function') return s; try { const r = ubah(s); return typeof r === 'string' && r.trim() ? r.trim() : s; } catch (e) { return s; } };
  if (!q) return <p className="leading-[2.3] text-gray-400"><b className="text-black">{no}-</b> {bg.kode === 'a' ? '(      ) ( أ-   ب-   ج- )' : ''}</p>;
  const halaman = kunci ? <span className="mr-2 text-red-600">{rujukanHalaman(q)}</span> : null;
  const dasar = kunci ? kutipanKunci(q) : '';
  const blokDasar = dasar ? <p className="mr-6 text-[0.8em] leading-[1.9] text-red-600"><b>نص الكتاب: </b>{dasar}</p> : null;
  if (bg.kode === 'a') {
    const huruf = opsiTerpakai(q).filter((k) => HURUF_OPSI[k]);
    return (
      <>
        <p className="leading-[2.3]">
          <b>{no}-</b> (&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;) <Isi>{tulis(teksSoal(q, { narasi }))}</Isi> (
          {huruf.map((k, i) => (
            <React.Fragment key={k}>
              <b className={kunci && q.kunci === k ? 'text-red-600' : ''}>{HURUF_OPSI[k]}-</b><Isi merah={kunci && q.kunci === k}>{tulis((q.opsi || {})[k])}</Isi>{i < huruf.length - 1 ? ' ' : ''}
            </React.Fragment>
          ))}
          ){halaman}
        </p>
        {blokDasar}
      </>
    );
  }
  const garis = bg.kode === 'b' ? 'border-dotted' : 'border-solid';
  const soal = tulis(teksSoal(q, { narasi }));
  const jawab = kunci ? tulis(jawabanKunci(q).teks) : '';
  return (
    <>
      <p className="flex items-baseline gap-x-1 leading-[2.3]">
        <b>{no}-</b>
        <span className="min-w-0"><Isi>{bg.kode === 'c' ? akhiriTanya(soal) : soal}</Isi>{jawab && <> <Isi merah>{jawab}</Isi></>}</span>
        <span aria-hidden="true" className={`mx-1 min-w-[2rem] flex-1 border-b-2 ${garis} border-black`} />
        {halaman}
      </p>
      {blokDasar}
    </>
  );
}

/**
 * @param {object} p
 * @param {object} p.naskah  hasil susunNaskah: { dawr, bagian:[{kode, judul, butir:[{no, q}]}], total, maks }
 * @param {object} p.meta    kop dan kaki: baris1, baris2, tahun, penanda (mengikuti META_AWAL)
 * @param {(t:string)=>string|null} [p.ubah] alih aksara Latin -> Pegon (string); null/undefined = teks apa adanya
 * @param {boolean} [p.kunci] tampilkan kunci dan halaman kitab (merah), seperti naskah kunci
 * @param {boolean} [p.narasi]
 */
export function KertasNaskah({ naskah, meta, ubah = null, kunci = false, narasi = false, logo = '/logo-madrasah.png', className = '' }) {
  const m = useMemo(() => ({ ...META_AWAL, ...(meta || {}) }), [meta]);
  const halaman = useMemo(() => bagiHalaman(naskah, { ubah, narasi, kunci }), [naskah, ubah, narasi, kunci]);
  return (
    <div className={`space-y-4 overflow-x-auto rounded-xl bg-gray-200 p-2 sm:p-4 ${className}`}>
      {halaman.map((h) => (
        <div key={h.nomor} className="mx-auto w-full max-w-[820px]">
          <p className="mb-1 text-center font-sans text-[11px] text-gray-500 print:hidden">Halaman {h.nomor} dari {halaman.length} (perkiraan)</p>
          <article dir="rtl" lang="ar" aria-label={`Pratinjau naskah ujian, halaman ${h.nomor}`}
            className="flex flex-col rounded-sm bg-white px-4 pb-3 pt-5 font-ar text-[1.1rem] text-black shadow-lg sm:px-9 sm:text-[1.25rem]" style={{ aspectRatio: '8.5 / 13' }}>
            {h.nomor === 1 && (
              <header className="mb-3 flex items-center gap-3 border-b-4 border-double border-black pb-2 font-sans font-bold">
                <div className="min-w-0 flex-1 text-right">
                  <p className="text-base sm:text-lg">{judulDauri(naskah.dawr)}</p>
                  <p className="text-base sm:text-lg">{m.baris1}</p>
                  <p className="text-xs">&quot; {m.baris2} &nbsp;السنة الدراسة {m.tahun} هـ &quot;</p>
                </div>
                {logo && <img src={logo} alt="" width={64} height={64} className="h-14 w-14 shrink-0 object-contain sm:h-16 sm:w-16" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
              </header>
            )}
            <div className="flex-1">
              {h.baris.map((r, i) => r.jenis === 'judul'
                ? <h3 key={`j${r.bg.kode}${i}`} className={`font-bold ${r.jarak ? 'mt-3' : ''}`}>{r.bg.judul}</h3>
                : <Butir key={`b${r.bg.kode}${r.no}`} bg={r.bg} no={r.no} q={r.q} ubah={ubah} narasi={narasi} kunci={kunci} />)}
            </div>
            <footer dir="ltr" className="mt-3 text-center font-sans leading-snug">
              {m.penanda && <p className="text-sm font-bold">{m.penanda}</p>}
              {kunci && h.nomor === halaman.length && <p className="text-[10px] text-gray-500">NASKAH KUNCI (untuk pengoreksi, jangan dibagikan): merah = jawaban; ص = halaman kitab.</p>}
            </footer>
          </article>
        </div>
      ))}
      <p className="text-center font-sans text-[11px] text-gray-500">Tampilan menyerupai berkas Word. Batas halaman dan jarak baris hanya perkiraan; hasil akhir mengikuti Word.</p>
    </div>
  );
}

export default KertasNaskah;
