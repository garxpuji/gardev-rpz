#!/bin/bash
set -euo pipefail
case "$1" in
  start)
    ip=$(sed -n 's/.*listen-on port 53 { 127\.0\.0\.1; \([0-9.]*\); }.*/\1/p' /etc/bind/named.conf.options)
    [[ "$ip" =~ ^[0-9]+(\.[0-9]+){3}$ ]]
    if nft list table ip gardev26 >/dev/null 2>&1; then exit 1; fi
    if nft list chain inet filter_dns input | grep -q gardev26-bridge; then exit 1;fi
    systemctl is-active --quiet gardev-sidecar
    target=${GARDEV_TARGET:-$(node -e "try{const t=String(require('/etc/bind/gardev-rpz/local.json').target||'.').trim();console.log(t==='.'||t==='nodata'||t==='drop'?t:t.replace(/\.+$/,'')+'.')}catch{console.log('.')}")}
    for proto in +tcp +notcp; do
      if [[ "$target" == "." ]]; then
        dig @127.0.0.1 -p 15553 probe.bet365.com A "$proto" +time=2 +tries=1 | grep -q 'status: NXDOMAIN'
      else
        dig @127.0.0.1 -p 15553 probe.bet365.com cname "$proto" +short +time=2 +tries=1 | grep -qxF "$target"
      fi
      dig @127.0.0.1 -p 15553 google.com cname "$proto" +short +time=2 +tries=1 | grep -qxF forcesafesearch.google.com.
    done
    nft -f - <<EOF
table ip gardev26 {
 chain pre {
  type nat hook prerouting priority dstnat; policy accept;
  ip daddr $ip meta l4proto {udp,tcp} th dport 53 counter redirect to :15553
 }
}
insert rule inet filter_dns input ip saddr @clients ct status dnat ct original proto-dst 53 meta l4proto {udp,tcp} th dport 15553 counter accept comment "gardev26-bridge"
EOF
    ;;
  direct|clean)
    # Without a live standby there is nothing to drain. ExecStopPost relies on this after a crash.
    if [[ "$1" == direct ]] && systemctl is-active --quiet gardev-sidecar; then
      # Keep the chain. Removing the last NAT hook stops translation of live flows and
      # the kernel then drops their replies. New flows already reach the main resolver.
      if nft list table ip gardev26 >/dev/null 2>&1;then nft flush chain ip gardev26 pre;fi
      exit 0
    fi
    # Release flows while the NAT hook still exists, so none is left untranslated in between.
    if nft list table ip gardev26 >/dev/null 2>&1;then nft flush chain ip gardev26 pre;fi
    python3 "$(dirname "$(readlink -f "$0")")/conntrack.py" || echo 'Standby flows not released' >&2
    if nft list table ip gardev26 >/dev/null 2>&1;then nft delete table ip gardev26;fi
    h=$(nft -a list chain inet filter_dns input | awk '/comment "gardev26-bridge"/{print $NF}')
    if [[ "$h" =~ ^[0-9]+$ ]]; then nft delete rule inet filter_dns input handle "$h"; fi
    ;;
  *) exit 2 ;;
esac
