# GarDev RPZ 2.6.1

## Pengaman reload Base

Klien split Family/raw mengaktifkan pengaman bila berkas .guard-enabled ada dalam direktori zona. Pada Base yang berubah, klien memeriksa konfigurasi, RAM tersedia minimal 18 GiB, ruang kosong minimal 3 GiB dan 12 probe UDP/TCP. Klien menautkan berkas lama ke .guard-active sebelum mengganti berkas secara atomik. Jangan menulis isi berkas zona secara langsung selama transaksi karena snapshot memakai hard link.

Pendamping memuat kebijakan lama dan menunggu kedua indeks RPZ selesai. Setelah probe pendamping lulus, hanya trafik IPv4 masuk pada alamat resolver port 53 yang dialihkan. Probe loopback tetap menuju BIND utama. Klien memeriksa serial, jurnal kesiapan indeks dan respons sebelum dan setelah publikasi metadata. Setiap pemeriksaan kesehatan bisa diulang hingga tiga kali. Bila lulus, aturan pengalihan dikosongkan tetapi chain NAT dipertahankan agar aliran klien yang sudah dialihkan tetap dijawab pendamping. Timer menunggu minimal 130 detik dan koneksi TCP lama selesai, lalu menghapus tabel NAT dan entri conntrack yang tersisa sebelum menghentikan pendamping.

Jika pengujian gagal setelah pengalihan, klien memulihkan zona, kategori, daftar nama dan metadata. Waktu modifikasi zona diperbarui agar BIND membaca kembali file lama. Jika pemulihan gagal, transaksi tetap tertandai. Timer gardev-recover memeriksa setiap 20 detik dan mencoba kembali setelah sync.lock bebas. Selama transaksi belum beres, pembaruan lain ditolak. Jika pendamping keluar, ExecStopPost melepas pengalihan. Periksa status BIND utama dan koneksi yang masih memakai conntrack bila ini terjadi.

## Persyaratan untuk instalasi terkelola

Mekanisme ini spesifik untuk resolver IPv4 dengan ACL_LOKAL, tabel nftables inet filter_dns, set clients dan konfigurasi BIND yang sesuai bridge.sh. Installer umum tidak mengaktifkannya. Tinjau port 15553 dan 18053, ACL dan batas memori sebelum adopsi.

- Tempatkan guard.py, watch.py, bridge.sh, route.sh dan conntrack.py bersama split.cjs dalam /usr/local/lib/gardev-rpz. Pasang unit gardev-sidecar.service dan gardev-recover.service serta gardev-recover.timer dari systemd.
- Jalankan systemctl daemon-reload dan aktifkan gardev-recover.timer sebelum mengaktifkan marker .guard-enabled. Pendamping dijalankan sesuai kebutuhan. Gunakan gardev-rpz untuk menjaga penguncian.
- Jalankan python3 -m unittest discover monitoring, bash test/check.sh dan sebagai root di Linux bash test/route.sh serta bash test/rollback.sh. Uji route memeriksa perpindahan trafik klien dalam namespace terisolasi. Uji terakhir membuat namespace terisolasi, memakai BIND dan rndc khusus dan memverifikasi serial 43 kembali ke 42.
- Saat ada masalah periksa journalctl -u gardev-rpz -u gardev-recover -u gardev-sidecar, status gardev-rpz dan hasil rndc zonestatus. Jangan menghapus .guard-active secara manual. Periksa .guard-failed dan catatan probe di /var/lib/gardev-watch/failure-* yang dibatasi pada 100 berkas terbaru saat monitor berjalan.
- Uji Threats mengikuti mekanisme reload zona kecil tersendiri. Pengaman pendamping hanya berlaku untuk perubahan Base.

## Observabilitas

Import reload.json ke Grafana dengan data source Prometheus. Panel sebelum dan sesudah menunjukkan durasi probe maksimum dari transaksi terakhir, termasuk proses dig. Cakupan dan P95 24 serta 72 jam dihitung dari data yang tersedia. Panel timeout menggunakan estimasi increase satu menit. Tunggu cakupan memadai sebelum menilai ambang.

