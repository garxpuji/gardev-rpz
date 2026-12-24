#!/bin/bash
# Client traffic switching in fresh network and mount namespaces. No production rules.
set -euo pipefail
if [[ "$(readlink /proc/1/ns/net)" == "$(readlink /proc/self/ns/net)" ]]; then
  exec unshare -n -m -- bash "$0" "$@"
fi
route=$(readlink -f "${1:-monitoring/route.sh}")
lab=$(mktemp -d)
pids=()
trap 'kill "${pids[@]}" 2>/dev/null || true; rm -rf -- "$lab"' EXIT
export GARDEV_TARGET=. PATH="$lab:$PATH"
echo 'listen-on port 53 { 127.0.0.1; 10.99.0.1; };' >"$lab/options"
mount --bind "$lab/options" /etc/bind/named.conf.options
printf '#!/bin/bash\n[[ -e %q ]]\n' "$lab/standby" >"$lab/systemctl"
printf '#!/bin/bash\n[[ "$*" == *google* ]] && echo forcesafesearch.google.com. || echo "status: NXDOMAIN"\n' >"$lab/dig"
chmod +x "$lab/systemctl" "$lab/dig"
cat >"$lab/server.py" <<'PY'
import socket,sys
s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.bind(('10.99.0.1',int(sys.argv[1])))
while True:
    a=s.recvfrom(99)[1]
    try: s.sendto(sys.argv[2].encode(),a)
    except OSError: pass
PY
cat >"$lab/client.py" <<'PY'
import socket,sys
s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.bind(('10.99.0.2',int(sys.argv[1])));s.settimeout(1)
s.connect(('10.99.0.1',53));s.send(b'x')
try: print(s.recv(99).decode())
except OSError: print('timeout')
PY
cat >"$lab/stream.py" <<'PY'
import socket,time
s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.bind(('10.99.0.2',40001));s.settimeout(.02);s.connect(('10.99.0.1',53))
lost=0;end=time.time()+3
while time.time()<end:
    try: s.send(b'x');s.recv(99)
    except OSError: lost+=1
    time.sleep(.002)
print(lost)
PY
unshare -n sleep 120 & pids+=($!); peer=$!
sleep 0.3
ip link set lo up
ip link add srv0 type veth peer name cli0
ip link set cli0 netns "$peer"
ip addr add 10.99.0.1/24 dev srv0; ip link set srv0 up
nsenter -t "$peer" -n ip addr add 10.99.0.2/24 dev cli0
nsenter -t "$peer" -n ip link set cli0 up
nft -f - <<'NFT'
table inet filter_dns {
 set clients { type ipv4_addr; flags interval; elements = { 10.0.0.0/8 }; }
 chain input { type filter hook input priority filter; policy drop;
  ct state established,related accept
  ct state invalid drop
  ip saddr @clients udp dport 53 accept
 }
}
NFT
python3 "$lab/server.py" 53 main & pids+=($!)
standby() { touch "$lab/standby"; python3 "$lab/server.py" 15553 standby & pids+=($!); standby=$!; sleep 0.5; }
expect() {
  local got; got=$(nsenter -t "$peer" -n python3 "$lab/client.py" "$2")
  [[ "$got" == "$3" ]] || { echo "FAIL $1: expected $3, got $got"; exit 1; }
  echo "ok $1: $got"
}
clean() { ! nft list ruleset | grep -q gardev26 && python3 "$(dirname "$route")/conntrack.py" | grep -q '^Released 0 ' || { echo "FAIL $1: leftovers"; exit 1; }; }

standby
expect 'before switch' 40000 main
bash "$route" start
expect 'flow opened before switch' 40000 main
expect 'new flow during maintenance' 40001 standby
bash "$route" direct
expect 'live flow while draining' 40001 standby
expect 'new flow while draining' 40002 main
nsenter -t "$peer" -n python3 "$lab/stream.py" >"$lab/lost" & stream=$!
sleep 1
bash "$route" clean
wait "$stream"
# One reply may be in flight at the instant its flow is released.
(( $(<"$lab/lost") <= 1 )) || { echo "FAIL retire under load: $(<"$lab/lost") lost"; exit 1; }
echo "ok retire under load: $(<"$lab/lost") lost"
clean retire
expect 'live flow after retirement' 40001 main
bash "$route" start
expect 'second maintenance' 40003 standby
kill "$standby"; rm "$lab/standby"
bash "$route" direct
clean crash
expect 'live flow after standby crash' 40003 main
bash "$route" direct
echo 'ROUTE PASS'
