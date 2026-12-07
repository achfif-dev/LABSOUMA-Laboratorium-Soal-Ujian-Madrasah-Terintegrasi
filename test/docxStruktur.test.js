// Parser .docx: tabel berkolom/bagan dari grup bentuk/kotak teks tidak diratakan; bait tetap seperti semula.
import test from 'node:test';
import assert from 'node:assert/strict';
import { paragrafDariXml, jenisTabel } from '../web/lib/docx.js';
import { pecahStruktur, teksPolos } from '../web/lib/strukturTeks.js';
import { parseDocxBebas } from '../web/lib/sumberLain.js';

const t = (s) => `<w:r><w:t>${s}</w:t></w:r>`;
const par = (...s) => `<w:p>${s.map(t).join('')}</w:p>`;
const sel = (isi, pr = '') => `<w:tc>${pr ? `<w:tcPr>${pr}</w:tcPr>` : ''}${[].concat(isi).map((x) => par(x)).join('')}</w:tc>`;
const tabel = (...baris) => `<w:tbl><w:tblPr/><w:tblGrid/>${baris.map((b) => `<w:tr>${b.join('')}</w:tr>`).join('')}</w:tbl>`;
const dok = (isi) => `<w:document><w:body>${isi}</w:body></w:document>`;
const baca = (isi) => paragrafDariXml(dok(isi));

test('bait tiga sel dengan penanda tengah APA PUN (۞) tetap satu baris, bukan blok tabel', () => {
  const r = baca(tabel([sel('الحمد لله البديع الهادي'), sel('۞'), sel('إلى بيان مهيع الرشاد')], [sel('أمد أرباب النهى ورسما'), sel('۞'), sel('شمس البيان في صدور العلما')]));
  assert.equal(r.length, 2); assert.ok(r.every((p) => !p.blok));
  assert.equal(r[0].teks, 'الحمد لله البديع الهادي ۞ إلى بيان مهيع الرشاد');
});

test('bait dua sel panjang tetap bait (" * "); dua kolom berlabel pendek menjadi tabel', () => {
  const bait = baca(tabel([sel('الحمد لله البديع الهادي'), sel('إلى بيان مهيع الرشاد')]));
  assert.equal(bait[0].teks, 'الحمد لله البديع الهادي * إلى بيان مهيع الرشاد');
  const label = baca(tabel([sel('كل'), sel('جزء')], [sel('حال'), sel('محل')]));
  assert.equal(label.length, 1); assert.equal(label[0].blok, 'tabel');
  const titik = baca(tabel([sel('فعل تام : قام زيد'), sel('خبر : زيد قائم')], [sel('مصدر : علم علما'), sel('اسم فعل : صه')]));
  assert.equal(titik[0].blok, 'tabel');
});

test('tabel 4+ kolom dan satu kolom banyak baris menjadi tabel; sel 1x1 tetap paragraf', () => {
  const lebar = baca(tabel([sel('أ'), sel('ب'), sel('ج'), sel('د')]));
  assert.equal(lebar[0].blok, 'tabel');
  assert.equal(baca(tabel([sel('x')], [sel('y')]))[0].blok, 'tabel');
  const satu = baca(tabel([sel('catatan dalam kotak')]));
  assert.deepEqual(satu.map((p) => [p.teks, !!p.blok]), [['catatan dalam kotak', false]]);
});

test('sel gabung kolom (gridSpan) dan gabung baris (vMerge) -> ⟨k⟩ dan ⟨b⟩, sel lanjutan tidak diulang', () => {
  const r = baca(tabel(
    [sel('judul', '<w:gridSpan w:val="2"/>'), sel('x')],
    [sel('a', '<w:vMerge w:val="restart"/>'), sel('b'), sel('c')],
    [sel('', '<w:vMerge/>'), sel('d'), sel('e')]));
  assert.equal(r[0].teks, '⟦tabel⟧\n⟨k2⟩judul │ x\n⟨b2⟩a │ b │ c\nd │ e\n⟦/tabel⟧');
  const s = pecahStruktur(r[0].teks)[0];
  assert.equal(s.baris[1][0].b, 2); assert.equal(s.baris[0][0].k, 2);
});

