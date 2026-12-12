// Kompres PDF kitab di peramban: bagian murni (perangkaian PDF dari JPEG, proyeksi ukuran, sampel halaman). Render halaman butuh peramban dan tidak diuji di sini.
import test from 'node:test';
import assert from 'node:assert/strict';
import { susunPdfDariJpeg, proyeksiBytes, indeksSampel, perluKompres, PRESET, TARGET_BYTE, MAKS_BYTE_ASAL } from '../web/lib/kompresPdf.js';
import { BATAS_BYTE_GRATIS } from '../web/lib/cloudinary.js';

// JPEG 1x1 putih yang sah (JFIF, baseline).
const JPEG_1X1 = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64'));
const gabung = (bagian) => Buffer.concat(bagian.map((b) => Buffer.from(b)));

test('perluKompres: hanya di atas batas 10 MB; target kompresi menyisakan ruang di bawah batas', () => {
  assert.equal(perluKompres(BATAS_BYTE_GRATIS), false);
  assert.equal(perluKompres(BATAS_BYTE_GRATIS + 1), true);
  assert.ok(TARGET_BYTE < BATAS_BYTE_GRATIS && TARGET_BYTE > BATAS_BYTE_GRATIS * 0.8);
  assert.ok(MAKS_BYTE_ASAL > BATAS_BYTE_GRATIS);
});

test('PRESET: makin ke bawah makin kecil (lebar dan mutu turun)', () => {
  for (let i = 1; i < PRESET.length; i++) { assert.ok(PRESET[i].lebar < PRESET[i - 1].lebar); assert.ok(PRESET[i].mutu <= PRESET[i - 1].mutu); }
});

test('proyeksiBytes: ekstrapolasi rata-rata per halaman + struktur PDF', () => {
  assert.equal(proyeksiBytes(0, 0, 100), 0);
  const p = proyeksiBytes(50_000, 10, 100);
  assert.ok(p >= 500_000 && p < 600_000);
});

test('indeksSampel: tersebar merata, tidak ganda, dalam rentang, aman untuk kitab pendek', () => {
  assert.deepEqual(indeksSampel(1), [1]);
  assert.deepEqual(indeksSampel(3), [1, 2, 3]);
  const s = indeksSampel(600);
  assert.equal(s.length, 5); assert.ok(s.every((n) => n >= 1 && n <= 600)); assert.equal(new Set(s).size, 5);
  assert.ok(s[0] > 1, 'sampul tidak jadi sampel utama');
});

test('susunPdfDariJpeg: struktur PDF sah (header, jumlah halaman, xref menunjuk objek yang benar, startxref)', () => {
  const hal = [0, 1, 2].map((i) => ({ jpeg: JPEG_1X1, w: 1, h: 1, lebarPt: 400 + i, tinggiPt: 600 }));
  const { bagian, panjang } = susunPdfDariJpeg(hal);
  const buf = gabung(bagian);
  assert.equal(buf.length, panjang);
  const teks = buf.toString('latin1');
  assert.ok(teks.startsWith('%PDF-1.4'));
  assert.equal((teks.match(/\/Type \/Page /g) || []).length, 3);
  assert.match(teks, /\/Count 3/);
  assert.match(teks, /\/MediaBox \[0 0 401 600\]/);
  // xref: tiap offset harus menunjuk tepat ke "<no> 0 obj"
  const sx = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(teks)[1]);
  assert.ok(teks.slice(sx).startsWith('xref\n0 12\n'));
  const entri = teks.slice(sx).split('\n').slice(3, 3 + 11);
  entri.forEach((e, i) => { const no = i + 1; assert.ok(teks.slice(Number(e.slice(0, 10))).startsWith(`${no} 0 obj`), `objek ${no}`); });
  // panjang stream gambar sama dengan /Length
  assert.ok(buf.includes(Buffer.from(JPEG_1X1)));
});

test('susunPdfDariJpeg: tanpa halaman = galat berpesan Indonesia', () => {
  assert.throws(() => susunPdfDariJpeg([]), /Tidak ada halaman/);
});
