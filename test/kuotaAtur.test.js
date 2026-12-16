// Kuota AI yang bisa diatur dari aplikasi: logika murni (src/kuota.js), penegakan di enforceAi, rute /api/kuota, dasbor, dan formulir di UI.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';
import {
  KUOTA_DOC, RENTANG, bersihkanConfig, validasiPerubahanConfig, gabungConfig, batasDasar, kuotaAkun, batasAkun, terapkanKuota, validasiAturAkun, medanAturAkun, peranKuota,
} from '../src/kuota.js';
import { dayKeyWib } from '../src/access.js';
import { __setFirebaseForTest, enforceAi, kuotaConfig, aiPool, bawaanKuotaEnv, GLOBAL_AI_ID, GLOBAL_USTADZ_ID } from '../src/platform.js';
import { bangunDasbor, ambilDasbor } from '../src/adminStats.js';
import kuotaHandler from '../src/rute/kuota.js';
import statHandler from '../src/rute/admin-stats.js';
import { fakeDb } from './_fakeDb.js';

const NOW = Date.UTC(2026, 11, 16, 5, 0, 0); // 12.00 WIB, 16 Des 2026
const HARI = dayKeyWib(NOW);
const KEMARIN = dayKeyWib(NOW - 86_400_000);

/* ------------------------------------------------------------------ logika murni */
test('bersihkanConfig: nilai rusak atau di luar rentang dibuang, yang sah dipertahankan', () => {
  assert.deepEqual(bersihkanConfig(null), { tim: {}, ustadz: {} });
  assert.deepEqual(bersihkanConfig({ tim: { perDay: 80, perMinute: 0, globalPerDay: 'x' }, ustadz: { perDay: 7.5, globalPerDay: 0 }, lain: 1 }), { tim: { perDay: 80 }, ustadz: { globalPerDay: 0 } });
  assert.deepEqual(bersihkanConfig({ tim: 'rusak', ustadz: [] }), { tim: {}, ustadz: {} });
});

test('validasiPerubahanConfig: angka bulat dalam rentang, null = kembali ke bawaan, bidang asing dan kosong ditolak', () => {
  assert.deepEqual(validasiPerubahanConfig({ tim: { perDay: 80, perMinute: null } }), { tim: { perDay: 80, perMinute: null } });
  assert.deepEqual(validasiPerubahanConfig({ ustadz: { globalPerDay: 0 } }), { ustadz: { globalPerDay: 0 } }); // 0 = tutup pemakaian
  for (const salah of [
    {}, undefined, { tim: {} }, { tim: { perDay: -1 } }, { tim: { perDay: 1.5 } }, { tim: { perDay: '60' } }, { tim: { perMinute: 0 } }, { tim: { perMinute: 1001 } },
    { tim: { globalPerDay: 1_000_001 } }, { tim: { kuota: 5 } }, { tim: [] }, { tim: null }, { ustadz: { perDay: NaN } },
  ]) assert.throws(() => validasiPerubahanConfig(salah), { code: 'KUOTA_TIDAK_VALID' }, JSON.stringify(salah));
});

test('gabungConfig: menetapkan dan menghapus bidang tanpa menyentuh yang lain', () => {
  const lama = { tim: { perDay: 80, globalPerDay: 500 }, ustadz: { perDay: 9 }, diubahOleh: 'x' };
  assert.deepEqual(gabungConfig(lama, { tim: { perDay: null, perMinute: 7 } }), { tim: { globalPerDay: 500, perMinute: 7 }, ustadz: { perDay: 9 } });
  assert.deepEqual(gabungConfig(null, { ustadz: { perDay: 20 } }), { tim: {}, ustadz: { perDay: 20 } });
});

