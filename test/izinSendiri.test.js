import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bolehTinjau, izinSoalSendiri } from '../web/lib/alurSoal.js';

const ALUR3 = { aktif: true, standar: 3, perMapel: {} };
const soal = (x = {}) => ({ status: 'pending', authorUid: 'u1', mapel: 'Fiqih', ...x });
const editor = (x = {}) => ({ uid: 'u1', role: 'editor', tahapEditor: [1], bolehSetujuiSendiri: true, ...x });

test('izin soal sendiri: hanya editor dengan nilai boolean true', () => {
  assert.equal(izinSoalSendiri(editor()), true);
  for (const v of [undefined, false, 'true', 1]) assert.equal(bolehTinjau(editor({ bolehSetujuiSendiri: v }), soal(), ALUR3).kode, 'REVIEW_SENDIRI');
  assert.equal(izinSoalSendiri(editor({ role: 'penyusun' })), false);
});

test('izin soal sendiri tidak melewati aturan tahap', () => {
  assert.equal(bolehTinjau(editor(), soal(), ALUR3).ok, true);
  assert.equal(bolehTinjau(editor(), soal({ tahap: 2 }), ALUR3).kode, 'BUKAN_TAHAPMU');
  assert.equal(bolehTinjau(editor({ tahapEditor: [1, 2] }), soal({ tahap: 2, tinjauan: [{ uid: 'u1', tahap: 1 }] }), ALUR3).kode, 'TAHAP_GANDA');
});

test('rules dan server meneruskan field izin', () => {
  const baca = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.match(baca('../firestore.rules'), /hasOnly\(\['role', 'tahapEditor', 'bolehSetujuiSendiri'\]\)/);
  assert.match(baca('../src/platform.js'), /bolehSetujuiSendiri: d\.bolehSetujuiSendiri === true/);
});
