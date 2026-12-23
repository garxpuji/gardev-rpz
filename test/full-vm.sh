#!/bin/bash
set -euxo pipefail
test "$(cat /proc/1/comm)" = systemd
! systemd-detect-virt --container
cat /etc/os-release
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y --no-install-recommends nodejs bind9 bind9-utils dnsutils curl ca-certificates gzip util-linux
# Only listen on loopback inside an ephemeral test guest.
sed -i '/^options {/a\    listen-on { 127.0.0.1; }; listen-on-v6 { none; };' /etc/bind/named.conf.options
sed -i '/^[[:space:]]*listen-on-v6 { any; };/d' /etc/bind/named.conf.options
cat >/etc/bind/gardev-test.db <<'ZONE'
$TTL 60
@ IN SOA ns.test.invalid. postmaster.test.invalid. ( 1 3600 600 86400 60 )
@ IN NS ns.test.invalid.
ns IN A 192.0.2.10
probe IN A 192.0.2.20
ZONE
echo 'zone "test.invalid" { type primary; file "/etc/bind/gardev-test.db"; };' >>/etc/bind/named.conf.local
named-checkconf
systemctl enable --now named.service
rndc reconfig
rndc status
pid=$(systemctl show named -p MainPID --value)
bash install.sh --mode client --profile security --activate
systemctl is-enabled gardev-rpz.timer
systemctl is-active gardev-rpz.timer
named-checkconf -z
rndc zonestatus gardev-rpz
bash install.sh --mode monitoring
sha256sum /etc/bind/gardev-rpz/{allow.txt,block.txt,local.json} >/tmp/data.sha
bash install.sh --upgrade
sha256sum -c /tmp/data.sha
systemctl start gardev-rpz.service
gardev-rpz status
test -s /etc/bind/gardev-rpz/.verified-regular.json
sha256sum /etc/bind/gardev-rpz/.verified-regular.json >/tmp/verified.sha
gardev-rpz update --dry-run
sha256sum -c /tmp/verified.sha
test -s /var/lib/prometheus/node-exporter/gardev_rpz.prom
for proto in +tcp +notcp; do
 dig @127.0.0.1 probe.test.invalid A "$proto" +norecurse +short |grep -Fx 192.0.2.20
done
test "$pid" = "$(systemctl show named -p MainPID --value)"
echo FULL_VM_OK
