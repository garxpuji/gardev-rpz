# GarDev RPZ 2.6.1

## Pengaman reload Base

Klien split Family/raw mengaktifkan pengaman bila berkas .guard-enabled ada dalam direktori zona. Pada Base yang berubah, klien memeriksa konfigurasi, RAM tersedia minimal 18 GiB, ruang kosong minimal 3 GiB dan 12 probe UDP/TCP. Klien menautkan berkas lama ke .guard-active sebelum mengganti berkas secara atomik. Jangan menulis isi berkas zona secara langsung selama transaksi karena snapshot memakai hard link.

Pendamping memuat kebijakan lama dan menunggu kedua indeks RPZ selesai. Setelah probe pendamping lulus, hanya trafik IPv4 masuk pada alamat resolver port 53 yang dialihkan. Probe loopback tetap menuju BIND utama. Klien memeriksa serial, jurnal kesiapan indeks dan respons sebelum dan setelah publikasi metadata. Setiap pemeriksaan kesehatan bisa diulang hingga tiga kali. Bila lulus, aturan pengalihan dilepas. Timer menunggu minimal 130 detik dan koneksi TCP lama selesai sebelum membersihkan pendamping.

Jika pengujian gagal setelah pengalihan, klien memulihkan zona, kategori, daftar nama dan metadata. Waktu modifikasi zona diperbarui agar BIND membaca kembali file lama. Jika pemulihan gagal, transaksi tetap tertandai. Timer gardev-recover memeriksa setiap 20 detik dan mencoba kembali setelah sync.lock bebas. Selama transaksi belum beres, pembaruan lain ditolak. Jika pendamping keluar, ExecStopPost melepas pengalihan. Periksa status BIND utama dan koneksi yang masih memakai conntrack bila ini terjadi.

## Persyaratan untuk instalasi terkelola

Mekanisme ini spesifik untuk resolver IPv4 dengan ACL_LOKAL, tabel nftables inet filter_dns, set clients dan konfigurasi BIND yang sesuai bridge.sh. Installer umum tidak mengaktifkannya. Tinjau port 15553 dan 18053, ACL dan batas memori sebelum adopsi.

- Tempatkan guard.py, watch.py, bridge.sh dan route.sh bersama split.cjs dalam /usr/local/lib/gardev-rpz. Pasang unit gardev-sidecar.service dan gardev-recover.service serta gardev-recover.timer dari systemd.
- Jalankan systemctl daemon-reload dan aktifkan gardev-recover.timer sebelum mengaktifkan marker .guard-enabled. Pendamping dijalankan sesuai kebutuhan. Gunakan gardev-rpz untuk menjaga penguncian.
- Jalankan python3 -m unittest discover monitoring, bash test/check.sh dan sebagai root di Linux bash test/rollback.sh. Uji terakhir membuat namespace terisolasi, memakai BIND dan rndc khusus dan memverifikasi serial 43 kembali ke 42.
- Saat ada masalah periksa journalctl -u gardev-rpz -u gardev-recover -u gardev-sidecar, status gardev-rpz dan hasil rndc zonestatus. Jangan menghapus .guard-active secara manual. Periksa .guard-failed dan catatan probe di /var/lib/gardev-watch/failure-* yang dibatasi pada 100 berkas terbaru saat monitor berjalan.
- Uji Threats mengikuti mekanisme reload zona kecil tersendiri. Pengaman pendamping hanya berlaku untuk perubahan Base.

## Observabilitas

Import reload.json ke Grafana dengan data source Prometheus. Panel sebelum dan sesudah menunjukkan durasi probe maksimum dari transaksi terakhir, termasuk proses dig. Cakupan dan P95 24 serta 72 jam dihitung dari data yang tersedia. Panel timeout menggunakan estimasi increase satu menit. Tunggu cakupan memadai sebelum menilai ambang.

Template Zabbix tetap kompatibel dengan versi 2.6. Buat action dengan filter Template equals GarDev RPZ 2.6. Batasi operasi problem dan recovery ke media Telegram dan penerima yang disetujui. Kondisi rollback ditandai lewat status sinkronisasi Base. Jangan menyimpan token bot di repositori.
