# GarDev RPZ 2.6.9 · Distribusi dan pemulihan

## Urutan upgrade

Terbitkan indeks schema 3 sebelum meningkatkan klien. Klien lama dapat mengabaikan kolom tambahan. Klien baru yang memakai signedIndex menolak indeks lama. Fork perlu menyediakan ketiga kanal, kunci sendiri dan waktu sistem yang sinkron. Instalasi tanpa signedIndex tidak mendapatkan pemeriksaan ini.

Gunakan checkout bersih LF dan ID commit lengkap dari sumber tepercaya yang terpisah. Periksa program verifikasi terlebih dahulu. Perintah berikut membandingkan berkas instalasi byte demi byte dengan objek Git, mendeteksi masukan tak terdaftar dan menghasilkan inventaris CycloneDX berisi hash berkas dan versi paket Debian yang terdeteksi. Inventaris tidak menjamin keaslian checkout atau mencakup semua dependensi transitif.

```bash
node bin/verify-install.cjs "$TRUSTED_COMMIT" > ../gardev.cdx.json && sudo bash install.sh --upgrade
sudo gardev-rpz update --dry-run
sudo gardev-rpz status
```

Pada Windows perbedaan CRLF juga akan ditolak. Gunakan checkout LF terpisah. Simpan cadangan kode, konfigurasi, indeks lokal dan checkpoint di lokasi yang dibatasi aksesnya. Pastikan jam server benar dan fingerprint kunci cocok dengan catatan operator. Upgrade tidak mengubah pilihan signedIndex pada instalasi lama.

## Penerimaan metadata

Indeks memuat schema, repository, issued, expires dan tag, published serta checksum SHA-256 manifest per kanal. Waktu dalam detik Unix. Klien memeriksa tanda tangan Ed25519 dengan kunci terpasang, masa berlaku maksimum 24 jam, toleransi masa depan 300 detik, usia rilis maksimum dua jam untuk Threats dan 24 jam untuk kanal lain. Pemeriksaan isi dan usia feed yang sudah ada tetap berlaku.

Klien menyimpan .verified-regular.json atau .verified-base.json dan .verified-threats.json dalam direktori data. Masing-masing menyimpan batas versi tertinggi yang lolos validasi. Indeks identik boleh diverifikasi ulang tanpa memajukan waktu penerbitannya. Penurunan waktu indeks, waktu publikasi atau serial, perubahan manifest pada tag yang sama dan payload berbeda pada waktu penerbitan yang sama ditolak. Preview tidak menulis checkpoint. Checkpoint dicatat setelah validasi data sebelum aktivasi. Kegagalan aktivasi dapat menyisakan checkpoint yang lebih baru daripada zona aktif. Coba ulang kandidat identik yang valid atau rilis lebih baru. Pemulihan zona tidak menurunkan batas tersebut.

Pada penggunaan pertama belum tersedia riwayat lokal. Indeks bertanda tangan yang masih berlaku dapat diterima dalam jendela usia dan serial yang diizinkan. Perangkat dengan akses tulis ke direktori data dapat merusak atau menghapus checkpoint. Lindungi direktori dan backup secara terpisah. Jangan menghapus checkpoint untuk mengatasi jam salah, mirror tertinggal atau kegagalan update. Pantau gardev_index_issued_seconds dan gardev_index_expires_seconds dari watch untuk tiap kanal split setelah checkpoint pertama.

## Mirror

```bash
node bin/audit-mirror.cjs
bash test/mirror-lab.sh
```

Audit membandingkan indeks GitHub Releases dan Pages, memeriksa metadata dan mengunduh hanya arsip yang diizinkan oleh kebijakan mirror. URL HTTPS dengan garis miring akhir dapat diberikan sebagai argumen untuk server lain. Bila publikasi baru sedang berlangsung, ulangi setelah workflow mirror selesai. Lab hanya melayani fixture lewat loopback TLS dengan kunci sementara. Tidak ada target publik tambahan. Pages bersifat parsial. Ketiadaan salah satu aset wajib menghentikan update bila cache juga tidak tersedia.

## Kunci dan pemulihan

Publisher resmi memerlukan GARDEV_SIGNING_KEY_V2. Selama transisi, GARDEV_SIGNING_KEY juga menandatangani indeks untuk klien lama. Fork satu kunci tetap dapat memakai GARDEV_SIGNING_KEY dan release.pem sendiri. Uji mode satu kunci, dua kunci, penghentian dan kegagalan penandatanganan melalui node test/signer.cjs.

Sebelum menghentikan kunci lama, inventarisasi klien, konfirmasi fingerprint kunci generasi kedua, uji fallback dan siapkan prosedur pemulihan. Variabel Actions GARDEV_RETIRE_LEGACY bernilai 1 menghentikan tanda tangan lama pada penerbitan berikutnya. Klien yang hanya memiliki kunci lama akan gagal memperbarui data. Jangan menghapus secret selama migrasi. Bila hanya terjadi kesalahan kompatibilitas dan kunci lama tetap aman, pulihkan mode dua tanda tangan melalui penerbitan baru. Jika ada dugaan kompromi, hentikan publisher, cabut akses terkait, pertahankan zona sehat, verifikasi ulang sumber, lalu distribusikan kunci pengganti dan batas versi yang sudah diperiksa melalui jalur independen. Jangan menggunakan bukti transisi dari kunci yang dicurigai sebagai satu-satunya dasar kepercayaan.

Jika publisher gagal, periksa workflow, jam, checksum dan ketersediaan aset. Perbaiki penyebab lalu terbitkan indeks baru yang lengkap. Rilis lama yang kedaluwarsa tidak boleh diaktifkan kembali dengan memundurkan jam. Jalankan dry-run dan tinjau hasil sebelum penerapan.
