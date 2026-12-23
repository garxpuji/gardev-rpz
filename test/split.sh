#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
dir=$(mktemp -d)
trap 'rm -rf -- "$dir"' EXIT
cp -r config lib build.cjs split.cjs "$dir/"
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

mkdir client mock
export GARDEV_ROOT="$PWD/client" GARDEV_FIXTURE=1
echo '{"profile":"family","format":"raw","qualityPolicy":true,"target":".","protectedDomains":["isp.example"]}' >client/local.json
touch client/{allow,block}.txt
export GARDEV_BASE_URL="file://$PWD/base-dist/"
node split.cjs init base
export GARDEV_BASE_URL="file://$PWD/dist/"
node split.cjs init threats
cat >mock/rndc <<'EOF'
#!/bin/bash
test "$1" = zonestatus || exit 2
node -e 'console.log("serial: "+require(process.env.GARDEV_ROOT+"/split.json").threats.serial)'
EOF
chmod +x mock/rndc
export PATH="$PWD/mock:$PATH"
# Isolate test resources from transient apt load on the CI runner.
cat >fixture.cjs <<'JS'
const model=require('./lib/reliability.cjs')
model.resources=()=>({available:20*2**30,free:10*2**30,load:0,cpu:0,io:0,memory:0})
JS
export NODE_OPTIONS="--require=$PWD/fixture.cjs"
sha256sum client/{split.json,threats.zone} >before
node split.cjs preview threats
sha256sum -c before
echo >>dist/statistics.json
(cd dist; sed -i '/  statistics.json$/d' SHA256SUMS; sha256sum statistics.json >>SHA256SUMS)
node split.cjs update threats
node -e 'if(require("./client/split.json").threats.skipped!==1)process.exit(1)'
# Verify local protectedDomains quarantines matching threats candidate.
cp -a dist protected-dist
node -e 'const fs=require("fs"),zlib=require("zlib"),crypto=require("crypto");
const d="protected-dist"; const gz=zlib.gzipSync("malware.example\nportal.isp.example\nshared.example\n");
fs.writeFileSync(d+"/malware.txt.gz",gz);
const h=crypto.createHash("sha256").update(gz).digest("hex");
const s=JSON.parse(fs.readFileSync(d+"/statistics.json","utf8"));
s.serial+=1; s.categories.malware.sha256=h; s.categories.malware.total=3;
fs.writeFileSync(d+"/statistics.json",JSON.stringify(s,null,2)+"\n");
const sums=fs.readdirSync(d).filter(f=>f!=="SHA256SUMS").sort().map(f=>crypto.createHash("sha256").update(fs.readFileSync(d+"/"+f)).digest("hex")+"  "+f).join("\n")+"\n";
fs.writeFileSync(d+"/SHA256SUMS",sums)'
if GARDEV_BASE_URL="file://$PWD/protected-dist/" node split.cjs update threats; then exit 1; fi
grep -q 'Protected service matched' client/quarantine-threats.json
echo broken >>dist/statistics.json
if node split.cjs update threats; then exit 1; fi
grep -q Checksum client/quarantine-threats.json
tail -1 before | sha256sum -c -
