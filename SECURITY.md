# Security Policy / Kebijakan Keamanan

## Reporting a Vulnerability / Melaporkan Kerentanan

Please **do not** open a public GitHub issue for security vulnerabilities, signing-key incidents, or privilege-escalation bugs in the installer, updater, or systemd units.

Use **GitHub Security Advisories** (**Security -> Advisories -> Report a vulnerability**) on this repository so the report stays private until a fix or key rotation is ready.

Include:
- Affected component and commit/version (e.g., `install.sh`, `split.cjs`, `monitoring/intelligence.py`, `2.7.0`)
- Reproduction steps and impact assessment
- Relevant logs (redacting any private IPs, tokens, or resolver ACLs)

## Release Signing & Verification

Official public releases verify signed channel indexes (`gardev-index/index.json`) against the bundled Ed25519 public key in `config/release.pem`:

- Active key (`config/release.pem`) SHA-256: `2ade833a21cb633493cfa217033539c6bfd93b503364d89a90cd69080656514a`

See [DISTRIBUTION.md](DISTRIBUTION.md) for installer verification, replay/rollback protection, and key compromise recovery procedures.

## False Positives / Domain Review

For domain false-positive reports (not a software vulnerability), please open an issue using the **False Positive / Domain Review** template and include the output of `gardev-rpz lookup <domain>` or `gardev-rpz reputation <domain>`. Note that upstream blocklists (TrustPositif, HaGeZi, Phishing Army, etc.) are maintained by their respective providers listed in [SOURCES.md](SOURCES.md); local operators can also add immediate exceptions in `/etc/bind/gardev-rpz/allow.txt`.
