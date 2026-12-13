import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rekamLanjutan } from '../web/lib/lanjutPaket.js';
import { rencanaPaket, sisaPaket } from '../web/lib/paket.js';
import { pilihBuang } from '../web/lib/paketKembar.js';

const soal = (i, x = {}) => ({ id: 's' + i, paket: 'pk1', dawr: '1', urut: i, authorUid: 'u', status: 'draft', tingkat: 'Aliyah', mapel: 'Fiqih', level: 'L3', teks: 'teks segmen', hal: '5', pertanyaan: 'Soal ' + i, opsi: { A: 'a', B: 'b', C: 'c' }, kunci: 'A', pembahasan: 'x', ...x });

test('rekamLanjutan: materi dan penguncian', () => {
  const r = rekamLanjutan([soal(1), soal(2, { status: 'approved' }), soal(3, { authorUid: 'lain' })], 'u');
  assert.equal(r.lanjut.id, 'pk1');
  assert.equal(r.foto.length, 1);
  assert.deepEqual(r.hasil.map((x) => x.terkunci), [false, true, true]);
});

test('sisa dihitung per bagian walau sebaran level berbeda', () => {
  const rencana = rencanaPaket({ dawr: 1, sumber: [{ teks: 'ا'.repeat(1000), hal: '1' }] });
  const r = rekamLanjutan(Array.from({ length: 5 }, (_, i) => soal(i + 1)), 'u');
  const s = sisaPaket(rencana, r.hasil);
  assert.equal(s.terisi, 5);
  assert.equal(s.sisa.length, rencana.total - 5);
});

test('butir bank tidak pernah dibuang sebagai kembar', () => {
  const r = rekamLanjutan([soal(1, { pertanyaan: 'Apa hukum wudu sebelum salat?' }), soal(2, { pertanyaan: 'Apa hukum wudu sebelum salat?' })], 'u');
  assert.deepEqual(pilihBuang(r.hasil).buang, []);
});
