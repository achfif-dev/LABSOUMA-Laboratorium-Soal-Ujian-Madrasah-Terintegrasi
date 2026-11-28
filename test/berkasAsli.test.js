// PDF asli kitab di Cloudinary (unggah unsigned): pustaka bersama, validasi server, aksi `impor-berkas`, rute konfigurasi, dan penjaga CSP.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSyamilah } from '../src/syamilah.js';
import { isianAwal, jalankanImpor } from '../web/lib/imporKitab.js';
import {
  polaUrlPdf, periksaBerkasPdf, lanjutanDariHalaman, pilihBagian, halamanPdfDariSeq, urlBukaPdf, urlGambarHalaman, pesanGalatCloudinary, unggahPdf, susunBagian,
  BATAS_BYTE_GRATIS, ErrorCloudinary,
} from '../web/lib/cloudinary.js';
import { konfigCloudinary, validasiBagian, validasiBerkasAsli, pasangBagian, geserBagian, tandaiBasi, ringkasBerkas } from '../src/kitabBerkas.js';
import { validasiKitab } from '../src/kitabImpor.js';
import { ringkas } from '../src/daftarKitab.js';
import { __setFirebaseForTest } from '../src/platform.js';
import handler from '../src/rute/kitab.js';
import handlerCloudinary from '../src/rute/cloudinary-client.js';
import { fakeDb } from './_fakeDb.js';

process.env.CLOUDINARY_CLOUD_NAME = 'demo-madrasah';
process.env.CLOUDINARY_UPLOAD_PRESET = 'labsouma_kitab';
const URL_OK = 'https://res.cloudinary.com/demo-madrasah/image/upload/v1700000000/labsouma-kitab/fathul-muin-abc.pdf';

const bagianKlien = (o = {}) => ({ url: URL_OK, publicId: 'labsouma-kitab/fathul-muin-abc', resourceType: 'image', bytes: 2_500_000, halamanPdf: 8, versi: 1700000000, nama: 'fathul-muin.pdf', seqAwal: 0, jumlahSeq: 5, halPdfAwal: 1, lanjutan: [], perkiraan: false, ...o });

/* ---------- pustaka bersama (browser dan server) ---------- */
test('polaUrlPdf: hanya https res.cloudinary.com milik cloud kita, berakhiran .pdf', () => {
  const p = polaUrlPdf('demo-madrasah');
  assert.ok(p.test(URL_OK));
  assert.ok(p.test('https://res.cloudinary.com/demo-madrasah/raw/upload/labsouma-kitab/x.pdf'));
  for (const salah of [
    'https://res.cloudinary.com/cloud-lain/image/upload/v1/x.pdf', 'http://res.cloudinary.com/demo-madrasah/image/upload/v1/x.pdf', 'https://evil.example/demo-madrasah/image/upload/v1/x.pdf',
    'https://res.cloudinary.com/demo-madrasah/image/upload/v1/x.jpg', 'https://res.cloudinary.com/demo-madrasah/image/upload/v1/x.pdf?a=1', 'javascript:alert(1)',
    'https://res.cloudinary.com.evil.example/demo-madrasah/image/upload/v1/x.pdf', 'https://res.cloudinary.com/demo-madrasah/image/fetch/v1/x.pdf',
  ]) assert.equal(p.test(salah), false, salah);
  assert.throws(() => polaUrlPdf('a b'), (e) => e instanceof ErrorCloudinary && e.kode === 'CLOUD_INVALID');
  assert.ok(polaUrlPdf('').test(URL_OK), 'tanpa nama cloud di server: tetap hanya host Cloudinary');
});

test('periksaBerkasPdf: menolak bukan PDF, kosong, dan lebih dari 10 MB (paket gratis)', () => {
  const pdf = (o) => ({ name: 'kitab.pdf', type: 'application/pdf', size: 1000, ...o });
  assert.equal(periksaBerkasPdf(pdf()), true);
  assert.equal(periksaBerkasPdf(pdf({ size: BATAS_BYTE_GRATIS })), true);
  assert.throws(() => periksaBerkasPdf(pdf({ size: BATAS_BYTE_GRATIS + 1 })), (e) => e.kode === 'PDF_TERLALU_BESAR' && /10/.test(e.message) && /tambah jilid/.test(e.message));
  assert.throws(() => periksaBerkasPdf(pdf({ name: 'kitab.docx' })), (e) => e.kode === 'BUKAN_PDF');
  assert.throws(() => periksaBerkasPdf(pdf({ type: 'text/html' })), (e) => e.kode === 'BUKAN_PDF');
  assert.throws(() => periksaBerkasPdf(pdf({ size: 0 })), (e) => e.kode === 'BERKAS_KOSONG');
  assert.throws(() => periksaBerkasPdf(null), (e) => e.kode === 'BERKAS_KOSONG');
});