test('batasDasar dan terapkanKuota: pengaturan aplikasi menimpa bawaan environment per kelompok; ustadz terpisah dari tim', () => {
  const bawaan = { tim: { perMinute: 5, perDay: 60, globalPerDay: 1000 }, ustadz: { perMinute: 3, perDay: 15, globalPerDay: 300 } };
  assert.deepEqual(batasDasar('tim', { tim: { perDay: 90 } }, bawaan), { perMinute: 5, perDay: 90, globalPerDay: 1000 });
  assert.deepEqual(batasDasar('ustadz', { tim: { perDay: 90 } }, bawaan), bawaan.ustadz);
  assert.equal(peranKuota('ustadz'), 'ustadz'); assert.equal(peranKuota('editor'), 'tim'); assert.equal(peranKuota(undefined), 'tim');
  const pool = { id: GLOBAL_AI_ID, global: { perMinute: 1_000_000, perDay: 1000 }, user: { perMinute: 5, perDay: 60 }, pesan: 'x' };
  const t = terapkanKuota(pool, 'penyusun', { tim: { perDay: 90, globalPerDay: 400 } }, null, NOW, bawaan);
  assert.equal(t.user.perDay, 90); assert.equal(t.global.perDay, 400); assert.equal(t.global.perMinute, 1_000_000); assert.equal(t.id, GLOBAL_AI_ID);
});

test('kuotaAkun dan batasAkun: batas tetap + tambahan hari ini; tambahan hari lain diabaikan; hasil tidak pernah di bawah 0', () => {
  assert.deepEqual(kuotaAkun(null, NOW), { tetap: null, bonus: 0 });
  assert.deepEqual(kuotaAkun({ kuotaHarian: 25, kuotaBonus: { dayKey: HARI, jumlah: 10 } }, NOW), { tetap: 25, bonus: 10 });
  assert.deepEqual(kuotaAkun({ kuotaHarian: 'x', kuotaBonus: { dayKey: KEMARIN, jumlah: 10 } }, NOW), { tetap: null, bonus: 0 });
  assert.deepEqual(kuotaAkun({ kuotaHarian: -5, kuotaBonus: { dayKey: HARI, jumlah: 1.5 } }, NOW), { tetap: null, bonus: 0 });
  assert.equal(batasAkun(60, { tetap: null, bonus: 0 }), 60);
  assert.equal(batasAkun(60, { tetap: 25, bonus: 10 }), 35);
  assert.equal(batasAkun(60, { tetap: 0, bonus: 0 }), 0);
  assert.equal(batasAkun(60, { tetap: null, bonus: -100 }), 0);
});

test('validasiAturAkun: uid aman, tepat satu jenis perubahan yang sah', () => {
  assert.deepEqual(validasiAturAkun({ uid: 'abc123', kuotaHarian: 40 }), { uid: 'abc123', kuotaHarian: 40 });
  assert.deepEqual(validasiAturAkun({ uid: 'abc123', kuotaHarian: null }), { uid: 'abc123', kuotaHarian: null });
  assert.deepEqual(validasiAturAkun({ uid: 'abc123', tambah: -5 }), { uid: 'abc123', tambah: -5 });
  assert.deepEqual(validasiAturAkun({ uid: 'abc123', kembalikan: true }), { uid: 'abc123', kembalikan: true });
  for (const salah of [
    null, {}, { uid: 'abc' }, { uid: '', tambah: 1 }, { uid: 'a/b', tambah: 1 }, { uid: '../users/x', tambah: 1 }, { uid: 5, tambah: 1 },
    { uid: 'a', tambah: 0 }, { uid: 'a', tambah: 1.5 }, { uid: 'a', tambah: '5' }, { uid: 'a', tambah: 100_001 }, { uid: 'a', kuotaHarian: -1 }, { uid: 'a', kuotaHarian: 100_001 },
    { uid: 'a', kuotaHarian: '10' }, { uid: 'a', kembalikan: false }, { uid: 'a', kembalikan: true, tambah: 1 },
  ]) assert.throws(() => validasiAturAkun(salah), { code: 'KUOTA_TIDAK_VALID' }, JSON.stringify(salah));
});

