# Menyunting soal Draft langsung di Pratinjau Word Bank Soal (13 Des 2026)

Cakupan: tab Bank Soal > Pratinjau Word (`web/PratinjauBank.jsx`). Dibaca dan diuji lewat kode; belum dicoba di peramban atau HP.

## Masalah
Pratinjau Word di Bank Soal hanya-baca dan selalu Pegon. Memperbaiki satu kata pada soal Draft berarti keluar ke form Penyusunan. Pegon tidak bisa disunting langsung karena Pegon dibuat mesin dari Latin dan **tidak disimpan** di soal (aplikasi tidak bisa mengubah Pegon kembali ke Latin).

## Yang diubah
- **Kolom Latin (sumber data)** memakai `PratinjauNaskah` yang sama dengan Paket Dauri: pertanyaan, opsi أ ب ج, jawaban isian/uraian, dan kunci bisa diketik langsung. Hanya soal **berstatus Draft** yang boleh diubah pengguna (`canEdit`); soal lain di pratinjau yang sama hanya-baca. Suntingan ditampung dulu dan baru ditulis saat menekan **Simpan N soal** (bukan tiap ketikan, supaya hemat kuota Firestore dan bisa dibuang).
- **Kolom Pegon** tetap tampil (`KertasNaskah`) dan ikut berubah saat Latin diubah. Prop baru `sunting` membuat teks Pegon bisa diketik. Koreksi **tidak mengubah soal**: kata yang berbeda dipasangkan ke kata Latin pada posisi yang sama lalu dimasukkan ke kamus Pegon perangkat (`P.kamus.tambahArab`), sehingga pratinjau dan berkas Word yang dibuat sesudahnya ikut benar. Hasilnya diperiksa ulang; bila mesin masih menulis ejaan lain (aturan imbuhan) pengguna diberi tahu.
- Tampilan "Latin + Pegon" (berdampingan di layar lebar, bertumpuk di HP), "Latin", atau "Pegon".
- Tombol baru "Pratinjau Word (bisa disunting)" pada kartu soal Draft dan pada pita "N soal Draft Anda sesuai filter".
- `App.jsx` `simpanSuntinganBank`: membaca ulang soal dari server, menolak bila statusnya sudah bukan Draft, menulis hanya bidang yang berubah (pertanyaan, opsi, jawaban, kunci) dengan jejak riwayat seperti `commit()`, dan mengosongkan `ai.buta` (uji jawab buta) bila isi berubah, sama dengan form Penyusunan. Tidak ada perubahan `firestore.rules`: bidang dan status yang ditulis sudah diizinkan aturan jalur "penyusun mengubah soalnya sendiri" dan jalur admin.
- `web/lib/suntingBank.js` (baru, murni) dan `test/suntingBank.test.js` (8 tes, lulus).

## Batas yang diketahui
- Koreksi Pegon tersimpan di **perangkat ini** (kamus lokal), bukan otomatis untuk semua pengguna. Editor/admin dapat membagikannya lewat Pegonizer > Kelola kamus tambahan.
- Koreksi hanya untuk ejaan kata. Menambah atau mengurangi kata di kolom Pegon ditolak (itu perubahan isi soal; lakukan di kolom Latin). Jumlah kata Latin dan Pegon harus sama; pada empat kalimat uji dengan mesin asli jumlahnya selalu sama.
- Kutipan kitab, pembahasan, dan indikator tidak bisa disunting di pratinjau; tombol pensil membuka form Penyusunan lengkap (menutup pratinjau).
- Soal Revisi, Pending, dan Approved tidak bisa disunting di sini (aturan Firestore menuntut jalur biasa/server). Kolom Pegon tetap bisa dikoreksi untuk semua soal.
- Belum diuji di peramban/HP (contentEditable dengan keyboard Gboard Arab/IME, gulir, sticky header). Yang diuji: logika murni, render sisi server kedua komponen (jumlah kolom yang bisa disunting per status), dan alur koreksi dengan mesin Pegon asli. `npm test`, `lint`, dan `build` penuh tidak bisa dijalankan di lingkungan ini (dependensi npm tidak terpasang); jalankan sebelum deploy.