test('pemetaan halaman: halaman lanjutan (halaman cetak panjang yang dipecah) tidak punya halaman PDF sendiri', () => {
  const b = { seqAwal: 0, jumlahSeq: 6, lanjutan: [3], halPdfAwal: 1, halamanPdf: 5, url: URL_OK };
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((q) => halamanPdfDariSeq(b, q)), [1, 2, 2, 3, 4, 5]);
  assert.equal(halamanPdfDariSeq(b, 0), null); assert.equal(halamanPdfDariSeq(b, 7), null);
  assert.equal(halamanPdfDariSeq({ ...b, halPdfAwal: 3 }, 1), 3, 'sampul di depan PDF');
  assert.equal(halamanPdfDariSeq({ ...b, halPdfAwal: 4 }, 6), 5, 'tidak melewati jumlah halaman PDF');
  assert.equal(halamanPdfDariSeq({ ...b, pemetaanBasi: true }, 2), null);
  // bagian kedua (jilid 2) dimulai setelah 5 halaman jilid 1
  const j2 = { seqAwal: 5, jumlahSeq: 3, lanjutan: [], halPdfAwal: 1, halamanPdf: 3, url: URL_OK };
  assert.equal(halamanPdfDariSeq(j2, 6), 1); assert.equal(halamanPdfDariSeq(j2, 8), 3); assert.equal(halamanPdfDariSeq(j2, 5), null);
  assert.equal(pilihBagian([{ ...b, jumlahSeq: 5 }, j2], 7), j2);
  assert.equal(pilihBagian([b], 'x'), null); assert.equal(pilihBagian(null, 1), null);
});

test('lanjutanDariHalaman membaca potongan.ke > 1 dari hasil parse', () => {
  assert.deepEqual(lanjutanDariHalaman([{ seq: 1 }, { seq: 2, potongan: { ke: 1, dari: 2 } }, { seq: 3, potongan: { ke: 2, dari: 2 } }, { seq: 4 }]), [3]);
  assert.deepEqual(lanjutanDariHalaman(null), []);
});

test('urlBukaPdf dan urlGambarHalaman', () => {
  const b = { ...bagianKlien({ jumlahSeq: 6, lanjutan: [3], halamanPdf: 5 }) };
  const r = urlBukaPdf([b], 4);
  assert.equal(r.url, `${URL_OK}#page=3`); assert.equal(r.halamanPdf, 3); assert.equal(r.perkiraan, false);
  assert.equal(urlBukaPdf([{ ...b, perkiraan: true }], 1).perkiraan, true);
  assert.equal(urlBukaPdf([b], 99).url, URL_OK, 'di luar rentang tetapi satu-satunya PDF: buka tanpa nomor halaman');
  assert.equal(urlBukaPdf([{ ...b, pemetaanBasi: true }], 2).url, URL_OK);
  assert.equal(urlBukaPdf([], 1), null); assert.equal(urlBukaPdf(undefined, 1), null);
  const g = urlGambarHalaman(b, 4);
  assert.equal(g, 'https://res.cloudinary.com/demo-madrasah/image/upload/pg_3,w_1400,q_auto/v1700000000/labsouma-kitab/fathul-muin-abc.jpg');
  assert.equal(urlGambarHalaman({ ...b, resourceType: 'raw' }, 4), null);
  assert.equal(urlGambarHalaman(b, 99), null);
});