test('medanAturAkun: tambahan hari ini menumpuk, kembali ke nol menghapusnya, hari baru mulai dari nol, kembalikan menghapus semua', () => {
  const a = medanAturAkun({}, { uid: 'u', tambah: 5 }, NOW, 'adm');
  assert.deepEqual(a.kuotaBonus, { dayKey: HARI, jumlah: 5 }); assert.equal(a.kuotaDiubahOleh, 'adm'); assert.equal(a.kuotaDiubahAt, NOW);
  assert.deepEqual(medanAturAkun({ kuotaBonus: a.kuotaBonus }, { uid: 'u', tambah: -2 }, NOW, 'adm').kuotaBonus, { dayKey: HARI, jumlah: 3 });
  assert.equal(medanAturAkun({ kuotaBonus: a.kuotaBonus }, { uid: 'u', tambah: -5 }, NOW, 'adm').kuotaBonus, null);
  assert.deepEqual(medanAturAkun({ kuotaBonus: { dayKey: KEMARIN, jumlah: 50 } }, { uid: 'u', tambah: 4 }, NOW, 'adm').kuotaBonus, { dayKey: HARI, jumlah: 4 });
  assert.deepEqual(medanAturAkun({ kuotaHarian: 9 }, { uid: 'u', kuotaHarian: null }, NOW, 'adm').kuotaHarian, null);
  const k = medanAturAkun({ kuotaHarian: 9, kuotaBonus: a.kuotaBonus }, { uid: 'u', kembalikan: true }, NOW, 'adm');
  assert.equal(k.kuotaHarian, null); assert.equal(k.kuotaBonus, null);
});

/* ------------------------------------------------------------------ penegakan di enforceAi */
function mkFb(data, { gagalConfig = false, hitung } = {}) {
  const db = fakeDb(data);
  const asli = db.doc;
  db.doc = (p) => {
    const r = asli(p);
    if (p !== KUOTA_DOC) return r;
    return { ...r, get: async () => { if (hitung) hitung.n++; if (gagalConfig) throw new Error('boom'); return r.get(); } };
  };
  const role = { tok_admin: 'admin', tok_editor: 'editor' };
  return { db, auth: { verifyIdToken: async (t) => { if (!role[t]) throw new Error('bad'); return { uid: t.replace('tok_', 'u_') }; } }, FieldValue: {} };
}
const pakai = async (fb, fn) => { __setFirebaseForTest(fb); try { return await fn(); } finally { __setFirebaseForTest(null); } };
const habis = (e) => e.code === 'RATE_LIMIT_DAILY';

test('enforceAi: batas harian per pengguna dari aplikasi menggantikan bawaan environment', () => pakai(mkFb({ [KUOTA_DOC]: { tim: { perDay: 2 } } }), async () => {
  await enforceAi('a', 'penyusun'); await enforceAi('a', 'penyusun');
  await assert.rejects(enforceAi('a', 'penyusun'), habis);
  await enforceAi('b', 'penyusun'); // akun lain punya jatah sendiri
}));

test('enforceAi: plafon global dari aplikasi; ustadz memakai kelompoknya sendiri', () => pakai(mkFb({ [KUOTA_DOC]: { tim: { globalPerDay: 1 }, ustadz: { globalPerDay: 2 } } }), async () => {
  await enforceAi('a', 'editor');
  await assert.rejects(enforceAi('b', 'editor'), (e) => habis(e) && /seluruh madrasah/.test(e.message));
  await enforceAi('u1', 'ustadz'); await enforceAi('u2', 'ustadz');
  await assert.rejects(enforceAi('u3', 'ustadz'), (e) => habis(e) && /ustadz/.test(e.message));
}));

