#!/bin/bash
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
d=/etc/bind/gardev-rpz
o=/etc/bind/named.conf.options
l=/etc/bind/named.conf.local
[[ $EUID == 0 && -f $o && -f $l && ! -L $o && ! -L $l && -s $d/rpz.zone && ! -e $d/.guard-enabled ]]
exec 9>"$d/sync.lock";flock -n 9
conf=$(named-checkconf -p)
if grep -Eqi 'response-policy|^[[:space:]]*view[[:space:]]|zone[[:space:]]+"gardev-' <<<"$conf";then
 echo 'Existing policies or views require manual integration';exit 1
fi
rndc status >/dev/null
timers=(gardev-rpz.timer)
zones=(gardev-rpz)
policy='zone "gardev-rpz";'
if [[ -s $d/split.json ]];then
 [[ -s $d/threats.zone ]]
 timers+=(gardev-threats.timer)
 zones+=(gardev-threats)
 policy+=' zone "gardev-threats";'
fi
[[ $(grep -Ec '^[[:space:]]*options[[:space:]]*\{' "$o") == 1 ]]
backup=$(mktemp -d /var/backups/gardev-bind.XXXXXXXX)
cp -p "$o" "$l" "$backup/"
echo "Backup $backup"
rollback(){
 trap - ERR INT TERM
 systemctl disable --now "${timers[@]}" || true
 cp -p "$backup/named.conf.options" "$o"
 cp -p "$backup/named.conf.local" "$l"
 rndc reconfig || true
 exit 1
}
trap rollback ERR INT TERM
sed -i -E "s/^([[:space:]]*options[[:space:]]*\\{)/\\1\\n    response-policy { $policy };/" "$o"
printf '\ninclude "/etc/bind/gardev-rpz/zone.conf";\n' >>"$l"
named-checkconf -z >/dev/null
rndc reconfig
for z in "${zones[@]}";do
 for i in {1..150};do
   if rndc zonestatus "$z" 2>/dev/null|grep -q 'serial:';then break;fi
   sleep 2
 done
 rndc zonestatus "$z"|grep 'serial:'
done
systemctl enable --now "${timers[@]}"
trap - ERR INT TERM
echo 'Zones attached. Check local DNS answers and monitor the first scheduled update.'
