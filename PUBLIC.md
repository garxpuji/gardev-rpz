# GarDev RPZ Public Ready

[English](#english) · [Sumber dan ketentuan distribusi](REDISTRIBUTION.md)

## Indonesia

Satu server Debian 13 atau Ubuntu 24.04 dengan BIND9 aktif, systemd, akses HTTPS dan Node.js 18+ sudah cukup untuk klien. Gunakan akun dengan sudo. Pastikan ACL rekursi hanya mengizinkan jaringan yang dilayani. Tinjau kode dan kunci publik dari salinan repo tepercaya sebelum menjalankan installer.

```bash
sudo apt update
sudo apt install -y git nodejs curl ca-certificates gzip coreutils util-linux bind9-utils dnsutils
sudo rndc status
git clone https://github.com/garxpuji/gardev-rpz.git
cd gardev-rpz
bash install.sh --mode client --profile family --plan
sudo bash install.sh
```

Pilih Client dan profil. Family memakai dua zona. Base berisi TrustPositif, adult dan gambling. Threats berisi malware, phishing dan cryptomining. Timer memeriksa Base setiap enam jam dan Threats tiap 30 menit dengan jeda acak hingga 180 dan 90 detik. Waktu terbit data bergantung pada publisher. Security, Combined (ultimate), custom dan profil tunggal lainnya memakai satu zona dengan jadwal enam jam. Sintaks lama OWNER/REPO tetap satu zona.

Contoh alternatif berikut masing-masing dijalankan pada mesin baru. Tanpa --activate, installer menyiapkan data dan unit, lalu menunggu integrasi. Mode ISP menambahkan ekspor metrik lokal. Tidak perlu akun GitHub, PAT, LXC, Grafana atau Zabbix untuk menggunakan rilis publik.

```bash
sudo bash install.sh --mode client --profile security --activate
sudo bash install.sh --mode isp --profile family
sudo bash install.sh --mode client --profile custom --categories malware,phishing,gambling
sudo bash install.sh --mode client --profile combined
sudo bash install.sh --mode client --profile family --layout regular
```

Installer memeriksa memori tersedia dan ruang disk. Angka ini hanya pemeriksaan awal. Ukur kapasitas untuk dua salinan zona saat reload, cache dan beban puncak. Profil besar dapat memerlukan lebih dari 8 GiB RAM dan 6 GiB ruang kosong. Gunakan staging dan uji lokal bila kapasitas terbatas. Target awal adalah NXDOMAIN. local.json, allow.txt dan block.txt berada di /etc/bind/gardev-rpz.

## Aktivasi

Untuk konfigurasi Debian standar tanpa view atau response-policy lama, pilih y saat ditanya atau jalankan sudo bash bin/activate.sh setelah staging. Aktivasi menyimpan backup di /var/backups, memeriksa konfigurasi dan zona, menjalankan rndc reconfig lalu mengaktifkan timer. Periksa hasil dig untuk domain normal dan indikator kebijakan. Tunggu sampai indeks RPZ siap. Pastikan logging BIND dapat dibaca dari journal named.service untuk pembaruan split.

Untuk view atau kebijakan yang sudah ada, lakukan staging dan gabungkan include "/etc/bind/gardev-rpz/zone.conf"; pada cakupan yang tepat. Tambahkan zone "gardev-rpz"; di dalam response-policy dan zone "gardev-threats"; sesudahnya hanya untuk split. Pertahankan urutan whitelist dan SafeSearch setempat. Periksa named-checkconf -z dan lakukan rndc reconfig sesuai prosedur operator. Setelah zona aktif, jalankan pemeriksaan dan aktifkan timer yang sesuai.

```bash
sudo gardev-rpz status
sudo systemctl enable --now gardev-rpz.timer
# Family split only
sudo systemctl enable --now gardev-threats.timer
```

## Operasi

- Jalankan sudo bash install.sh --upgrade dari versi tepercaya. Mode ini mengganti kode klien, membuat salinan di /var/backups dan mempertahankan konfigurasi, timer, drop-in serta guard. Gunakan gardev-rpz check untuk satu zona. Untuk split gunakan status, base dan threats. Penolakan kunci berbeda memerlukan tinjauan operator.
- Instalasi baru memverifikasi indeks Ed25519 di releases/download/gardev-index/index.json terhadap config/release.pem dari repo, lalu hash SHA256SUMS dan setiap aset yang dipakai. Indeks tidak menandatangani installer. Verifikasi sumber kunci secara independen. Instalasi lama mempertahankan mode sebelumnya. Untuk migrasi, cocokkan kunci dengan publisher dan tambahkan "signedIndex": true pada local.json setelah mencadangkan konfigurasi.
- Mirror HTTPS opsional lewat --mirror https://host/path/. Sediakan gardev-index/index.json dan subdirektori per tag dengan isi identik. Jangan sertakan kredensial. Bila indeks atau aset tidak valid dari kedua sumber, updater berhenti. Cache .downloads menyimpan salinan terkompresi terakhir per kategori dan dicek ulang sebelum dipakai.
- sudo bash install.sh --mode monitoring mengaktifkan ekspor metrik pada sinkronisasi selanjutnya dan menyalin template ke /usr/local/share/gardev-rpz. Tidak memasang server Grafana, Prometheus atau Zabbix. Panel lanjutan membutuhkan stack dan pemetaan setempat di monitoring/README.md. Jangan menyalin ACL maupun konfigurasi pendamping operator lain.
- Untuk menghapus klien standar, cadangkan konfigurasi, lepaskan policy dan include, validasi, lakukan rndc reconfig lalu sudo bash install.sh --mode uninstall. Instalasi dengan guard memerlukan prosedur khusus.
- Publisher fork memakai main dan GitHub CLI terautentikasi. Tinjau sumber, lisensi dan branch protection. Jalankan bash install.sh --mode publisher --repository OWNER/REPO tanpa sudo. Setelah konfirmasi, kunci privat baru dikirim melalui stdin ke Actions secret GARDEV_SIGNING_KEY. Simpan config/release.pem di Git dan bagikan fingerprint tepercaya ke klien. Atur RPZ_MODE=publish hanya setelah review. Jalankan Build RPZ, lalu Build Base dan Build Threats. Sign public index memeriksa run dan digest sebelum publikasi. Klien fork harus memakai kunci fork serta --repository OWNER/REPO. Jangan ganti kunci yang sudah dipakai tanpa rencana rotasi.

## English

Use the prerequisite and clone commands above on a Debian 13 or Ubuntu 24.04 resolver with working BIND9, systemd, local rndc and Node.js 18+. Restrict recursion to authorized networks. No GitHub account, external scheduler, LXC or access token is required for the official public client.

Run sudo bash install.sh and choose Client. Family uses Base every six hours and Threats every 30 minutes. Other profiles use regular six-hour snapshots. The timers include jitter. The ISP option enables local metrics. Use --plan for a configuration preview, and omit --activate to stage without changing BIND. Review available RAM and disk before enabling large zones. Automatic activation backs up the standard Debian files, checks zones, issues rndc reconfig and enables timers. Existing views and policies require manual integration as shown above.

Use a trusted checkout. New clients verify the signed channel index with the bundled Ed25519 public key and validate the digest chain down to each downloaded asset. An optional HTTPS mirror must replicate the same tag paths and signed index. Cached categories are checked before reuse. Existing installations retain their trust policy during --upgrade. Set signedIndex to true in local.json only after checking the publisher key. Use status for both layouts, check for regular clients, and base or threats for split updates.

Monitoring exports metrics and copies templates. Advanced dashboards require local configuration. Detach zones and reconfigure BIND before uninstall. Fork publishers need their own repository, authenticated GitHub CLI, reviewed redistribution terms and signing key. Use the publisher command above on main, commit the new public key and run the three build workflows. Keep the private key in Actions secrets. See REDISTRIBUTION.md before distributing data.