test('pesanGalatCloudinary memberi petunjuk tindakan', () => {
  assert.match(pesanGalatCloudinary(400, 'Upload preset not found'), /Unsigned/);
  assert.match(pesanGalatCloudinary(400, 'File size too large. Got 11275941. Maximum is 10485760.'), /10 MB/);
  assert.match(pesanGalatCloudinary(400, 'Image file format pdf not allowed'), /Allowed formats/);
  assert.match(pesanGalatCloudinary(420, 'Rate limit exceeded'), /Kuota|batas laju/);
  assert.match(pesanGalatCloudinary(401, ''), /tidak berwenang/);
  assert.match(pesanGalatCloudinary(500, 'aneh'), /aneh/);
});

/* ---------- unggahPdf dengan XMLHttpRequest tiruan ---------- */
function xhrTiruan({ status = 200, body, kejadian = 'load' } = {}) {
  const catat = { diminta: [], progres: 0 };
  class X {
    constructor() { this.upload = {}; catat.xhr = this; }
    open(m, u) { catat.metode = m; catat.url = u; }
    send(fd) {
      catat.fd = fd;
      queueMicrotask(() => {
        if (kejadian === 'error') return this.onerror();
        this.upload.onprogress({ lengthComputable: true, loaded: 50, total: 100 });
        this.status = status; this.responseText = typeof body === 'string' ? body : JSON.stringify(body); this.onload();
      });
    }
    abort() { this.onabort(); }
  }
  return { X, catat };
}
const berkasPdf = (n = 100) => new File([new Uint8Array(n)], 'Fathul Muin.pdf', { type: 'application/pdf' });
const balasanOk = { secure_url: URL_OK, public_id: 'labsouma-kitab/fathul-muin-abc', bytes: 2500000, pages: 8, version: 1700000000, resource_type: 'image' };

test('unggahPdf: mengirim ke endpoint unsigned, nama dasar dibersihkan, hasil dipetakan, kemajuan dilaporkan', async () => {
  const { X, catat } = xhrTiruan({ body: balasanOk }); const progres = [];
  const h = await unggahPdf({ cloudName: 'demo-madrasah', uploadPreset: 'labsouma_kitab', berkas: berkasPdf(), publicId: "Fathul Mu'in 2.PDF", folder: 'labsouma-kitab', onProgres: (p) => progres.push(p), XHR: X });
  assert.equal(catat.metode, 'POST'); assert.equal(catat.url, 'https://api.cloudinary.com/v1_1/demo-madrasah/auto/upload');
  assert.equal(catat.fd.get('upload_preset'), 'labsouma_kitab'); assert.equal(catat.fd.get('public_id'), 'fathul-mu-in-2'); assert.equal(catat.fd.get('folder'), 'labsouma-kitab'); assert.equal(catat.fd.get('tags'), 'labsouma,kitab');
  assert.equal(catat.fd.get('api_key'), null, 'tidak ada rahasia/kunci yang dikirim'); assert.equal(catat.fd.get('signature'), null);
  assert.deepEqual(h, { url: URL_OK, publicId: 'labsouma-kitab/fathul-muin-abc', bytes: 2500000, halamanPdf: 8, resourceType: 'image', versi: 1700000000 });
  assert.deepEqual(progres, [{ terkirim: 50, total: 100 }]);
});

test('unggahPdf: galat Cloudinary, jaringan, URL aneh, konfigurasi kosong, PDF terlalu besar, dibatalkan', async () => {
  const dasar = { cloudName: 'demo-madrasah', uploadPreset: 'labsouma_kitab', berkas: berkasPdf() };
  await assert.rejects(unggahPdf({ ...dasar, XHR: xhrTiruan({ status: 400, body: { error: { message: 'Upload preset not found' } } }).X }), (e) => e.kode === 'DITOLAK' && e.status === 400 && /Unsigned/.test(e.message));
  await assert.rejects(unggahPdf({ ...dasar, XHR: xhrTiruan({ status: 502, body: '<html>' }).X }), (e) => e.kode === 'DITOLAK');
  await assert.rejects(unggahPdf({ ...dasar, XHR: xhrTiruan({ kejadian: 'error' }).X }), (e) => e.kode === 'JARINGAN');
  await assert.rejects(unggahPdf({ ...dasar, XHR: xhrTiruan({ body: { ...balasanOk, secure_url: 'https://res.cloudinary.com/demo-madrasah/image/upload/v1/x.jpg' } }).X }), (e) => e.kode === 'URL_ANEH');
  await assert.rejects(unggahPdf({ ...dasar, cloudName: '', XHR: xhrTiruan({ body: balasanOk }).X }), (e) => e.kode === 'CLOUD_INVALID');
  await assert.rejects(unggahPdf({ ...dasar, uploadPreset: 'a b', XHR: xhrTiruan({ body: balasanOk }).X }), (e) => e.kode === 'PRESET_INVALID');
  await assert.rejects(unggahPdf({ ...dasar, berkas: { name: 'a.pdf', type: 'application/pdf', size: BATAS_BYTE_GRATIS + 1 }, XHR: xhrTiruan({ body: balasanOk }).X }), (e) => e.kode === 'PDF_TERLALU_BESAR');
  const kendali = {}; const { X } = xhrTiruan({ body: balasanOk });
  const janji = unggahPdf({ ...dasar, kendali, XHR: class extends X { send() { setTimeout(() => this.abort(), 0); } } });
  await assert.rejects(janji, (e) => e.kode === 'DIBATALKAN');
});

