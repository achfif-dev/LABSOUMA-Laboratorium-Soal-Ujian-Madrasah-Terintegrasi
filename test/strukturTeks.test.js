// Format struktur halaman (tabel dan bagan di dalam teks): bangun, baca balik, teksPolos, rentang blok, dan pemecah halaman.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bangunTabel, bangunBagan, normalisasiBagan, pecahStruktur, teksPolos, rentangBlok, adaStruktur, bersihSel } from '../web/lib/strukturTeks.js';
import { potongTeks } from '../web/lib/pecahHalaman.js';
import { normalArab } from '../web/lib/sumberLain.js';
import { normalCari } from '../web/lib/cariKitab.js';

const BAGAN = bangunBagan(normalisasiBagan(
  [{ x: 100, y: 0, w: 400, h: 100, teks: 'الجذر' }, { x: 0, y: 300, w: 200, h: 80, teks: 'ابن' }, { x: 300, y: 300, w: 200, h: 80, teks: 'أول ¶ ثان' }],
  [{ x1: 300, y1: 100, x2: 300, y2: 300 }]));

test('tabel: sel gabung dan baris tertutup ditulis lalu terbaca balik persis', () => {
  const t = bangunTabel([[{ teks: 'أ' }, { teks: 'ب', k: 2, b: 2 }], [], [{ teks: 'ج ¶ د' }, { teks: 'هـ' }]]);
  assert.equal(t.split('\n')[2], '⟨⟩');
  const [s] = pecahStruktur(t);
  assert.equal(s.jenis, 'tabel');
  assert.deepEqual(s.baris[0][1], { teks: ['ب'], k: 2, b: 2 });
  assert.deepEqual(s.baris[1], []);
  assert.deepEqual(s.baris[2][0].teks, ['ج', 'د']);
});

test('penanda di dalam isi buku tidak bisa menipu parser', () => {
  const t = bangunTabel([[{ teks: 'x │ ⟦/tabel⟧ y' }, { teks: 'z' }]]);
  assert.equal(t.split('\n').length, 3);
  assert.equal(pecahStruktur(t)[0].baris[0].length, 2);
  assert.equal(bersihSel(' a\n  b │ c '), 'a b | c');
});

test('bagan: geometri dinormalkan ke lebar 1000, kotak berurutan baca, garis ikut', () => {
  const [b] = pecahStruktur(BAGAN);
  assert.equal(b.jenis, 'bagan'); assert.equal(b.lebar, 1000); assert.equal(b.kotak.length, 3); assert.equal(b.garis.length, 1);
  assert.deepEqual(b.kotak[0].teks, ['الجذر']);
  assert.ok(b.kotak[1].x > b.kotak[2].x, 'baris yang sama: kanan dulu (urutan baca Arab)');
  assert.deepEqual(b.kotak.find((k) => k.teks.length === 2).teks, ['أول', 'ثان']);
});

test('blok rusak dibaca sebagai teks biasa dan tidak membuang isi', () => {
  assert.deepEqual(pecahStruktur('a\n⟦tabel⟧\nx │ y\nlalu'), [{ jenis: 'teks', teks: 'a\n⟦tabel⟧\nx │ y\nlalu' }]);
  const r = pecahStruktur('⟦bagan⟧\nA\nB\n⟦peta 1000x100 k:1,2,3,4⟧\n⟦/bagan⟧');
  assert.equal(r[0].jenis, 'teks'); assert.equal(r[0].teks, 'A\nB');
  assert.equal(pecahStruktur('نص عادي')[0].jenis, 'teks');
  assert.equal(adaStruktur('نص عادي'), false);
});

test('bagan dengan kurang dari 2 kotak tidak dibuat; teks kosong tidak jadi tabel', () => {
  assert.equal(normalisasiBagan([{ x: 0, y: 0, w: 10, h: 10, teks: 'a' }], []), null);
  assert.equal(bangunTabel([[{ teks: '' }, { teks: ' ' }]]), '');
});

test('teksPolos: tanpa penanda dan geometri; teks biasa tidak berubah', () => {
  const t = bangunTabel([[{ teks: 'أ' }, { teks: 'ب', k: 2 }]]);
  assert.equal(teksPolos(`قبل\n${t}\n${BAGAN}\nبعد`), 'قبل\nأ | ب\nالجذر\nأول / ثان\nابن\nبعد'); // kanan dulu
  assert.equal(teksPolos(t, { pemisahSel: ' ' }), 'أ ب');
  assert.equal(teksPolos('نص\nعادي'), 'نص\nعادي');
  assert.ok(!/peta|⟦|\d{3}/.test(teksPolos(BAGAN)));
});

test('penanda aman terhadap NFKC (normalArab dan normalCari tidak merusak blok)', () => {
  const t = `${bangunTabel([[{ teks: 'أ' }, { teks: 'ب', k: 2, b: 3 }]])}\n${BAGAN}`;
  assert.equal(normalArab(t), t);
  assert.equal(t.normalize('NFKC'), t);
  assert.ok(!normalCari(teksPolos(t)).includes('peta'));
});

test('rentangBlok mencatat blok tertutup saja', () => {
  const t = `x\n${BAGAN}\ny\n⟦tabel⟧\ntak tertutup`;
  const r = rentangBlok(t);
  assert.equal(r.length, 1);
  assert.equal(t.slice(r[0].mulai, r[0].akhir), BAGAN);
});

test('pemecah halaman panjang tidak memotong di dalam blok', () => {
  const baris = Array.from({ length: 40 }, (_, i) => `ص${i} ${'كلمة '.repeat(10)}`.trim());
  const tabel = bangunTabel(Array.from({ length: 60 }, (_, i) => [{ teks: `خلية ${i} ${'ب'.repeat(30)}` }, { teks: 'ج' }]));
  const teks = `${baris.join('\n')}\n${tabel}\n${baris.join('\n')}`;
  assert.ok(teks.length > 6000 && tabel.length < 3500);
  const bagian = potongTeks(teks, 3000);
  assert.ok(bagian.length >= 2);
  for (const b of bagian) {
    const buka = (b.teks.match(/^⟦tabel⟧$/gm) || []).length; const tutup = (b.teks.match(/^⟦\/tabel⟧$/gm) || []).length;
    assert.equal(buka, tutup, 'setiap bagian memuat blok utuh atau tidak sama sekali');
  }
});
