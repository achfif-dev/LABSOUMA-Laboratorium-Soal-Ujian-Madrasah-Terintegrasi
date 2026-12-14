import test from 'node:test';
import assert from 'node:assert/strict';
import { tujuanGulir, JARAK_ATAS } from '../web/lib/gulir.js';

const dasar = { bilah: 50, tinggi: 740 };

test('pembaca di bagian bawah halaman: digulir naik ke awal teks, di bawah bilah atas', () => {
  assert.equal(tujuanGulir({ ...dasar, atas: -600, gulir: 1000 }), 1000 - 600 - 50 - JARAK_ATAS);
});
test('awal halaman sudah nyaman terlihat: tidak digulir', () => {
  assert.equal(tujuanGulir({ ...dasar, atas: 58, gulir: 300 }), null);
  assert.equal(tujuanGulir({ ...dasar, atas: 200, gulir: 0 }), null);
});
test('awal halaman jauh di bawah (mis. dipilih dari daftar isi di HP): digulir turun', () => {
  assert.equal(tujuanGulir({ ...dasar, atas: 600, gulir: 100 }), 100 + 600 - 58);
});
test('tidak pernah negatif', () => {
  assert.equal(tujuanGulir({ ...dasar, atas: 10, gulir: 5 }), 0);
});