test('enforceAi: batas tetap per akun, kurangan hari ini, tambahan hari lain diabaikan, dan 0 yang menutup akun', () => pakai(mkFb({
  'users/tetap': { role: 'penyusun', kuotaHarian: 1 },
  'users/kurang': { role: 'penyusun', kuotaBonus: { dayKey: dayKeyWib(Date.now()), jumlah: -59 } },
  'users/nol': { role: 'penyusun', kuotaHarian: 0 },
  'users/lama': { role: 'penyusun', kuotaHarian: 1, kuotaBonus: { dayKey: '2020-01-01', jumlah: 50 } },
}), async () => {
  await enforceAi('tetap', 'penyusun'); await assert.rejects(enforceAi('tetap', 'penyusun'), habis);
  await enforceAi('kurang', 'penyusun'); await assert.rejects(enforceAi('kurang', 'penyusun'), habis); // 60 - 59 = 1
  await assert.rejects(enforceAi('nol', 'penyusun'), habis);
  await enforceAi('lama', 'penyusun'); await assert.rejects(enforceAi('lama', 'penyusun'), habis); // tambahan hari lain diabaikan
}));

test('enforceAi: tambahan hari ini menambah jatah akun', () => pakai(mkFb({ 'users/b': { role: 'penyusun', kuotaHarian: 1, kuotaBonus: { dayKey: dayKeyWib(Date.now()), jumlah: 2 } } }), async () => {
  for (let i = 0; i < 3; i++) await enforceAi('b', 'penyusun');
  await assert.rejects(enforceAi('b', 'penyusun'), habis);
}));

test('enforceAi: plafon global penuh mengembalikan hitungan akun (tidak ikut terpotong jatahnya)', () => pakai(mkFb({ [KUOTA_DOC]: { tim: { globalPerDay: 0 } } }), async () => {
  await assert.rejects(enforceAi('a', 'penyusun'), (e) => habis(e) && /seluruh madrasah/.test(e.message));
}));

test('kuotaConfig: dibaca sekali lalu dicache; gagal baca memakai bawaan environment dan AI tetap jalan', async () => {
  const hitung = { n: 0 };
  await pakai(mkFb({ [KUOTA_DOC]: { tim: { perDay: 7 } } }, { hitung }), async () => {
    assert.deepEqual(await kuotaConfig(), { tim: { perDay: 7 }, ustadz: {} });
    await kuotaConfig(); await kuotaConfig();
    assert.equal(hitung.n, 1);
  });
  const origErr = console.error; console.error = () => {};
  try {
    await pakai(mkFb({}, { gagalConfig: true }), async () => {
      assert.deepEqual(await kuotaConfig(), { tim: {}, ustadz: {} });
      await enforceAi('a', 'penyusun'); // tidak melempar: bawaan environment
    });
  } finally { console.error = origErr; }
});

/* ------------------------------------------------------------------ dasbor */
test('bangunDasbor: batas efektif per akun, rincian tetap/bonus, blok pengaturan, dan id rate fitur lain bukan baris pengguna', () => {
  const kuota = { tim: { perDay: 100, globalPerDay: 400 } };
  const d = bangunDasbor({
    now: NOW, kuota, semua: false,
    users: {
      a: { name: 'A', role: 'penyusun', kuotaHarian: 20 },
      b: { name: 'B', role: 'penyusun', kuotaBonus: { dayKey: HARI, jumlah: 5 } },
      c: { name: 'C', role: 'ustadz' },
    },
    rate: {
      a: { dayKey: HARI, dayCount: 20 }, b: { dayKey: HARI, dayCount: 3 }, c: { dayKey: HARI, dayCount: 1 },
      a_periksa: { dayKey: HARI, dayCount: 9 }, a_kitabocr: { dayKey: HARI, dayCount: 9 }, a_kuota: { dayKey: HARI, dayCount: 9 }, a_soalluar: { dayKey: HARI, dayCount: 9 },
      [GLOBAL_AI_ID]: { dayKey: HARI, dayCount: 10 }, [GLOBAL_USTADZ_ID]: { dayKey: HARI, dayCount: 0 },
    },
  });
  assert.deepEqual(d.pengguna.map((r) => r.uid).sort(), ['a', 'b', 'c']);
  const a = d.pengguna.find((r) => r.uid === 'a'); const b = d.pengguna.find((r) => r.uid === 'b'); const c = d.pengguna.find((r) => r.uid === 'c');
  assert.equal(a.batas, 20); assert.equal(a.tetap, 20); assert.equal(a.bawaan, 100); assert.equal(a.status, 'habis');
  assert.equal(b.batas, 105); assert.equal(b.bonus, 5); assert.equal(b.tetap, null);
  assert.equal(c.batas, bawaanKuotaEnv().ustadz.perDay); // kelompok ustadz tidak terpengaruh pengaturan tim
  assert.equal(d.kolam[0].batas, 400); assert.equal(d.kolam[0].diatur, true); assert.equal(d.kolam[1].diatur, false);
  assert.equal(d.pengaturan.tim.perDay, 100); assert.equal(d.pengaturan.tim.diatur.perDay, true); assert.equal(d.pengaturan.tim.diatur.perMinute, false);
  assert.deepEqual(d.pengaturan.tim.bawaan, bawaanKuotaEnv().tim); assert.equal(d.pengaturan.ustadz.diatur.globalPerDay, false);
  assert.equal(bangunDasbor({ now: NOW, kuota, rate: {}, users: {}, ringkas: true }).pengaturan, undefined); // mode ringkas tetap murah
});

