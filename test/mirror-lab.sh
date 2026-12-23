#!/bin/bash
set -euo pipefail
lab=$(mktemp -d)
pid=''
trap 'if [[ -n $pid ]];then kill "$pid" || true;fi; rm -rf -- "$lab"' EXIT
cp -r config bin lib "$lab/"
cd "$lab"
mkdir -p www/{primary,mirror}/gardev-index client
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -keyout server.key -out server.crt \
 -subj '/CN=localhost' -addext 'subjectAltName=IP:127.0.0.1' 2>/dev/null
python3 - <<'PY' &
import ssl,http.server,os
ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
ctx.load_cert_chain('server.crt','server.key')
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),http.server.SimpleHTTPRequestHandler)
srv.socket=ctx.wrap_socket(srv.socket,server_side=True)
open('port','w').write(str(srv.server_port))
os.chdir('www')
srv.serve_forever()
PY
pid=$!
for i in {1..30};do [[ -s port ]] && break;sleep .1;done
export CURL_CA_BUNDLE="$lab/server.crt" NO_PROXY=127.0.0.1
node - <<'JS'
const fs=require('fs'),crypto=require('crypto'),assert=require('assert/strict')
const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519')
fs.writeFileSync('config/release.pem',publicKey.export({type:'spki',format:'pem'}))
const base='https://127.0.0.1:'+fs.readFileSync('port')+'/'
const repo='lab/gardev',now=Math.floor(Date.now()/1000)
const sha=body=>crypto.createHash('sha256').update(body).digest('hex')
const channels={}
for(const [kind,prefix] of Object.entries({base:'base',threats:'security',regular:'rpz-v2'})){
 const tag=prefix+'-2-1',path='www/mirror/'+tag+'/'
 fs.mkdirSync(path)
 const files={'allow.txt':'','block.txt':'','statistics.json':JSON.stringify({serial:now-100,channel:kind==='regular'?'full':kind,categories:{}})}
 const sums=Object.entries(files).map(([f,body])=>{fs.writeFileSync(path+f,body);return sha(body)+'  '+f}).join('\n')+'\n'
 fs.writeFileSync(path+'SHA256SUMS',sums)
 channels[kind]={tag,published:now-60,sha256:sha(sums)}
}
function metadata(issued){
 const payload=JSON.stringify({schema:3,repository:repo,issued,expires:issued+3600,channels})
 return JSON.stringify({payload,signatureV2:crypto.sign(null,Buffer.from(payload),privateKey).toString('base64')})
}
const mirror='www/mirror/gardev-index/index.json'
fs.writeFileSync(mirror,metadata(now))
fs.writeFileSync('www/primary/gardev-index/index.json',metadata(now))
const io=require('./lib/io.cjs'),transport=io.download
io.download=(url,...rest)=>{
 if(url.startsWith('https://github.com/'))throw Error('Simulated primary offline')
 assert(url.startsWith(base))
 return transport(url,...rest)
}
const {audit}=require('./bin/audit-mirror.cjs')
const check=()=>audit(repo,base+'primary/',base+'mirror/',publicKey)
assert.equal(check().threats.tag,'security-2-1')
const {channel}=require('./lib/public.cjs')
const get=()=>channel({repository:repo,mirror:base+'mirror/'},'threats',process.cwd()+'/client')
const reader=get()
reader('SHA256SUMS','sums',200000)
reader.accept(now-100)
fs.writeFileSync(mirror,metadata(now-5))
assert.throws(check,/differs/)
assert.throws(get,/rollback/)
fs.writeFileSync(mirror,metadata(now))
fs.writeFileSync('www/mirror/security-2-1/SHA256SUMS','truncated')
assert.throws(()=>get()('SHA256SUMS','sums',200000),/checksum/)
console.log('TLS LAB PASS: isolated mirror, offline primary, stale mirror and truncated manifest')
JS
