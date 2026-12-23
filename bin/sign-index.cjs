'use strict'
const fs=require('node:fs'), crypto=require('node:crypto')
const {execFileSync}=require('node:child_process')
const gh=(...args)=>execFileSync('gh',args,{encoding:'utf8',maxBuffer:32*1024*1024})
const repo=process.env.GITHUB_REPOSITORY
const key=crypto.createPrivateKey(process.env.GARDEV_SIGNING_KEY)
delete process.env.GARDEV_SIGNING_KEY
const rotating=!!process.env.GARDEV_SIGNING_KEY_V2
const next=rotating?crypto.createPrivateKey(process.env.GARDEV_SIGNING_KEY_V2):null
delete process.env.GARDEV_SIGNING_KEY_V2
const promoted=rotating&&fs.existsSync('config/previous.pem')
const pub=fs.readFileSync(promoted?'config/previous.pem':'config/release.pem')
const current=rotating?fs.readFileSync(promoted?'config/release.pem':'config/next.pem','utf8'):undefined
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
  channels[kind]={tag:release.tag_name,sha256:sum.digest.slice(7)}
}
if(!channels.regular)throw Error('Publish regular profile first')
const payload=JSON.stringify({repository:repo,channels,successor:current})
const signature=crypto.sign(null,Buffer.from(payload),key)
if(!crypto.verify(null,Buffer.from(payload),pub,signature))throw Error('Signing key mismatch')
const doc={payload,signature:signature.toString('base64')}
if(rotating){
  const proof=crypto.sign(null,Buffer.from(payload),next)
  if(!crypto.verify(null,Buffer.from(payload),current,proof))throw Error('New key mismatch')
  doc.signatureV2=proof.toString('base64')
}
fs.writeFileSync('index.json',JSON.stringify(doc))
console.log(channels)
if(rows.some(r=>r.tag_name==='gardev-index'))gh('release','upload','gardev-index','index.json','--clobber')
else gh('release','create','gardev-index','--prerelease','--target',process.env.GITHUB_SHA,'--title','GarDev signed channel index','--notes','Public channel metadata, verified against config/release.pem.','index.json')