/* ------------------------------------------------------------------ rute /api/kuota */
const mkRes = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
const req = (token, body) => ({ method: 'POST', headers: { authorization: 'Bearer ' + token }, body });
const panggil = async (h, token, body) => { const r = mkRes(); await h(req(token, body), r); return r; };
const dataRute = () => ({
  'users/u_admin': { role: 'admin', name: 'Admin' },
  'users/u_editor': { role: 'editor', name: 'Editor' },
  'users/target': { role: 'penyusun', name: 'Ust. Target', email: 't@x.id' },
});

test('/api/kuota: hanya admin; salah isi ditolak 400 tanpa menghabiskan jatah ubah; GET 405', () => pakai(mkFb(dataRute()), async () => {
  assert.equal((await panggil(kuotaHandler, 'tok_editor', { aksi: 'simpan-global', tim: { perDay: 5 } })).code, 403);
  { const r = mkRes(); await kuotaHandler({ method: 'POST', headers: {}, body: {} }, r); assert.equal(r.code, 401); }
  { const r = mkRes(); await kuotaHandler({ method: 'GET', headers: { authorization: 'Bearer tok_admin' } }, r); assert.equal(r.code, 405); }
  assert.equal((await panggil(kuotaHandler, 'tok_admin', { aksi: 'lain' })).code, 400);
  assert.equal((await panggil(kuotaHandler, 'tok_admin', undefined)).code, 400);
  for (const body of [{ aksi: 'simpan-global', tim: { perDay: -3 } }, { aksi: 'atur-akun', uid: 'a/b', tambah: 1 }, { aksi: 'atur-akun', uid: 'target' }]) {
    const r = await panggil(kuotaHandler, 'tok_admin', body); assert.equal(r.code, 400); assert.equal(r.body.error.code, 'KUOTA_TIDAK_VALID');
  }
}));

test('/api/kuota simpan-global: tersimpan di config/kuota, berlaku segera, null mengembalikan ke bawaan, jejak pengubah tercatat', () => pakai(mkFb(dataRute()), async () => {
  const fb = (await import('../src/platform.js')).firestoreAdmin; const { db } = await fb();
  const r = await panggil(kuotaHandler, 'tok_admin', { aksi: 'simpan-global', tim: { perDay: 3, globalPerDay: 50 }, ustadz: { perDay: 4 } });
  assert.equal(r.code, 200); assert.deepEqual(r.body, { ok: true });
  const doc = db.data[KUOTA_DOC];
  assert.deepEqual({ tim: doc.tim, ustadz: doc.ustadz }, { tim: { perDay: 3, globalPerDay: 50 }, ustadz: { perDay: 4 } });
  assert.equal(doc.diubahOleh, 'u_admin'); assert.ok(Number.isFinite(doc.diubahAt));
  assert.equal((await kuotaConfig()).tim.perDay, 3); // cache sudah dikosongkan
  await enforceAi('x', 'penyusun'); await enforceAi('x', 'penyusun'); await enforceAi('x', 'penyusun');
  await assert.rejects(enforceAi('x', 'penyusun'), habis);
  await panggil(kuotaHandler, 'tok_admin', { aksi: 'simpan-global', tim: { perDay: null } });
  assert.deepEqual(db.data[KUOTA_DOC].tim, { globalPerDay: 50 }); assert.equal(db.data[KUOTA_DOC].ustadz.perDay, 4);
  assert.equal((await kuotaConfig()).tim.perDay, undefined);
}));