test('susunBagian memetakan hasil unggah ke bentuk yang dikirim ke server', () => {
  const b = susunBagian({ hasilUnggah: { url: URL_OK, publicId: 'p', bytes: 10, halamanPdf: 8, resourceType: 'image', versi: 3 }, nama: 'a.pdf', seqAwal: 5, jumlahSeq: 3, lanjutan: [7] });
  assert.deepEqual(Object.keys(b).sort(), ['bytes', 'halPdfAwal', 'halamanPdf', 'jumlahSeq', 'lanjutan', 'nama', 'perkiraan', 'publicId', 'resourceType', 'seqAwal', 'url', 'versi']);
  assert.equal(b.halPdfAwal, 1); assert.equal(b.perkiraan, false);
});

/* ---------- validasi server ---------- */
test('konfigCloudinary: siap hanya bila nama cloud dan preset sah', () => {
  assert.deepEqual(konfigCloudinary({ CLOUDINARY_CLOUD_NAME: ' demo-madrasah ', CLOUDINARY_UPLOAD_PRESET: 'labsouma_kitab', CLOUDINARY_FOLDER: 'labsouma-kitab' }), { siap: true, cloudName: 'demo-madrasah', uploadPreset: 'labsouma_kitab', folder: 'labsouma-kitab' });
  assert.deepEqual(konfigCloudinary({}), { siap: false, cloudName: '', uploadPreset: '', folder: '' });
  assert.equal(konfigCloudinary({ CLOUDINARY_CLOUD_NAME: 'demo-madrasah', CLOUDINARY_UPLOAD_PRESET: 'ada spasi' }).siap, false);
  assert.equal(konfigCloudinary({ CLOUDINARY_CLOUD_NAME: 'demo-madrasah', CLOUDINARY_UPLOAD_PRESET: 'p', CLOUDINARY_FOLDER: '../x y' }).folder, '');
});

test('validasiBagian: tautan harus milik cloud kita; bidang tak dikenal dibuang; angka dibatasi', () => {
  const b = validasiBagian({ ...bagianKlien({ lanjutan: [4, 3, 3] }), diunggahOleh: 'penyusup', uid: 'x' });
  assert.deepEqual(b.lanjutan, [3, 4]); assert.equal('diunggahOleh' in b, false); assert.equal(b.pemetaanBasi, false);
  const kode = (o, cloud) => { try { validasiBagian(o, cloud ? { cloudName: cloud } : undefined); return 'lolos'; } catch (e) { return e.code || e.kode; } };
  assert.equal(kode(bagianKlien({ url: 'https://res.cloudinary.com/cloud-lain/image/upload/v1/x.pdf' })), 'BERKAS_URL_ASING');
  assert.equal(kode(bagianKlien({ url: 'https://evil.example/x.pdf' })), 'BERKAS_URL_ASING');
  assert.equal(kode(bagianKlien({ url: 123 })), 'BERKAS_INVALID');
  assert.equal(kode(bagianKlien({ bytes: 0 })), 'BERKAS_INVALID');
  assert.equal(kode(bagianKlien({ bytes: 200 * 1024 * 1024 })), 'BERKAS_INVALID');
  assert.equal(kode(bagianKlien({ seqAwal: -1 })), 'BERKAS_INVALID');
  assert.equal(kode(bagianKlien({ jumlahSeq: 0 })), 'BERKAS_INVALID');
  assert.equal(kode(bagianKlien({ seqAwal: 4990, jumlahSeq: 20 })), 'BERKAS_INVALID');
  assert.equal(kode(bagianKlien({ lanjutan: [1] })), 'BERKAS_INVALID', 'halaman pertama bagian tidak bisa berupa lanjutan');
  assert.equal(kode(bagianKlien({ lanjutan: [99] })), 'BERKAS_INVALID', 'di luar rentang bagian');
  assert.equal(kode(bagianKlien({ publicId: 'a b' })), 'BERKAS_INVALID');
  assert.equal(kode(bagianKlien(), 'cloud-lain'), 'BERKAS_URL_ASING', 'nama cloud server menentukan');
  assert.equal(kode(null), 'BERKAS_INVALID');
});

