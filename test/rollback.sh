#!/bin/bash
# A real named and rndc in a fresh Linux network namespace. No production controls.
set -euo pipefail
if [[ "$(readlink /proc/1/ns/net)" == "$(readlink /proc/self/ns/net)" ]]; then
  exec unshare -n -- bash "$0" isolated
fi
ip link set lo up
export PYTHONPATH="$PWD/monitoring"
lab=$(mktemp -d /var/cache/bind/rollback-test.XXXXXX)
chown bind:bind "$lab"
cd "$lab"
trap 'if [[ -n "${pid:-}" ]]; then kill "$pid" 2>/dev/null || true;wait "$pid" || true; fi; rm -rf -- "$lab"' EXIT
rndc-confgen -a -c "$lab/key" -u bind
echo "include \"$lab/key\"; options { default-server 127.0.0.1; default-port 19533; default-key \"rndc-key\"; };" > client.conf
cat > lab.conf <<EOF
include "$lab/key";
controls { inet 127.0.0.1 port 19533 allow { 127.0.0.1; } keys { "rndc-key"; }; };
options {
 directory "$lab"; pid-file "$lab/test.pid"; session-keyfile none;
 listen-on port 15353 { 127.0.0.1; }; listen-on-v6 { none; };
 dnssec-validation no; empty-zones-enable no;
 response-policy { zone "gardev-rpz"; } qname-wait-recurse no;
};
zone "gardev-rpz" { type primary; file "rpz.zone"; masterfile-format raw; };
EOF
for serial in 42 43;do
 cat > input <<EOF
\$TTL 60
@ IN SOA ns.invalid. hostmaster.invalid. ( $serial 3600 600 86400 60 )
@ IN NS ns.invalid.
sample.example IN CNAME policy$serial.invalid.
EOF
 named-compilezone -q -F raw -o "$serial" gardev-rpz input
done
mkdir active
cp 42 active/rpz.zone
cp 43 rpz.zone
echo '{"base":{"serial":42}}' >active/split.json
named -g -4 -n 1 -u bind -c "$lab/lab.conf" >lab.log 2>&1 &
pid=$!
for i in {1..25};do grep -q 'rpz: gardev-rpz: reload done: success' lab.log && break; sleep 0.4;done
grep -q 'rpz: gardev-rpz: reload done: success' lab.log || { tail -6 lab.log;exit 1; }
python3 - <<'PY'
import guard as g
from pathlib import Path
g.ROOT=Path.cwd()
g.ACTIVE=g.ROOT/'active'
g.FILES=['rpz.zone','split.json']
original=g.run
def local(cmd,*args,**kw):
    if cmd=='journalctl':
        return [l for l in Path('lab.log').read_text().splitlines() if 'rpz: gardev-rpz: reload' in l][-1]
    assert cmd=='rndc'
    return original(cmd,'-c','client.conf',*args,**kw)
g.run=local
def answer():
    return original('dig','@127.0.0.1','-p','15353','sample.example','CNAME','+short','+time=1','+tries=1')
print('candidate',answer())
assert answer()=='policy43.invalid.'
g.restore()
print('restored',answer())
assert answer()=='policy42.invalid.'
print('ROLLBACK PASS')
PY
