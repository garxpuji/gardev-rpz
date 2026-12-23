# Gardev RPZ v2.2 — Upstream Sources & Attribution

**Gardev RPZ** normalizes, validates against the official IANA TLD list, deduplicates, and compiles upstream domain feeds into standard DNS Response Policy Zone (RPZ) files every 6 hours. Public releases emit exact-name `NXDOMAIN` (`CNAME .`) records; local BIND9 clients may compile binary `raw` zones and optionally rewrite actions to custom landing pages (*laman labuh*), `NODATA`, `rpz-drop.`, or wildcard (`*.domain`) triggers.

This project is an independent aggregator and tooling suite. It is not affiliated with or endorsed by any upstream provider. Full live capture timestamps, per-source counts, rejected line counts, SHA-256 digests, and `origin`/`stale` indicators are published in `statistics.json` on each release.

## Upstream Blocklist & Validation Sources

| Category | Upstream Maintainer / Project | Feed URL | Scope & Notes |
|---|---|---|---|
| `trustpositif` *(primary)* | **Kementerian Komunikasi dan Digital RI (Komdigi)** — [trustpositif.komdigi.go.id](https://trustpositif.komdigi.go.id/) | `https://trustpositif.komdigi.go.id/assets/db/domains_isp` | Official Indonesian Internet Sehat ISP domain list (converted independently via HTTPS) |
| `trustpositif` *(optional mirror)* | **Harry DS Alsyundawy** — [alsyundawy/TrustPositif](https://github.com/alsyundawy/TrustPositif) & reference [alsyundawy/sunat-trustpositif](https://github.com/alsyundawy/sunat-trustpositif) | `https://raw.githubusercontent.com/alsyundawy/TrustPositif/main/domains_isp.7z` | Independent community `.7z` mirror (used only when `ALLOW_MIRROR=yes` and primary download fails) |
| `malware` | **HaGeZi (Gerd Naschenweng)** — [hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists) | `https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/tif-onlydomains.txt` | Threat Intelligence Feeds (malware, C2, botnets, scams, phishing) |
| `phishing` | **Phishing Army (Andrea Draghetti)** — [phishing.army](https://www.phishing.army/downloads/) | `https://www.phishing.army/download/phishing-army-domains.txt` and [Hosts fallback](https://www.phishing.army/download/phishing-army-hosts.txt) | Active phishing domains aggregated from PhishTank, OpenPhish, PhishFindR, Cert.pl, and URLScan |
| `cryptomining` | **Université Toulouse Capitole (Prigent) via Firebog** — [dsi.ut-capitole.fr](https://dsi.ut-capitole.fr/blacklists/) / [firebog.net](https://firebog.net/) & **Hoshsadiq NoCoin** — [hoshsadiq/adblock-nocoin-list](https://github.com/hoshsadiq/adblock-nocoin-list) | `https://v.firebog.net/hosts/Prigent-Crypto.txt`<br>`https://raw.githubusercontent.com/hoshsadiq/adblock-nocoin-list/master/hosts.txt` | Browser coin-miners and cryptojacking infrastructure |
| `ads` | **StevenBlack Hosts** — [StevenBlack/hosts](https://github.com/StevenBlack/hosts) & **HaGeZi Multi PRO** — [hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists) | `https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts`<br>`https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/pro-onlydomains.txt` | Unified adware, malvertising, telemetry, and general nuisance domains |
| `tracker` | **EasyPrivacy (EasyList Authors) via Firebog** — [easylist.to](https://easylist.to/) / [firebog.net](https://firebog.net/) | `https://v.firebog.net/hosts/Easyprivacy.txt` | Web analytics, cross-site trackers, and telemetry hosts |
| `adult` | **HaGeZi NSFW** — [hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists) | `https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/nsfw-onlydomains.txt` | Adult / NSFW content blocklist |
| `gambling` | **HaGeZi Gambling** — [hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists) | `https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/gambling-onlydomains.txt` | Online gambling & betting domains |
| `fakenews` | **HaGeZi Fake** — [hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists) | `https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/fake-onlydomains.txt` | Fake shops, scam portals, and fraudulent news sites |
| `doh-bypass` | **HaGeZi Encrypted DNS Bypass** — [hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists) | `https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/doh-onlydomains.txt` | Public DoH / DoT / DoQ resolver endpoints to prevent DNS policy bypass |
| TLD Validation | **IANA Root Zone Database** — [iana.org](https://www.iana.org/domains/root/db) | `https://data.iana.org/TLD/tlds-alpha-by-domain.txt` | Authoritative list of valid Top-Level Domains |

## Optional exact-name feeds (2.3.1)

- Malware: [ShadowWhisperer Malware](https://github.com/ShadowWhisperer/BlockLists), Unlicense.
- Phishing: [PhishDestroy Primary Live](https://github.com/phishdestroy/destroylist), MIT. DNS activity does not prove a domain is currently malicious.
- Phishing and scam: [DurableNapkin Scam Blocklist](https://github.com/durablenapkin/scamblocklist), MIT.
- Exclusion checks use [Tranco](https://tranco-list.eu/) and the [Public Suffix List](https://publicsuffix.org/list/) at build time. Raw exclusion lists are not distributed. MIT notices accompany the release.

## Licensing & Redistribution Notice

The MIT License in [LICENSE](LICENSE) applies **only to the Gardev RPZ source code, scripts, and configuration templates**. Third-party domain lists remain subject to their respective upstream licenses, terms of use, attribution requirements, and commercial/non-commercial conditions. Before enabling public redistribution (`RPZ_MODE=publish`), review each upstream project's current terms and adjust `config/feeds.json` and `config/profiles.json` if needed. Never commit private ISP ACLs, credentials, or authenticated feeds to a public repository.

## 2.4.0

Family builds check 550 previously unblocked Tranco names (https://tranco-list.eu/, CC BY 4.0, local 2026-12-22 snapshot, filtered against 2.3.1). Protected services require review on a hit. Neither list overrides a security decision. "exclusive" counts accepted names found in just one successful source before allow rules, omitted for stale builds. "added" is incremental within a category.

- Phishing.Database MIT, ACTIVE shards 1 and 2, Indonesian brand and lure pairs filtered through the suffix, popularity, and `fraud-id` v2 checks. https://github.com/Phishing-Database/Phishing.Database
- review:ojk requires current TrustPositif overlap. Pinjaman entries 1 and 4 from https://ojk.go.id/id/berita-dan-kegiatan/info-terkini/Documents/Pages/Satgas-PASTI-Tindak-Aktivitas-Keuangan-Ilegal%2C-Penipuan-Transaksi-Keuangan%2C-dan-Pergadaian-Ilegal/Lampiran%20Daftar%20Website%20Pinjaman%20Online%20Ilegal%20Oktober%202026.pdf and investment entries 15–20 from https://ojk.go.id/id/berita-dan-kegiatan/info-terkini/Documents/Pages/Satgas-PASTI-Imbau-Masyarakat-Waspadai-Penipuan-Menggunakan-AI/Lampiran%20-%20Daftar%20Pinjol%20Ilegal%2C%20Pinpri%2C%20dan%20Investasi%20Ilegal%2015%20November%202025.pdf.
- review:android-botnet uses Black Hawk and RatHat indicators from https://act.starlabs.sg/ and the dedicated Kimwolf RPC endpoint from https://unit42.paloaltonetworks.com/kimwolf-v7-botnet-malware/ . No shared RPC providers or IPs. Review expiry is in lib/registry.cjs.