test('validasiBerkasAsli, pasangBagian, geserBagian, tandaiBasi, ringkasBerkas', () => {
  assert.deepEqual(validasiBerkasAsli(undefined), []); assert.deepEqual(validasiBerkasAsli([]), []);
  assert.throws(() => validasiBerkasAsli('x'), (e) => e.code === 'BERKAS_INVALID');
  assert.throws(() => validasiBerkasAsli(Array.from({ length: 31 }, () => bagianKlien())), (e) => e.code === 'BERKAS_INVALID');
  const a = validasiBagian(bagianKlien()); const b2 = validasiBagian(bagianKlien({ seqAwal: 5, jumlahSeq: 3, url: URL_OK.replace('abc', 'def') }));
  const gabung = pasangBagian([b2], a);
  assert.deepEqual(gabung.map((x) => x.seqAwal), [0, 5], 'terurut menurut seqAwal');
  const ganti = pasangBagian(gabung, { ...a, bytes: 7 });
  assert.equal(ganti.length, 2); assert.equal(ganti[0].bytes, 7, 'seqAwal sama = diganti');
  assert.deepEqual(geserBagian([validasiBagian(bagianKlien({ jumlahSeq: 6, lanjutan: [3] }))], 100).map((x) => [x.seqAwal, x.lanjutan]), [[100, [103]]]);
  assert.ok(tandaiBasi(gabung).every((x) => x.pemetaanBasi === true));
  const r = ringkasBerkas([{ ...a, diunggahOleh: 'rahasia' }]);
  assert.equal(r[0].url, URL_OK); assert.equal('diunggahOleh' in r[0], false);
  assert.deepEqual(ringkasBerkas(undefined), []);
});

test('validasiKitab menerima berkasAsli (dipakai ulang oleh penerapan batas halaman) dan menolak tautan asing; ringkas() meneruskannya ke pembaca', () => {
  const dasar = { judul: 'فتح المعين', judulLatin: "Fathul Mu'in", bentukMatn: 'tanpa-pemisah', jumlahHalaman: 5, jumlahJuz: 1 };
  assert.equal('berkasAsli' in validasiKitab(dasar), false, 'tanpa PDF: bidang tidak ditulis (Firestore menolak undefined)');
  const k = validasiKitab({ ...dasar, berkasAsli: [bagianKlien()] });
  assert.equal(k.berkasAsli.length, 1);
  assert.throws(() => validasiKitab({ ...dasar, berkasAsli: [bagianKlien({ url: 'https://evil.example/x.pdf' })] }), (e) => e.code === 'BERKAS_URL_ASING');
  assert.equal(ringkas('fathul-muin', { ...dasar, berkasAsli: k.berkasAsli }).berkas[0].url, URL_OK);
  assert.deepEqual(ringkas('x', dasar).berkas, []);
});

