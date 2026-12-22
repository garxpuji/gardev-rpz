#!/bin/bash
# Run only after verifying the staged split snapshot. All listeners retain the site ACL.
set -euo pipefail
L=/var/cache/bind/gardev-sidecar
install -d -m750 -o root -g bind "$L"
install -d -m750 -o bind -g bind "$L/run"
umask 027
sed -e 's/port 8053/port 18053/' -e 's/listen-on port 53 /listen-on port 15553 /' \
 -e 's@directory "/var/cache/bind";@directory "/var/cache/bind/gardev-sidecar/run"; pid-file "/var/cache/bind/gardev-sidecar/run/named.pid"; session-keyfile none;@' \
 -e 's/max-cache-size 8G/max-cache-size 1G/' /etc/bind/named.conf.options > "$L/named.conf"
grep -q 'listen-on port 15553 ' "$L/named.conf"
grep -q 'session-keyfile none' "$L/named.conf"
grep -q 'dnssec-validation auto' "$L/named.conf"
grep -q 'allow-recursion { ACL_LOKAL; }' "$L/named.conf"
cat >> "$L/named.conf"<<'EOF'
controls {};
include "/etc/bind/named.conf.local";
include "/etc/bind/named.conf.root-hints";
EOF
chown root:bind "$L/named.conf"
grep -q 'max-cache-size 1G' "$L/named.conf"
named-checkconf "$L/named.conf"
exec named -u bind -4 -n 8 -g -c "$L/named.conf"
