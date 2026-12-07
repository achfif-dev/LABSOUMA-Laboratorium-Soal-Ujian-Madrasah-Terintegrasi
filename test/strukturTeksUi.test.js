// Komponen pembaca untuk tabel dan bagan (web/StrukturTeks.jsx): render SSR, sel gabung, geometri bagan, sorot pencarian, dan integrasi di pembaca.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';
import { bangunTabel, bangunBagan, normalisasiBagan } from '../web/lib/strukturTeks.js';

let vite; let M;
before(async () => {
  globalThis.window ??= globalThis; globalThis.document ??= { visibilityState: 'visible' };
  vite = await createServer({ root: process.cwd(), server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
  M = await vite.ssrLoadModule('/web/StrukturTeks.jsx');
});
after(async () => { if (vite) await vite.close(); });
const h = (el) => renderToString(el).replace(/<!-- -->/g, '');

const TABEL = bangunTabel([[{ teks: 'عنوان', k: 2 }, { teks: 'س' }], [{ teks: 'أ', b: 2 }, { teks: 'ب ¶ ج' }, { teks: 'د' }], [{ teks: 'هـ' }, { teks: 'و' }]]);
const BAGAN = bangunBagan(normalisasiBagan([{ x: 100, y: 0, w: 400, h: 100, teks: 'الجذر' }, { x: 0, y: 300, w: 200, h: 80, teks: 'ابن' }], [{ x1: 300, y1: 100, x2: 300, y2: 300 }]));

test('tabel: <table> dengan colspan/rowspan, paragraf sel berbaris, teks di luar blok tetap', () => {
  const a = h(React.createElement(M.TeksBerstruktur, { teks: `قبل\n${TABEL}\nبعد` }));
  assert.match(a, /<table[^>]*>/); assert.match(a, /colspan="2"/i); assert.match(a, /rowspan="2"/i); // HTML tidak peka huruf besar-kecil pada atribut
  assert.match(a, /<div>ب<\/div><div>ج<\/div>/);
  assert.match(a, /قبل/); assert.match(a, /بعد/);
  assert.ok(!a.includes('⟦'), 'penanda tidak tampil');
});

test('bagan: kotak diposisikan dengan persen, garis digambar SVG, penanda dan geometri tidak tampil', () => {
  const a = h(React.createElement(M.TeksBerstruktur, { teks: BAGAN }));
  assert.match(a, /data-struktur="bagan"/); assert.match(a, /<svg[^>]*viewBox="0 0 1000 \d+"/); assert.match(a, /<line /);
  assert.match(a, /left:\d+(\.\d+)?%;top:0%/); assert.match(a, /الجذر/); assert.match(a, /ابن/);
  assert.ok(!a.includes('⟦') && !a.includes('peta'));
});

test('kata pencarian disorot di dalam sel tabel dan kotak bagan', () => {
  const re = /الجذر|ب/g;
  const a = h(React.createElement(M.TeksBerstruktur, { teks: `${TABEL}\n${BAGAN}`, reSorot: re }));
  assert.match(a, /<mark[^>]*>الجذر<\/mark>/); assert.match(a, /<mark[^>]*>ب<\/mark>/);
});

test('teks tanpa struktur tetap satu blok teks apa adanya', () => {
  const a = h(React.createElement(M.TeksBerstruktur, { teks: 'سطر ١\nسطر ٢' }));
  assert.match(a, /whitespace-pre-wrap/); assert.match(a, /سطر ١\nسطر ٢/);
});

test('PembacaKitab memakai TeksBerstruktur hanya untuk halaman berstruktur', () => {
  const src = readFileSync('web/PembacaKitab.jsx', 'utf8');
  assert.match(src, /adaStruktur\(teks\) \? <TeksBerstruktur/);
  assert.match(src, /potongSorot\(teks, reSorot\)/, 'jalur lama untuk halaman biasa tetap ada');
});
