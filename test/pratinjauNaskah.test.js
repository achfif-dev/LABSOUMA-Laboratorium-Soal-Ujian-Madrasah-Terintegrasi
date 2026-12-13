// Pratinjau naskah Paket Dauri yang bisa disunting langsung: web/lib/pratinjauNaskah.js dan web/PratinjauNaskah.jsx.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToPipeableStream } from 'react-dom/server';
import { Writable } from 'node:stream';
import { createServer } from 'vite';
import { bersihkanSuntingan, terapkanSuntingan, galatButir, opsiTampil } from '../web/lib/pratinjauNaskah.js';
import { susunNaskah } from '../web/lib/naskah.js';

const pg = (o = {}) => ({ uid: 'u1', soal: { bentuk: 'pilgan', pertanyaan: 'Berapa rakaat shalat Maghrib?', opsi: { A: 'Dua', B: 'Tiga', C: 'Empat', D: '', E: '' }, kunci: 'B', pembahasan: 'Tiga rakaat.', level: 'L1', ...o } });
const isi = () => ({ uid: 'u2', soal: { bentuk: 'isian', pertanyaan: 'Syarat sah shalat ada ..... perkara.', opsi: {}, jawaban: 'lima', pembahasan: 'x', level: 'L1' } });

test('bersihkanSuntingan: satu baris, tanpa karakter kontrol, spasi rapi, dibatasi', () => {
  assert.equal(bersihkanSuntingan('  a \n\n  b\u0000  c  '), 'a b c');
  assert.equal(bersihkanSuntingan('x'.repeat(50), 10), 'x'.repeat(10));
  assert.equal(bersihkanSuntingan(null), '');
  assert.equal(bersihkanSuntingan('كِتَاب\u200C'), 'كِتَاب\u200C', 'ZWNJ untuk Arab/Pegon tidak dibuang');
});

test('terapkanSuntingan: soal, opsi, kunci berubah dan butir ditandai diedit; tanpa perubahan = objek sama', () => {
  const r = pg();
  const a = terapkanSuntingan(r, 'pertanyaan', '  Berapa rakaat shalat Isya?  ');
  assert.equal(a.soal.pertanyaan, 'Berapa rakaat shalat Isya?'); assert.equal(a.diedit, true); assert.equal(r.soal.pertanyaan, 'Berapa rakaat shalat Maghrib?', 'butir asli tidak berubah');
  assert.equal(terapkanSuntingan(r, 'pertanyaan', 'Berapa rakaat shalat Maghrib?'), r);
  assert.equal(terapkanSuntingan(r, 'C', 'Lima').soal.opsi.C, 'Lima');
  assert.equal(terapkanSuntingan(r, 'kunci', 'C').soal.kunci, 'C');
  assert.equal(terapkanSuntingan(r, 'kunci', 'D'), r, 'kunci hanya A-C');
  assert.equal(terapkanSuntingan(r, 'jawaban', 'x'), r, 'pilihan tidak punya jawaban tertulis');
  assert.equal(terapkanSuntingan(r, 'tidak-ada', 'x'), r);
  const i = isi();
  assert.equal(terapkanSuntingan(i, 'jawaban', 'enam').soal.jawaban, 'enam');
  assert.equal(terapkanSuntingan(i, 'A', 'x'), i, 'isian tidak punya opsi');
  assert.equal(terapkanSuntingan(i, 'kunci', 'A'), i);
});

test('suntingan tidak pernah ditolak diam-diam: nilai kosong tetap masuk dan galatButir menandainya', () => {
  const kosong = terapkanSuntingan(pg(), 'pertanyaan', '');
  assert.equal(kosong.soal.pertanyaan, '');
  assert.ok(galatButir(kosong.soal).some((g) => /belum diisi/i.test(g)));
  const tanpaTitik = terapkanSuntingan(isi(), 'pertanyaan', 'Syarat sah shalat ada lima perkara.');
  assert.ok(galatButir(tanpaTitik.soal).some((g) => /titik-titik/.test(g)));
  const kunciKosong = terapkanSuntingan(pg(), 'B', '');
  assert.ok(galatButir(kunciKosong.soal).some((g) => /kosong, tetapi dipilih sebagai kunci/.test(g)));
  const rujuk = terapkanSuntingan(pg(), 'pertanyaan', 'Menurut kitab, berapa rakaat shalat Maghrib?');
  assert.ok(galatButir(rujuk.soal).some((g) => /rujukan/.test(g)));
  assert.deepEqual(galatButir(pg().soal), []);
});

test('opsiTampil: tiga tempat untuk pilihan, kosong untuk isian/uraian', () => {
  assert.deepEqual(opsiTampil(pg().soal), ['A', 'B', 'C']);
  assert.deepEqual(opsiTampil(isi().soal), []);
});

let vite; let Pratinjau;
before(async () => {
  globalThis.window ??= globalThis; globalThis.document ??= { visibilityState: 'visible' };
  vite = await createServer({ root: process.cwd(), server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
  Pratinjau = (await vite.ssrLoadModule('/web/PratinjauNaskah.jsx')).PratinjauNaskah;
});
after(async () => { if (vite) await vite.close(); });
const render = (C, props) => new Promise((ok, gagal) => {
  let out = '';
  const w = new Writable({ write(c, _e, cb) { out += c.toString(); cb(); } });
  w.on('finish', () => ok(out.replace(/<!-- -->/g, '')));
  const s = renderToPipeableStream(React.createElement(C, props), { onAllReady() { s.pipe(w); }, onError: gagal });
});

test('pratinjau dirender: kop, judul bagian, nomor, huruf Arab, bagian dapat diketik, kunci merah', async () => {
  const hasil = [pg(), isi()];
  const lookup = new Map(hasil.map((x) => [x.uid, x]));
  const naskah = susunNaskah(hasil.map((x) => ({ ...x.soal, _uid: x.uid })), 1);
  const html = await render(Pratinjau, { naskah, lookup, meta: { mapelLatin: 'Fiqih' }, onUbah() {}, onHapus() {}, onDetail() {}, peringatan: () => [], renderDetail: () => null });
  assert.match(html, /الامتحان في الدور الأول/);
  assert.match(html, /إختر إحدى الأجوبة الصحيحة/);
  assert.match(html, /contenteditable="true"/);
  assert.match(html, /Berapa rakaat shalat Maghrib\?/);
  assert.match(html, /أ-/); assert.match(html, /ب-/); assert.match(html, /ج-/);
  assert.match(html, /text-red-600/, 'kunci tampil merah bawaan');
  assert.match(html, /nomor ini masih kosong/, 'nomor yang belum terisi tetap ada');
  assert.match(html, /aria-label="Hapus nomor 1"/);
  assert.match(html, /Fiqih/);
});

test('pratinjau menampilkan galat validasi di bawah nomor yang bermasalah', async () => {
  const rusak = pg({ pertanyaan: '' });
  const lookup = new Map([[rusak.uid, rusak]]);
  const naskah = susunNaskah([{ ...rusak.soal, _uid: rusak.uid }], 1);
  const html = await render(Pratinjau, { naskah, lookup, meta: {}, onUbah() {}, onHapus() {}, onDetail() {}, peringatan: () => ['Kutipan mirip teks (cek harakat)'], renderDetail: () => null });
  assert.match(html, /Pertanyaan belum diisi/); assert.match(html, /Kutipan mirip teks/);
});