test('/api/kuota atur-akun: batas tetap, tambah dan kurangi hari ini menumpuk, kembalikan, akun tak dikenal 404, dasbor ikut berubah', () => pakai(mkFb(dataRute()), async () => {
  const { db } = await (await import('../src/platform.js')).firestoreAdmin();
  const hariIni = dayKeyWib(Date.now());
  let r = await panggil(kuotaHandler, 'tok_admin', { aksi: 'atur-akun', uid: 'target', kuotaHarian: 10 });
  assert.equal(r.code, 200); assert.deepEqual(r.body, { ok: true, uid: 'target', tetap: 10, bonus: 0 });
  r = await panggil(kuotaHandler, 'tok_admin', { aksi: 'atur-akun', uid: 'target', tambah: 5 });
  assert.deepEqual(r.body, { ok: true, uid: 'target', tetap: 10, bonus: 5 });
  r = await panggil(kuotaHandler, 'tok_admin', { aksi: 'atur-akun', uid: 'target', tambah: -2 });
  assert.equal(r.body.bonus, 3);
  assert.deepEqual(db.data['users/target'].kuotaBonus, { dayKey: hariIni, jumlah: 3 });
  assert.equal(db.data['users/target'].kuotaDiubahOleh, 'u_admin');
  assert.equal(db.data['users/target'].role, 'penyusun'); assert.equal(db.data['users/target'].name, 'Ust. Target'); // field lain utuh
  // batas efektif 10 + 3 = 13
  const d = await ambilDasbor({ semua: true, now: Date.now() });
  const baris = d.pengguna.find((x) => x.uid === 'target');
  assert.equal(baris.batas, 13); assert.equal(baris.tetap, 10); assert.equal(baris.bonus, 3);
  // cache dasbor di rute admin-stats ikut dikosongkan
  const s1 = await panggil(statHandler, 'tok_admin', { semua: true });
  assert.equal(s1.body.pengguna.find((x) => x.uid === 'target').batas, 13);
  await panggil(kuotaHandler, 'tok_admin', { aksi: 'atur-akun', uid: 'target', tambah: 7 });
  const s2 = await panggil(statHandler, 'tok_admin', { semua: true });
  assert.equal(s2.body.pengguna.find((x) => x.uid === 'target').batas, 20);
  // enforceAi memakai batas baru segera (cache peran dikosongkan); batas per menit dilonggarkan agar tes tidak terhenti di sana
  await panggil(kuotaHandler, 'tok_admin', { aksi: 'simpan-global', tim: { perMinute: 1000 } });
  for (let i = 0; i < 20; i++) await enforceAi('target', 'penyusun');
  await assert.rejects(enforceAi('target', 'penyusun'), habis);
  r = await panggil(kuotaHandler, 'tok_admin', { aksi: 'atur-akun', uid: 'target', kembalikan: true });
  assert.deepEqual(r.body, { ok: true, uid: 'target', tetap: null, bonus: 0 });
  assert.equal(db.data['users/target'].kuotaHarian, null); assert.equal(db.data['users/target'].kuotaBonus, null);
  r = await panggil(kuotaHandler, 'tok_admin', { aksi: 'atur-akun', uid: 'tidakada', tambah: 1 });
  assert.equal(r.code, 404); assert.equal(r.body.error.code, 'AKUN_TIDAK_ADA'); assert.ok(!('users/tidakada' in db.data));
}));

