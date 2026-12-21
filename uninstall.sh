#!/bin/bash
set -euo pipefail
[[ $EUID == 0 ]] || { echo "Use sudo"; exit 1; }
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
conf=$(named-checkconf -p)
if grep -Eqi 'zone[[:space:]]+"gardev-rpz\.?"' <<<"$conf"; then
  echo 'Detach the zone and reconfigure BIND first'; exit 1
fi
systemctl disable --now gardev-rpz.timer 2>/dev/null || true
systemctl stop gardev-rpz.service 2>/dev/null || true
if [[ -d /etc/bind/gardev-rpz ]]; then
  backup=/etc/bind/gardev-rpz.saved-$(date +%s)
  mv -T /etc/bind/gardev-rpz "$backup"
  echo "Backup: $backup"
fi
rm -f /usr/local/sbin/gardev-rpz /etc/systemd/system/gardev-rpz.{service,timer}
rm -rf /usr/local/lib/gardev-rpz
systemctl daemon-reload