/* ---------- aksi server lewat handler asli ---------- */
function mkFirebase(data) {
  const db = fakeDb(data);
  const role = { tok_admin: 'admin', tok_editor: 'editor' };
  return { db, auth: { verifyIdToken: async (t) => { if (!role[t]) throw new Error('bad'); return { uid: t.replace('tok_', 'u_') }; } }, FieldValue: {} };
}
const mkRes = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
const dasar = () => ({ 'users/u_admin': { role: 'admin', name: 'Admin' }, 'users/u_editor': { role: 'editor', name: 'Editor' } });
const sebagai = (h, token) => async (body) => { const r = mkRes(); await h({ method: 'POST', headers: { authorization: 'Bearer ' + token }, body }, r); return r; };
const panggil = (token) => async (body) => { const r = await sebagai(handler, token)(body); if (r.code !== 200) throw { ...r.body.error, status: r.code }; return r.body; };
const dengan = async (data, fn) => { const fb = mkFirebase(data); __setFirebaseForTest(fb); try { return await fn(fb.db); } finally { __setFirebaseForTest(null); } };
const kitabSiap = (o = {}) => ({ 'kitab/fathul-muin': { judul: 'فتح المعين', judulLatin: "Fathul Mu'in", jumlahHalaman: 5, jumlahJuz: 1, status: 'siap', aktif: true, revisi: 1, bentukMatn: 'tanpa-pemisah', hakCipta: { status: 'belum-dicek', catatan: '' }, ...o }, ...dasar() });

test('impor-berkas: admin memasang PDF; tautan tersimpan, ringkasan tanpa data pengunggah, daftar kitab ikut menampilkannya', async () => {
  await dengan(kitabSiap(), async (db) => {
    const admin = panggil('tok_admin');
    const r = await admin({ aksi: 'impor-berkas', kitabId: 'fathul-muin', berkas: bagianKlien() });
    assert.equal(r.ok, true); assert.equal(r.berkas.length, 1); assert.equal(r.berkas[0].url, URL_OK); assert.deepEqual(r.dilepas, []);
    const meta = db.data['kitab/fathul-muin'];
    assert.equal(meta.berkasAsli.length, 1); assert.equal(meta.diubahOleh, 'u_admin'); assert.equal(meta.status, 'siap'); assert.equal(meta.judulLatin, "Fathul Mu'in", 'metadata lain tidak berubah');
    const d = await admin({ aksi: 'impor-daftar' });
    assert.equal(d.kitab[0].berkas[0].url, URL_OK); assert.equal(d.kitab[0].berkas[0].bytes, 2_500_000);
  });
});

test('impor-berkas: PDF dengan seqAwal sama diganti, jilid lain ditambahkan; rentang di luar jumlah halaman kitab ditolak', async () => {
  await dengan(kitabSiap({ jumlahHalaman: 8 }), async (db) => {
    const admin = panggil('tok_admin');
    await admin({ aksi: 'impor-berkas', kitabId: 'fathul-muin', berkas: bagianKlien({ jumlahSeq: 5 }) });
    await admin({ aksi: 'impor-berkas', kitabId: 'fathul-muin', berkas: bagianKlien({ jumlahSeq: 5, bytes: 123 }) });
    assert.equal(db.data['kitab/fathul-muin'].berkasAsli.length, 1); assert.equal(db.data['kitab/fathul-muin'].berkasAsli[0].bytes, 123);
    await admin({ aksi: 'impor-berkas', kitabId: 'fathul-muin', berkas: bagianKlien({ seqAwal: 5, jumlahSeq: 3, url: URL_OK.replace('abc', 'jilid2') }) });
    assert.deepEqual(db.data['kitab/fathul-muin'].berkasAsli.map((x) => x.seqAwal), [0, 5]);
    await assert.rejects(admin({ aksi: 'impor-berkas', kitabId: 'fathul-muin', berkas: bagianKlien({ seqAwal: 5, jumlahSeq: 4 }) }), (e) => e.code === 'BERKAS_INVALID' && /melebihi jumlah halaman/.test(e.message));
  });
});