test('paragraf di dalam sel tetap berbaris (¶) dan teksPolos memberi " / "', () => {
  const r = baca(tabel([sel(['فعل : قام', 'خبر : قائم']), sel('ج')], [sel('د'), sel('هـ')], [sel('و'), sel('ز')], [sel('ح'), sel('ط')]));
  assert.ok(r[0].teks.includes('فعل : قام ¶ خبر : قائم'));
  assert.ok(teksPolos(r[0].teks).includes('فعل : قام / خبر : قائم'));
});

test('jenisTabel: tabel tanpa isi = kosong', () => {
  assert.equal(jenisTabel([[{ teks: '', k: 1, vm: null }]]), 'kosong');
});

const kotakXml = (x, y, cx, cy, isi, extra = '') => `<wps:wsp><wps:spPr><a:xfrm${extra}><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"/></wps:spPr><wps:txbx><w:txbxContent>${isi}</w:txbxContent></wps:txbx></wps:wsp>`;
const garisXml = (x, y, cx, cy, extra = '') => `<wps:wsp><wps:cNvCnPr/><wps:spPr><a:xfrm${extra}><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="line"/></wps:spPr></wps:wsp>`;
const grup = (isi, xf = '<a:off x="0" y="0"/><a:ext cx="1000" cy="500"/><a:chOff x="0" y="0"/><a:chExt cx="2000" cy="1000"/>') => `<w:drawing><wp:anchor><a:graphic><a:graphicData><wpg:wgp><wpg:grpSpPr><a:xfrm>${xf}</a:xfrm></wpg:grpSpPr>${isi}</wpg:wgp></a:graphicData></a:graphic></wp:anchor></w:drawing>`;
const dalamParagraf = (gambar, depan = '', belakang = '') => `<w:p>${depan ? t(depan) : ''}<w:r>${gambar}</w:r>${belakang ? t(belakang) : ''}</w:p>`;

test('grup bentuk dengan kotak teks dan garis -> satu blok bagan; skala grup (chExt) diterapkan', () => {
  const g = grup(kotakXml(600, 0, 800, 200, par('الجذر')) + kotakXml(0, 600, 800, 200, par('ابن أول')) + kotakXml(1200, 600, 800, 200, par('ابن ثان')) + garisXml(1000, 200, 0, 400));
  const r = baca(dalamParagraf(g, 'قبل', 'بعد'));
  assert.deepEqual(r.map((p) => p.blok || p.teks), ['قبل', 'bagan', 'بعد']);
  const b = pecahStruktur(r[1].teks)[0];
  assert.equal(b.jenis, 'bagan'); assert.equal(b.kotak.length, 3); assert.equal(b.garis.length, 1);
  const akar = b.kotak.find((k) => k.teks[0] === 'الجذر');
  // grup mengecil 0,5x (chExt 2000 -> ext 1000): akar (600,0,800,200) -> (300,0,400,100); bbox lebar 1000 sehingga skala normalisasi 1
  assert.deepEqual([akar.x, akar.y, akar.w, akar.h], [300, 0, 400, 100]);
  assert.equal(b.tinggi, 400); // anak: y 300 + tinggi 100
});

test('garis berbalik (flipV) dan grup bersarang: ujung garis dan posisi kotak memakai transformasi bersarang', () => {
  const dalam = `<wpg:grpSp><wpg:grpSpPr><a:xfrm><a:off x="1000" y="0"/><a:ext cx="1000" cy="1000"/><a:chOff x="0" y="0"/><a:chExt cx="500" cy="500"/></a:xfrm></wpg:grpSpPr>${kotakXml(0, 0, 250, 250, par('dalam'))}</wpg:grpSp>`;
  const g = grup(kotakXml(0, 0, 500, 500, par('luar')) + dalam + garisXml(0, 0, 1000, 1000, ' flipV="1"'));
  const b = pecahStruktur(baca(dalamParagraf(g))[0].teks)[0];
  const dl = b.kotak.find((k) => k.teks[0] === 'dalam'); const lr = b.kotak.find((k) => k.teks[0] === 'luar');
  assert.ok(dl.x > lr.x && dl.w > lr.w / 2, 'kotak di grup bersarang diskalakan 2x lalu digeser');
  const gr = b.garis[0]; assert.ok(gr.y1 > gr.y2, 'flipV: mulai dari bawah');
});