Template Zabbix tetap kompatibel dengan versi 2.6. Buat action dengan filter Template equals GarDev RPZ 2.6. Batasi operasi problem dan recovery ke media Telegram dan penerima yang disetujui. Kondisi rollback ditandai lewat status sinkronisasi Base. Jangan menyimpan token bot di repositori.

## Status kategori v2.6.2

Monitor menerbitkan gardev_rpz_category_stale dari waktu pengambilan per kategori setiap menit. Pasang gardev-freshness.yml di Prometheus dan validasi dengan promtool test rules test-freshness.yml dari direktori monitoring. Jangan duplikasi grup aturan lama. Atur GARDEV_PROMETHEUS dan GARDEV_RESOLVER pada gardev-watch.service sesuai label resolver target. Gunakan feed_dashboard.patch pada salinan JSON dashboard gardev-dns sebelum provisioning. Impor zabbix.json dengan Delete missing dimatikan.

| Zona | Warning | Stale |
|---|---:|---:|
| Base | 7 jam | 9 jam |
| Threats | 60 menit | 75 menit |

Metrik category_fresh tetap biner untuk kompatibilitas alert. Nilai status 1 berarti Fresh, 2 berarti Warning dan 0 berarti Stale. Panel mengisi -1 (Unknown) per kategori yang tidak terpantau. Saat heartbeat monitor berumur 180 detik, Prometheus berhenti menghitung status dari file lama. Zabbix memakai gardev.feed_missing untuk memperingatkan setelah tiga pemeriksaan berturut-turut tidak lengkap. Kegagalan akses Prometheus juga terhitung sebagai telemetry hilang.

Pengujian otomatis ada di .github/workflows/telemetry.yml. Jalankan python3 -m unittest discover monitoring untuk menguji kontrak metrik, kondisi data hilang, dan kompatibilitas dashboard.

## Publisher Threats 2.6.4

GitHub Actions membangun snapshot. Di LXC pasang monitoring/dispatch.py ke /usr/local/libexec/gardev-dispatch.py dan kedua unit systemd/gardev-dispatch.* ke /etc/systemd/system. Jalankan systemctl daemon-reload, systemd-analyze verify gardev-dispatch.service gardev-dispatch.timer lalu systemctl enable --now gardev-dispatch.timer. Sediakan token khusus repo dengan Actions write dan Contents read di /etc/gardev-trigger/token dengan akses terbatas. Pantau masa berlaku token dan journalctl -u gardev-dispatch. Timer enam jam tetap terpisah.

Timer persisten mengecek tiap dua menit. Rilis minimal 27 menit, tidak ada run aktif dan jeda 10 menit sejak permintaan atau run terakhir menjadi syarat dispatch. Workflow memeriksa umur rilis lagi setelah memperoleh giliran. Jadwal GitHub tetap aktif. Untuk kembali ke Windows matikan timer LXC dahulu lalu aktifkan kembali task dispatch.ps1.

Dashboard upstream.json membedakan timeout per kueri keluar, SERVFAIL ke klien, hit cache, retry, fetch aktif, kelompok RTT dan kegagalan validasi. Jeda penerapan mulai tersedia setelah tag baru berhasil diterapkan. Pengukuran lima menit membutuhkan dua scrape. Durasi workflow termasuk run yang melewati build karena rilis masih baru.

Pasang publisher.py bersama watch.py dan split.cjs. Gunakan systemd/publisher-service.conf sebagai drop-in gardev-threats.service dan publisher-dns1.conf atau publisher-dns2.conf sebagai drop-in gardev-threats.timer. DNS 2 memeriksa menit 02, 07 dan seterusnya. DNS 1 memeriksa menit 04, 09 dan seterusnya. Setiap poll memakai satu tag security tetap. Pembaruan yang gagal akan dicoba lagi. Rilis di atas dua jam ditahan. Pengunduhan, validasi, dan penerapan memiliki kode kegagalan 1, 2, dan 3. Metadata berada di publisher.json dalam direktori zona.