test('impor-berkas: hanya admin, hanya kitab siap, tautan asing ditolak, tanpa kitab = 404', async () => {
  await dengan(kitabSiap(), async (db) => {
    const r = await sebagai(handler, 'tok_editor')({ aksi: 'impor-berkas', kitabId: 'fathul-muin', berkas: bagianKlien() });
    assert.equal(r.code, 403); assert.equal(db.data['kitab/fathul-muin'].berkasAsli, undefined);
    const admin = panggil('tok_admin');
    await assert.rejects(admin({ aksi: 'impor-berkas', kitabId: 'fathul-muin', berkas: bagianKlien({ url: 'https://evil.example/x.pdf' }) }), (e) => e.code === 'BERKAS_URL_ASING');
    await assert.rejects(admin({ aksi: 'impor-berkas', kitabId: 'tidak-ada', berkas: bagianKlien() }), (e) => e.status === 404);
  });
  await dengan(kitabSiap({ status: 'mengimpor' }), async () => {
    await assert.rejects(panggil('tok_admin')({ aksi: 'impor-berkas', kitabId: 'fathul-muin', berkas: bagianKlien() }), (e) => e.code === 'KITAB_STATUS' && e.status === 409);
  });
});

test('impor-berkas lepas: semua atau satu menurut seqAwal; publicId dikembalikan karena berkas Cloudinary tidak dihapus aplikasi', async () => {
  await dengan(kitabSiap({ jumlahHalaman: 8 }), async (db) => {
    const admin = panggil('tok_admin');
    await admin({ aksi: 'impor-berkas', kitabId: 'fathul-muin', berkas: bagianKlien({ jumlahSeq: 5 }) });
    await admin({ aksi: 'impor-berkas', kitabId: 'fathul-muin', berkas: bagianKlien({ seqAwal: 5, jumlahSeq: 3, publicId: 'labsouma-kitab/jilid2', url: URL_OK.replace('abc', 'jilid2') }) });
    const satu = await admin({ aksi: 'impor-berkas', kitabId: 'fathul-muin', lepas: true, seqAwal: 5 });
    assert.deepEqual(satu.dilepas.map((x) => x.publicId), ['labsouma-kitab/jilid2']); assert.equal(db.data['kitab/fathul-muin'].berkasAsli.length, 1);
    const semua = await admin({ aksi: 'impor-berkas', kitabId: 'fathul-muin', lepas: true });
    assert.equal(semua.dilepas.length, 1); assert.equal('berkasAsli' in db.data['kitab/fathul-muin'], false, 'bidang dihapus, bukan dikosongkan');
  });
});

test('menyunting data kitab (impor-ubah) tidak menghapus tautan PDF; menghapus kitab melaporkan PDF yang tertinggal di Cloudinary', async () => {
  await dengan(kitabSiap(), async (db) => {
    const admin = panggil('tok_admin');
    await admin({ aksi: 'impor-berkas', kitabId: 'fathul-muin', berkas: bagianKlien() });
    await admin({ aksi: 'impor-ubah', kitabId: 'fathul-muin', kitab: { judul: 'فتح المعين', judulLatin: "Fathul Mu'in 2", mazhab: 'syafii', hakCipta: { status: 'domain-publik' } } });
    assert.equal(db.data['kitab/fathul-muin'].berkasAsli.length, 1); assert.equal(db.data['kitab/fathul-muin'].judulLatin, "Fathul Mu'in 2");
    const h = await admin({ aksi: 'impor-hapus', kitabId: 'fathul-muin', konfirmasi: 'fathul-muin' });
    assert.deepEqual(h.pdfDitinggal, [{ url: URL_OK, publicId: 'labsouma-kitab/fathul-muin-abc' }]);
    assert.equal(db.data['kitab/fathul-muin'], undefined);
  });
});

/* ---------- impor ulang (timpa) lewat alur penuh ---------- */
const J = 'فتح المعين';
function buku(n) {
  const kepala = [`${J}\u00a0\u00a0\u00a0(المعبري)`, 'القسم: الفقه الشافعي', `الكتاب: ${J}`, 'المؤلف: المعبري (ت 987هـ)', 'الناشر: دار', '[ترقيم الكتاب موافق للمطبوع]', ''];
  const hal = [];
  for (let i = 1; i <= n; i++) hal.push(`${J}(ص: ${i})`, 'متن', 'ـ', `نص الصفحة ${i}`);
  return [...kepala, ...hal].join('\r\n');
}
const HASIL = parseSyamilah(buku(5));
const ISIAN = { ...isianAwal(HASIL), judulLatin: "Fathul Mu'in", kitabId: 'fathul-muin' };

