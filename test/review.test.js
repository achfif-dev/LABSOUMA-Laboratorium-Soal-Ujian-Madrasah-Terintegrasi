// Gerbang persetujuan di server (src/review.js, aksi "setujui" di api/assist.js) dan batas ukuran riwayat di firestore.rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sumberWeb } from './_sumberWeb.js';
import { readFileSync } from 'node:fs';
import { sidikButa, sidikButaSoal, alasanPerluCatatan, catatButa, setujui, KOLEKSI_BUTA, KOLEKSI_TELAAH, catatTelaah, sidikTelaahSoal } from '../src/review.js';
import { periksaKutipan, bidangDariSoal } from '../src/kutipan.js';
import { BIDANG_RIWAYAT } from '../web/lib/riwayat.js';
import { __setFirebaseForTest } from '../src/platform.js';
import handler from '../src/rute/assist.js';
import { fakeDb } from './_fakeDb.js';

const TEKS = 'الصلاة واجبة على كل مسلم بالغ عاقل ذكر أو أنثى';
const KUTIPAN_PALSU = 'قال النبي إن الصلاة تسقط عن المسافر دائما';
const SEPAKAT = { status: 'sepakat' };
const soalAsli = (o = {}) => ({
  status: 'pending', authorUid: 'u_penyusun', teks: TEKS, nama: 'Safinatun Naja', bentuk: 'pilgan',
  stimulus: '', pertanyaan: 'Siapa yang wajib shalat?', opsi: { A: 'Muslim baligh berakal', B: 'Anak kecil', C: 'Orang gila', D: 'Orang pingsan', E: '' }, kunci: 'A',
  pembahasan: 'الصلاة واجبة على كل مسلم بالغ عاقل', ai: { dibuat: true, model: 'm', verifikasi: 'lolos', buta: 'sepakat' }, ...o,
});

// fakeDb dengan catatan uji buta \"sepakat\" untuk tiap soal berpilihan di data (agar tes sumber tidak tersangkut gerbang uji buta).
const fakeDbButa = (data) => {
  for (const [k, v] of Object.entries({ ...data })) if (/^soal\/[^/]+$/.test(k) && v && v.bentuk === 'pilgan') data[`${KOLEKSI_BUTA}/${sidikButaSoal(v)}`] = { status: 'sepakat', uid: 'u_penyusun' };
  return fakeDb(data);
};

test('sanity: kutipan palsu memang dinilai gagal, kutipan asli lolos', () => {
  assert.equal(periksaKutipan(bidangDariSoal(soalAsli()), TEKS).status, 'lolos');
  assert.equal(periksaKutipan(bidangDariSoal(soalAsli({ pembahasan: KUTIPAN_PALSU })), TEKS).status, 'gagal');
});

test('sidikButa: tahan spasi dan urutan kunci, berubah bila kunci/opsi/teks berubah', () => {
  const a = sidikButaSoal(soalAsli());
  assert.equal(a.length, 40);
  assert.equal(sidikButaSoal(soalAsli({ pertanyaan: '  Siapa   yang wajib shalat? ' })), a);
  assert.notEqual(sidikButaSoal(soalAsli({ kunci: 'B' })), a);
  assert.notEqual(sidikButaSoal(soalAsli({ opsi: { A: 'x', B: 'Anak kecil', C: 'Orang gila', D: 'Orang pingsan', E: '' } })), a);
  assert.notEqual(sidikButaSoal(soalAsli({ teks: TEKS + ' زيادة' })), a);
  // sidik dari isian uji (klien) sama dengan sidik dari dokumen tersimpan
  assert.equal(sidikButa({ teks: TEKS, bentuk: '', soal: { stimulus: '', pertanyaan: 'Siapa yang wajib shalat?', opsi: soalAsli().opsi, kunci: 'A' } }), a);
});

test('gerbang: klaim palsu "lolos" tidak menutupi kutipan yang sebenarnya gagal', () => {
  const q = soalAsli({ pembahasan: KUTIPAN_PALSU, ai: { dibuat: true, model: 'm', verifikasi: 'lolos', buta: 'sepakat' } });
  assert.deepEqual(alasanPerluCatatan(q, SEPAKAT), ['ada kutipan Arab yang tidak ada di teks kitab']);
});

