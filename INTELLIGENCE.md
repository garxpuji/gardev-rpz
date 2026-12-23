# GarDev RPZ 2.7.1

## Domain terlindungi lokal (opsional)

Operator ISP atau instansi dapat melindungi domain infrastruktur internal (termasuk seluruh subdomainnya) tanpa mengubah kode repositori dengan menambahkan array `protectedDomains` di `local.json` (misalnya `"protectedDomains": ["isp.example", "resolver.example"]`) dan/atau berkas `protected.txt` (satu domain per baris) di direktori data GarDev. Kandidat pembaruan yang mencoba memblokir domain tersebut atau wildcard yang menutupinya akan otomatis ditolak dan dikarantina.

## Mengaktifkan pengamatan opsional

Gunakan instalasi split lengkap enam kategori pada Linux dengan Python 3.9+, SQLite, GNU coreutils, dig, Node.js dan node exporter textfile. Setelah mengikuti verifikasi installer di DISTRIBUTION.md, jalankan dari checkout yang sama sebagai root. Pastikan direktori keluaran node exporter tersedia.

```sh
bash install.sh --upgrade
install -m644 systemd/gardev-intelligence.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl start gardev-intelligence.service
systemctl enable --now gardev-intelligence.timer
systemctl status gardev-intelligence.timer
```

Upgrade kode mempertahankan konfigurasi dan jadwal lama. Untuk menghentikan pengamatan gunakan `systemctl disable --now gardev-intelligence.timer` lalu `systemctl stop gardev-intelligence.service`. Riwayat lokal tetap di .intelligence dalam direktori data GarDev. Arsipkan dengan timer berhenti. Jangan mengedit berkas kategori di tempat karena snapshot menggunakan hard link. Collector tidak menjalankan kendali BIND.

## Interpretasi NOC

- `gardev-rpz history domain.id` menampilkan transisi keanggotaan kategori sejak pengamatan awal. Waktu Unix dalam detik. Rilis di antara dua sampel bisa terlewat. Tidak ada rekonstruksi historis sebelum instalasi atau pencatatan pencarian pelanggan.
- `gardev-rpz reputation domain.id` menampilkan pemilik aturan, kategori, tinjauan, rentang jumlah entri sumber dan penerimaan per sumber sejak aktivasi. Feed gabungan bisa berbagi penyedia. possibleSources adalah kandidat. Metadata opsional menyatakan banyaknya entri sumber per baris terurut, tanpa identitas kontributor per nama. Jika tidak tersedia gunakan batas bawah dan atas. Confidence menunjukkan banyaknya bukti, bukan probabilitas bahaya. Periksa keputusan aktual dengan lookup dan explain.
- `gardev-rpz review` menampilkan kandidat institusi, pengecualian dan maksimal 100 pasangan nama/kategori paling lama jatuh tempo. Pengamatan setiap lima menit. Tinjau sejak konfirmasi feed terakhir setelah 7 hari untuk phishing, 14 untuk malware dan 30 untuk lainnya. Antrean hanya menghitung nama yang sudah absen. Kemunculan kembali menghapus status absen. **Tidak ada penghapusan, pembukaan blokir atau perubahan masa berlaku kebijakan oleh aging.**
- `gardev-rpz distribution-status` memeriksa kecocokan checkpoint lokal secara offline. `gardev-rpz mirror-status` membandingkan indeks bertanda tangan utama dan mirror. `gardev-rpz verify` menjalankan doctor serta membandingkan tag dan digest metadata lokal dengan indeks utama terbaru. Selisih rilis sebelum sinkronisasi dapat menghasilkan kode keluar 1. Gunakan update --dry-run untuk validasi kandidat. Penghitung kegagalan hanya dari update nyata dan bersifat best effort.
- `gardev-rpz benchmark` mengukur 15 sampel UDP dan 15 TCP lokal termasuk cache. Periksa respons dengan health secara terpisah. Sampel kecil tidak mengukur kapasitas puncak.

Impor monitoring/source-intelligence.json, protection-analytics.json dan distribution-security.json dengan datasource Prometheus. Statistik kueri memerlukan watch.py versi ini dan statistik BIND. Rasio blokir adalah estimasi peristiwa jurnal GarDev terhadap seluruh kueri. Pengecualian adalah proksi penanganan false positive. Lihat indikator jurnal parsial. Slot sumber mengikuti urutan feed pada rilis berjalan. Persentase penerimaan memakai rilis teramati per URL dan tidak mencakup rilis yang gagal terbit.

Jika observasi lebih tua dari 15 menit, periksa journalctl -u gardev-intelligence.service. Collector melewatkan lock sibuk dan menolak RAM tersedia di bawah 4 GiB, ruang di bawah 8 GiB, basis data di atas 1 GiB, regresi rilis atau delta di atas 250.000 per arah per kategori. Periksa penyebab sebelum membuat baseline baru. Update kebijakan tetap independen.
