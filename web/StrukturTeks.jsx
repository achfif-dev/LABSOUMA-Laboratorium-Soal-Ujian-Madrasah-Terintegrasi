// Pembaca kitab: menggambar blok TABEL dan BAGAN di dalam teks halaman (format: web/lib/strukturTeks.js). Teks di luar blok tampil seperti biasa.
// Arah baca mengikuti elemen induk (dir): tabel Arab mengalir kanan ke kiri, sedangkan geometri bagan memakai koordinat fisik (kiri ke kanan).
import React from 'react';
import { pecahStruktur } from './lib/strukturTeks.js';
import { potongSorot } from './lib/cariKitab.js';

const Sorot = ({ teks, re }) => (re
  ? potongSorot(teks, re).map((x, i) => (x.m ? <mark key={i} className="rounded bg-warn-bg px-0.5 text-ink">{x.t}</mark> : <React.Fragment key={i}>{x.t}</React.Fragment>))
  : teks);

const Baris = ({ paragraf, re }) => paragraf.map((t, i) => <div key={i}><Sorot teks={t} re={re} /></div>);

function Tabel({ blok, re }) {
  return (
    <div className="my-3 overflow-x-auto whitespace-normal" data-struktur="tabel">
      <table className="mx-auto w-full min-w-max border-collapse text-center">
        <tbody>
          {blok.baris.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} colSpan={c.k > 1 ? c.k : undefined} rowSpan={c.b > 1 ? c.b : undefined} className="border border-line px-2 py-1 align-middle">
                  <Baris paragraf={c.teks} re={re} />
                </td>))}
            </tr>))}
        </tbody>
      </table>
    </div>);
}

const pct = (v, total) => `${(v / total) * 100}%`;

function Bagan({ blok, re, arab }) {
  const { lebar: L, tinggi: T } = blok;
  return (
    <div className="my-3 overflow-x-auto whitespace-normal" data-struktur="bagan">
      <div dir="ltr" className="relative mx-auto" style={{ width: '100%', minWidth: 520, maxWidth: 900, aspectRatio: `${L} / ${T}`, containerType: 'inline-size' }}>
        <svg className="pointer-events-none absolute inset-0 h-full w-full text-mute" viewBox={`0 0 ${L} ${T}`} preserveAspectRatio="none" aria-hidden="true">
          {blok.garis.map((g, i) => <line key={i} x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />)}
        </svg>
        {blok.kotak.map((k, i) => (
          <div key={i} dir={arab ? 'rtl' : 'ltr'} className="absolute flex items-center justify-center rounded border border-ink bg-surface px-1 text-center leading-snug"
            style={{ left: pct(k.x, L), top: pct(k.y, T), width: pct(k.w, L), height: pct(k.h, T), fontSize: 'max(12px, 2.6cqw)', overflowWrap: 'anywhere' }}>
            <div><Baris paragraf={k.teks} re={re} /></div>
          </div>))}
      </div>
    </div>);
}

/** @param {{teks:string, reSorot?:RegExp|null, arab?:boolean}} props */
export function TeksBerstruktur({ teks, reSorot = null, arab = true }) {
  return pecahStruktur(teks).map((s, i) => {
    if (s.jenis === 'tabel') return <Tabel key={i} blok={s} re={reSorot} />;
    if (s.jenis === 'bagan') return <Bagan key={i} blok={s} re={reSorot} arab={arab} />;
    return <div key={i} className="whitespace-pre-wrap break-words"><Sorot teks={s.teks} re={reSorot} /></div>;
  });
}
