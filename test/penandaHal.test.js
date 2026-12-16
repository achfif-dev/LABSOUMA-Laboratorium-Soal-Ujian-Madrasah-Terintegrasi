import test from 'node:test';
import assert from 'node:assert/strict';
import { pecahPenanda, halDariTeks, halKutipan } from '../web/lib/penandaHal.js';
import { bagiTeks } from '../web/lib/paket.js';
import { adaPegon, blokPegon } from '../src/pegonTerjemah.js';
import * as SB from '../web/lib/suntingBank.js';

test('penanda halaman dipecah dan dibaca', () => {
  const t = '[ص ١٢] باب الطهارة\n[hal. 13] باب الصلاة';
  assert.deepEqual(pecahPenanda(t).map((x) => x.hal), ['12', '13']);
  assert.equal(halDariTeks(t), '12-13');
  assert.equal(halDariTeks('قال تعالى [ص: 75]'), '');
});
test('segmen paket membawa halaman dari penanda', () => {
  assert.equal(bagiTeks('[ص 5] ' + 'المياه التي يجوز بها التطهير '.repeat(5))[0].hal, '5');
});
test('halaman butir dari kutipan', () => {
  const h = [{ hal: '1', teks: 'بَابُ الطَّهَارَةِ وَالْمِيَاهِ' }, { hal: '2', teks: 'باب الصلاة والأوقات' }];
  assert.equal(halKutipan('باب الصلاة والأوقات', h), '2');
  assert.equal(halKutipan('باب الطهارة والمياه', h), '1');
});
test('arahan pegon hanya bila ada huruf khas', () => {
  assert.equal(blokPegon('باب الطهارة'), '');
  assert.equal(adaPegon('اڠ چارا ڤرا'), true);
});
test('halaman draf bisa disunting', () => {
  const q = { pertanyaan: 'x' };
  const baru = SB.sunting(q, 'hal', '45');
  assert.deepEqual(SB.bidangBerubahPratinjau(q, baru), { hal: '45' });
  assert.deepEqual(SB.dokPembaruan(q, { hal: '45' }), { hal: '45' });
});
