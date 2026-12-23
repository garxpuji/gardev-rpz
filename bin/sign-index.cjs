'use strict'
const fs=require('node:fs'), crypto=require('node:crypto')
const {execFileSync}=require('node:child_process')
const gh=(...args)=>execFileSync('gh',args,{encoding:'utf8',maxBuffer:32*1024*1024})
const repo=process.env.GITHUB_REPOSITORY
const retired=process.env.GARDEV_RETIRE_LEGACY==='1'
const rotating=!!process.env.GARDEV_SIGNING_KEY_V2
if(!rotating&&(retired||repo==='garxpuji/gardev-rpz'))throw Error('Missing current signing key')
const staged=rotating&&fs.existsSync('config/next.pem')
if(retired&&staged)throw Error('Promote the staged key before retirement')
const current=rotating?fs.readFileSync(staged?'config/next.pem':'config/release.pem','utf8'):undefined
const next=rotating?crypto.createPrivateKey(process.env.GARDEV_SIGNING_KEY_V2):null
const key=retired?null:crypto.createPrivateKey(process.env.GARDEV_SIGNING_KEY)
delete process.env.GARDEV_SIGNING_KEY
delete process.env.GARDEV_SIGNING_KEY_V2
const pub=retired?null:fs.readFileSync(rotating&&!staged?'config/previous.pem':'config/release.pem')
const rows=JSON.parse(gh('api','repos/'+repo+'/releases?per_page=60')).filter(r=>!r.draft)
rows.sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at))
const channels={}
for(const [kind,prefix] of Object.entries({regular:'rpz-v2',base:'base',threats:'security'})){
  const release=rows.find(r=>r.prerelease===(kind!=='regular') && new RegExp('^'+prefix+'-[0-9]+-[0-9]+$').test(r.tag_name))
  if(!release)continue
  const [,id,attempt]=release.tag_name.match(/-(\d+)-(\d+)$/)
  const run=JSON.parse(gh('api','repos/'+repo+'/actions/runs/'+id+'/attempts/'+attempt))
  const workflow=kind==='regular'?'update':kind
  if(run.head_branch!=='main'||run.conclusion!=='success'||run.path!=='.github/workflows/'+workflow+'.yml'||run.head_sha!==release.target_commitish)
    throw Error('Unverified build '+release.tag_name)
  const sum=release.assets.find(a=>a.name==='SHA256SUMS')
  if(!/^sha256:[a-f0-9]{64}$/.test(sum?.digest))throw Error('No checksums')
  const published=Math.floor(Date.parse(release.published_at)/1000)
  if(!Number.isSafeInteger(published)||published>Math.floor(Date.now()/1000)+300)throw Error('Invalid publication time')
  channels[kind]={tag:release.tag_name,sha256:sum.digest.slice(7),published}
}
if(Object.keys(channels).length!==3)throw Error('Incomplete channel inventory')
const issued=Math.floor(Date.now()/1000)
const payload=JSON.stringify({schema:3,issued,expires:issued+86400,repository:repo,channels,successor:current})
function sign(privateKey,publicKey){
  const sig=crypto.sign(null,Buffer.from(payload),privateKey)
  if(!crypto.verify(null,Buffer.from(payload),publicKey,sig))throw Error('Signing key mismatch')
  return sig.toString('base64')
}
const doc={payload}
if(rotating)doc.signatureV2=sign(next,current)
if(!retired)doc.signature=sign(key,pub)
fs.writeFileSync('index.json',JSON.stringify(doc))
console.log(channels)
if(rows.some(r=>r.tag_name==='gardev-index'))gh('release','upload','gardev-index','index.json','--clobber')
else gh('release','create','gardev-index','--prerelease','--target',process.env.GITHUB_SHA,'--title','GarDev signed channel index','--notes','Public channel metadata, verified against config/release.pem.','index.json')

