// Penyelarasan naskah dengan soal terpilih, Penanda per pengguna, dan pratinjau bergaya Word (Export + Bank Soal).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToPipeableStream } from 'react-dom/server';
import { Writable } from 'node:stream';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import * as NM from '../web/lib/naskahMeta.js';
import * as NK from '../web/lib/naskah.js';
import { bagiHalaman, barisButir } from '../web/lib/halamanKertas.js';
import { bersihkanPenanda, penandaNaskah, BATAS_PENANDA } from '../web/lib/penandaPengguna.js';

const cfg = {
  tingkat: [
    { nama: 'Ibtidaiyah', label: 'Ibtidaiyah', labelArab: 'المدرسة الابتدائية', kelas: ['I', 'II', 'III'] },
    { nama: 'Tsanawiyah', label: 'Tsanawiyah', labelArab: 'المدرسة الثانوية', kelas: ['VII', 'VIII', 'IX'] },
  ],
  mapel: [{ nama: 'Tarikh', tingkat: ['Ibtidaiyah'], namaArab: 'التاريخ' }, { nama: 'Fiqih', tingkat: ['Tsanawiyah'] }],
};
const soal = (o = {}) => ({ id: 'x' + Math.random(), status: 'approved', tingkat: 'Ibtidaiyah', kelas: 'II', mapel: 'Tarikh', level: 'L2', pertanyaan: 'Mengapa Asma tidak membawa makanan untuk Rasulullah?', opsi: { A: 'a', B: 'b', C: 'c', D: '', E: '' }, kunci: 'A', hal: '12', ...o });
const metaKosong = { ...NK.META_AWAL, dawr: 1, tingkatKey: '', kelasKey: '', mapelKey: '' };

test('selaraskanDenganSoal: identitas diambil dari soal terpilih walau filter kosong', () => {
  const m = NM.selaraskanDenganSoal(cfg, metaKosong, [soal(), soal()]);
  assert.equal(m.tingkatKey, 'Ibtidaiyah'); assert.equal(m.kelasKey, 'II'); assert.equal(m.mapelKey, 'Tarikh');
  assert.equal(m.tingkat, 'الابتدائي'); assert.equal(m.kelas, 'الثاني'); assert.equal(m.mapel, 'التاريخ');
  assert.equal(m.sumberTanda, 'Ibtidaiyah|II|Tarikh|0');
});

test('selaraskanDenganSoal: teks Arab manual tidak ditimpa bila pilihan tidak berganti; tanpa soal meta tidak berubah', () => {
  const sudah = NM.selaraskanDenganSoal(cfg, metaKosong, [soal()]);
  const manual = { ...sudah, mapel: 'تاريخ مخصوص' };
  assert.equal(NM.selaraskanDenganSoal(cfg, manual, [soal()]).mapel, 'تاريخ مخصوص');
  assert.equal(NM.selaraskanDenganSoal(cfg, metaKosong, []), metaKosong);
});

test('selaraskanDenganSoal: pindah tingkat mengosongkan kelas/mapel lama; Dauri dari paket ikut', () => {
  const a = NM.selaraskanDenganSoal(cfg, metaKosong, [soal()]);
  const b = NM.selaraskanDenganSoal(cfg, a, [soal({ tingkat: 'Tsanawiyah', kelas: 'VIII', mapel: 'Fiqih', dawr: '3' })]);
  assert.deepEqual([b.tingkatKey, b.kelasKey, b.mapelKey, b.dawr], ['Tsanawiyah', 'VIII', 'Fiqih', 3]);
  assert.equal(b.tingkat, 'الثانوي');
});

test('identitasSoal memakai yang terbanyak dan melaporkan ketidakseragaman', () => {
  const id = NM.identitasSoal([soal(), soal(), soal({ kelas: 'III', mapel: 'Fiqih' })]);
  assert.equal(id.kelas, 'II'); assert.equal(id.mapel, 'Tarikh');
  assert.deepEqual(id.beragam.kelas, ['II', 'III']);
  assert.match(NM.peringatanKeberagaman(id), /kelas: II, III.*mata pelajaran: Tarikh, Fiqih/);
  assert.equal(NM.peringatanKeberagaman(NM.identitasSoal([soal(), soal()])), '');
  assert.equal(NM.tandaIdentitas(NM.identitasSoal([])), '');
});

test('Penanda pengguna: dibersihkan, dibatasi 40 huruf, dan didahulukan atas cadangan', () => {
  assert.equal(bersihkanPenanda('  (* a\u0000b *)\n  x '), '(* a b *) x');
  assert.equal(bersihkanPenanda('x'.repeat(99)).length, BATAS_PENANDA);
  assert.equal(bersihkanPenanda(null), '');
  assert.equal(penandaNaskah('Ust. Fulan', '(* L@b I *)'), 'Ust. Fulan');
  assert.equal(penandaNaskah('', '(* L@b I *)'), '(* L@b I *)');
});

