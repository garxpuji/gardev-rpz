# GarDev RPZ 2.6.8 · Performance & Reliability

## Panduan NOC

Jalankan sebagai administrator pada instalasi Family split raw. Gunakan nama domain saja, tanpa URL atau data pelanggan.

```bash
sudo gardev-rpz health
sudo gardev-rpz doctor
sudo gardev-rpz lookup example.org
sudo gardev-rpz explain example.org
sudo gardev-rpz diff
sudo gardev-rpz sources
sudo gardev-rpz update --dry-run
```

* **health** memeriksa status pembaruan, usia data, marker pemulihan, konflik aturan lokal dan serial aktif pada node ini. Kode keluar 1 menandai temuan. **doctor** juga membaca checksum zona dan indeks serta memeriksa kapasitas. Perintah ini bisa menunggu kunci sinkronisasi.
* **lookup** menampilkan kecocokan pada indeks GarDev. **explain** menyertakan kategori pemilik aturan. Hasil wildcard adalah kandidat. Verifikasi jawaban aktual dengan dig melalui UDP dan TCP, termasuk nama tepat dan anak domain. Bila tidak cocok, penyebab belum teridentifikasi. Konfigurasi target lokal dapat berbeda dari target aktif sebelum sinkronisasi pertama versi ini.
* **diff** membandingkan jumlah, serial dan wildcard dengan cadangan per zona bila tersedia. **sources** membaca metadata sumber yang tersimpan. Selisih serial SOA antarserver dapat terjadi karena waktu kompilasi lokal. Cocokkan serial aktif terhadap state lokal dan bandingkan hash serta rilis antarserver.
* **update --dry-run** memeriksa kanal Base lalu Threats menggunakan direktori sementara, tanpa mengganti zona atau menerapkan perubahan. Sediakan ruang untuk arsip dan hasil pengurutan. Profil tunggal memakai jalur check yang sudah ada dan dapat memperbarui cache unduhan. Perintah diagnosis khusus split memerlukan split.json.
* **status** tetap tersedia pada kedua layout. Installer dan jadwal klien publik tetap independen dari layanan monitoring.

## Pemeriksaan pembaruan split

Klien bertanda tangan tetap memeriksa indeks, checksum metadata, usia dan urutan rilis. Perubahan waktu rilis saja memperbarui metadata setelah verifikasi checksum zona dan daftar nama. Perubahan kategori, aturan lokal, target atau kode pemeriksaan memicu evaluasi ulang. Hash akhir berasal dari nama terurut unik, target dan wildcard terpilih. Aturan identik dari beberapa sumber digabungkan per zona dengan sort -u. Wildcard tidak menggantikan aturan anak eksplisit. Jangan menghapus aturan anak hanya berdasarkan akhiran nama.

Kontrol regresi mencakup 2.151 nama unik dari sampel [Tranco](https://tranco-list.eu/) yang disaring terhadap baseline Family dan layanan penting Indonesia. Daftar ini menguji perubahan terhadap baseline. Popularitas tidak membuktikan keamanan. Jangan membuat pengecualian otomatis. Jika ada kecocokan baru, periksa kategori, sumber, tindakan lokal dan bukti independen sebelum memperbarui kontrol. Nama institusi dalam daftar review masih memerlukan verifikasi.

| Pemeriksaan | Base | Threats |
|---|---:|---:|
| RAM tersedia minimum | 8 GiB, 18 GiB dengan pendamping | 1 GiB |
| Disk tersedia minimum | 6 GiB | 1 GiB |
| Umur maksimum snapshot | 24 jam | 2 jam |

Guard menunda update saat load 1 menit per CPU mencapai 1,5 atau PSI some 10 detik mencapai 70% CPU, 25% I/O atau 5% memori bila tersedia. Kode 75 melepas kunci dan memicu percobaan ulang setelah 60, 120 dan 240 detik. Jika kapasitas belum pulih, periksa health dan ulangi setelah penyebab selesai. Jadwal reguler tetap aktif. Pengurutan memakai satu worker dengan buffer 192 MiB. Kompilasi menulis header dan isi zona dalam satu aliran.

Anomali hitungan, konflik kontrol, checksum rusak dan metadata yang ditolak menghentikan kandidat sebelum aktivasi. Periksa split.json dan quarantine-base.json atau quarantine-threats.json untuk bukti terakhir. Arsip sementara dihapus. Kandidat berikutnya harus melewati pemeriksaan ulang. Status karantina aktif hilang setelah sukses. Jangan menimpa zona sehat. Jika .guard-active ada, periksa layanan pemulihan dan log sebelum tindakan lain. Jangan menghapus marker secara manual.

## Observabilitas opsional

Gunakan monitoring/watch.py bersama publisher.py pada node split. Laporan JSON gardev_watch.json dan metrik Prometheus diperbarui pada jadwal watch. Impor monitoring/performance.json dengan datasource Prometheus dan monitoring/zabbix.json tanpa menghapus objek lama. Dua item dependent memantau deferred dan quarantined. Pastikan master JSON sudah memuat keduanya sebelum impor. Tinjau action dan relay lokal sebelum menyalakan notifikasi eksternal.

Untuk uji terisolasi gunakan test/check.sh dan test/rollback.sh di VM lab Linux dengan BIND, Node.js, Python dan network namespace. Jangan jalankan uji kegagalan di resolver pelanggan. Instalasi profil Security dan upgrade diuji oleh workflow Full VM installation. Pengujian Family penuh di pendamping harus dilaporkan terpisah.
