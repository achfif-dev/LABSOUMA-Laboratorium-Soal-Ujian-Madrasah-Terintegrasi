import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { adaPegon, sistemPegon } from '../src/pegonTerjemah.js';
import { buildUserPrompt, validateInput } from '../src/soalService.js';
import { terapkanSuntingan } from '../web/lib/pratinjauNaskah.js';
import { kamus, convertText } from '../web/lib/pegon.js';

test('Pegon terdeteksi dan instruksi sistem ditambah; teks Arab murni tidak berubah', () => {
  assert.equal(adaPegon('ڊ ڟ ڮ'), true);
  assert.notEqual(sistemPegon('اڠ ڤ چ'), '');
  assert.equal(sistemPegon('الطهارة شرط لصحة الصلاة'), '');
});
test('soal yang sudah ada masuk prompt hanya bila diberikan', () => {
  const dasar = { teks: 'الطهارة شرط لصحة الصلاة فلا تصح الصلاة بغير طهارة عند القدرة عليها', tingkat: 'MTs', level: 'L1', mapel: 'Fiqih' };
  assert.doesNotMatch(buildUserPrompt(validateInput(dasar), 'A'), /soal_sudah_ada/);
  assert.match(buildUserPrompt(validateInput({ ...dasar, hindari: ['Apa syarat sah shalat?'] }), 'A'), /soal_sudah_ada[\s\S]*Apa syarat sah shalat/);
});
test('halaman butir paket disimpan di segmenHal', () => {
  assert.equal(terapkanSuntingan({ soal: { pertanyaan: 'x' } }, 'hal', '12').segmenHal, '12');
});
test('kamus pesantren menjadi lapisan dasar tanpa menimpa kamus pengguna', () => {
  const { arabic } = JSON.parse(readFileSync(new URL('../docs/kamus-serapan-arab-kitab-pesantren.json', import.meta.url), 'utf8'));
  kamus.muatPesantren(arabic);
  const [k, v] = Object.entries(arabic)[0];
  assert.equal(convertText(k).pegon, v);
  assert.equal(convertText('ayah').pegon.includes('آية'), false);
});

test('kamus 1.4: serapan umum terbaca, kata Indonesia berimbuhan tidak terurai, ta marbutah tidak di tengah kata', () => {
  const { arabic } = JSON.parse(readFileSync(new URL('../docs/kamus-serapan-arab-kitab-pesantren.json', import.meta.url), 'utf8'));
  kamus.muatPesantren(arabic);
  const p = (t) => convertText(t).pegon;
  assert.equal(p('musibah'), 'مصيبة');
  assert.equal(p('istikamah'), 'استقامة');
  assert.doesNotMatch(p('mengalami'), /عالم/);
  assert.doesNotMatch(p('dihormati'), /ة./);
});

test('nama jenjang madrasah: semua variasi ejaan menghasilkan ejaan Arab yang sama', () => {
  const { arabic } = JSON.parse(readFileSync(new URL('../docs/kamus-serapan-arab-kitab-pesantren.json', import.meta.url), 'utf8'));
  kamus.muatPesantren(arabic);
  for (const [arab, ejaan] of [['ابتدائية', 'Ibtidaiyah Ibtidaiyyah Ibtidaiah'], ['ثانوية', 'Tsanawiyah Tsanawiyyah Sanawiyah Sanawiah'], ['عالية', 'Aliyah Aliyyah Aliah']])
    for (const e of ejaan.split(' ')) assert.equal(convertText(e).pegon, arab, e);
});
