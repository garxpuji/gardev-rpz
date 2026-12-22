#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
dir=$(mktemp -d)
trap 'rm -rf -- "$dir"' EXIT
cp -r config lib build.cjs "$dir/"
cd "$dir"
node build.cjs --fixture --base
node -e "let s=require('./dist/statistics.json');if(s.channel!=='base'||s.normalControls<500||s.categories.phishing||!s.categories.trustpositif)throw Error('Wrong Base channel')"
mv dist base-dist
mv work base-work
node build.cjs --fixture --threats
node -e "let s=require('./dist/statistics.json'); if(s.channel!=='threats'||s.health!=='fresh'||s.normalControls<500||Object.keys(s.categories).length!==3||s.categories.trustpositif)throw Error('Wrong channel')"
printf 'blocked.example\n' > sample
node -e "require('./lib/io.cjs').zone('sample','trial',1,false,new Set(),{format:'raw',origin:'gardev-threats'})"
named-checkzone -f raw gardev-threats trial
if named-checkzone -f raw gardev-rpz trial; then exit 1; fi
