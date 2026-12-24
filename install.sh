#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
unset GARDEV_FIXTURE GARDEV_ROOT GARDEV_BASE_URL
d=/etc/bind/gardev-rpz
lib=/usr/local/lib/gardev-rpz
units=/etc/systemd/system
repo=garxpuji/gardev-rpz
mode= profile= cats= mirror= layout=auto
interactive=0 activate=0 plan=0
die(){ echo "$*" >&2; exit 1; }
if (($#==0));then
  interactive=1
  echo 'GarDev RPZ 2.7.2 | Public Ready'
  PS3='Mode > '
  select mode in client isp publisher monitoring upgrade uninstall;do [[ -n $mode ]] && break;done
elif [[ $1 != -* ]];then
  mode=client;repo=$1;profile=${2:-};cats=${3:-};layout=regular;shift "$#"
fi
while (($#)); do
 case "$1" in
  --mode) mode=$2; shift;;
  --profile) profile=$2;shift;;
  --repository) repo=$2;shift;;
  --categories) cats=$2;shift;;
  --mirror) mirror=$2;shift;;
  --layout) layout=$2;shift;;
  --activate) activate=1;;
  --plan) plan=1;;
  --upgrade) mode=upgrade;;
  --help) echo 'bash install.sh --mode client|isp|monitoring|publisher|upgrade|uninstall [--profile family|security|combined|custom] [--categories malware,phishing] [--layout regular|split] [--mirror https://host/path/] [--plan] [--activate]';exit;;
  *) die "Unknown option $1";;
 esac
 shift
done
case "$mode" in
 publisher)
  echo 'Publisher | Run in your own fork on main. Review REDISTRIBUTION.md before publishing.'
  echo 'Use node bin/setup-signing.cjs OWNER/REPO once, commit config/release.pem and set RPZ_MODE=publish in Actions.'
  echo 'Run Build RPZ, Build Base and Build Threats. Sign public index runs after successful builds.'
  ((plan)) && exit 0
  [[ $EUID != 0 ]] || die 'Run publisher setup as the repository owner, without sudo.'
  command -v gh >/dev/null && gh auth status >/dev/null 2>&1 || die 'Publisher setup requires authenticated GitHub CLI.'
  current=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
  [[ $current == "$repo" ]] || die "Specify --repository $current"
  read -rp "Create a new signing secret for $current? Type the repository name > " choice
  [[ $choice == "$current" ]] || exit 1
  exec node bin/setup-signing.cjs "$current";;
 client|isp)
  if [[ -z $profile ]];then
   PS3='Profile > '
   select profile in family security combined custom lite standard strict adblock ultimate;do [[ -n $profile ]] && break;done
  fi
  [[ $profile != combined ]] || profile=ultimate
  if [[ $profile == custom && -z $cats ]];then read -rp 'Categories (malware,phishing,gambling) > ' cats;fi
  if [[ $layout == auto ]];then layout=regular; if [[ $profile == family ]];then layout=split;fi;fi
  [[ $layout == regular || ( $layout == split && $profile == family ) ]] || die 'Split requires Family'
  [[ $repo =~ ^[a-zA-Z0-9_-]+/[a-zA-Z0-9_.-]+$ && $repo != */.. && $repo != */. ]] || die 'Invalid repository'
  [[ -z $mirror || $mirror == https://* ]] || die 'HTTPS mirror required'
  [[ -z $cats || $profile == custom ]] || die 'Categories require custom'
  node - "$profile" "$cats" "$mirror" <<'NODE'
const [profile,list,mirror]=process.argv.slice(2),p=require('./config/profiles.json')
if(!Object.hasOwn(p,profile))throw Error('Unknown profile')
require('./lib/policy.cjs').select(profile==='custom'?list.split(',').map(x=>x.trim()):p[profile],require('./config/feeds.json'))
if(mirror){const u=new URL(mirror);if(u.username||u.password||u.search||u.hash)throw Error('Invalid mirror')}
NODE
  echo "$mode | $profile | $layout | $repo | signed public releases | no token or LXC"
  echo 'Regular/Base 6h. Split Threats 30m. Default answer NXDOMAIN.'
  if ((interactive));then
    read -rp 'Integrate standard Debian BIND options and enable timers? [y/N] > ' answer
    if [[ $answer == [yY] ]];then activate=1;fi
  fi;;
 monitoring|upgrade|uninstall) echo "GarDev $mode";;
 *) die 'Choose --mode or run without arguments';;
esac
((plan)) && exit 0
[[ $EUID == 0 ]] || die 'Use sudo'
if [[ $mode == uninstall ]];then
 read -rp 'Detach zones first. Type UNINSTALL to back up and remove the client > ' answer
 [[ $answer == UNINSTALL ]] || exit 1
 exec bash uninstall.sh
fi
for cmd in node named-checkzone named-compilezone named-checkconf rndc curl sort gzip flock systemctl sha256sum;do
 command -v "$cmd" >/dev/null || die "Missing $cmd"
