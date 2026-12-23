#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
for file in *.cjs lib/*.cjs test/*.cjs; do node --check "$file"; done
for file in install.sh uninstall.sh bin/gardev-rpz test/check.sh; do bash -n "$file"; done
node test/policy.cjs
node test/feed.cjs
node test/evidence.cjs
node test/quality.cjs
node test/reliability.cjs
bash test/split.sh
node test/supplement.cjs
named-checkconf examples/zone.conf

scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
cp -r lib config examples build.cjs sync.cjs "$scratch/"
cd "$scratch"

node build.cjs --fixture
node -e 'const s=require("./dist/statistics.json"); if(s.release!=="2.7.2" || s.familyAudit.criticalMatches!==0 || !s.categories.malware.unchangedSince)throw Error("missing feed telemetry")'
test -s dist/allow.txt
test -s dist/block.txt
(cd dist && sha256sum -c SHA256SUMS)
for z in dist/*.zone.gz; do
  gzip -dc "$z" > test.zone
  named-checkzone -q gardev-rpz test.zone
done
expected=$(node -p "Object.keys(require('./config/feeds.json')).length + 1")
test "$(gzip -dc dist/domains.txt.gz | wc -l)" -eq "$expected"

mv dist previous
rm -rf work
node build.cjs --fixture
node -e 'for(const x of Object.values(require("./dist/statistics.json").categories))if(x.added||x.removed)throw Error("bad delta")'

# Verify profile category edit does not trip prior guard
rm -rf previous work
mv dist previous
node -e 'const fs=require("node:fs"),p=JSON.parse(fs.readFileSync("config/profiles.json"));p.custom=["malware","phishing","tracker","ads"];fs.writeFileSync("config/profiles.json",JSON.stringify(p,null,2))'
node build.cjs --fixture

# Verify client sync init, check, raw compile, custom target redirect, and status
client="$scratch/client"
mkdir -p "$client"
cp examples/zone.conf "$client/zone.conf"
printf 'allowed.example\n' > "$client/allow.txt"
printf 'localblock.example\n' > "$client/block.txt"
cat > "$client/local.json" <<'JSON'
{
  "repository": "garxpuji/gardev-rpz",
  "profile": "security",
  "categories": ["malware", "phishing", "cryptomining"],
  "wildcard": true,
  "target": "lamanlabuh.isp.example",
  "format": "raw",
  "metricsFile": "./metrics.prom"
}
JSON
GARDEV_ROOT="$client" GARDEV_BASE_URL="file://$scratch/dist/" GARDEV_FIXTURE=1 node sync.cjs init
GARDEV_ROOT="$client" GARDEV_BASE_URL="file://$scratch/dist/" GARDEV_FIXTURE=1 node sync.cjs check
GARDEV_ROOT="$client" node sync.cjs status --json > "$client/status.json"
named-compilezone -q -f raw -F text -s full -o "$client/decompiled.txt" gardev-rpz "$client/rpz.zone"
grep -q 'localblock\.example\.gardev-rpz\..*CNAME.*lamanlabuh\.isp\.example\.' "$client/decompiled.txt"
grep -q 'allowed\.example\.gardev-rpz\..*CNAME.*rpz-passthru\.' "$client/decompiled.txt"
grep -q 'lamanlabuh\.isp\.example\.gardev-rpz\..*CNAME.*rpz-passthru\.' "$client/decompiled.txt"
grep -q 'gardev_rpz_sync_success 1' "$client/metrics.prom"
grep -Fq 'gardev_rpz_category_stale{category="phishing"} 0' "$client/metrics.prom"
grep -Fq 'gardev_rpz_category_fetched_timestamp_seconds{category="phishing"}' "$client/metrics.prom"
# Simulate BIND control and the second, asynchronous RPZ readiness event.
mkdir mock
cat > mock/rndc <<'MOCK'
#!/bin/bash
set -eu
if [[ $1 == zonestatus ]]; then
  echo "serial: $(cat "$GARDEV_ROOT/serial")"
elif [[ $1 == reload ]]; then
  named-compilezone -q -f raw -F text -s full -o "$GARDEV_ROOT/test.txt" gardev-rpz "$GARDEV_ROOT/rpz.zone"
  awk '/ IN[[:space:]]+SOA|[[:space:]]SOA[[:space:]]/{print $7; exit}' "$GARDEV_ROOT/test.txt" > "$GARDEV_ROOT/serial"
fi
MOCK
cat > mock/journalctl <<'MOCK'
#!/bin/bash
echo "zone gardev-rpz/IN: loaded serial $(cat "$GARDEV_ROOT/serial")"
echo 'rpz: gardev-rpz: reload done: success'
MOCK
chmod +x mock/*
echo 10 > "$client/serial"
node -e 'let c=require("./client/local.json"); Object.assign(c,{qualityPolicy:true,wildcard:false,verifyIndex:true});require("fs").writeFileSync("client/local.json",JSON.stringify(c))'
PATH="$PWD/mock:$PATH" GARDEV_ROOT="$client" GARDEV_BASE_URL="file://$scratch/dist/" GARDEV_FIXTURE=1 node sync.cjs update
test -s "$client/previous.json"
grep -q 'gardev_rpz_selective_wildcards 0' "$client/metrics.prom"
echo "All Gardev RPZ checks passed"