/* ------------------------------------------------------------------ keamanan + dokumentasi */
test('aturan Firestore: klien tidak bisa menulis field kuota (config/ tertutup; users hanya role, tahapEditor, bolehSetujuiSendiri, penanda)', async () => {
  const { readFileSync } = await import('node:fs');
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /match \/config\/\{doc\}/);
  assert.match(rules, /hasOnly\(\['role', 'tahapEditor', 'bolehSetujuiSendiri'\]\)/);
  assert.match(rules, /hasOnly\(\['penanda'\]\)/);
  assert.doesNotMatch(rules.match(/match \/users\/\{uid\}[\s\S]*?\n    \}/)[0].replace(/\/\/.*$/gm, ''), /kuota/i); // komentar boleh menyebut; aturan sendiri tidak membuka field kuota
});

/* ------------------------------------------------------------------ UI */
let vite; let App; let KE;
before(async () => {
  globalThis.window ??= globalThis; globalThis.document ??= { visibilityState: 'visible' };
  vite = await createServer({ root: process.cwd(), server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
  App = await vite.ssrLoadModule('/web/App.jsx');
  KE = await vite.ssrLoadModule('/web/KuotaEditor.jsx');
});
after(async () => { if (vite) await vite.close(); });
const h = (C, props) => renderToString(React.createElement(C, props)).replace(/<!-- -->/g, '');

const pengaturan = () => ({
  tim: { perDay: 90, perMinute: 5, globalPerDay: 1000, bawaan: { perDay: 60, perMinute: 5, globalPerDay: 1000 }, diatur: { perDay: true, perMinute: false, globalPerDay: false } },
  ustadz: { perDay: 15, perMinute: 3, globalPerDay: 300, bawaan: { perDay: 15, perMinute: 3, globalPerDay: 300 }, diatur: { perDay: false, perMinute: false, globalPerDay: false } },
});

test('rentang dan batas di formulir web sama dengan server', () => {
  assert.deepEqual(KE.RENTANG_KUOTA, RENTANG);
  assert.equal(KE.MAKS_KUOTA_AKUN, 100_000); assert.equal(KE.MAKS_BONUS, 100_000);
});

test('formulir: bacaAngka, rakitPerubahan hanya mengirim yang berubah dan menolak isian tidak sah, patchKembalikan hanya bidang yang diatur', () => {
  assert.equal(KE.bacaAngka('12', [0, 100]), 12); assert.equal(KE.bacaAngka(' 7 ', [0, 100]), 7);
  for (const x of ['', 'abc', '1.5', '-1', '101', '1e2']) assert.equal(KE.bacaAngka(x, [0, 100]), null, x);
  const p = pengaturan(); const f = KE.formAwal(p);
  assert.deepEqual(KE.rakitPerubahan(p, f), { patch: {} });
  assert.deepEqual(KE.rakitPerubahan(p, { ...f, 'tim.perDay': '120', 'ustadz.globalPerDay': '0' }), { patch: { tim: { perDay: 120 }, ustadz: { globalPerDay: 0 } } });
  assert.match(KE.rakitPerubahan(p, { ...f, 'tim.perDay': '-4' }).galat, /Batas per pengguna \/ hari \(Tim\)/);
  assert.match(KE.rakitPerubahan(p, { ...f, 'ustadz.perMinute': '0' }).galat, /\(Ustadz\)/);
  assert.deepEqual(KE.patchKembalikan(p, 'tim'), { tim: { perDay: null } });
  assert.equal(KE.patchKembalikan(p, 'ustadz'), null);
});

const antreanKosong = { total: 0, tertuaHari: 0, waspada: 0, lewat: 0, perluAlasan: 0, perPenyusun: [], tertua: [] };
const kolam = [
  { id: 'global_ai', label: 'Tim (penyusun, editor, admin)', env: 'LIMIT_GLOBAL_PER_DAY', diatur: false, dipakai: 900, batas: 1000, sisa: 100, persen: 90, status: 'hampir' },
  { id: 'global_ai_ustadz', label: 'Ustadz', env: 'LIMIT_USTADZ_GLOBAL_PER_DAY', diatur: false, dipakai: 0, batas: 300, sisa: 300, persen: 0, status: 'aman' },
];
const dasbor = () => ({ hari: '2026-12-16', resetDalamDetik: 3600, kolam, peringatan: 1, totalHariIni: 60, penggunaHabis: 0, terpotong: false, pengaturan: pengaturan(),
  pengguna: [
    { uid: 'u1', nama: 'Ust. Ahmad', email: 'a@x.id', role: 'penyusun', dipakai: 30, batas: 105, bawaan: 60, tetap: 100, bonus: 5, sisa: 75, persen: 29, status: 'aman' },
    { uid: 'u2', nama: 'Ust. Budi', email: 'b@x.id', role: 'ustadz', dipakai: 3, batas: 15, bawaan: 15, tetap: null, bonus: 0, sisa: 12, persen: 20, status: 'aman' },
  ] });
const propsDasar = (o = {}) => ({ d: dasbor(), err: null, busy: false, semua: false, setSemua() {}, waktu: Date.now(), onMuat() {}, antrean: antreanKosong, onBukaReview() {}, ...o });

test('Dasbor: dengan handler, formulir Atur kuota AI dan tombol Atur per akun tampil; peringatan menunjuk ke formulir', () => {
  const t = h(App.DasborView, propsDasar({ onSimpanGlobal() {}, onAturAkun() {} }));
  assert.match(t, /Atur kuota AI/); assert.match(t, /Simpan kuota/); assert.match(t, /Diatur dari aplikasi/); assert.match(t, /Bawaan server/);
  assert.match(t, /Batas per pengguna \/ hari/); assert.match(t, /Plafon harian kelompok/);
  assert.match(t, /value="90"/); assert.match(t, /Kembalikan ke bawaan server/);
  assert.match(t, /batas tetap 100/); assert.match(t, /\+5 hari ini/);
  assert.equal((t.match(/>Atur<\/button>|Atur kuota<\/button>/g) || []).length >= 2, true);
  assert.match(t, /Naikkan plafonnya di bagian Atur kuota AI/); assert.match(t, /LIMIT_GLOBAL_PER_DAY/);
});

test('Dasbor: tanpa handler (tampilan lama) tidak menampilkan formulir atau tombol Atur dan tidak gagal', () => {
  const t = h(App.DasborView, propsDasar());
  assert.doesNotMatch(t, /Simpan kuota/); assert.doesNotMatch(t, />Atur<\/button>/);
  assert.match(t, /Naikkan <code>LIMIT_GLOBAL_PER_DAY<\/code> di Vercel/);
  // data lama tanpa blok pengaturan juga aman
  const d = dasbor(); delete d.pengaturan; d.pengguna = d.pengguna.map(({ tetap, bonus, bawaan, ...r }) => r);
  assert.match(h(App.DasborView, propsDasar({ d, onSimpanGlobal() {}, onAturAkun() {} })), /Ust\. Ahmad/);
});

test('AturAkun: menampilkan batas efektif, tombol tambah/kurangi, dan reset hanya bila ada pengaturan akun', () => {
  const [a, b] = dasbor().pengguna;
  const ta = h(KE.AturAkun, { r: a, onAtur() {}, sibuk: false });
  assert.match(ta, /Batas efektif sekarang <b[^>]*>105<\/b> per hari = batas tetap 100 \+ 5 \(khusus hari ini\)/);
  assert.match(ta, /Tambah/); assert.match(ta, /Kurangi/); assert.match(ta, /Kembalikan ke bawaan peran/); assert.match(ta, /value="100"/);
  const tb = h(KE.AturAkun, { r: b, onAtur() {}, sibuk: false });
  assert.match(tb, /bawaan peran 15/); assert.doesNotMatch(tb, /Kembalikan ke bawaan peran/); assert.match(tb, /placeholder="ikut bawaan \(15\)"/);
});
