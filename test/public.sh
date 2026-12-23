#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
bash -n bin/activate.sh
bash -n install.sh
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
printf '1\n1\nn\nn\n' | bash install.sh > "$tmp" && exit 1
grep 'family | split' "$tmp"
rm -f "$tmp"
for mode in client isp publisher monitoring upgrade uninstall;do
 bash install.sh --mode "$mode" --profile family --plan
done
bash install.sh --mode isp --profile custom --categories phishing,malware --plan
bash install.sh --mode client --profile combined --plan
if bash install.sh --mode client --profile invalid --plan 2>/dev/null;then exit 1;fi
if bash install.sh --mode client --profile security --layout split --plan;then exit 1;fi
if bash install.sh --mode client --profile security --mirror http://example.org --plan;then exit 1;fi
node test/public.cjs
node test/signer.cjs
node test/replay.cjs
node test/distribution.cjs
node test/rotation.cjs
echo PUBLIC_TEST_PASS
