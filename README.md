# GarDev RPZ v2.7.2 - Indonesia Protection & Domain Intelligence

[Panduan observasi, reputasi dan dashboard](INTELLIGENCE.md)

[Verifikasi installer, masa berlaku indeks, mirror dan pemulihan kunci](DISTRIBUTION.md)

[Panduan NOC, kapasitas dan karantina](PERFORMANCE.md)


[Mirror publik terbatas](https://garxpuji.github.io/gardev-rpz/) · [Rotasi kunci dan fingerprint](PUBLIC.md#peralihan-kunci-dan-mirror-267) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md)

**[Panduan instalasi Indonesia dan Inggris / Installation guide](PUBLIC.md)** · [Audit sumber / Source review](REDISTRIBUTION.md)

Pengguna BIND9 dapat memakai rilis publik tanpa akun GitHub, PAT atau LXC. Gunakan Debian 13 atau Ubuntu 24.04 dengan BIND aktif dan Node.js 18+. Periksa prasyarat di panduan sebelum memasang.

```bash
git clone https://github.com/garxpuji/gardev-rpz.git
cd gardev-rpz
bash install.sh --mode client --profile family --plan
sudo bash install.sh
```

Pilih **Client** untuk satu resolver. Family memakai Base dan Threats secara default. Security, Combined dan Custom memakai rilis reguler. Aktivasi otomatis bersifat opsional dan ditujukan untuk konfigurasi standar tanpa view atau response-policy lama. Publisher hanya untuk pemilik fork. [English quick start](PUBLIC.md#english)


[Panduan BIND pendamping, rollback dan baseline Grafana](monitoring/README.md)

## Mode Family dengan dua zona

Base (gardev-rpz) mengelola TrustPositif, adult, gambling dan blokir manual. Threats (gardev-threats) mengelola malware, phishing dan cryptomining. Urutan kebijakan adalah whitelist, SafeSearch, Base lalu Threats. Kedua zona memakai target yang sama. Pengecualian klinis hanya berlaku di Base. Entri keamanan di Threats tetap efektif. Metrik total mengurangi irisan kedua daftar.

Workflow base.yml menghasilkan aset setiap enam jam dan threats.yml setiap 30 menit. Keduanya menerbitkan prerelease terpisah. Workflow update.yml tetap melayani klien lama. Jadwal GitHub Actions dapat terlambat. Klien memeriksa umur dan checksum, menolak kemunduran rilis serta mempertahankan zona aktif jika validasi gagal. Indikator manual ditinjau tiap build, diperingatkan 14 hari sebelum batas waktu dan dikeluarkan dari suplemen saat kedaluwarsa. Sumber lain tetap berlaku.

Pada mesin yang sudah dimigrasi, gunakan gardev-rpz status, gardev-rpz base atau gardev-rpz threats. Timer memakai lock yang sama. Bila isi tidak berubah, serial BIND tetap. Metrik gardev_rpz_zone_count, gardev_rpz_zone_fetched, gardev_rpz_zone_reload_seconds, gardev_rpz_zone_changed dan gardev_rpz_zone_success memiliki label zone base atau threats. Periksa usia data dengan time() - gardev_rpz_zone_fetched. Lihat split.json untuk review institusi serta hash tiap zona.

Sintaks lama dengan argumen OWNER/REPO di bawah tetap memakai satu zona. Migrasi dua zona memerlukan penyiapan kedua file raw di direktori staging, penambahan examples/threats.conf dan kebijakan kedua dengan min-update-interval 5, uji reconfig dengan resolver pendamping, lalu aktivasi timer gardev-threats. Jangan menjalankan rollback satu zona pada instalasi split. Pulihkan konfigurasi, data dan klien bersama dari backup pra-migrasi apabila perlu.

## Mode kompatibilitas satu zona

Generator otomatis dan klien **DNS Response Policy Zone (RPZ) BIND9** untuk Debian 13 / Ubuntu. Menggabungkan **10 kategori** dan **8 profil** siap pakai dengan pembaruan otomatis tiap **6 jam** via GitHub Actions, kompilasi zona biner cepat (`masterfile-format raw`), dukungan redirect *laman labuh* (block page ISP), integrasi metrik Prometheus, dan fitur *rollback* instan.

Dirancang agar dapat digunakan baik oleh **operator ISP / kampus / kantor** maupun **pengguna resolver mandiri** tanpa bergantung pada konfigurasi ACL tertutup. Server DNS pengguna tetap memegang kendali penuh atas ACL, listener, rekursi, DNSSEC, dan kebijakan RPZ masing-masing.

---

## Sumber Data & Kredit Upstream (*Upstream Sources*)

Seluruh data daftar domain pada **Gardev RPZ** diolah, dinormalisasi ke format ASCII valid ber-TLD resmi, dihapus duplikatnya, dan divalidasi dengan `named-checkzone` dari proyek-proyek komunitas & instansi berikut (detail lengkap tersedia di [SOURCES.md](SOURCES.md) dan `statistics.json` pada setiap rilis):

| Kategori | Sumber Upstream & Maintainer | URL Feed |
|---|---|---|
| **`trustpositif`** | **Komdigi RI (TrustPositif Internet Sehat)** — [trustpositif.komdigi.go.id](https://trustpositif.komdigi.go.id/)<br>*Mirror cadangan & referensi:* **Harry DS Alsyundawy** — [alsyundawy/TrustPositif](https://github.com/alsyundawy/TrustPositif) & [alsyundawy/sunat-trustpositif](https://github.com/alsyundawy/sunat-trustpositif) | `https://trustpositif.komdigi.go.id/assets/db/domains_isp`<br>*(Mirror opsional: `domains_isp.7z`)* |
| **`malware`** | **HaGeZi DNS Blocklists (Threat Intelligence Feeds)** — [hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists) | `.../wildcard/tif-onlydomains.txt` |
| **`phishing`** | **Phishing Army (Andrea Draghetti)** — [phishing.army](https://www.phishing.army/downloads/) | `https://www.phishing.army/download/phishing-army-domains.txt` |
| **`cryptomining`** | **Université Toulouse Capitole (Prigent Cryptojacking) via Firebog** — [firebog.net](https://firebog.net/) & **NoCoin (Hoshsadiq)** — [hoshsadiq/adblock-nocoin-list](https://github.com/hoshsadiq/adblock-nocoin-list) | `https://v.firebog.net/hosts/Prigent-Crypto.txt`<br>`.../adblock-nocoin-list/master/hosts.txt` |
| **`ads`** | **StevenBlack Unified Hosts** — [StevenBlack/hosts](https://github.com/StevenBlack/hosts) & **HaGeZi Multi PRO** — [hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists) | `.../StevenBlack/hosts/master/hosts`<br>`.../wildcard/pro-onlydomains.txt` |
| **`tracker`** | **EasyPrivacy (EasyList Authors) via Firebog** — [easylist.to](https://easylist.to/) / [firebog.net](https://firebog.net/) | `https://v.firebog.net/hosts/Easyprivacy.txt` |
| **`adult`** | **HaGeZi NSFW** — [hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists) | `.../wildcard/nsfw-onlydomains.txt` |
| **`gambling`** | **HaGeZi Gambling** — [hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists) | `.../wildcard/gambling-onlydomains.txt` |
| **`fakenews`** | **HaGeZi Fake (Scam & Fake Stores/News)** — [hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists) | `.../wildcard/fake-onlydomains.txt` |
| **`doh-bypass`** | **HaGeZi Encrypted DNS / DoH Bypass** — [hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists) | `.../wildcard/doh-onlydomains.txt` |
| **Validasi TLD** | **IANA Root Zone Database** — [iana.org](https://www.iana.org/domains/root/db) | `https://data.iana.org/TLD/tlds-alpha-by-domain.txt` |

> **Catatan Atribusi:** Lisensi MIT pada repositori ini mencakup perangkat lunak generator & skrip klien **Gardev RPZ**, sedangkan masing-masing daftar domain pihak ketiga tetap tunduk pada ketentuan lisensi dan atribusi sumber asalnya. Lihat [SOURCES.md](SOURCES.md) sebelum mendistribusikan ulang. Riwayat perubahan lengkap sejak v2.2 tersedia di [CHANGELOG.md](CHANGELOG.md).

---

## Pilihan Profil

| Profil | Kategori yang Digabung | Rekomendasi Pemakaian |
|---|---|---|
| `lite` | `trustpositif` | Khusus kepatuhan daftar domain TrustPositif |
| `security` | `malware`, `phishing`, `cryptomining` | Resolver ISP yang sudah punya zona TrustPositif terpisah |
| `standard` | `security` + `trustpositif` | Perlindungan ancaman siber + TrustPositif |
| `family` | `standard` + `adult`, `gambling` | Filter Internet Sehat keluarga / ISP umum |
| `strict` | `family` + `doh-bypass` | Filter keluarga + cegah bypass RPZ lewat DoH publik |
| `adblock` | `ads`, `tracker` | Pemblokir iklan & pelacak |
| `ultimate` | Seluruh 10 kategori (termasuk `fakenews` & `doh-bypass`) | Pemblokiran paling lengkap/agresif |
| `custom` | Pilihan bebas operator (mis. `malware,phishing,gambling`) | Disesuaikan per server di `local.json` |

---

## 1. Panduan Pemilik Repo GitHub (Auto-Build Tiap 6 Jam)

Periode rilis dimulai pukul 01.17, 07.17, 13.17 dan 19.17 WIB. GitHub Actions memeriksa rilis pada menit 17 dan 47 setiap jam. Jika rilis stabil Gardev sudah terbit dalam periode berjalan, langkah verifikasi dan build dilewati. Jika build gagal, pemeriksaan berikutnya mencoba lagi. Periode yang terlewat tidak diputar ulang. GitHub bisa menunda pemicu terjadwal.

Untuk membuat ulang rilis dalam periode yang sama, centang **force** saat memilih **Run workflow**. Pemicu cadangan dapat menjalankan `gh workflow run update.yml --ref main -f force=false` dari direktori repositori.

Siapkan kunci penandatanganan fork melalui [panduan publisher](PUBLIC.md) sebelum menerbitkan rilis.

1. Push repositori ini ke GitHub (pastikan folder `.github/workflows/update.yml` ikut terunggah):

~~~sh
git init -b main
git add .
git commit -m "Initial release: Gardev RPZ v2.7.0"
git remote add origin https://github.com/OWNER/REPO.git
git push -u origin main
~~~

2. Buka tab **Actions > Build RPZ > Run workflow** pada branch `main`. Jalankan sekali dalam mode uji (tanpa rilis) untuk memastikan unduhan seluruh sumber & validasi `named-checkzone` sukses.
3. Buka **Settings > Secrets and variables > Actions > Variables**, lalu tambahkan variabel repositori:
   - `RPZ_MODE` = `publish` *(mengaktifkan penerbitan otomatis ke GitHub Releases)*
   - `ALLOW_MIRROR` = `yes` *(opsional; memakai mirror `.7z` Alsyundawy bila koneksi runner GitHub ke server Komdigi mengalami timeout)*
   - `RETENTION_RELEASES` = `12` *(opsional, default `12`; menyimpan 12 rilis terbaru / 3 hari dan otomatis menghapus rilis lama agar ruang GitHub tetap hemat)*
4. Jalankan ulang **Build RPZ** untuk menerbitkan rilis pertama. Jadwal otomatis berjalan setiap pukul **01.17, 07.17, 13.17, dan 19.17 WIB** (`17 */6 * * *` UTC).

### Aset yang Dihasilkan di GitHub Releases
- `rpz-<kategori/profil>.zone.gz` (`ultimate` menggunakan `rpz-combined.zone.gz`) — zona RPZ format teks standar (`$TTL 300`, `CNAME .`) yang kompatibel lintas resolver (BIND9, Knot, PowerDNS, Unbound).
- `<kategori>.txt.gz` & `domains.txt.gz` — daftar domain ASCII terurut tanpa duplikat.
- `statistics.json`, `allow.txt`, `block.txt`, dan `SHA256SUMS`.

Contoh tautan unduhan langsung rilis terbaru:
~~~text
https://github.com/garxpuji/gardev-rpz/releases/latest/download/rpz-security.zone.gz
https://github.com/garxpuji/gardev-rpz/releases/latest/download/rpz-family.zone.gz
https://github.com/garxpuji/gardev-rpz/releases/latest/download/rpz-combined.zone.gz
~~~

---

## 2. Instalasi Klien BIND9 (Debian 13 / Ubuntu)

Membutuhkan **BIND9** aktif, `systemd`, `rndc` lokal, dan **Node.js 18+** (tanpa paket `npm`).

~~~sh
sudo apt update
sudo apt install -y git nodejs curl ca-certificates gzip coreutils util-linux bind9-utils dnsutils
sudo rndc status

git clone https://github.com/garxpuji/gardev-rpz.git
cd gardev-rpz
sudo bash install.sh garxpuji/gardev-rpz family
~~~

Untuk memilih kategori khusus (`custom`):

~~~sh
sudo bash install.sh garxpuji/gardev-rpz custom malware,phishing,gambling
~~~

Untuk memperbarui skrip klien di kemudian hari tanpa menimpa konfigurasi/whitelist lokal:

~~~sh
git pull
sudo bash install.sh --upgrade
sudo gardev-rpz check && sudo gardev-rpz update
~~~

Secara default, klien mengompilasi `/etc/bind/gardev-rpz/rpz.zone` ke format biner **`raw`** menggunakan `named-compilezone` agar proses reload jutaan domain di BIND9 selesai dalam hitungan detik.

---

## 3. Integrasi ke BIND9 (Mulai dari Mode Observasi)

Tambahkan satu kali di `/etc/bind/named.conf.local`:

~~~conf
include "/etc/bind/gardev-rpz/zone.conf";
~~~

Tambahkan zona `gardev-rpz` di dalam blok `response-policy` pada `/etc/bind/named.conf.options` (letakkan setelah zona `whitelist` bila ada):

~~~conf
response-policy {
    zone "gardev-rpz" policy disabled;
};
~~~

Validasi dan muat konfigurasi:

~~~sh
sudo named-checkconf -z && sudo rndc reconfig
sudo rndc zonestatus gardev-rpz
sudo gardev-rpz status
dig @127.0.0.1 example.org A
~~~

Mode `policy disabled` memuat zona tanpa memblokir trafik pelanggan. Setelah teruji aman, ubah `policy disabled` menjadi `policy given`, lalu jalankan ulang `sudo named-checkconf -z && sudo rndc reconfig`.

---

## 4. Jadwal Otomatis, Laman Labuh, Monitoring & Rollback

Aktifkan timer `systemd` (memeriksa rilis baru pukul **02.30, 08.30, 14.30, dan 20.30 WIB** + jeda acak hingga 3 menit):

~~~sh
sudo systemctl enable --now gardev-rpz.timer
systemctl list-timers gardev-rpz.timer
sudo gardev-rpz status
~~~

### Pengaturan `/etc/bind/gardev-rpz/local.json`

~~~json
{
  "repository": "garxpuji/gardev-rpz",
  "profile": "family",
  "categories": ["trustpositif", "malware", "phishing", "cryptomining", "adult", "gambling"],
  "wildcard": false,
  "target": ".",
  "format": "raw",
  "metricsFile": "/var/lib/prometheus/node-exporter/gardev_rpz.prom",
  "webhookUrl": ""
}
~~~

- **Daftar Pengecualian & Blokir Lokal:** Tambahkan 1 domain ASCII per baris di `/etc/bind/gardev-rpz/allow.txt` (prioritas tertinggi) atau `/etc/bind/gardev-rpz/block.txt`.
- **Redirect Laman Labuh (`target`):** Isi `"."` untuk `NXDOMAIN`, `"nodata"` untuk `NODATA`, `"drop"` untuk `rpz-drop.`, atau FQDN halaman blokir ISP seperti `"lamanlabuh.isp.net.id"` (otomatis dikecualikan lewat `rpz-passthru.` agar bebas *redirect loop*).
- **Mode Subdomain (`wildcard`):** `false` (default, nama persis) atau `true` (blokir domain beserta `*.domain`; entri `allow.txt` tetap mendapat `rpz-passthru.` beserta seluruh subdomainnya).
- **Monitoring Prometheus (`metricsFile`):** Menulis metrik `gardev_rpz_sync_success`, `gardev_rpz_domains_total`, `gardev_rpz_release_serial`, dan `gardev_rpz_last_sync_timestamp_seconds` untuk `node_exporter` *textfile collector*.
- **Notifikasi Gagal (`webhookUrl`):** Kirim JSON alert via HTTPS POST otomatis apabila update/reload gagal.

Setelah mengedit pengaturan atau daftar lokal, jalankan `sudo gardev-rpz check` lalu `sudo gardev-rpz update`. *(Catatan: BIND9 memiliki default `min-update-interval 60` detik pada `response-policy`; beri jeda ~1 menit bila menguji dua reload berurutan di lab.)*

### Pemulihan Cepat (*Rollback*)

~~~sh
sudo systemctl disable --now gardev-rpz.timer
sudo gardev-rpz rollback
sudo gardev-rpz status
~~~

---

## 5. Pengujian & Uninstall

Menjalankan suite pengujian otomatis (sintaks, unit test kebijakan, dua siklus build, checksum SHA-256, `named-checkzone`, kompilasi `raw`, redirect laman labuh, dan status klien):

~~~sh
bash test/check.sh
~~~

Untuk menghapus instalasi klien, lepaskan referensi `gardev-rpz` dari `named.conf.options` dan `named.conf.local`, lalu jalankan:

~~~sh
sudo named-checkconf -z && sudo rndc reconfig
sudo bash uninstall.sh
~~~

---

## Lisensi

Kode sumber berlisensi [MIT](LICENSE) — Copyright (c) 2026 Gardev (`garxpuji`). Daftar domain pihak ketiga tetap mengikuti ketentuan masing-masing penyedia sumber di [SOURCES.md](SOURCES.md).
