#!/bin/bash
set -euo pipefail
[[ $EUID == 0 ]] || { echo "Use sudo"; exit 1; }
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
conf=$(named-checkconf -p)
if grep -Eqi 'zone[[:space:]]+"gardev-(rpz|threats)\.?"' <<<"$conf"; then
  echo 'Detach the zone and reconfigure BIND first'; exit 1
fi
[[ ! -e /etc/bind/gardev-rpz/.guard-enabled ]] || { echo 'Managed DNS requires a site-specific removal plan';exit 1; }
systemctl disable --now gardev-intelligence.timer 2>/dev/null || true
systemctl stop gardev-intelligence.service 2>/dev/null || true
rm -f /etc/systemd/system/gardev-intelligence.{service,timer} /var/lib/prometheus/node-exporter/gardev_intelligence.prom
systemctl disable --now gardev-threats.timer 2>/dev/null || true
systemctl stop gardev-threats.service 2>/dev/null || true
systemctl disable --now gardev-rpz.timer 2>/dev/null || true
systemctl stop gardev-rpz.service 2>/dev/null || true
if [[ -d /etc/bind/gardev-rpz ]]; then
  backup=/etc/bind/gardev-rpz.saved-$(date +%s)
  mv -T /etc/bind/gardev-rpz "$backup"
  echo "Backup: $backup"
fi
rm -f /usr/local/sbin/gardev-rpz /etc/systemd/system/gardev-{rpz,threats}.{service,timer}
rm -rf /usr/local/lib/gardev-rpz
systemctl daemon-reload
