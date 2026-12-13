# Audit dan pembaruan pratinjau Paket Dauri (13 Des 2026)

Cakupan: tab Susun > Paket Dauri (`web/PaketDauri.jsx`), naskah IMDA (`web/lib/naskah.js`, `web/lib/naskahDocx.js`). Dibaca lewat kode; belum dicoba di peramban atau HP.

## Temuan

| # | Temuan | Keyakinan |
|---|---|---|
| 1 | Hasil paket tampil sebagai daftar kartu: opsi huruf Latin A/B/C, tanpa kop, tanpa judul bagian Arab, tanpa total nilai. Tidak menyerupai naskah. | Pasti |
| 2 | Menyunting hanya bisa satu butir lewat formulir terpisah (`EditButirPaket`) dan tombol Terapkan. Tidak ada suntingan langsung. | Pasti |
| 3 | Tampilan di aplikasi (teks Latin) berbeda dari berkas Word, karena Word ditulis Pegon bila opsi Pegon menyala (bawaan). Tidak ada konversi Pegon ke Latin, jadi menyunting langsung pada tampilan Pegon tidak mungkin tanpa merusak data sumber. | Pasti |
| 4 | `pulihPaket` (pemulihan draf setelah muat ulang) hanya memulihkan bidang yang dikenal; `segmen`, `spek`, `faktaDasar`, `alasanPengecoh` tidak ikut. Akibat: panel "Dasar butir (satu fakta)" hilang sesudah muat ulang. Dampak ke "Lanjutkan sisa" belum diperiksa. | Pasti (hilangnya bidang); Perkiraan (dampak lanjutan) |
| 5 | `PaketDauri` diimpor statis di `App.jsx`, bukan dimuat malas. Pembaruan ini menambah bundel awal sekitar 14 KB (1.092 menjadi 1.107 KB; gzip 341 menjadi 347 KB), masih di bawah batas peringatan 1.200 KB. | Pasti |
| 6 | Lint lama di `PaketDauri.jsx`: `bobot` tidak terpakai dan satu peringatan dependensi `useEffect`. Tidak diubah. | Pasti |

## Yang diubah

- `web/PratinjauNaskah.jsx` (baru): halaman naskah kanan-ke-kiri meniru `naskahDocx.js` (kop, judul bagian, "no- ( ) soal (أ- ب- ج-)", isian bertitik, uraian bergaris, nomor kosong, total nilai). Teks soal, opsi, dan jawaban bisa diketik langsung; ketuk huruf opsi untuk mengganti kunci; saklar "Tampilkan kunci (merah)".
- `web/lib/pratinjauNaskah.js` (baru, murni): `terapkanSuntingan`, `galatButir`, `bersihkanSuntingan`, `opsiTampil`.
- `web/PaketDauri.jsx`: saklar tampilan "Pratinjau Word (bisa disunting)" / "Daftar butir" (tampilan lama tetap ada); `ubahLangsung`, `peringatanButir`, `metaNaskah`. Pensil di pratinjau membuka formulir rinci yang sama.
- `test/pratinjauNaskah.test.js` (baru): 6 tes. Seluruh suite: 1.353 tes, 1.352 lulus, 0 gagal, 1 dilewati. Lint: 0 error. Build lolos.

## Keputusan desain

- Ketikan masuk ke butir saat kursor keluar (blur), bukan tiap huruf, supaya kursor tidak melompat pada keyboard HP/Arab. Enter = selesai, Esc = batal, tempel selalu teks polos satu baris.
- Suntingan tidak pernah ditolak diam-diam. Nilai kosong atau melanggar aturan tetap masuk, ditandai merah di bawah nomor, dan `simpan()` tetap memblokir butir yang belum layak.
- Kutipan kitab, pembahasan, dan indikator tidak disunting langsung: kutipan harus dicocokkan ke teks sumber, dan kutipan tak cocok dibuang. Tetap lewat ikon pensil.

## Belum dikerjakan / risiko

- Belum diuji di peramban nyata atau HP (contentEditable dengan keyboard Gboard Arab/IME, pilih teks panjang, gulir). Tes hanya logika murni dan render server. Coba di HP sebelum dipakai editor.
- Pratinjau Pegon (sama persis dengan Word) belum ada; butuh memuat mesin Pegon 270 KB dan hanya bisa baca-saja.
- Memuat malas `PaketDauri` untuk menurunkan bundel awal.
