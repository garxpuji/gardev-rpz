# Changelog

All notable changes to **GarDev RPZ** are documented here.

## Unreleased
- Fixed client DNS timeouts after Base maintenance. `route.sh direct` now keeps the NAT hook while live flows drain, and retirement releases remaining standby conntrack entries (`monitoring/conntrack.py`). If the standby exits early, clients return to the main resolver immediately.

## v2.7.2 — Indonesia Protection
- Upgraded `lib/indonesia.cjs` (`fraud-id` v2) with de-leetspeak and repeated-letter normalization, multi-label matching outside public suffixes, `.biz.id` phishing support (while keeping `.co.id`, `.or.id`, `.net.id`, and `.go.id`/institutional namespaces excluded, and keeping `judol` conservative without `.biz.id`), and expanded token-bounded Indonesian banking, e-wallet, public-service, courier/APK, and paylater/pinjol scam indicators.
- Added MIT-licensed `Phishing.Database` ACTIVE shard 2 (`phishing-domains-ACTIVE2.txt`) with `scope: "fraud-id"` and tracked `scopeVersion` in `lib/supplement.cjs` so one-time scope upgrades transition cleanly while keeping the `0.5x..2x` ratio guard active for subsequent builds.
- Added anti-false-positive regression assertions verifying zero matches across all 2,149+ normal controls and foreign-language trap domains (`test/supplement.cjs`).

## v2.7.1 — Local Protected Domains & Clean Source Intelligence Dashboard
- Added opt-in local protected domain guardrails via `protectedDomains` in `local.json` and/or `protected.txt` in the GarDev data directory (`lib/quality.cjs`, `lib/reliability.cjs`, `split.cjs`, `sync.cjs`) plus `GARDEV_PROTECTED_DOMAINS` in `lib/supplement.cjs`, so operators can protect internal infrastructure domains (exact and subdomains) without modifying tracked repository files.
- Fixed `monitoring/intelligence_dashboard.py` missing `panels.clear()` before generating `monitoring/source-intelligence.json` (12 clean Source Intelligence panels instead of 36 panels duplicating `grafana.json`).
- Updated `install.sh --upgrade` to also refresh `route.sh` (mode `0755`) when already installed in `/usr/local/lib/gardev-rpz`.

## v2.7.0 — Domain Intelligence & Observe-Only Aging
- Added read-only policy history & aging collector (`monitoring/intelligence.py`, `systemd/gardev-intelligence.{service,timer}`) running strictly in **observe-only** mode (`gardev_aging_observe_only = 1`), without modifying active RPZ policies or invoking BIND controls.
- Added NOC CLI commands: `gardev-rpz history <domain>`, `gardev-rpz reputation <domain>`, `gardev-rpz review`, `gardev-rpz distribution-status`, `gardev-rpz mirror-status`, `gardev-rpz verify`, and `gardev-rpz benchmark`.
- Added three Prometheus/Grafana dashboards: `monitoring/source-intelligence.json`, `monitoring/protection-analytics.json`, and `monitoring/distribution-security.json`.
- Emitted `gardev_bind_queries_total` in `monitoring/watch.py` and made `watch.py` / `route.sh` read the RPZ target dynamically from `local.json` / `GARDEV_TARGET`.
- See [INTELLIGENCE.md](INTELLIGENCE.md) for usage and interpretation.

## v2.6.9 — Distribution Security & Signed Freshness
- Enforced per-channel signed freshness, replay, equivocation, and rollback protection with schema 3 dual-signed indexes and local checkpoints.
- Added installer verification (`bin/verify-install.cjs`), pinned GitHub Actions revisions, and refreshed pinned Threats index hints across CDN caches.
- See [DISTRIBUTION.md](DISTRIBUTION.md).

## v2.6.8 — Performance & Reliability
- Added split-update guardrails, `gardev-rpz health`, `gardev-rpz lookup`, `gardev-rpz explain`, quarantine controls, and update-quality dashboards.
- See [PERFORMANCE.md](PERFORMANCE.md).

## v2.6.7 — Key Rotation & Limited Public Mirror
- Introduced Ed25519 key rotation with dual-signed transition proofs (`config/rotation.json`) and an automatic fallback to the limited GitHub Pages mirror for redistributable categories.
- See [PUBLIC.md](PUBLIC.md#peralihan-kunci-dan-mirror-267) and [REDISTRIBUTION.md](REDISTRIBUTION.md).

## v2.6.0 – v2.6.6 — Public Ready, Split Zones & Observability
- Added interactive and non-interactive `install.sh` (`client`, `isp`, `monitoring`, `publisher`, `upgrade`, `uninstall`) for Debian 13 and Ubuntu 24.04 with no GitHub token or LXC required.
- Split Family mode into **Base** (6h) and **Threats** (30m) zones, added sidecar BIND reload guard, freshness telemetry, and Zabbix/Prometheus templates.
- See [monitoring/README.md](monitoring/README.md).

## v2.3.1
- Added ShadowWhisperer Malware, PhishDestroy Primary Live, and DurableNapkin Scam as supplemental sources for `malware` and `phishing`, filtered against Tranco Top 1M, Public Suffix List, and Indonesian institutional zones.

## v2.3
- Added optional `"qualityPolicy": true` (selective wildcards, scoped clinical exceptions, and institutional review candidates in `state.json`), `"verifyIndex": true` BIND 9.20 journal verification, and `previous.json` rollback metadata.

## v2.2
- Added download retry & validation against empty/HTML responses, optional TrustPositif/Phishing Army mirrors (`ALLOW_MIRROR=yes`), 24h stale-cache fallback (`degraded` status), and per-category freshness metrics.