Dashboard publisher.json memakai Prometheus. Template Zabbix menambah peringatan umur rilis di atas 50 menit, build gagal, kegagalan API dan penerapan. Pada server Zabbix, gardev-publisher-alert.timer membaca event publisher baru melalui publisher_alert.py. Relay membaca tujuan Admin dan media Telegram aktif dari Zabbix, memakai ID instalasi lokal, lalu mengirim problem dan recovery langsung melalui Bot API. Relay tidak memakai action lama atau menyalin token ke file. Periksa journalctl -u gardev-publisher-alert.service untuk status pengiriman. Hentikan timer sebelum mengaktifkan notifikasi native yang setara agar pesan tidak ganda.

Untuk statistik bergulir, pasang publisher_report.py sebagai /usr/local/libexec/gardev-report.py dan unit gardev-report.* di LXC. Isi /etc/gardev-report.env dengan GARDEV_PROMETHEUS berisi URL internal Prometheus. Aktifkan gardev-report.timer setelah daemon-reload. Hasil per jam tersimpan di /var/lib/gardev-report/report.json. Setiap timestamp rilis hanya dihitung sekali per resolver. Jendela 24 dan 72 jam mencakup riwayat yang tersedia. Scrape terputus atau tag yang terlewat dapat memperbesar jeda teramati.

## Monitoring 2.6.5

Pasang patterns.py di samping watch.py, tcpdump dan libpsl.so.5 di resolver, lalu unit gardev-patterns.service dan .timer. Atur RESOLVER_IP di /etc/gardev-patterns.env. Timer mengamati 50 detik setiap menit dari UDP IPv4 keluar dan balasannya. Hanya A, AAAA dan HTTPS yang diperiksa. Label paling kiri dinilai berdasarkan panjang, keragaman karakter dan entropi. Per domain registrasi perlu 15 label unik dan sedikitnya separuh dengan kueri tanpa balasan teramati setelah dua detik. Retransmisi dan paket hilang dapat memicu kandidat. Tinjau /var/lib/gardev-patterns/patterns.json sebagai root. File terbaru hanya berisi agregat dan maksimal sepuluh domain registrasi. Tidak ada pemblokiran otomatis.

Impor zabbix.json dengan update dan create, tanpa delete. Sesudah tiga sampel, rasio timeout minimal 8 persen atau minimal 3 persen disertai SERVFAIL klien minimal 0,5 persen atau probe maksimal minimal 500 ms memicu peringatan. Setiap interval 30 sampai 120 detik membutuhkan 500 kueri upstream dan 1000 jawaban klien. Alarm pola membutuhkan dua sampel, alarm sampel terbatas atau terlambat tiga sampel. Relay publisher_alert.py memakai tujuan Telegram Zabbix yang sudah ada.

Di LXC, dispatch.py menyimpan waktu cek dan kedaluwarsa di StateDirectory. Pasang token_alert.py serta publisher_alert.py bersama di /usr/local/lib/gardev-token dan aktifkan gardev-token-alert.timer. Pengingat pada 14, 7, 3, 1 hari, kedaluwarsa, metadata tidak diketahui dan kegagalan cek 10 menit dikirim satu kali per perubahan status. Status OK setelah masalah mengirim pemulihan. Token tetap di LoadCredential milik dispatcher.

Laporan per jam juga memuat traffic untuk 24h dan 72h per resolver. Titik lima menit berisi rasio dari laju penghitung BIND serta maksimum probe, kandidat, status sampel dan alarm. Periksa samples serta first_timestamp dan last_timestamp sebelum menafsirkan p50, p95 dan max. Nilai samples nol berarti data belum tersedia. Data awal dapat mencakup masa sebelum mitigasi. Laporan tersimpan di /var/lib/gardev-report/report.json pada LXC.

## Konfigurasi operator 2.6.6

Mode monitoring installer menyalin template dan mengaktifkan metrik klien. Stack penuh memerlukan konfigurasi BIND, IP, ACL, datasource dan Zabbix setempat. Untuk relay dua resolver, siapkan /etc/gardev-alert.env milik root dengan GARDEV_DASHBOARD_URL berupa URL HTTPS dasar Grafana, GARDEV_HOST_IDS berupa dua ID host numerik dipisah koma, GARDEV_USER_ID dan GARDEV_MEDIA_ID sesuai Zabbix lokal. File ini hanya berisi pemetaan. Kredensial Telegram tetap dibaca dari Zabbix. Uji --check sebelum mengaktifkan pengiriman.
