// Penyuntingan soal Draft di Pratinjau Word Bank Soal: web/lib/suntingBank.js (logika murni).
import test from 'node:test';
import assert from 'node:assert/strict';
import { bisaSuntingPratinjau, sunting, bidangBerubahPratinjau, dokPembaruan, koreksiPegon, intiArab, kunciLatin } from '../web/lib/suntingBank.js';

const soal = (o = {}) => ({ id: 's1', status: 'draft', bentuk: 'pilgan', pertanyaan: 'Berapa rakaat shalat Maghrib?', opsi: { A: 'Dua', B: 'Tiga', C: 'Empat', D: '', E: '' }, kunci: 'B', pembahasan: 'x', level: 'L1', ai: { dibuat: true, model: 'm', verifikasi: 'lolos', buta: 'sepakat' }, ...o });

test('bisaSuntingPratinjau: hanya Draft yang boleh diubah pengguna', () => {
  const boleh = () => true; const tolak = () => false;
  assert.equal(bisaSuntingPratinjau(soal(), boleh), true);
  assert.equal(bisaSuntingPratinjau(soal(), tolak), false);
  for (const status of ['pending', 'approved', 'revision']) assert.equal(bisaSuntingPratinjau(soal({ status }), boleh), false, status);
  assert.equal(bisaSuntingPratinjau(null, boleh), false);
});

test('sunting: mengembalikan soal baru, soal asli tidak berubah, tanpa perubahan = objek sama', () => {
  const q = soal();
  const a = sunting(q, 'pertanyaan', 'Berapa rakaat shalat Isya?');
  assert.equal(a.pertanyaan, 'Berapa rakaat shalat Isya?'); assert.equal(q.pertanyaan, 'Berapa rakaat shalat Maghrib?');
  assert.equal(sunting(q, 'pertanyaan', q.pertanyaan), q);
  assert.equal(sunting(q, 'C', 'Lima').opsi.C, 'Lima');
  assert.equal(sunting(q, 'kunci', 'C').kunci, 'C');
  assert.equal(sunting(q, 'jawaban', 'x'), q, 'pilihan ganda tidak punya jawaban tertulis');
});

test('bidangBerubahPratinjau: hanya bidang yang berbeda, opsi dikirim utuh', () => {
  const q = soal();
  assert.deepEqual(bidangBerubahPratinjau(q, q), {});
  assert.deepEqual(bidangBerubahPratinjau(q, sunting(q, 'kunci', 'C')), { kunci: 'C' });
  const p = bidangBerubahPratinjau(q, sunting(q, 'A', 'Satu'));
  assert.deepEqual(Object.keys(p), ['opsi']); assert.equal(p.opsi.A, 'Satu'); assert.equal(p.opsi.B, 'Tiga');
  const isian = soal({ bentuk: 'isian', opsi: {}, kunci: '', jawaban: 'lima' });
  assert.deepEqual(bidangBerubahPratinjau(isian, sunting(isian, 'jawaban', 'enam')), { jawaban: 'enam' });
});

test('dokPembaruan: hanya yang benar-benar beda dari server, uji buta dikosongkan bila isi berubah', () => {
  const lama = soal();
  assert.equal(dokPembaruan(lama, {}), null);
  assert.equal(dokPembaruan(lama, { pertanyaan: lama.pertanyaan }), null, 'sama dengan server = tidak ditulis');
  const d = dokPembaruan(lama, { pertanyaan: 'Baru?' });
  assert.equal(d.pertanyaan, 'Baru?'); assert.deepEqual(d.ai, { ...lama.ai, buta: '' }); assert.equal('opsi' in d, false);
  const j = dokPembaruan(soal({ bentuk: 'isian', opsi: {}, kunci: '', jawaban: 'lima' }), { jawaban: 'enam' });
  assert.equal(j.jawaban, 'enam'); assert.equal('ai' in j, false, 'jawaban tertulis tidak memengaruhi uji buta pilihan');
  assert.equal(dokPembaruan(soal({ jawaban: undefined }), { jawaban: '' }), null, 'kosong vs belum ada = sama (jangan kirim kunci baru)');
  const o = dokPembaruan(lama, { opsi: { ...lama.opsi, A: 'Satu' } });
  assert.equal(o.opsi.A, 'Satu'); assert.equal(o.opsi.C, 'Empat');
  const tanpaAi = dokPembaruan({ ...lama, ai: undefined }, { kunci: 'A' });
  assert.equal('ai' in tanpaAi, false);
});

test('intiArab dan kunciLatin', () => {
  assert.equal(intiArab('الصلاة،'), 'الصلاة'); assert.equal(intiArab('(صلاة)'), 'صلاة'); assert.equal(intiArab('123'), '');
  assert.equal(kunciLatin('Shalat,'), 'shalat'); assert.equal(kunciLatin('"fardhu"'), 'fardhu'); assert.equal(kunciLatin('2026'), ''); assert.equal(kunciLatin('al-Qur\'an'), "al-qur'an");
});

test('koreksiPegon: kata yang berubah dipetakan ke kata Latin pada posisi yang sama', () => {
  const r = koreksiPegon('hukum shalat itu wajib', 'هوكوم شلات إيتو واجب', 'هوكوم صلاة إيتو واجب');
  assert.equal(r.ok, true); assert.deepEqual(r.entri, [{ latin: 'shalat', arab: 'صلاة' }]);
  const dua = koreksiPegon('a b c', 'ا ب ج', 'د ب ه');
  assert.deepEqual(dua.entri.map((e) => e.latin), ['a', 'c']);
});

test('koreksiPegon: tanda baca di ujung kata tidak ikut disimpan dan tidak dihitung sebagai perubahan', () => {
  const r = koreksiPegon('Apa shalat itu?', 'اڤا شلات إيتو؟', 'اڤا صلاة إيتو');
  assert.equal(r.ok, true); assert.deepEqual(r.entri, [{ latin: 'shalat', arab: 'صلاة' }]);
  const tanda = koreksiPegon('Apa itu?', 'اڤا إيتو؟', 'اڤا إيتو.');
  assert.equal(tanda.ok, true); assert.deepEqual(tanda.entri, [], 'hanya tanda baca yang beda');
});

test('koreksiPegon: ditolak bila kata tidak bisa dipasangkan, tidak ada yang boleh tersimpan', () => {
  assert.equal(koreksiPegon('a b', 'ا ب ج', 'ا ب ج').ok, false, 'jumlah kata Latin dan Pegon mesin beda');
  const tambah = koreksiPegon('a b', 'ا ب', 'ا ب ج');
  assert.equal(tambah.ok, false); assert.match(tambah.pesan, /jumlah kata/i);
  assert.equal(koreksiPegon('a b', 'ا ب', '').ok, false, 'kosong');
  assert.equal(koreksiPegon('a b', 'ا ب', 'ا xyz').ok, false, 'bukan huruf Arab');
  assert.equal(koreksiPegon('a 2026', 'ا ٢٠٢٦', 'ا ٣').ok, false, 'kata bukan huruf a-z tidak bisa jadi entri kamus');
  const kembar = koreksiPegon('a a', 'ا ا', 'ب ج');
  assert.equal(kembar.ok, false); assert.match(kembar.pesan, /dua kali/);
  assert.equal(koreksiPegon('a a', 'ا ا', 'ب ب').ok, true, 'kata sama dengan ejaan baru yang sama = satu entri');
});
