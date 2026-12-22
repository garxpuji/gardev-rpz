#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
[[ $EUID == 0 ]] || { echo "Use sudo"; exit 1; }
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
for cmd in node named-checkzone named-compilezone named-checkconf rndc curl sort gzip flock systemctl; do
  command -v "$cmd" >/dev/null || { echo "Missing: $cmd"; exit 1; }
done
node -e 'if (Number(process.versions.node.split(".")[0])<18) throw Error("Need Node 18+")'

d=/etc/bind/gardev-rpz
lib=/usr/local/lib/gardev-rpz

if [[ "${1:-}" == "--upgrade" ]]; then
  [[ -e $d/local.json ]] || { echo "No existing installation in $d. Run fresh install instead."; exit 1; }
  install -d -m 755 "$lib" "$lib/config" "$lib/lib" /usr/local/sbin /etc/systemd/system
  install -m 644 lib/*.cjs "$lib/lib/"
  install -m 644 config/feeds.json config/profiles.json "$lib/config/"
  install -m 644 split.cjs sync.cjs "$lib/"
  install -m 755 bin/gardev-rpz /usr/local/sbin/gardev-rpz
  install -m 644 systemd/gardev-rpz.* /etc/systemd/system/
  systemctl daemon-reload
  /usr/local/sbin/gardev-rpz status || true
  echo "Code upgraded. Run 'sudo gardev-rpz check' then 'sudo gardev-rpz update' when ready."
  exit 0
fi

[[ ! -e $d/rpz.zone ]] || { echo "Already initialized. Use 'sudo bash install.sh --upgrade' to update code, or edit $d/local.json and run 'sudo gardev-rpz update'."; exit 1; }
conf=$(named-checkconf -p)
if grep -Eqi 'zone[[:space:]]+"gardev-rpz\.?"' <<<"$conf"; then
  echo 'Zone name already used. See README.'; exit 1
fi

repo=${1:-}
profile=${2:-}
if [[ -z $repo ]]; then
  read -rp 'GitHub OWNER/REPO [garxpuji/gardev-rpz]: ' repo
  repo=${repo:-garxpuji/gardev-rpz}
fi
if [[ -z $profile ]]; then
  select profile in lite security standard family strict adblock ultimate custom; do
    [[ -n $profile ]] && break
  done
fi
cats=${3:-}
if [[ $profile == custom && -z $cats ]]; then
  read -rp 'Comma-separated categories (e.g. malware,phishing): ' cats
fi

install -d -m 755 "$d" "$lib" "$lib/config" "$lib/lib" /usr/local/sbin /etc/systemd/system
install -m 644 lib/*.cjs "$lib/lib/"
install -m 644 config/feeds.json config/profiles.json "$lib/config/"
install -m 644 split.cjs sync.cjs "$lib/"
install -m 644 examples/zone.conf "$d/"
install -m 755 bin/gardev-rpz /usr/local/sbin/gardev-rpz
[[ -e $d/allow.txt ]] || printf '# Local domain exceptions (one ASCII domain per line)\n' > "$d/allow.txt"
[[ -e $d/block.txt ]] || printf '# Local blocked domains (one ASCII domain per line)\n' > "$d/block.txt"
chmod 644 "$d/allow.txt" "$d/block.txt"

node - "$repo" "$profile" "$cats" <<'NODE'
const [repository, profile, list] = process.argv.slice(2)
const profiles = require('./config/profiles.json')
if (!Object.hasOwn(profiles, profile)) throw Error('Unknown profile')
const categories = profile === 'custom' ? list.split(',').map(s => s.trim()) : profiles[profile]
require('./lib/policy.cjs').select(categories, require('./config/feeds.json'))
require('./lib/io.cjs').save('/etc/bind/gardev-rpz/local.json', {
  repository,
  profile,
  categories,
  wildcard: false,
  target: '.',
  format: 'raw'
})
NODE

install -m 644 systemd/gardev-rpz.* /etc/systemd/system/
systemctl daemon-reload
/usr/local/sbin/gardev-rpz init
echo 'Ready. Review /etc/bind/gardev-rpz/zone.conf, integrate BIND and enable the timer as described in README.'