test('aturan Firestore: pengguna hanya boleh mengubah field penanda miliknya, batas sama dengan klien', () => {
  const r = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const blok = r.slice(r.indexOf('match /users/{uid}'), r.indexOf('match /soal/{id}'));
  assert.match(blok, /request\.auth\.uid == uid[\s\S]*hasOnly\(\['penanda'\]\)/);
  assert.match(blok, /penanda\.size\(\) <= 40/);
  assert.match(blok, /resource\.data\.role in \['penyusun', 'editor', 'admin'\]/);
  assert.doesNotMatch(blok.slice(blok.indexOf('hasOnly([\'penanda\'])') - 400), /'ustadz'\]\s*&&[\s\S]*hasOnly\(\['penanda'\]\)/); // Ustadz tidak menyentuh users
  assert.equal(BATAS_PENANDA, 40);
});

test('bagiHalaman: semua nomor tampil tepat sekali, judul tidak sendirian di dasar halaman, soal panjang membuat halaman bertambah', () => {
  const banyak = Array.from({ length: 40 }, (_, i) => soal({ pertanyaan: `Soal ke-${i} ` + 'kalimat panjang '.repeat(6) }));
  const nk = NK.susunNaskah(banyak, 1);
  const hal = bagiHalaman(nk, {});
  assert.ok(hal.length >= 2);
  const nomor = hal.flatMap((h) => h.baris.filter((b) => b.jenis === 'butir').map((b) => `${b.bg.kode}${b.no}`));
  const harap = nk.bagian.flatMap((bg) => bg.butir.map((b) => `${bg.kode}${b.no}`));
  assert.deepEqual(nomor, harap);
  for (const h of hal) assert.notEqual(h.baris[h.baris.length - 1].jenis, 'judul');
  assert.ok(barisButir({ kode: 'a' }, soal({ pertanyaan: 'x'.repeat(400) }), {}) > barisButir({ kode: 'a' }, soal({ pertanyaan: 'x' }), {}));
});

let vite; let React_; let KN; let UI;
before(async () => {
  globalThis.window ??= globalThis; globalThis.document ??= { visibilityState: 'visible' };
  vite = await createServer({ root: process.cwd(), server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
  KN = (await vite.ssrLoadModule('/web/KertasNaskah.jsx')).default; UI = await vite.ssrLoadModule('/web/ui.jsx'); React_ = React;
});
after(async () => { if (vite) await vite.close(); });
const render = (C, props) => new Promise((ok, gagal) => {
  let out = '';
  const w = new Writable({ write(c, _e, cb) { out += c.toString(); cb(); } });
  w.on('finish', () => ok(out.replace(/<!-- -->/g, '')));
  const s = renderToPipeableStream(React_.createElement(C, props), { onAllReady() { s.pipe(w); }, onError: gagal });
});

test('KertasNaskah dirender: kop, kaki Penanda, Pegon lewat ubah, dan kunci merah hanya bila diminta', async () => {
  const nk = NK.susunNaskah([soal({ pertanyaan: 'Mengapa' })], 1);
  const meta = { ...NK.META_AWAL, penanda: 'Ust. Fulan' };
  const peta = (t) => `«${t}»`;
  const h = await render(KN, { naskah: nk, meta, ubah: peta, kunci: false });
  assert.match(h, /Ust\. Fulan/); assert.match(h, /«Mengapa»/); assert.match(h, /Halaman 1 dari 1/);
  assert.doesNotMatch(h, /text-red-600/); assert.doesNotMatch(h, /NASKAH KUNCI/);
  const k = await render(KN, { naskah: nk, meta, ubah: peta, kunci: true });
  assert.match(k, /text-red-600/); assert.match(k, /NASKAH KUNCI/);
  const rusak = await render(KN, { naskah: nk, meta, ubah: () => { throw new Error('mesin mati'); } });
  assert.match(rusak, /Mengapa/); // kegagalan mesin Pegon tidak menggagalkan tampilan
});

test('Export dan Bank memakai pratinjau kertas, dan Penanda/identitas terhubung (sumber)', () => {
  const baca = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const ex = baca('../web/ExportTab.jsx'); const bk = baca('../web/BankTab.jsx'); const app = baca('../web/App.jsx'); const us = baca('../web/AppUstadz.jsx');
  assert.match(ex, /<KertasNaskah /); assert.match(ex, /selaraskanDenganSoal/); assert.match(ex, /ProfilCtx/);
  assert.match(bk, /PratinjauBank/); assert.match(bk, /Pratinjau Word/);
  assert.match(app, /ProfilCtx\.Provider/); assert.match(app, /update\(\{ penanda:/);
  assert.match(us, /ProfilCtx\.Provider/); assert.match(us, /Draft\.saveNow\('penandaSaya'/); assert.doesNotMatch(us, /update\(\{ penanda:/);
  assert.ok(UI.ProfilCtx);
});