test('impor ulang (timpa) kitab yang punya PDF: tautan dipertahankan tetapi pemetaan halamannya ditandai basi', async () => {
  await dengan(dasar(), async (db) => {
    const admin = panggil('tok_admin');
    await jalankanImpor({ panggil: admin, hasil: HASIL, isian: ISIAN });
    await admin({ aksi: 'impor-berkas', kitabId: 'fathul-muin', berkas: bagianKlien() });
    assert.equal(db.data['kitab/fathul-muin'].berkasAsli[0].pemetaanBasi, false);
    await jalankanImpor({ panggil: admin, hasil: HASIL, isian: { ...ISIAN, timpa: true } });
    const m = db.data['kitab/fathul-muin'];
    assert.equal(m.status, 'siap'); assert.equal(m.revisi, 2);
    assert.equal(m.berkasAsli.length, 1); assert.equal(m.berkasAsli[0].url, URL_OK); assert.equal(m.berkasAsli[0].pemetaanBasi, true);
    // mengunggah ulang PDF yang sama memperbarui pemetaan (seqAwal sama = diganti)
    await admin({ aksi: 'impor-berkas', kitabId: 'fathul-muin', berkas: bagianKlien() });
    assert.equal(db.data['kitab/fathul-muin'].berkasAsli[0].pemetaanBasi, false);
  });
});

test('impor jilid tambahan tidak membawa PDF dari muatan klien (urutannya digeser server); PDF-nya dipasang sesudahnya dengan seqAwal jilid', async () => {
  await dengan(dasar(), async (db) => {
    const admin = panggil('tok_admin');
    await jalankanImpor({ panggil: admin, hasil: HASIL, isian: ISIAN });
    const hasil2 = parseSyamilah(buku(3));
    const mulai = { aksi: 'impor-mulai', kitabId: 'fathul-muin', tambah: true, daftarIsi: hasil2.daftarIsi, sidik: 'f1-x', kitab: { ...hasil2.kitab, judulLatin: "Fathul Mu'in", berkasAsli: [bagianKlien({ jumlahSeq: 3 })] } };
    await admin(mulai);
    assert.equal(db.data['kitab/fathul-muin/impor/berjalan'].kitab.berkasAsli, undefined);
    await admin({ aksi: 'impor-berkas', kitabId: 'fathul-muin', berkas: bagianKlien({ seqAwal: 0, jumlahSeq: 5 }) }); // jilid 1 masih satu-satunya yang dikenal kitab
    assert.equal(db.data['kitab/fathul-muin'].berkasAsli.length, 1);
  });
});

/* ---------- rute konfigurasi dan penjaga CSP ---------- */
test('/api/cloudinary-client: hanya admin; mengembalikan nama cloud dan preset (tanpa rahasia)', async () => {
  await dengan(dasar(), async () => {
    assert.equal((await sebagai(handlerCloudinary, 'tok_editor')({})).code, 403);
    const r = await sebagai(handlerCloudinary, 'tok_admin')({});
    assert.equal(r.code, 200); assert.deepEqual(r.body, { siap: true, cloudName: 'demo-madrasah', uploadPreset: 'labsouma_kitab', folder: '' });
    assert.deepEqual(Object.keys(r.body).sort(), ['cloudName', 'folder', 'siap', 'uploadPreset']);
  });
});

test('vercel.json: CSP mengizinkan unggah ke api.cloudinary.com dan tidak melonggarkan hal lain', () => {
  const v = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const csp = v.headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy').value;
  const connect = csp.split(';').map((x) => x.trim()).find((x) => x.startsWith('connect-src'));
  assert.match(connect, /https:\/\/api\.cloudinary\.com/);
  assert.doesNotMatch(csp, /res\.cloudinary\.com/, 'PDF dibuka di tab baru; tidak perlu img/frame/connect ke res.cloudinary.com');
  assert.match(csp, /default-src 'self'/); assert.match(csp, /frame-ancestors 'none'/); assert.doesNotMatch(csp, /unsafe-eval/);
});

test('.env.example mendokumentasikan variabel Cloudinary tanpa rahasia', () => {
  const env = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
  assert.match(env, /CLOUDINARY_CLOUD_NAME/); assert.match(env, /CLOUDINARY_UPLOAD_PRESET/); assert.doesNotMatch(env, /CLOUDINARY_API_SECRET|CLOUDINARY_API_KEY/);
});
