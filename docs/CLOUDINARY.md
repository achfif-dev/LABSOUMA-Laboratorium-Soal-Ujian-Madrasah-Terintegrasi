# Menyimpan PDF asli kitab di Cloudinary (paket gratis)

Teks kitab tetap di Firestore. Berkas PDF aslinya (opsional) disimpan di Cloudinary lewat **upload preset unsigned**, langsung dari browser admin.
Tidak ada API secret di aplikasi, dan PDF tidak lewat fungsi Vercel. Server hanya menyimpan tautannya di `kitab/{id}.berkasAsli`.

## Pengaturan satu kali (sekitar 5 menit)
1. Daftar di cloudinary.com (paket Free, tanpa kartu). Salin **Cloud name** dari Dashboard.
2. **Settings > Upload > Upload presets > Add upload preset**:
   - Signing mode: **Unsigned**
   - Folder: `labsouma-kitab` (disarankan)
   - Allowed formats: `pdf`
   - Use filename / Unique filename: bebas; Overwrite: **off**
3. **Settings > Security**: centang **Allow delivery of PDF and ZIP files** lalu simpan.
   Akun Free memblokir pengiriman PDF secara bawaan; tanpa ini unggahan berhasil tetapi tautan PDF tidak bisa dibuka.
4. Di Vercel (Project Settings > Environment Variables) isi `CLOUDINARY_CLOUD_NAME` dan `CLOUDINARY_UPLOAD_PRESET` (opsional `CLOUDINARY_FOLDER`), lalu redeploy.

## Cara pakai
- **Impor kitab baru dari PDF**: setelah memilih berkas muncul kotak "Simpan juga PDF aslinya". Impor teks berjalan dulu; PDF diunggah sesudahnya. Bila unggahan gagal, kitab tetap siap.
- **Kitab yang sudah ada**: Kelola > Perpustakaan > pada baris kitab, "Unggah PDF" (pemetaan halamannya perkiraan; ditandai tanda tanya di pembaca).
- **Pembaca kitab**: tiap halaman menampilkan "PDF asli hal. N" (tab baru; peramban HP sering mengunduh dan mengabaikan nomor halaman) dan "gambar" (halaman itu dirender Cloudinary menjadi JPG, cocok untuk HP; memakai kredit transformasi).
- **Lepas**: hanya melepas tautan. Berkas di Cloudinary tidak terhapus (unggah unsigned tidak boleh menghapus); hapus manual di Media Library. Aplikasi menampilkan publicId-nya.

## Batas yang perlu diketahui
- Paket Free: berkas maksimal **10 MB** (image dan raw). PDF lebih besar tidak diunggah (teks tetap diimpor). Kompres, atau pecah per jilid dan impor dengan "tambah jilid".
- Kuota gratis Cloudinary berbasis kredit bulanan (penyimpanan, bandwidth, transformasi); cek di Dashboard. Batas dapat berubah, periksa halaman harga Cloudinary.
- Siapa pun yang tahu nama cloud dan preset bisa mengunggah ke akun Anda (keduanya terlihat di jaringan browser admin). Batasi preset: allowed formats `pdf`, folder tetap, overwrite off. Server menolak tautan yang bukan milik cloud Anda.
- Impor ulang ("timpa") atau penerapan batas halaman cetak mengubah urutan halaman: tautan dipertahankan tetapi ditandai "nomor halaman perlu diperbarui" sampai PDF diunggah ulang.
- PDF dengan halaman cetak panjang yang dipecah otomatis dipetakan benar saat diunggah bersama impor; unggahan susulan tidak tahu pecahan itu (perkiraan).