test('gerbang: catatan server "beda" menang atas klaim "sepakat" atau kosong; "sepakat" server menang atas klaim "beda"', () => {
  assert.deepEqual(alasanPerluCatatan(soalAsli(), { status: 'beda' }), ['uji jawab buta berbeda dari kunci']);
  assert.deepEqual(alasanPerluCatatan(soalAsli({ ai: { dibuat: true, model: '', verifikasi: '', buta: '' } }), { status: 'beda' }), ['uji jawab buta berbeda dari kunci']);
  assert.deepEqual(alasanPerluCatatan(soalAsli({ ai: { dibuat: true, model: '', verifikasi: 'lolos', buta: 'beda' } }), { status: 'sepakat' }), []);
});

test('gerbang: tanpa catatan server, klaim "beda" tetap dihormati (hanya memperketat); tanpa teks, klaim "gagal" dipakai', () => {
  assert.equal(alasanPerluCatatan(soalAsli({ ai: { dibuat: true, model: '', verifikasi: 'lolos', buta: 'beda' } }), null).length, 1);
  assert.equal(alasanPerluCatatan(soalAsli({ teks: '', ai: { dibuat: true, model: '', verifikasi: 'gagal', buta: '' } }), SEPAKAT).length, 1);
  assert.deepEqual(alasanPerluCatatan(soalAsli(), SEPAKAT), []);
});

test('gerbang: soal berpilihan TANPA catatan server uji buta wajib alasan; klaim \"sepakat\" di dokumen tidak cukup', () => {
  const r = alasanPerluCatatan(soalAsli(), null); // dokumen mengaku buta: 'sepakat', server tidak punya catatan
  assert.equal(r.length, 1); assert.match(r[0], /belum dijalankan/);
  assert.equal(alasanPerluCatatan(soalAsli({ kunci: 'B' }), null).length, 1); // kunci terbalik, tanpa uji = tidak lagi lolos diam-diam
});

const ISIAN = () => soalAsli({ bentuk: 'isian', opsi: { A: '', B: '', C: '', D: '', E: '' }, kunci: '', jawaban: 'wudhu', pertanyaan: 'Syarat sah shalat ..... ' });

test('gerbang: soal tanpa opsi (isian, uraian) tidak diuji buta; gantinya WAJIB catatan telaah "layak" dari server', () => {
  const r = alasanPerluCatatan(ISIAN(), null);
  assert.equal(r.length, 1); assert.match(r[0], /belum ditelaah/);
  assert.deepEqual(alasanPerluCatatan(ISIAN(), null, { rekamTelaah: { verdict: 'layak' } }), []);
  assert.match(alasanPerluCatatan(ISIAN(), null, { rekamTelaah: { verdict: 'perlu_perbaikan' } })[0], /perlu perbaikan/);
  assert.match(alasanPerluCatatan(ISIAN(), null, { rekamTelaah: { verdict: 'tidak_layak' } })[0], /tidak layak/);
  assert.equal(r.some((x) => /uji jawab buta/.test(x)), false);
});

test('catatTelaah: hanya soal tanpa opsi; verdict lebih buruk bersifat lengket; isi berubah = catatan baru', async () => {
  const db = fakeDb(); const FV = { serverTimestamp: () => 'TS' };
  const arg = (o = {}) => ({ teks: TEKS, bentuk: 'isian', soal: { pertanyaan: 'Syarat sah shalat ..... ', jawaban: 'wudhu', rubrik: '' }, verdict: 'perlu_perbaikan', uid: 'u1', model: 'm', ...o });
  assert.equal(await catatTelaah(db, FV, arg({ bentuk: 'pilgan' })), false); // soal berpilihan memakai uji buta
  assert.equal(await catatTelaah(db, FV, arg({ verdict: 'ngawur' })), false);
  assert.equal(await catatTelaah(db, FV, arg()), true);
  assert.equal(await catatTelaah(db, FV, arg({ verdict: 'layak' })), false); // telaah ulang tidak bisa memperbaiki verdict lama
  assert.equal(db.data[`${KOLEKSI_TELAAH}/${sidikTelaahSoal(ISIAN())}`].verdict, 'perlu_perbaikan');
  assert.equal(await catatTelaah(db, FV, arg({ soal: { pertanyaan: 'Syarat sah shalat ..... ', jawaban: 'suci dari hadats', rubrik: '' }, verdict: 'layak' })), true); // isi lain
  assert.equal(await catatTelaah(db, FV, arg({ verdict: 'tidak_layak' })), true); // lebih buruk boleh menimpa
});

