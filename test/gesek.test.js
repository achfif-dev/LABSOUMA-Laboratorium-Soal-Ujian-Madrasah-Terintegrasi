// Gestur pindah halaman kitab: garis posisi baca yang bisa diseret dan geser halaman ala lembaran.
import test from 'node:test';
import assert from 'node:assert/strict';
import { persenKursor, kursorDariPosisi, kunciSumbu, arahGesek } from '../web/lib/gesek.js';

test('persenKursor: urutan 1 di ujung awal, terakhir di ujung akhir, aman untuk kitab 1 halaman', () => {
  assert.equal(persenKursor(1, 95), 0);
  assert.equal(persenKursor(95, 95), 100);
  assert.equal(persenKursor(48, 95), 50);
  assert.equal(persenKursor(1, 1), 0);
  assert.equal(persenKursor(1, 0), 0);
});

test('kursorDariPosisi: memetakan x ke urutan dan membatasi di ujung garis', () => {
  assert.equal(kursorDariPosisi(100, 100, 200, 101), 1);
  assert.equal(kursorDariPosisi(200, 100, 200, 101), 51);
  assert.equal(kursorDariPosisi(300, 100, 200, 101), 101);
  assert.equal(kursorDariPosisi(-50, 100, 200, 101), 1);   // di luar kiri
  assert.equal(kursorDariPosisi(999, 100, 200, 101), 101); // di luar kanan
  assert.equal(kursorDariPosisi(300, 100, 200, 101, 2), 100); // tampilan 2 halaman: urutan terakhir yang sah = total-1
  assert.equal(kursorDariPosisi(10, 0, 0, 50), 1);         // lebar 0 tidak membagi nol
});

test('kunciSumbu: menunggu gerak cukup, lalu membedakan geser halaman dan gulir', () => {
  assert.equal(kunciSumbu(4, 3), null);
  assert.equal(kunciSumbu(30, 5), 'x');
  assert.equal(kunciSumbu(5, 30), 'y');
  assert.equal(kunciSumbu(20, 19), 'y'); // diagonal condong ke gulir
});

test('arahGesek: buku Latin berikutnya = jari ke kiri; kitab Arab berikutnya = jari ke kanan', () => {
  assert.equal(arahGesek({ dx: -120, lebar: 400 }), 1);
  assert.equal(arahGesek({ dx: 120, lebar: 400 }), -1);
  assert.equal(arahGesek({ dx: 120, lebar: 400, arab: true }), 1);
  assert.equal(arahGesek({ dx: -120, lebar: 400, arab: true }), -1);
});

test('arahGesek: geseran pendek dibatalkan, kecuali sentakan cepat; gulir menurun tidak memindah halaman', () => {
  assert.equal(arahGesek({ dx: -50, lebar: 400, durasi: 600 }), 0);
  assert.equal(arahGesek({ dx: -50, lebar: 400, durasi: 80 }), 1);   // sentakan cepat
  assert.equal(arahGesek({ dx: -20, lebar: 400, durasi: 10 }), 0);   // terlalu pendek walau cepat
  assert.equal(arahGesek({ dx: -150, dy: 140, lebar: 400 }), 0);     // dominan menurun
  assert.equal(arahGesek({ dx: -90, lebar: 1000 }), 0);              // layar lebar: butuh 22% lebar
  assert.equal(arahGesek({ dx: -230, lebar: 1000 }), 1);
});
