# Skema database kitab (v2; impor sudah ada di kode, belum dicoba di Firestore sungguhan)

Revisi 29 Okt 2026 setelah dua berkas ekspor Syamilah nyata dibedah (Fathul Mu'in, 673 halaman; Fathul Qarib, 329 halaman).
Parser: `web/lib/syamilah.js` (dipakai browser dan server lewat `src/syamilah.js`), tes: `test/syamilah.test.js`,
pemeriksa tanpa menulis ke database: `node scripts/periksa-syamilah.mjs berkas.txt [seq]`.

## Yang berubah dari v1 dan alasannya

| v1 | v2 | Bukti dari berkas nyata |
|---|---|---|
| ID halaman `j01h00045` (juz+nomor cetak) | `p00045` = **urutan** halaman di berkas (`seq`) | Fathul Mu'in punya 32 nomor kembar dan 2 nomor mundur (91,91 ; 332,239,333 ; 534,523,534). Dengan ID v1, 34 halaman menimpa halaman lain tanpa error |
| `halEstimasi`, pembagian per jumlah karakter bila tanpa penanda | dihapus; berkas tanpa penanda ditolak (`TANPA_PENANDA`) | Kedua berkas punya penanda `(ص: N)` di tiap halaman. Tebakan tidak diperlukan |
| teks satu blok | `teks` + `batasMatn` (angka atau `null`) | Fathul Mu'in memisah matn (atas) dan syarah (bawah) dengan baris tatwil `ـ`. Satu string + satu angka, tanpa menggandakan simpanan |
| perkiraan 5 KB/halaman | rata-rata nyata sekitar 1,5 KB, terbesar 2,2 KB | 673 halaman = 990 KB; 329 halaman = 403 KB |
| catatan kaki dibuang "bila ada" | blok catatan kaki dan rujukan takhrij dibuang otomatis, dihitung di laporan | 115 halaman Mu'in dan 2 halaman Qarib punya catatan kaki; 170 rujukan `[البخاري رقم: …]` |

## Struktur

```
kitab/{kitabId}                  metadata (satu dokumen)
kitab/{kitabId}/daftar/isi       daftar isi (satu dokumen, satu bacaan)
kitab/{kitabId}/halaman/{halId}  satu dokumen per halaman, halId = p + seq 5 digit
kitab/{kitabId}/koreksi/{id}     arsip koreksi teks (hanya tambah, hanya server): seq, teksLama, teksBaru, oleh, at, catatan
kitab_ringkas/daftar             ringkasan daftar kitab aktif untuk pemilih (satu dokumen; hanya Admin SDK; dibatalkan saat impor, otoritas, aktif; lihat src/daftarKitab.js)
kitab/{kitabId}/cari/{cNNNNN}    indeks pencarian teks: potongan <= 250 ribu karakter teks normal; cari/meta = status indeks
soal/{id}                        field opsional baru: kitabId, halId
```

### `kitab/{kitabId}`
`judul`, `judulLatin` (diisi admin; dipakai sebagai nama kitab di soal), `pengarang`, `wafatH`, `fan`, `mazhab`,
`edisi {penerbit, muhaqqiq, cetakan}`, `jumlahHalaman`, `jumlahJuz`, `penomoranSesuaiCetak`,
`bentukMatn` (`pemisah-tatwil` | `tanpa-pemisah`), `bahasa` (`ar` | `id` | `jv` | `su` | `ms` | `en` | `lain`; kitab lama tanpa bidang ini = `ar`), `aksara` (`arab` | `latin` | `lain`; menentukan arah tampilan; kitab lama = `arab`), `berharakat`, `hakCipta {status, catatan}`,
`sumber {jenis, pengunggah, tanggalSyamilah}`, `formatParser`, `revisi`, `aktif`, `dibuatOleh`, `dibuatAt`.

### `halaman/{halId}`
| Field | Keterangan |
|---|---|
| `seq` | urutan 1..N, kunci sebenarnya |
| `juz`, `hal` | label cetak. **Bukan unik** |
| `teks` | Arab bersih (tanpa ZWNJ, catatan kaki, rujukan takhrij, baris pengisi). Maks 12.000, terbesar nyata 1.160 |
| `batasMatn` | `null` = tidak diketahui. Angka = panjang bagian matn; `teks.slice(0, batasMatn)` matn, sisanya syarah |
| `bab` | judul bab/fasal aktif sampai halaman ini |
| `potongan` | `{ ke, dari }`, hanya bila halaman cetak terlalu panjang dan dipecah: bagian ke-`ke` dari `dari`. `hal` sama untuk semua bagian, `seq` berbeda |
| `nomorAnomali` | `duplikat` / `mundur` / `lompat`, hanya bila ada. Untuk ditampilkan sebagai peringatan, bukan galat |

### `daftar/isi`
`{ entri: [{ judul, level, juz, hal, seq }], jumlah, revisi }`. Level 1 = مقدمة/مدخل/كتاب, 2 = باب, 3 = فصل, 4 = sub-judul bertanda "•" (Fathul Qarib).
Nyata: Mu'in 70 entri, Qarib 210 entri, sekitar 6 KB.

### `soal/{id}`
Tambah `kitabId` (maks 100) dan `halId` (maks 20), opsional. `teks`, `nama`, `juz`, `hal` tetap disalin ke soal
(soal yang sudah disetujui tidak berubah bila teks kitab dikoreksi).
Bila bab melintasi beberapa halaman, UI harus menggabungkan halaman terpilih dan menolak bila lebih dari `MAX_TEKS` (6.000).

## Format berkas yang dikenali (pintu masuk: `web/lib/dokumenKitab.js`)
| Format | Pembagi halaman | Parser |
|---|---|---|
| `.txt` ekspor Syamilah | baris berakhiran `(ص: N)` | `syamilah.js` |
| `.docx` ekspor Syamilah, atau `.txt`/`.docx` lain | penanda sisip `[ص N]` di awal halaman, boleh di tengah kalimat | `penandaSisip.js` (+ `docx.js`, pembaca Word tanpa dependensi) |

**Halaman panjang** (`web/lib/pecahHalaman.js`): halaman cetak > 6.000 karakter (batas Penyusunan Soal) dan <= 30.000 dipecah otomatis di batas baris/kalimat menjadi bagian berukuran seimbang; nomor cetak tetap.
Halaman > 30.000 karakter tidak dipecah dan menghalangi impor: hampir pasti penanda halaman hilang atau indeks kitab menempel di halaman terakhir. Pratinjau menyebut nomor halaman dan panjangnya.

Berkas **tanpa** penanda halaman (mis. hasil convert PDF biasa) tetap ditolak dengan petunjuk format: membagi halaman dengan menebak membuat rujukan halaman salah.
Bila mengonversi PDF ke Word memakai AI, minta penanda `[ص N]` ditulis di awal setiap halaman sesuai nomor cetak.
Dasar rancangan format `[ص N]`: Hasyiyah ad-Dasuqi 'ala Umm al-Barahin (.docx, Syamilah #8703): 261 halaman (hal. 5-265), 51 judul, 233 label lapisan dibuang.
Pada kitab berlapis (syarah + hasyiyah) label pemisah lapisan dibuang dan teks dibiarkan mengalir (`batasMatn: null`), karena kalimat hasyiyah melintasi label.
`sumber.jenis`: `syamilah-txt` | `syamilah-docx` | `teks-penanda` | `pdf` | `pdf-ocr` (PDF yang sebagian/seluruh halamannya dibaca OCR AI; kitab memuat `ocrHalaman`, halaman memuat `ocr: true`) | `epub` | `html` | `json` | `teks-virtual`; `sumber.rujukan` memuat "Syamilah #id" bila terbaca.

## Tabel dan bagan di dalam halaman (`web/lib/strukturTeks.js`, `web/StrukturTeks.jsx`)
Skema halaman tidak berubah: `teks` tetap satu string. Tabel berkolom dan bagan (kotak + garis, mis. pohon klasifikasi) ditulis sebagai blok bertanda yang tetap terbaca bila tidak digambar:

```
⟦tabel⟧                          ⟦bagan⟧
sel │ ⟨k2⟩sel gabung kolom         teks kotak 1
⟨b2⟩sel gabung baris │ sel         teks kotak 2 ¶ baris kedua dalam kotak
⟨⟩                               ⟦peta 1000x640 k:x,y,w,h;... g:x1,y1,x2,y2;...⟧
⟦/tabel⟧                         ⟦/bagan⟧
```
- Sumber: `.docx` (`web/lib/docx.js`). Tabel yang BUKAN bait (kolom 4+, sel gabung, satu kolom banyak baris, dua kolom berlabel pendek atau "istilah : contoh") menjadi blok tabel. Bait (nazham; sel tengah pendek tanpa huruf, mis. ۞ atau *, atau dua sel panjang) tetap satu baris seperti sebelumnya. Grup bentuk Word (`wpg`) dengan >= 2 kotak bertulisan menjadi blok bagan (transformasi grup bersarang dan flip garis diterapkan; konektor siku dihampiri tiga ruas lurus; rotasi tidak dibaca). Kotak teks tunggal menjadi paragraf biasa. Teks yang meluap keluar kotak (sesudah >= 3 paragraf kosong) dibuang.
- Pembaca (`PembacaKitab.jsx`) menggambar blok sebagai `<table>` dan kotak+SVG; halaman tanpa blok memakai jalur lama. Pencarian menyorot teks di dalam sel/kotak. Tabel dan bagan yang lebih lebar dari layar bisa digeser ke samping.
- Konsumen yang butuh teks bersih memakai `teksPolos()` (tanpa penanda dan geometri): indeks pencarian (`bangunPotongan`), salinan, kiriman ke Penyusunan Soal/Paket Dauri, telaah AI, dan pemeriksa rujukan. Sel tabel menjadi `a | b`, paragraf dalam sel/kotak menjadi `x / y`.
- Pemecah halaman panjang (`pecahHalaman.js`) tidak memotong di dalam blok; blok tidak dihitung sebagai judul bab.
- Blok rusak (tak tertutup, jumlah kotak tak cocok dengan peta) dibaca sebagai teks biasa. Kitab yang SUDAH diimpor tidak berubah; impor ulang ("timpa") diperlukan agar tabel/bagan muncul.
- Batas yang diketahui: tabel di dalam kotak teks diratakan menjadi daftar baris; gambar/foto dan catatan kaki Word tidak dibaca; berkas PDF/EPUB tidak membuat blok (hanya `.docx`).

## Impor (sudah dikodekan: `src/kitabImpor.js`, `api/kitab.js`, `web/KitabImpor.jsx`)
Menu: **Kelola > Perpustakaan** (admin saja).
1. Admin memilih `.txt`; berkas diparse di perangkat (`web/lib/syamilah.js`), lalu tampil pratinjau dan peringatan.
2. `impor-mulai`: server memvalidasi ulang metadata dan daftar isi dari daftar putih, menulis `kitab/{id}` dengan `status: "mengimpor"`, `aktif: false`, dan `daftar/isi` (`{ entri, jumlah, revisi }`).
3. `impor-halaman`: maksimal 100 halaman per panggilan (muatan nyata terbesar 158 KB). ID dokumen harus sama dengan `p`+urutan; klien tidak bisa memilih kunci lain.
4. `impor-selesai`: server menghitung ulang halaman tersimpan. Hanya bila sama dengan `jumlahHalaman`, kitab menjadi `status: "siap"`, `aktif: true`. Bila beda: 409 `KITAB_JUMLAH_BEDA`, kitab tetap tidak aktif.
5. Impor ulang ID yang sama ditolak (409 `KITAB_SUDAH_ADA`) kecuali "timpa". Kitab yang sudah `siap` diimpor ulang BERTAHAP: isi baru ditulis ke ruang baru (`halaman_r{revisi}`, `cari_r{revisi}`, `daftar/isi_r{revisi}`, metadata run di `impor/berjalan`) sementara kitab lama tetap aktif dan terbaca; `impor-selesai` mengalihkan `meta.ruang` dalam SATU penulisan dokumen lalu menghapus ruang lama. Kitab lama (tanpa `ruang`) memakai `halaman`, `cari`, `daftar/isi`. Semua pembaca wajib memakai `koleksiHalaman/koleksiCari/dokDaftarIsi` (src/kitabImpor.js).
6. Impor yang terputus bisa dilanjutkan (`lanjut:true` + `sidik` isi berkas pada `impor-mulai`): server mengembalikan urutan halaman yang sudah tertulis, klien hanya mengirim sisanya. Sidik atau jumlah halaman berbeda ditolak 409 `KITAB_SIDIK_BEDA`.
6. `impor-daftar` dan `impor-aktif` (sembunyikan atau tampilkan kitab yang sudah siap).

Biaya per impor 673 halaman (Fathul Mu'in): 675 tulis (3,4% kuota tulis harian Spark, per angka di atas yang berasal dari ingatan). Dengan "timpa" ditambah 673 baca dan 673 hapus.
Fungsi Vercel tidak bertambah (tetap 11 berkas di `api/`). Pembatas laju impor: 60/menit dan 600/hari per admin.

Tambahan pada `kitab/{id}`: `status` (`mengimpor` | `siap`), `diubahAt`, `diubahOleh`.

## Pencarian teks (sudah dikodekan: `web/lib/cariKitab.js`, `src/kitabCari.js`, panel "Cari teks" di `web/PembacaKitab.jsx`)
Firestore tidak punya pencarian teks penuh, dan membaca ribuan halaman per pencarian menghabiskan kuota. Maka tiap kitab punya indeks sendiri:
- `cari/cNNNNN` = `{ dari, sampai, s:[seq], h:[hal], j:[juz], t:[teks normal], revisi }`. Teks normal = tanpa harakat/tatwil, alif/ya/ta marbutah disatukan, tanda baca jadi spasi (`normalCari`). Potongan dikelompokkan per 100 halaman (sejajar batch impor) lalu dipecah bila melebihi 250 ribu karakter. ID memakai seq pertama, jadi menulis ulang batch yang sama menimpa dokumen yang sama.
- `cari/meta` = `{ versi, revisi, status: "siap"|"membangun", berikutnya?, jumlahGrup?, halaman }`.
- Kitab baru: potongan ditulis dalam batch yang sama dengan halamannya (`impor-halaman`), meta ditulis di `impor-selesai`. Impor ulang (`timpa`) menghapus seluruh `cari/*`.
- Kitab lama (tanpa meta): `perpus-cari` membangun indeks bertahap (anggaran 5,5 detik per panggilan, kemajuan di meta); jawabannya `{ siap:false, kemajuan }` sampai selesai, klien mengulang otomatis.
- `perpus-cari` `{ kitabId, q, mode: "frasa"|"kata", lewati }` -> `{ siap, total, hasil:[{ seq, hal, juz, jumlah, teks, mulai, panjang, ... }], adaLagi, kata, mode, q }`; 50 hasil per panggilan, urut menurut seq. Hasil dibaca dari memori proses bila ada (maks 2 kitab), jadi pencarian berikutnya tidak membaca Firestore.
- Perubahan versi normalisasi: naikkan `VERSI_INDEKS`; indeks lama dibangun ulang otomatis saat pencarian berikutnya.

## Pemilih kitab, bab, halaman (sudah dikodekan: `src/kitabBaca.js`, `web/lib/perpus.js`, `web/PemilihKitab.jsx`)
Muncul di **Penyusunan Soal > Rujukan Kitab** (mode ganti/tambah, maks 6.000 karakter) dan **Paket Dauri > Materi** (mode tambah; tiap halaman jadi sumber sendiri
dengan nomor cetaknya, sehingga rujukan hal. per segmen akurat, mis. "40–44").
- Pembacaan lewat server (`aksi: perpus-daftar | perpus-isi | perpus-halaman`, semua peran pemakai alat termasuk ustadz), bukan Firestore klien: berjalan tanpa menerbitkan aturan.
  Hanya kitab `siap` dan `aktif`. Maksimal 10 halaman per panggilan; klien mengambil jendela 5 halaman dan menyimpannya di memori.
- Mengisi `nama` (memakai ejaan katalog Konfigurasi bila cocok, supaya cakupan materinya berlaku), `juz`, `hal` (rentang terkecil-terbesar), `bab`, `teks`.
  Ganti teks mengosongkan `sumberUrl`; menambahkan halaman dari kitab lain ke teks yang sudah ada meminta konfirmasi.
- Kitab bertatwil (Fathul Mu'in) bisa dipilih bagian: matn + syarah, matn saja, syarah saja.
- Cari menurut nomor cetak. Nomor kembar (mis. 91 di Fathul Mu'in) menampilkan kedua halaman untuk dipilih.
- **`kitabId` dan `halId` belum disimpan di dokumen soal.** `firestore.rules` untuk `soal` memakai `hasOnly(...)`: menambah bidang baru sebelum aturan diterbitkan membuat penyimpanan semua soal ditolak.
  Menyimpannya (supaya soal bisa menautkan balik ke halaman sumber) membutuhkan perubahan aturan dan klien sekaligus; dikerjakan sebagai langkah terpisah.

## Aturan Firestore (draf, belum diuji di emulator)
```
match /kitab/{kid} {
  allow read: if isStaff();
  allow write: if false;
  match /halaman/{hid} { allow read: if isStaff(); allow write: if false; }
  match /daftar/{x}    { allow read: if isStaff(); allow write: if false; }
}
// soal: tambahkan 'kitabId' dan 'halId' ke daftar kunci opsional + validasi string (maks 100 / 20)
```
Pengecualian indeks (halaman.teks, cari.t/s/h/j, teks panjang soal dan riwayat) kini benar-benar ada di `firestore.indexes.json` (bagian 30 di RIWAYAT-AUDIT-DAN-PERUBAHAN.md; sebelumnya hanya tertulis di sini). Dampaknya pada simpanan masih perkiraan.

## Batas yang masih ada
- **Matn Fathul Qarib tidak terpisah** (`batasMatn: null`): matn Abu Syuja' ada di dalam kurung di tengah syarah. Bisa diekstrak dengan aturan kurung, tapi kurung juga dipakai untuk hal lain; belum dikerjakan.
- 7 halaman Mu'in tanpa pemisah (hal. 394, 441, 443, 522, 523, 556, 574): `batasMatn: null`.
- 1 halaman Mu'in (hal. 486) masih memuat penanda catatan kaki menempel ("درهم1"), dan 2 sisa rujukan takhrij yang formatnya tidak lazim.
- Format juz pada penanda berjilid (`ج: 2 ص: 45`?) **tidak terverifikasi**: kedua contoh satu jilid. Parser menebak pola itu. Kirim satu kitab berjilid sebelum dipakai.
- Halaman awal tidak ada di ekspor (Mu'in mulai hal. 31, Qarib hal. 19): itu muqaddimah muhaqqiq, bukan hilangnya data.
- Daftar isi hanya mencakup judul yang ditandai Syamilah. Kelengkapannya terhadap daftar isi cetak tidak bisa diperiksa dari berkas ini.
- **Hak cipta belum diputuskan.** Fathul Qarib berisi tahqiq dan sub-judul editor modern (Bassam al-Jabi). Teks pengarang klasik domain publik; hasil tahqiq bisa dilindungi. Parser membuang catatan kaki dan rujukan takhrij, tapi sub-judul "•" dan tanda baca editor tetap masuk. Status awal `belum-dicek`; saya bukan penasihat hukum.


## Kitab/buku non-Arab (1 November 2026)

- `bahasa` dan `aksara` dipisah: kitab Pegon berbahasa Jawa = `bahasa: jv`, `aksara: arab` (tampil kanan ke kiri). `bahasa: ar` wajib `aksara: arab` (divalidasi server).
- Penanda halaman Latin dikenali selain `[ص N]`: `[hal. N]`, `[hlm N]`, `[halaman N]`, `[h. N]`, `[page N]`, `[p. N]`, juga dengan jilid: `[jilid 2, hal. 5]`. Penanda Latin hanya dipakai bila berkas tidak memuat penanda Arab sama sekali.
- Judul bab Latin: `Bab 3`, `Chapter IV`, `Pasal 2`, `Bagian 1` (harus bernomor) dan `Pendahuluan`, `Kata Pengantar`, `Kesimpulan`, `Lampiran`, `Introduction`, dst. (harus satu baris sendiri).
- Kepala berkas Latin: `Judul:`, `Penulis:`/`Pengarang:`/`Author:`, `Penerbit:`, `Cetakan:`, `Editor:` (huruf besar/kecil bebas).
- Bahasa dan aksara terdeteksi otomatis dari isi (saran), lalu dipilih admin di layar impor. Pemeriksaan mutu memakai aturan huruf Latin untuk kitab Latin; salah pilih (Latin dipilih untuk teks Arab, atau sebaliknya) menghalangi impor.
- Dokumen soal TIDAK menyimpan bahasa (aturan Firestore membatasi kolom soal). Bahasa dikirim ke server saat membuat soal dan dideteksi dari teks sumber (`bahasaOtomatis`).

## Koreksi teks (3 November 2026)
Lihat `docs/RIWAYAT-AUDIT-DAN-PERUBAHAN.md` bagian 14. Bidang baru pada `halaman/{halId}` (semua opsional): `rev` (naik tiap perubahan; dasar deteksi bentrok), `dikoreksi {oleh, nama, at, jumlah}`, `diverifikasi {oleh, nama, at}` (dicocokkan dengan kitab asli).
Pada `kitab/{id}`: `koreksi` (penghitung; ikut kunci simpanan pencarian), `koreksiAt`, `koreksiOleh`. Aksi server: `perpus-koreksi`, `perpus-riwayat` (editor dan admin).

## Penyuntingan daftar isi (7 November 2026)
Lihat `docs/RIWAYAT-AUDIT-DAN-PERUBAHAN.md` bagian 27. Editor dan admin bisa membuat daftar isi yang tidak ada dan memperbaiki yang keliru dari tab Daftar isi di pembaca.
- `daftar/isi[_rN]` mendapat bidang opsional `suntingRev` (naik tiap simpan; dasar deteksi bentrok, 0 = belum pernah disunting), `disuntingOleh`, `disuntingNama`, `disuntingAt`. `entri` tetap `{ judul, level, juz, hal, seq }`; `juz` dan `hal` diisi server dari halaman kitab, klien hanya mengirim `judul`, `level` (1-4), dan `seq`.
- `kitab/{id}/isiRiwayat/{id}`: arsip hanya-tambah, satu dokumen per simpan: `at`, `oleh`, `namaOleh`, `catatan`, `revDari`, `ringkas {tambah, hapus, ubah}`, `jumlahLama`, `jumlahBaru`, `entriLama` (daftar SEBELUM perubahan; `null` bila lebih dari sekitar 600 KB, hanya jumlahnya yang tercatat). Tanpa aturan Firestore sendiri, jadi klien ditolak; dibaca lewat server.
- `kitab/{id}`: `isiDisunting` (penghitung), `isiDisuntingAt`, `isiDisuntingOleh`. Layar impor memperingatkan admin sebelum "timpa" karena suntingan ikut hilang (arsipnya tetap).
- Aksi server (editor dan admin; `src/kitabIsi.js`): `perpus-isi-usul` (usulan dari teks kitab, tidak menulis, batas laju ketat), `perpus-isi-simpan` (mengganti seluruh daftar dalam satu transaksi), `perpus-isi-riwayat` (10 terbaru), dan `perpus-isi-ai` (pemilahan kandidat judul dengan AI per jendela 60 halaman, tidak menulis; masukan `{ kitabId, dari, jumlah?, sebelumnya? }`, keluaran `{ entri, dari, sampai, kandidat, dipanggilAi, ditolak, terpotong }`; batas laju sendiri `LIMIT_ISI_AI_PER_MINUTE` 15 dan `LIMIT_ISI_AI_PER_DAY` 600, tanpa kuota AI per pengguna). `perpus-isi` (baca, semua peran) kini juga mengembalikan `rev`.

## Penyesuaian nomor halaman cetak (15 November 2026)
Lihat `docs/RIWAYAT-AUDIT-DAN-PERUBAHAN.md`, bagian "Penyesuaian nomor halaman cetak". Editor dan admin menyamakan `hal` (dan `juz`) dengan kitab cetak yang dipegang madrasah, dari tombol "Nomor hal." di pembaca kitab.
- Nomor cetak tersalin di empat tempat; satu transaksi menulis semuanya: `halaman/{halId}` (`hal`, `juz`, `nomorAnomali` dihitung ulang), `daftar/isi[_rN]` (`entri[].hal/juz`; `suntingRev` tidak naik), `cari[_rN]/cNNNNN` (larik `h` dan `j`), dan `kitab/{id}` (`nomorDisunting`, `nomorDisuntingAt`, `nomorDisuntingOleh`). `rev` halaman (kunci koreksi teks) tidak naik.
- Bidang baru opsional pada halaman: `nomorOp` (kunci ulangan, supaya permintaan yang diulang tidak menggeser dua kali) dan `nomorDisunting {oleh, nama, at}`.
- `kitab/{id}/nomorRiwayat/{id}`: arsip hanya-tambah, satu dokumen per proses: `at`, `oleh`, `namaOleh`, `jenis` (`satu` | `geser` | `urut` | `pulih`), `dari`, `sampai`, `jumlah`, `parameter`, `catatan`, `op`, `lama` dan `baru` (larik `[seq, hal, juz]` halaman yang berubah), `dipulihkan {oleh, nama, at}` bila sudah dipulihkan. Tanpa aturan Firestore sendiri (klien ditolak); dibaca lewat server.
- Aksi server (editor dan admin; `src/kitabNomor.js`): `perpus-nomor` (satu | geser | urut | pulih; maksimal 250 halaman per proses; `sesuaiCetak: true` khusus admin menghapus peringatan `halamanVirtual`) dan `perpus-nomor-riwayat` (10 terbaru). Batas laju `LIMIT_NOMOR_PER_DAY` (25/hari) dan 10/menit.
- Cache memori pencarian (`src/kitabCari.js`) dan usulan daftar isi (`src/kitabIsi.js`) memakai `nomorDisunting` dalam kuncinya.
- Yang TIDAK ikut berubah: `hal` yang sudah tersalin di dokumen soal (sengaja, lihat bagian `soal/{id}`). Batas materi, tautan soal, dan pemeriksa rujukan memakai `seq`, bukan `hal`, jadi tidak terpengaruh.
- Impor ulang ("timpa") menghapus nomor suntingan; layar impor memperingatkan admin.

## Batas halaman cetak di dalam teks (15 November 2026)
Untuk kitab yang jumlah teks per halaman digitalnya tidak sama dengan per halaman cetak. Penyunting menandai KALIMAT tempat tiap halaman cetak dimulai; admin menerapkannya sehingga satu halaman digital = satu halaman cetak. Aturan: `web/lib/batasCetak.js`; server: `src/kitabBatas.js`; layar: `web/PenandaBatasCetak.jsx` (tombol "Tandai hal. cetak" di kepala halaman pembaca).
- `kitab/{id}/batasCetak/draf`: `tanda` [{seq, off, hal, juz?, awal}] (posisi karakter di teks halaman digital `seq`; `awal` = penjaga posisi bila teks dikoreksi), `rev` (kunci bentrok), `dasar` {revisi, ruang} (draf milik isi kitab yang mana; berbeda = usang), `oleh`, `namaOleh`, `at`. Editor dan admin; tidak mengubah kitab.
- `kitab/{id}/batasRiwayat/{id}`: arsip penerapan (jumlah tanda, halaman lama dan baru, siapa). Hanya tambah; tanpa aturan Firestore sendiri.
- Penerapan (admin) memakai mekanisme impor ulang bertahap: `perpus-batas-mulai` menulis `impor/berjalan` (dengan bidang `batas`: rencana padat, `dasar`, `berikutnya`, `terakhir`) dan daftar isi di ruang baru; `perpus-batas-tulis` menulis satu grup (<= 100 halaman + indeks cari) per panggilan; `impor-selesai` (aksi yang sudah ada) mengalihkan `meta.ruang` dalam satu penulisan lalu menghapus ruang lama. Kitab lama tetap terbaca sampai peralihan.
- Aturan potong: halaman digital sebelum tanda pertama disalin; antara tanda pertama dan terakhir batas halaman digital hilang dan teks dipotong hanya di tanda; tanda terakhir berlaku sampai akhir halaman digitalnya; sesudahnya disalin. Halaman hasil potongan: `batasMatn: null`, tanpa `rev`, `diverifikasi`, `dikoreksi`.
- `seq` BERUBAH sesudah penerapan. Batas materi, paket, dan soal yang menaut ke `seq` lama jadi tidak cocok: terapkan hanya pada kitab yang belum dipakai tautan itu. Penghitung koreksi/suntingan di metadata kembali 0 (seperti impor ulang).
- Judul daftar isi dipindahkan ke halaman hasil yang memuat AWAL halaman digital lamanya (posisi judul di dalam halaman tidak tersimpan), jadi bisa meleset satu halaman cetak; sunting lewat penyunting daftar isi.
- Batas laju: `LIMIT_BATAS_SIMPAN_PER_DAY` (400), `LIMIT_BATAS_TULIS_PER_DAY` (200); `mulai` 10/hari.

## Indeks pencarian lintas kitab (22 November 2026)
Penunjuk kitab untuk Tanya Kitab mode otomatis: dari kata kunci pertanyaan, indeks ini menunjukkan kitab mana di SELURUH perpustakaan yang paling memuatnya. Pencarian halaman yang teliti tetap memakai indeks per kitab (`kitab/{id}/cari`) dan hanya dijalankan pada kitab yang ditunjuk.

- **Koleksi `cariGlobal`** (hanya server; tanpa aturan Firestore = tertutup bagi klien): `_peta` (nomor, status, dan jumlah halaman tiap kitab; `usang` = nomor kitab lama yang dibersihkan pada sapuan; `kunci` = pembangunan yang sedang berjalan; `sapuan` = kemajuan sapuan bucket yang belum selesai) dan `b0000`..`b1023` (bucket kata).
- **Bucket** `{ v, n, d }`: `d` = satu string JSON `{ batang: "no~selisih,selisihxN|no2~..." }` (no = nomor kitab base36, selisih = selisih nomor urut halaman base36, xN = jumlah kemunculan). Satu string, bukan peta Firestore, supaya Firestore tidak membuat indeks untuk tiap kata.
- **Batang kata**: awalan Arab menempel dibuang (و/ف + ب/ل/ك + ال, atau لل) bila sisa >= 3 huruf; satu fungsi (`batang`) untuk indeks dan kueri. Batang yang muncul di > 30% halaman sebuah kitab (min 50 halaman) tidak diindeks (kata umum).
- **Membangun**: menu Perpustakaan > "Indeks pencarian lintas kitab" (admin), aksi `impor-indeks-global`. Satu putaran membangun sampai 3 kitab lalu menyapu bucket sekali; sapuan bisa dilanjutkan antarpanggilan (anggaran 8 detik per panggilan). Kitab baru memakai status `membangun` dan diabaikan pencarian sampai sapuannya selesai. Aman diulang (nomor kitab tetap, segmen lama kitab yang sama dibuang dulu).
- **Kitab yang belum terindeks tidak hilang**: dilaporkan `tidakTerindeks`, dan Tanya Kitab tetap mencarinya lewat pilihan awal (nama kitab, bidang ilmu).
- **Kitab dinonaktifkan** tidak ikut peringkat (disaring menurut daftar kitab aktif). **Isi berubah dengan jumlah halaman berbeda** dianggap belum terindeks lalu dibangun ulang dengan nomor baru.
- **Batas yang jujur**: perubahan isi tanpa perubahan jumlah halaman (koreksi teks, penyesuaian nomor) TIDAK memicu pembangunan ulang; untuk penunjuk kitab selisih itu tidak berarti. Pencarian berbasis kata, bukan makna. Belum diuji di Firestore sungguhan; ukuran dan waktu di bawah berasal dari simulasi data sintetis (sebaran Zipf), bukan teks kitab Anda.
- **Simulasi** (600 halaman x 450 kata per kitab): 15 kitab = 2,5 juta posting, 16,7 MB, bucket rata-rata 16 KB (terbesar 24 KB); 50 kitab = 8,4 juta posting, 53 MB, bucket rata-rata 51 KB (terbesar 78 KB, batas dokumen 879 KB). Satu sapuan penuh = paling banyak 1.024 baca dan 1.024 tulis.
- **Biaya satu pertanyaan**: paling banyak 24 pembacaan bucket (kata kunci unik; sebagian dari memori 5 menit) lalu pencarian per kitab pada paling banyak 4 kitab yang ditunjuk (+ kitab yang belum terindeks, total maksimal 6).

## PDF asli di Cloudinary (29 November 2026)
Panduan: `docs/CLOUDINARY.md`. Kode: `web/lib/cloudinary.js` (bersama), `src/kitabBerkas.js` (server), aksi `impor-berkas` di `src/kitabImpor.js`, rute `/api/cloudinary-client`.
- `kitab/{id}.berkasAsli`: larik (maks 30) bagian, satu per PDF/jilid: `url` (wajib `https://res.cloudinary.com/<cloud kita>/(image|raw)/upload/.../*.pdf`), `publicId`, `resourceType`, `bytes`, `halamanPdf`, `versi`, `nama`,
  `seqAwal` (jumlah halaman kitab sebelum bagian ini), `jumlahSeq`, `halPdfAwal`, `lanjutan` (seq pecahan halaman panjang; tidak punya halaman PDF sendiri), `perkiraan`, `pemetaanBasi`.
  Halaman PDF = `halPdfAwal + (seq - seqAwal - 1) - jumlah(lanjutan <= seq)`.
- Bidang ini tidak ada pada kitab lama (dianggap tanpa PDF). Tidak ada perubahan aturan Firestore: koleksi `kitab` tetap hanya ditulis server.
- `pemetaanBasi` diset saat impor ulang bertahap dan saat penerapan batas halaman cetak (seq berubah). Tautan dipertahankan, nomor halaman tidak dipercaya.
- Ringkasan kitab (`ringkas`, `ringkasMeta`) memuat `berkas` tanpa data pengunggah; cache `kitab_ringkas/daftar` bisa tertinggal sampai 15 menit, dan dibatalkan oleh `impor-berkas`.