test('setujui: soal isian tanpa catatan telaah ditolak tanpa alasan; dengan telaah "layak" disetujui tanpa catatan', async () => {
  const db = pasang({ 'soal/s1': ISIAN() });
  try {
    let r = await jalan('tok_editor', { aksi: 'setujui', id: 's1' });
    assert.equal(r.code, 422); assert.equal(r.body.error.code, 'ALASAN_WAJIB'); assert.match(r.body.error.message, /belum ditelaah/);
    db.data[`${KOLEKSI_TELAAH}/${sidikTelaahSoal(ISIAN())}`] = { verdict: 'layak', uid: 'u_penyusun' };
    r = await jalan('tok_editor', { aksi: 'setujui', id: 's1' });
    assert.equal(r.code, 200); assert.equal(db.data['soal/s1'].status, 'approved');
  } finally { __setFirebaseForTest(null); }
});

test('rules: telaahHasil tertutup untuk klien, seperti cekbutaHasil', () => {
  assert.match(RULES, /match \/telaahHasil\/\{doc\}\s*\{\s*allow read, write: if false;/);
});

test('gerbang: kutipan \"mirip\" (negasi terpotong) mewajibkan alasan, kutipan utuh tidak', () => {
  const T = 'لا يجوز للمحدث أن يمس المصحف إلا بعد الوضوء وهو شرط لصحة الصلاة عند الشافعية';
  const potong = soalAsli({ teks: T, pembahasan: 'يجوز للمحدث أن يمس المصحف إلا بعد الوضوء' });
  assert.equal(periksaKutipan(bidangDariSoal(potong), T).status, 'periksa');
  const r = alasanPerluCatatan(potong, SEPAKAT);
  assert.equal(r.length, 1); assert.match(r[0], /mirip/);
  assert.deepEqual(alasanPerluCatatan(soalAsli({ teks: T, pembahasan: 'لا يجوز للمحدث أن يمس المصحف إلا بعد الوضوء' }), SEPAKAT), []);
});

test('catatButa: \"beda\" bersifat lengket, uji ulang tidak bisa menimpanya dengan \"sepakat\"; soal yang diubah punya catatan baru', async () => {
  const db = fakeDb(); const FV = { serverTimestamp: () => 'TS' };
  const arg = { teks: TEKS, bentuk: 'pilgan', soal: { pertanyaan: 'Siapa yang wajib shalat?', opsi: soalAsli().opsi, kunci: 'A' }, uid: 'u1', model: 'm' };
  assert.equal(await catatButa(db, FV, { ...arg, status: 'beda' }), true);
  assert.equal(await catatButa(db, FV, { ...arg, status: 'sepakat' }), false);
  assert.equal(db.data[`${KOLEKSI_BUTA}/${sidikButaSoal(soalAsli())}`].status, 'beda');
  const ubah = { ...arg, soal: { ...arg.soal, kunci: 'B' } };
  assert.equal(await catatButa(db, FV, { ...ubah, status: 'sepakat' }), true); // isi lain = sidik lain
  assert.equal(db.data[`${KOLEKSI_BUTA}/${sidikButaSoal(soalAsli({ kunci: 'B' }))}`].status, 'sepakat');
});

test('catatButa: hanya sepakat/beda yang dicatat, kunci dokumen = sidik isi', async () => {
  const db = fakeDb(); const FV = { serverTimestamp: () => 'TS' };
  const arg = { teks: TEKS, bentuk: 'pilgan', soal: { pertanyaan: 'Siapa yang wajib shalat?', opsi: soalAsli().opsi, kunci: 'A' }, uid: 'u1', model: 'm' };
  assert.equal(await catatButa(db, FV, { ...arg, status: 'tanpa_kunci' }), false);
  assert.deepEqual(Object.keys(db.data), []);
  assert.equal(await catatButa(db, FV, { ...arg, status: 'beda' }), true);
  assert.equal(db.data[`${KOLEKSI_BUTA}/${sidikButaSoal(soalAsli())}`].status, 'beda');
  assert.equal(await catatButa({ doc: () => ({ set: async () => { throw new Error('x'); } }) }, FV, { ...arg, status: 'beda' }), false); // gagal menulis tidak melempar
});

/* ---------------- handler /api/assist aksi "setujui" ---------------- */
const mkRes = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
const req = (tok, body) => ({ method: 'POST', headers: { authorization: 'Bearer ' + tok }, body });
import appConfigHandler from '../src/rute/app-config.js';
import { invalidateAlur } from '../src/alurEditor.js';
function pasang(extra = {}) {
  invalidateAlur(); // pengaturan alur di-cache 30 dtk per proses; tiap tes memulai dari keadaan bersih
  const data = {
    'users/u_editor': { role: 'editor' }, 'users/u_admin': { role: 'admin' }, 'users/u_penyusun': { role: 'penyusun' }, 'users/u_penyusun2': { role: 'penyusun' },
    'soal/s1': soalAsli(), [`${KOLEKSI_BUTA}/${sidikButaSoal(soalAsli())}`]: { status: 'sepakat', uid: 'u_penyusun' }, ...extra,
  };
  // Soal berpilihan yang belum punya catatan uji buta dianggap sudah lulus uji buta di server (kecuali tes menyediakan catatannya sendiri),
  // supaya tes lama tetap menguji hal yang ia maksudkan. Tes khusus gerbang uji buta menghapus/mengganti catatan ini.
  for (const [k, v] of Object.entries({ ...data })) {
    if (/^soal\/[^/]+$/.test(k) && v && v.bentuk === 'pilgan') { const kk = `${KOLEKSI_BUTA}/${sidikButaSoal(v)}`; if (!(kk in data)) data[kk] = { status: 'sepakat', uid: 'u_penyusun' }; }
  }
  const db = fakeDb(data);
  __setFirebaseForTest({ db, FieldValue: { serverTimestamp: () => 'TS' }, auth: { verifyIdToken: async (t) => { if (!t.startsWith('tok_')) throw new Error('bad'); return { uid: t.replace('tok_', 'u_'), name: 'Nama ' + t } } } });
  return db;
}
const jalan = async (tok, body) => { const r = mkRes(); await handler(req(tok, body), r); return r; };

test('setujui: editor menyetujui soal bersih; status, reviewer, dan waktu ditulis server', async () => {
  const db = pasang();
  try {
    const r = await jalan('tok_editor', { aksi: 'setujui', id: 's1' });
    assert.equal(r.code, 200); assert.equal(r.body.ok, true);
    const q = db.data['soal/s1'];
    assert.equal(q.status, 'approved'); assert.equal(q.reviewerUid, 'u_editor'); assert.equal(q.reviewedAt, 'TS'); assert.equal(q.catatan, '');
    assert.equal(q.pertanyaan, 'Siapa yang wajib shalat?'); // isi lain tidak tersentuh
  } finally { __setFirebaseForTest(null); }
});

test('setujui: kutipan palsu dengan klaim "lolos" ditolak tanpa catatan, diterima dengan catatan', async () => {
  const db = pasang({ 'soal/s1': soalAsli({ pembahasan: KUTIPAN_PALSU }) });
  try {
    let r = await jalan('tok_editor', { aksi: 'setujui', id: 's1' });
    assert.equal(r.code, 422); assert.equal(r.body.error.code, 'ALASAN_WAJIB'); assert.match(r.body.error.message, /kutipan Arab/);
    assert.equal(db.data['soal/s1'].status, 'pending');
    r = await jalan('tok_editor', { aksi: 'setujui', id: 's1', catatan: '   ' });
    assert.equal(r.code, 422);
    r = await jalan('tok_editor', { aksi: 'setujui', id: 's1', catatan: '[Disetujui dengan catatan] dikutip dari halaman lain' });
    assert.equal(r.code, 200); assert.equal(r.body.dengan_catatan, true);
    assert.equal(db.data['soal/s1'].status, 'approved'); assert.match(db.data['soal/s1'].catatan, /halaman lain/);
  } finally { __setFirebaseForTest(null); }
});

test('setujui: catatan uji buta "beda" dari server mewajibkan alasan walau dokumen mengaku "sepakat"', async () => {
  const db = pasang({ [`${KOLEKSI_BUTA}/${sidikButaSoal(soalAsli())}`]: { status: 'beda', uid: 'u_penyusun' } });
  try {
    const r = await jalan('tok_admin', { aksi: 'setujui', id: 's1' });
    assert.equal(r.code, 422); assert.match(r.body.error.message, /uji jawab buta/);
    assert.equal(db.data['soal/s1'].status, 'pending');
  } finally { __setFirebaseForTest(null); }
});

test('setujui: hanya editor/admin; Pending saja; editor tidak boleh menyetujui soalnya sendiri, admin boleh', async () => {
  const db = pasang({ 'soal/s2': soalAsli({ authorUid: 'u_editor' }), 'soal/s3': soalAsli({ status: 'draft' }), 'soal/s4': soalAsli({ status: 'approved' }) });
  try {
    assert.equal((await jalan('tok_penyusun', { aksi: 'setujui', id: 's1' })).code, 403);
    assert.equal((await jalan('tok_penyusun2', { aksi: 'setujui', id: 's1' })).body.error.code, 'FORBIDDEN_ROLE');
    assert.equal((await jalan('tok_nobody', { aksi: 'setujui', id: 's1' })).code, 403); // tanpa profil
    assert.equal((await jalan('rusak', { aksi: 'setujui', id: 's1' })).code, 401); // token tidak sah
    assert.equal((await jalan('tok_editor', { aksi: 'setujui', id: 's2' })).body.error.code, 'REVIEW_SENDIRI');
    assert.equal((await jalan('tok_editor', { aksi: 'setujui', id: 's3' })).body.error.code, 'STATUS_BERUBAH');
    assert.equal((await jalan('tok_editor', { aksi: 'setujui', id: 's4' })).body.error.code, 'STATUS_BERUBAH');
    assert.equal((await jalan('tok_editor', { aksi: 'setujui', id: 'tidak-ada' })).code, 404);
    assert.equal((await jalan('tok_editor', { aksi: 'setujui', id: 'a/b' })).code, 400);
    assert.equal((await jalan('tok_editor', { aksi: 'setujui' })).code, 400);
    assert.equal((await jalan('tok_admin', { aksi: 'setujui', id: 's2' })).code, 200);
  } finally { __setFirebaseForTest(null); }
});

test('setujui: editor berizin khusus boleh menyetujui soalnya sendiri lewat rute API', async () => {
  const db = pasang({ 'soal/s2': soalAsli({ authorUid: 'u_editor' }) });
  db.data['users/u_editor'] = { ...db.data['users/u_editor'], bolehSetujuiSendiri: true };
  try {
    const r = await jalan('tok_editor', { aksi: 'setujui', id: 's2', catatan: 'Sudah saya cocokkan manual dengan teks kitab.' });
    assert.equal(r.code, 200);
    assert.equal(db.data['soal/s2'].status, 'approved');
  } finally { __setFirebaseForTest(null); }
});

test('setujui langsung: catatan dipotong 1000 karakter', async () => {
  const db = fakeDb({ 'soal/s1': soalAsli({ pembahasan: KUTIPAN_PALSU }) });
  await setujui(db, { serverTimestamp: () => 'TS' }, { id: 's1', uid: 'u_editor', nama: 'E', role: 'editor', catatan: 'x'.repeat(1500) });
  assert.equal(db.data['soal/s1'].catatan.length, 1000);
});

/* ---------------- firestore.rules: penjaga penyimpangan ---------------- */
const RULES = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');

test('rules: klien tidak lagi bisa menyetujui, dan gerbang lama yang bisa dipalsukan sudah hilang', () => {
  assert.doesNotMatch(RULES, /perluAlasan/);
  // Meminta revisi juga lewat server sejak alur editor bertingkat: tidak ada lagi aturan klien yang menulis status revision.
  assert.doesNotMatch(RULES, /d\(\)\.status == 'revision'/);
  assert.match(RULES, /aksi "revisi"/);
  assert.match(RULES, /naik ke approved hanya lewat server/);
  assert.match(RULES, /match \/cekbutaHasil\/\{doc\}\s*\{\s*allow read, write: if false;/);
});

test('rules: daftar kunci snapshot riwayat sama dengan BIDANG_RIWAYAT dan ukuran tiap isian dibatasi', () => {
  const blok = RULES.slice(RULES.indexOf('function snapshotOk'), RULES.indexOf('// Jejak audit AI'));
  const kunci = [...blok.match(/s\.keys\(\)\.hasOnly\(\[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual([...kunci].sort(), [...BIDANG_RIWAYAT].sort());
  const dibatasi = new Set([...blok.matchAll(/teksMax\(s, '(\w+)'/g)].map((m) => m[1]));
  for (const k of BIDANG_RIWAYAT) if (!['opsi', 'ai', 'urut'].includes(k)) assert.ok(dibatasi.has(k), `bidang ${k} belum dibatasi ukurannya`);
  assert.match(blok, /s\.opsi\.keys\(\)\.hasOnly\(\['A', 'B', 'C', 'D', 'E'\]\)/);
  assert.match(RULES, /snapshotOk\(request\.resource\.data\.snapshot\)/);
});

/* ---------------- pencocokan teks dengan halaman sumber (src/sumber.js) ---------------- */
import { periksaSumber, bandingkanDenganSumber } from '../src/sumber.js';

const HALAMAN = 'الصلاة واجبة على كل مسلم بالغ عاقل ذكر أو أنثى\nوشروط الصلاة خمسة طهارة الحدثين وطهارة النجس والستر والاستقبال والوقت';
const KARANGAN = 'الزكاة تجب على كل غني في كل شهر مرتين بلا شرط\nويجوز تأخير الحج إلى آخر العمر بلا عذر أبدا';
const ambilHalaman = (teks, extra = {}) => async () => ({ teks, terpotong: false, ...extra });

test('sumber: teks asli cocok; kutipan beda harakat/tanda baca tetap cocok', async () => {
  assert.equal((await periksaSumber(soalAsli({ sumberUrl: 'https://shamela.ws/book/1/2' }), { ambil: ambilHalaman(HALAMAN) })).status, 'cocok');
  const b = bandingkanDenganSumber('الصَّلَاةُ وَاجِبَةٌ عَلَى كُلِّ مُسْلِمٍ بَالِغٍ عَاقِلٍ، ذَكَرٍ أَوْ أُنْثَى.', HALAMAN);
  assert.equal(b.rasio, 1);
});

test('sumber: teks karangan = tidak_cocok; gabungan halaman (separuh cocok) = sebagian, bukan tidak_cocok', async () => {
  const q = (teks) => soalAsli({ teks, sumberUrl: 'https://shamela.ws/book/1/2' });
  assert.equal((await periksaSumber(q(KARANGAN), { ambil: ambilHalaman(HALAMAN) })).status, 'tidak_cocok');
  const gabungan = (await periksaSumber(q(TEKS + '\n' + KARANGAN.split('\n')[0]), { ambil: ambilHalaman(HALAMAN) }));
  assert.equal(gabungan.status, 'sebagian'); assert.equal(gabungan.cocok, 1); assert.equal(gabungan.total, 2);
});

test('sumber: tanpa tautan, gagal diambil, halaman terpotong, atau tanpa teks tidak menyimpulkan "palsu"', async () => {
  assert.equal((await periksaSumber(soalAsli(), { ambil: ambilHalaman(HALAMAN) })).status, 'tanpa_sumber');
  assert.equal((await periksaSumber(soalAsli({ sumberUrl: 'https://x.test/' }), { ambil: async () => { throw new Error('403'); } })).status, 'tidak_terjangkau');
  assert.equal((await periksaSumber(soalAsli({ teks: KARANGAN, sumberUrl: 'https://shamela.ws/book/1/2' }), { ambil: ambilHalaman(HALAMAN, { terpotong: true }) })).status, 'tidak_terjangkau');
  assert.equal((await periksaSumber(soalAsli({ teks: '', sumberUrl: 'https://shamela.ws/book/1/2' }), { ambil: ambilHalaman(HALAMAN) })).status, 'tanpa_teks');
});

test('setujui: teks karangan dengan tautan sumber ditolak tanpa catatan; kutipan "lolos" karena kutipan memang ada di teks karangan itu', async () => {
  const q = soalAsli({ teks: KARANGAN, pembahasan: 'الزكاة تجب على كل غني في كل شهر مرتين', sumberUrl: 'https://shamela.ws/book/1/2' });
  const db = fakeDbButa({ 'soal/s1': q });
  assert.equal(alasanPerluCatatan(q, SEPAKAT).length, 0); // gerbang kutipan saja tidak menangkapnya
  const arg = { id: 's1', uid: 'u_editor', nama: 'E', role: 'editor', ambilSumber: ambilHalaman(HALAMAN) };
  await assert.rejects(() => setujui(db, { serverTimestamp: () => 'TS' }, arg), (e) => e.code === 'ALASAN_WAJIB' && /halaman sumber/.test(e.message));
  assert.equal(db.data['soal/s1'].status, 'pending');
  const r = await setujui(db, { serverTimestamp: () => 'TS' }, { ...arg, catatan: 'teks dari kitab cetak, bukan halaman ini' });
  assert.equal(r.sumber, 'tidak_cocok'); assert.equal(r.dengan_catatan, true); assert.equal(db.data['soal/s1'].status, 'approved');
});

test('setujui: teks asli dengan sumber cocok disetujui tanpa catatan dan hasilnya melapor sumber "cocok"', async () => {
  const db = fakeDbButa({ 'soal/s1': soalAsli({ sumberUrl: 'https://shamela.ws/book/1/2' }) });
  const r = await setujui(db, { serverTimestamp: () => 'TS' }, { id: 's1', uid: 'u_editor', nama: 'E', role: 'editor', ambilSumber: ambilHalaman(HALAMAN) });
  assert.equal(r.sumber, 'cocok'); assert.equal(r.dengan_catatan, false);
});

test('setujui: SUMBER_WAJIB mewajibkan alasan untuk soal tanpa tautan sumber; bawaan tidak', async () => {
  const arg = { id: 's1', uid: 'u_editor', nama: 'E', role: 'editor' };
  const FV = { serverTimestamp: () => 'TS' };
  await setujui(fakeDbButa({ 'soal/s1': soalAsli() }), FV, arg); // bawaan: lolos
  const db = fakeDbButa({ 'soal/s1': soalAsli() });
  await assert.rejects(() => setujui(db, FV, { ...arg, sumberWajib: true }), (e) => e.code === 'ALASAN_WAJIB');
  assert.equal((await setujui(db, FV, { ...arg, sumberWajib: true, catatan: 'dari foto kitab' })).sumber, 'tanpa_sumber');
});

test('setujui: teks atau sumber berubah selama pemeriksaan sumber = 409, tidak disetujui', async () => {
  const db = fakeDb({ 'soal/s1': soalAsli({ sumberUrl: 'https://shamela.ws/book/1/2' }) });
  const ambilSambilDiubah = async () => { db.data['soal/s1'].teks = KARANGAN; return { teks: HALAMAN, terpotong: false }; };
  await assert.rejects(() => setujui(db, { serverTimestamp: () => 'TS' }, { id: 's1', uid: 'u_editor', nama: 'E', role: 'editor', ambilSumber: ambilSambilDiubah }), (e) => e.code === 'SOAL_BERUBAH');
  assert.equal(db.data['soal/s1'].status, 'pending');
});

/* ---------------- alur editor bertahap lewat handler API (autentikasi, penugasan tahap, pengaturan admin) ---------------- */
const ALUR_DOK = { 'config/alur': { alur: { aktif: true, standar: 1, perMapel: { Fiqih: 3 } } } };
const EDITOR_DOK = { 'users/u_e1': { role: 'editor', tahapEditor: [1] }, 'users/u_e2': { role: 'editor', tahapEditor: [2] }, 'users/u_e3': { role: 'editor', tahapEditor: [3] } };

test('alur bertahap via API: tahap ditegakkan, revisi lewat server mencatat tahap berikut, meloloskan ke tahap berikut', async () => {
  const db = pasang({ ...ALUR_DOK, ...EDITOR_DOK, 'soal/s1': soalAsli({ mapel: 'Fiqih' }) });
  try {
    let r = await jalan('tok_e2', { aksi: 'revisi', id: 's1', catatan: 'x' });
    assert.equal(r.code, 403); assert.equal(r.body.error.code, 'BUKAN_TAHAPMU');
    r = await jalan('tok_e1', { aksi: 'revisi', id: 's1', catatan: '   ' });
    assert.equal(r.code, 422); assert.equal(r.body.error.code, 'CATATAN_WAJIB');
    r = await jalan('tok_e1', { aksi: 'revisi', id: 's1', catatan: 'perbaiki kunci' });
    assert.equal(r.code, 200);
    assert.deepEqual([db.data['soal/s1'].status, db.data['soal/s1'].tahap, db.data['soal/s1'].catatan], ['revision', 2, 'perbaiki kunci']);
    db.data['soal/s1'].status = 'pending'; // penyusun mengirim ulang
    r = await jalan('tok_e1', { aksi: 'setujui', id: 's1' });
    assert.equal(r.code, 403); assert.equal(r.body.error.code, 'BUKAN_TAHAPMU'); // editor 1 tidak bisa meninjau tahap 2
    r = await jalan('tok_e2', { aksi: 'setujui', id: 's1' });
    assert.equal(r.code, 200); assert.deepEqual([r.body.lanjut, r.body.tahap, r.body.total], [true, 3, 3]);
    assert.equal(db.data['soal/s1'].status, 'pending');
    r = await jalan('tok_e3', { aksi: 'setujui', id: 's1' });
    assert.equal(r.code, 200); assert.equal(db.data['soal/s1'].status, 'approved');
  } finally { __setFirebaseForTest(null); invalidateAlur(); }
});

test('alur bertahap via API: penyusun tidak bisa meminta revisi; mapel lain (satu tahap) tetap boleh editor mana pun', async () => {
  const db = pasang({ ...ALUR_DOK, ...EDITOR_DOK, 'soal/s1': soalAsli({ mapel: 'Fiqih' }), 'soal/s2': soalAsli({ mapel: 'Tauhid' }) });
  try {
    let r = await jalan('tok_penyusun2', { aksi: 'revisi', id: 's1', catatan: 'x' });
    assert.equal(r.code, 403);
    r = await jalan('tok_e3', { aksi: 'setujui', id: 's2' });
    assert.equal(r.code, 200); assert.equal(db.data['soal/s2'].status, 'approved');
    assert.ok(!('tahap' in db.data['soal/s2'])); // mapel satu tahap: tidak ada jejak tahap
  } finally { __setFirebaseForTest(null); invalidateAlur(); }
});

test('alur bertahap via API: pengaturan alur tidak terbaca = ditolak (503), bukan diam-diam melonggarkan pemeriksaan', async () => {
  const db = pasang({ ...ALUR_DOK, ...EDITOR_DOK, 'soal/s1': soalAsli({ mapel: 'Fiqih' }) });
  const asli = db.doc;
  db.doc = (p) => (p === 'config/alur' ? { get: async () => { throw new Error('firestore down'); } } : asli(p));
  try {
    const r = await jalan('tok_e3', { aksi: 'setujui', id: 's1' });
    assert.equal(r.code, 503); assert.equal(r.body.error.code, 'ALUR_TIDAK_TERBACA');
    assert.equal(db.data['soal/s1'].status, 'pending');
  } finally { __setFirebaseForTest(null); invalidateAlur(); }
});

test('app-config: admin menyimpan alur (dinormalkan), non-admin ditolak, semua pengguna aktif membacanya lewat "baca"', async () => {
  const db = pasang({ ...EDITOR_DOK });
  const panggil = async (tok, body) => { const r = mkRes(); await appConfigHandler(req(tok, body), r); return r; };
  try {
    let r = await panggil('tok_e1', { aksi: 'alursimpan', alur: { aktif: true } });
    assert.equal(r.code, 403);
    r = await panggil('tok_admin', { aksi: 'alursimpan', alur: { aktif: true, standar: 9, perMapel: { Fiqih: 3, Nahwu: 7 } } });
    assert.equal(r.code, 200); assert.deepEqual(r.body.alur, { aktif: true, standar: 1, perMapel: { Fiqih: 3 } });
    assert.deepEqual(db.data['config/alur'].alur, { aktif: true, standar: 1, perMapel: { Fiqih: 3 } });
    r = await panggil('tok_e1', { aksi: 'baca' });
    assert.equal(r.code, 200); assert.deepEqual(r.body.alur, { aktif: true, standar: 1, perMapel: { Fiqih: 3 } });
    assert.ok(r.body.config && Array.isArray(r.body.config.mapel)); // konfigurasi utama tetap ikut
  } finally { __setFirebaseForTest(null); invalidateAlur(); }
});

test('klien: revisi dan persetujuan lewat server; tidak ada lagi tulis status revision langsung dari klien', async () => {
  const { readFileSync } = await import('node:fs');
  const app = sumberWeb + readFileSync(new URL('../web/AdminKonfigurasi.jsx', import.meta.url), 'utf8'); // tab admin dipisah ke berkas sendiri (lazy-load)
  assert.match(app, /aksi: 'revisi', id, catatan: note/);
  assert.match(app, /aksi: 'alursimpan'/);
  assert.doesNotMatch(app, /col\.doc\(id\)\.update\(\{ status, catatan: note/);
});

test('api/backup bersihriwayat: hanya admin; pindai tidak menghapus; hapus=true menghapus riwayat yatim saja', async () => {
  const { default: backupHandler } = await import('../src/rute/backup.js');
  const db = pasang({ ...EDITOR_DOK, 'soal/ada': soalAsli(), 'soal/ada/riwayat/r1': { snapshot: {}, oleh: 'u', namaOleh: 'n', at: 1 }, 'soal/hilang/riwayat/r1': { snapshot: {}, oleh: 'u', namaOleh: 'n', at: 1 } });
  const panggil = async (tok, body) => { const r = mkRes(); await backupHandler(req(tok, body), r); return r; };
  try {
    let r = await panggil('tok_e1', { aksi: 'bersihriwayat', hapus: true });
    assert.equal(r.code, 403); assert.ok('soal/hilang/riwayat/r1' in db.data);
    r = await panggil('tok_admin', { aksi: 'bersihriwayat' });
    assert.equal(r.code, 200); assert.deepEqual([r.body.riwayatYatim, r.body.dihapus], [1, 0]); assert.ok('soal/hilang/riwayat/r1' in db.data);
    r = await panggil('tok_admin', { aksi: 'bersihriwayat', hapus: 'true' }); // bukan boolean true: tidak menghapus
    assert.equal(r.body.dihapus, 0);
    r = await panggil('tok_admin', { aksi: 'bersihriwayat', hapus: true });
    assert.equal(r.body.dihapus, 1); assert.ok(!('soal/hilang/riwayat/r1' in db.data)); assert.ok('soal/ada/riwayat/r1' in db.data);
  } finally { __setFirebaseForTest(null); invalidateAlur(); }
});
