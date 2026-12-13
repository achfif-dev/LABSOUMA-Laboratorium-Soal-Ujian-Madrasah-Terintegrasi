// Melanjutkan Paket Dauri yang sudah tersimpan di Bank Soal tetapi belum lengkap. Logika murni (tanpa DOM/jaringan).
import { dauriSah, bagianDari } from './naskah.js';
import { pecahPembahasan } from './paket.js';

/** Butir bank yang boleh disunting dari Paket Dauri: Draft milik sendiri. Lainnya hanya dihitung (terkunci). */
const bisaUbah = (q, uid) => q.status === 'draft' && q.authorUid === uid;

/**
 * Dokumen soal satu paket -> rekaman draf 'paketDauri' (dibaca PaketDauri saat tab dibuka).
 * Materi dibangun ulang dari teks segmen yang tersimpan di tiap butir; bagian kitab yang belum menghasilkan butir tidak ikut.
 */
export function rekamLanjutan(docs, uid) {
  const soal = (docs || []).filter((q) => q && q.paket && bagianDari(q)).sort((a, b) => (a.urut || 999) - (b.urut || 999));
  if (!soal.length) return null;
  const q0 = soal[0];
  const segs = []; const idx = new Map(); const foto = [];
  const hasil = soal.map((q) => {
    const teks = String(q.teks || '');
    let si = idx.get(teks);
    if (si === undefined) {
      si = segs.length; segs.push(teks); idx.set(teks, si);
      if (teks.trim()) foto.push({ id: `draf-${si}`, nama: `Teks dari draf (bagian ${foto.length + 1})`, teks, hal: String(q.hal || ''), kualitas: 'tersimpan', ragu: [] });
    }
    const kutipan = pecahPembahasan(q.pembahasan).kutipan;
    return {
      uid: `bank-${q.id}`, bankId: q.id, terkunci: !bisaUbah(q, uid), bagian: bagianDari(q),
      soal: { bentuk: q.bentuk || 'pilgan', level: q.level, stimulus: q.stimulus || '', pertanyaan: q.pertanyaan || '', opsi: { ...(q.opsi || {}) }, kunci: q.kunci || '', jawaban: q.jawaban || '', rubrik: '', pembahasan: q.pembahasan || '', indikator: q.indikator || '' },
      si, segmenHal: String(q.hal || ''), kutipanStatus: kutipan ? 'cocok' : 'kosong', sikap: null, catatan: [], model: (q.ai && q.ai.model) || '', diedit: false,
    };
  });
  const tautan = {};
  for (const k of ['bab', 'kitabId', 'halId', 'halIdAkhir']) if (q0[k]) tautan[k] = q0[k];
  return {
    dawr: dauriSah(q0.dawr), tingkat: q0.tingkat, mapel: q0.mapel, kelas: q0.kelas || '', periode: q0.periode || '', nama: q0.nama || '', juz: q0.juz || '', bab: q0.bab || '',
    halMulai: '', fokus: '', teks: '', perpus: [], foto, segs, hasil,
    lanjut: { id: q0.paket, cakupan: q0.cakupan || '', tautan },
  };
}