test('kotak teks tunggal dibaca sebagai paragraf biasa; sisa teks luber (>= 3 paragraf kosong) dibuang', () => {
  const g = grup(kotakXml(0, 0, 500, 500, par('عنوان') + par('') + par('') + par('') + par('sisa tersembunyi')));
  const r = baca(dalamParagraf(g));
  assert.deepEqual(r.map((p) => p.teks), ['عنوان']);
  assert.ok(!r[0].blok);
});

test('kotak teks biasa (bukan grup) di tengah paragraf: urutan baca dipertahankan, paragraf pemuat tidak terpotong', () => {
  const kt = `<w:drawing><wp:anchor><a:graphic><a:graphicData><wps:wsp><wps:txbx><w:txbxContent>${par('isi kotak')}</w:txbxContent></wps:txbx></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing>`;
  assert.deepEqual(baca(dalamParagraf(kt, 'sebelum', 'sesudah')).map((p) => p.teks), ['sebelum', 'isi kotak', 'sesudah']);
});

test('gambar bersarang di dalam kotak teks tidak merusak pencocokan dan tidak menggandakan teks', () => {
  const dalamGbr = `<w:p><w:r><w:drawing><wp:inline><a:graphic><a:graphicData><wps:wsp><wps:txbx><w:txbxContent>${par('bersarang')}</w:txbxContent></wps:txbx></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  const g = grup(kotakXml(0, 0, 500, 500, par('A') + dalamGbr) + kotakXml(600, 0, 500, 500, par('B')));
  const r = baca(dalamParagraf(g) + par('setelah'));
  assert.equal(r[r.length - 1].teks, 'setelah');
  assert.ok(!r.some((p) => p.teks.includes('bersarang')));
});

test('mc:Fallback tidak menggandakan bagan', () => {
  const g = grup(kotakXml(0, 0, 500, 500, par('A')) + kotakXml(600, 0, 500, 500, par('B')));
  const xml = `<w:p><w:r><mc:AlternateContent><mc:Choice Requires="wpg">${g}</mc:Choice><mc:Fallback><w:pict><v:textbox><w:txbxContent>${par('A')}${par('B')}</w:txbxContent></v:textbox></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p>`;
  const r = baca(xml);
  assert.equal(r.filter((p) => p.blok === 'bagan').length, 1);
  assert.equal(r.length, 1);
});

test('VML (w:pict) berisi kotak teks dibaca sebagai paragraf', () => {
  const r = baca(`<w:p><w:r><w:pict><v:shape><v:textbox><w:txbxContent>${par('vml')}</w:txbxContent></v:textbox></v:shape></w:pict></w:r></w:p>`);
  assert.deepEqual(r.map((p) => p.teks), ['vml']);
});

test('blok tabel/bagan lolos impor tanpa penanda halaman (halaman virtual): utuh dan bukan judul bab', () => {
  const tb = tabel([sel('باب'), sel('فصل'), sel('كتاب'), sel('أ')]); // sengaja berisi kata kunci bab
  const isi = Array.from({ length: 3 }, (_, i) => par(`فقرة ${i} ${'نص '.repeat(40)}`)).join('') + tb + par('خاتمة');
  const h = parseDocxBebas(paragrafDariXml(dok(isi)), { virtual: true });
  const sem = h.halaman.map((x) => x.teks).join('\n');
  assert.equal(pecahStruktur(sem).filter((s) => s.jenis === 'tabel').length, 1);
  assert.ok(!(h.daftarIsi || []).some((e) => e.judul.includes('⟦')), 'blok tidak jadi judul daftar isi');
});
