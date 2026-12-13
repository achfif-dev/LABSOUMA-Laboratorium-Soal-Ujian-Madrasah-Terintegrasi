# Audit dan pembaruan tab Export: Pengaturan Naskah Ujian, Penanda per pengguna, pratinjau Word (13 Des 2026)

## Temuan
1. **Pengaturan Naskah Ujian hanya mengikuti filter, bukan soal.** `ExportTab.jsx` menyelaraskan tingkat, kelas, dan mapel hanya saat filter Mapel/Tingkat/Kelas berubah. "Kirim ke Export" sengaja mengosongkan filter (`serahTerima.js`), jadi kop naskah tidak ikut identitas soal yang dikirim.
2. **Penanda satu untuk semua.** Nilai bawaan `(* L@b I *)` di `META_AWAL` dipakai semua akun dan hanya tersimpan sebagai draf perangkat.
3. **Pratinjau naskah tidak mirip Word.** Tab Export hanya menampilkan ringkasan nilai per bagian; `PratinjauNaskah` (bisa disunting) hanya ada di Paket Dauri dan selalu Latin. Bank Soal tidak punya pratinjau naskah.

## Perubahan
- `web/lib/naskahMeta.js`: `identitasSoal`, `tandaIdentitas`, `selaraskanDenganSoal`, `peringatanKeberagaman`. Identitas (tingkat, kelas, mapel, Dauri paket) diambil dari soal terpilih, dengan yang terbanyak dipakai bila tidak seragam. Diterapkan hanya saat identitas soal berubah (`sumberTanda` di draf), sehingga ketikan manual sesudahnya tidak ditimpa.
- `ExportTab.jsx`: memakai fungsi di atas, menampilkan catatan "mengikuti soal yang dipilih" dan peringatan bila soal tidak seragam; Penanda terisi dari akun; pratinjau kertas.
- Penanda per pengguna: `users/{uid}.penanda` (maks 40 huruf). `firestore.rules` mengizinkan penyusun, editor, dan admin mengubah **hanya** field `penanda` akunnya sendiri. Ustadz tetap tidak menyentuh `users`: penandanya disimpan di perangkat (`ProfilCtx.lokasi = 'perangkat'`). Paket Dauri juga memakai Penanda akun.
- `KertasNaskah.jsx` + `lib/halamanKertas.js`: pratinjau hanya-baca bergaya Word (kertas F4 kanan-ke-kiri, kop berlogo, judul bagian, isian bertitik, uraian bergaris, Penanda di kaki tiap halaman, teks Pegon, kunci merah opsional). Dipakai di Export (format Naskah Ujian; format lain ditampilkan di atas kertas putih) dan di Bank Soal lewat `PratinjauBank.jsx` (tombol "Pratinjau Word" per soal, per pilihan, dan per hasil filter).

## Perlu diterbitkan
`firebase deploy --only firestore:rules` (tanpa ini, tombol "Simpan sebagai penanda saya" ditolak server).

## Batas yang diketahui
- Batas halaman di pratinjau hanya perkiraan (Word menentukan sendiri).
- Tes: logika murni, render sisi server, dan pemeriksaan teks aturan Firestore. Aturan belum diuji di emulator dan tampilan belum dilihat di browser sungguhan.