done
node -e 'if(Number(process.versions.node.split(".")[0])<18)throw Error("Need Node 18+")'
exec 8>/run/gardev-install.lock
flock -n 8 || die 'Another installation is running'
if [[ $mode == monitoring ]];then
 [[ -s $d/local.json ]] || die 'Install client first'
 install -d -m755 /var/lib/prometheus/node-exporter /usr/local/share/gardev-rpz
 install -m644 monitoring/*.json monitoring/README.md /usr/local/share/gardev-rpz/
 exec 9>"$d/sync.lock";flock -n 9 || die 'Updater busy'
 node - "$d/local.json" <<'NODE'
const fs=require('fs'),file=process.argv[2],cfg=JSON.parse(fs.readFileSync(file))
if(!cfg.metricsFile){
 fs.copyFileSync(file,file+'.before-monitoring')
 cfg.metricsFile='/var/lib/prometheus/node-exporter/gardev_rpz.prom'
 fs.writeFileSync(file+'.new',JSON.stringify(cfg,null,2)+'\n',{mode:fs.statSync(file).mode})
 fs.renameSync(file+'.new',file)
}
console.log('Metrics on next sync:',cfg.metricsFile)
NODE
 exit 0
fi
copy_code(){
 install -d -m755 "$lib/config" "$lib/lib" /usr/local/sbin "$units"
 install -m644 monitoring/intelligence.py "$lib/"
 install -m644 lib/*.cjs "$lib/lib/"
 install -m644 config/feeds.json config/profiles.json "$lib/config/"
 if [[ $mode == upgrade || ! -e $lib/config/release.pem ]] || cmp -s config/release.pem "$lib/config/release.pem";then
   install -m644 config/release.pem "$lib/config/"
 else die 'Review verification key change manually';fi
 install -m644 split.cjs sync.cjs "$lib/"
 for f in watch.py publisher.py route.sh; do
   if [[ $mode == upgrade && -e "$lib/$f" ]]; then
     if [[ $f == *.sh ]]; then install -m755 "monitoring/$f" "$lib/"; else install -m644 "monitoring/$f" "$lib/"; fi
   fi
 done
 if [[ $mode == upgrade && -e "$lib/route.sh" ]]; then install -m644 monitoring/conntrack.py "$lib/"; fi
 install -m755 bin/gardev-rpz /usr/local/sbin/gardev-rpz
}
if [[ $mode == upgrade ]];then
 [[ ! -e $lib/config/release.pem ]] || cmp -s config/release.pem "$lib/config/release.pem" || node bin/verify-rotation.cjs "$lib/config/release.pem" "$d/local.json"
 [[ -s $d/local.json ]] || die 'Missing local.json'
 exec 9>"$d/sync.lock";flock -n 9 || die 'Updater busy'
 [[ ! -e $d/.guard-active ]] || die 'Pending recovery'
 backup=$(mktemp -d /var/backups/gardev-code.XXXXXXXX)
 cp -a "$lib" "$backup/lib"; cp -p /usr/local/sbin/gardev-rpz "$backup/"
 echo "Backup $backup"
 trap 'cp -a "$backup/lib/." "$lib/";cp -p "$backup/gardev-rpz" /usr/local/sbin/' ERR
 copy_code
 echo 'Upgraded code. Existing configuration, signing policy, guards and timers preserved.'
 exit 0
fi
[[ ! -e $d ]] || die 'Existing directory. Use --upgrade or inspect it first.'
named-checkconf
conf=$(named-checkconf -p)
if grep -Eqi 'zone[[:space:]]+"gardev-(rpz|threats)\.?"' <<<"$conf";then die 'Existing zone';fi
mem=$(awk '/MemAvailable:/{print int($2/1024)}' /proc/meminfo)
disk=$(df -Pm /etc/bind|awk 'END{print $4}')
echo "Available RAM $mem MiB, disk $disk MiB"
((disk>=1024 && mem>=512)) || die 'Insufficient resources'
if [[ $profile != security && $profile != adblock ]] && ((mem<8192 || disk<6144));then
 echo 'Large profiles can need more than 8 GiB RAM and 6 GiB disk. Check capacity before activation.'
 ((activate==0)) || die 'Use staged installation without --activate'
fi
if ((activate));then
 rndc status >/dev/null
 if grep -Eqi 'response-policy|^[[:space:]]*view[[:space:]]' <<<"$conf";then die 'Existing policy or views. Use manual integration.';fi
fi
if ((interactive));then read -rp 'Install now? [y/N] > ' answer;[[ $answer == [yY] ]] || exit 1;fi
stage=$(mktemp -d /etc/bind/.gardev-stage.XXXXXXXX)
trap 'rm -rf -- "$stage"' EXIT
install -m644 examples/zone.conf "$stage/"
printf '# Local exceptions\n' >"$stage/allow.txt"
printf '# Local blocks\n' >"$stage/block.txt"
node - "$repo" "$profile" "$cats" "$stage" "$mirror" "$mode" <<'NODE'
const [repository,profile,list,stage,mirror,mode]=process.argv.slice(2)
const categories=profile==='custom'?list.split(',').map(x=>x.trim()):require('./config/profiles.json')[profile]
const cfg={repository,profile,categories,wildcard:false,target:'.',format:'raw',qualityPolicy:true,signedIndex:true}
if(mirror)cfg.mirror=mirror
if(mode==='isp')cfg.metricsFile='/var/lib/prometheus/node-exporter/gardev_rpz.prom'
require('./lib/io.cjs').save(stage+'/local.json',cfg)
NODE
if [[ $mode == isp ]];then install -d -m755 /var/lib/prometheus/node-exporter;fi
if [[ $layout == split ]];then
 sed 's/gardev-rpz"/gardev-threats"/;s@/rpz.zone@/threats.zone@' examples/zone.conf >>"$stage/zone.conf"
 for k in base threats;do GARDEV_ROOT="$stage" node split.cjs init "$k";done
else
 GARDEV_ROOT="$stage" node sync.cjs init
fi
copy_code
install -m644 systemd/gardev-rpz.* "$units/"
if [[ $layout == split ]];then install -m644 systemd/gardev-threats.* "$units/";fi
chmod 755 "$stage"
mv -T "$stage" "$d"
trap - EXIT
systemctl daemon-reload
if ((activate));then bash bin/activate.sh;else echo 'Staged. See PUBLIC.md or run sudo bash bin/activate.sh';fi
