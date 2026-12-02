import test from 'node:test';
import assert from 'node:assert/strict';
import { paragrafDariXml, barisTabelKeTeks } from '../web/lib/docx.js';
import { gabungBait } from '../web/lib/pembaca.js';
import { parsePenandaSisip } from '../web/lib/penandaSisip.js';
import { dokumen, par } from './_buatDocx.js';

const sel = (...p) => `<w:tc><w:tcPr/>${p.map((x) => par(x)).join('')}</w:tc>`;
const baris = (...sels) => `<w:tr>${sels.join('')}</w:tr>`;
const tabel = (...b) => `<w:tbl><w:tblPr><w:bidiVisual/></w:tblPr><w:tblGrid/>${b.join('')}</w:tbl>`;
const teksDari = (xml) => paragrafDariXml(xml).map((p) => p.teks);

test('tabel nazham: satu baris tabel (syatr | * | syatr) menjadi satu baris, bukan tiga', () => {
  const xml = dokumen(tabel(
    baris(sel('ثُمَّ صَلَاتُهُ مَعَ التَّسْلِيمْ'), sel('*'), sel('عَلَى النَّبِيِّ الرَّؤُوفِ الرَّحِيمْ')),
    baris(sel('مُحَمَّدٍ وَآلِهِ الأَطْهَارِ'), sel('*'), sel('وَصَحْبِهِ الأَفَاضِلِ الأَبْرَارِ')),
  ));
  assert.deepEqual(teksDari(xml), [
    'ثُمَّ صَلَاتُهُ مَعَ التَّسْلِيمْ * عَلَى النَّبِيِّ الرَّؤُوفِ الرَّحِيمْ',
    'مُحَمَّدٍ وَآلِهِ الأَطْهَارِ * وَصَحْبِهِ الأَفَاضِلِ الأَبْرَارِ',
  ]);
});

test('tabel dua sel tanpa penanda: disambung " * " agar batas syatr terlihat', () => {
  assert.equal(barisTabelKeTeks([sel('أ ب'), sel('ج د')]), 'أ ب * ج د');
});

test('sel kosong dibuang; baris kosong tidak menghasilkan paragraf', () => {
  const xml = dokumen(tabel(baris(sel('بيت'), sel(''), sel('   ')), baris(sel(''), sel(''))));
  assert.deepEqual(teksDari(xml), ['بيت']);
});

test('paragraf di luar tabel tetap per paragraf dan urutan terjaga', () => {
  const xml = dokumen(par('قبل'), tabel(baris(sel('أ'), sel('*'), sel('ب'))), par('بعد'));
  assert.deepEqual(teksDari(xml), ['قبل', 'أ * ب', 'بعد']);
});

test('sel berparagraf banyak: antarparagraf diberi spasi', () => {
  assert.equal(barisTabelKeTeks([sel('أ', 'ب'), sel('*'), sel('ج')]), 'أ ب * ج');
});

test('tabel bersarang dan tabel tak tertutup: kembali ke perilaku lama (satu paragraf per sel), tidak ada teks hilang', () => {
  const dalam = tabel(baris(sel('x')));
  const luar = tabel(baris(`<w:tc>${dalam}${par('y')}</w:tc>`));
  const t = teksDari(dokumen(luar));
  assert.ok(t.includes('x') && t.includes('y'));
  assert.ok(teksDari('<w:document><w:body><w:tbl><w:tr><w:tc>' + par('z') + '</w:tc></w:tr></w:body></w:document>').includes('z'));
});

test('penanda halaman [ص N] di dalam sel tetap dikenali parser halaman', () => {
  const xml = dokumen(par('[ص 1]'), tabel(baris(sel('أ'), sel('*'), sel('ب'))), par('[ص 2]'), tabel(baris(sel('ج'), sel('*'), sel('د'))));
  const h = parsePenandaSisip(paragrafDariXml(xml)).halaman;
  assert.equal(h.length, 2);
  assert.equal(h[0].teks, 'أ * ب'); assert.equal(h[1].teks, 'ج * د');
});

test('gabungBait: data lama "syatr \\n * \\n syatr" disatukan saat tampil; pola sadr,*,ajuz berulang', () => {
  const lama = 'ثم صلاته مع التسليم\n*\nعلى النبي الرؤوف الرحيم\nمحمد وآله الأطهار\n*\nوصحبه الأفاضل الأبرار';
  assert.equal(gabungBait(lama), 'ثم صلاته مع التسليم * على النبي الرؤوف الرحيم\nمحمد وآله الأطهار * وصحبه الأفاضل الأبرار');
});

test('gabungBait: tanpa tanda, tanda di tepi, atau tanda beruntun tidak diubah; idempoten', () => {
  for (const t of ['نص بلا نجمة', '*\nأ', 'أ\n*', 'أ\n*\n*\nب', 'أ * ب\nج * د', '']) assert.equal(gabungBait(t), t);
  const lama = 'أ\n*\nب';
  assert.equal(gabungBait(gabungBait(lama)), gabungBait(lama));
});

test('gabungBaitHasil: semua format (txt/pdf/html) disatukan saat impor; halaman bermatn/syarah tidak disentuh; tanda beruntun *** dikenali', async () => {
  const { gabungBaitHasil } = await import('../web/lib/bait.js');
  const hasil = { halaman: [{ teks: 'أ\n***\nب\nج\n*\nد', batasMatn: null }, { teks: 'أ\n*\nب', batasMatn: 1 }, { teks: 'نص', batasMatn: null }], laporan: {} };
  const r = gabungBaitHasil(hasil);
  assert.equal(r.halaman[0].teks, 'أ * ب\nج * د');
  assert.equal(r.halaman[1].teks, 'أ\n*\nب');
  assert.equal(r.halaman[2], hasil.halaman[2]);
  assert.equal(r.laporan.baitDisatukan, 1);
  assert.equal(gabungBaitHasil({ halaman: [{ teks: 'x', batasMatn: null }], laporan: {} }).laporan.baitDisatukan, undefined);
});

test('bacaDokumenKitab: .txt dengan bait terpecah (* di baris sendiri) tersimpan menyatu', async () => {
  const { bacaDokumenKitab } = await import('../web/lib/dokumenKitab.js');
  const r = await bacaDokumenKitab({ nama: 'x.txt', teks: '[ص 1]\nثم صلاته مع التسليم\n*\nعلى النبي الرؤوف الرحيم\n[ص 2]\nمحمد وآله\n*\nوصحبه' });
  assert.equal(r.halaman[0].teks, 'ثم صلاته مع التسليم * على النبي الرؤوف الرحيم');
  assert.equal(r.halaman[1].teks, 'محمد وآله * وصحبه');
});
