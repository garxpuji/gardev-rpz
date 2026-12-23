'use strict'
// Run from the repository. No writes outside a private temporary directory.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {download,digest,json}=require('../lib/io.cjs')
const {inspect}=require('../lib/public.cjs')
const {allowed}=require('./mirror.cjs')
function audit(repo,primary,mirror,key){
 const before=process.cwd(),dir=fs.mkdtempSync(path.join(os.tmpdir(),'gardev-audit-'))
 try{
  process.chdir(dir)
  for(const [name,base] of [['primary',primary],['mirror',mirror]]){
   const u=new URL(base)
   if(u.protocol!=='https:'||u.username||u.password||u.hash||u.search||!base.endsWith('/'))throw Error('Expected HTTPS base ending in /')
   download(base+'gardev-index/index.json',name,32768,20)
  }
  const result={}
  for(const kind of ['regular','base','threats']){
   const target=inspect(json('primary'),repo,kind,key)
   const row=inspect(json('mirror'),repo,kind,key)
   if(row.fingerprint!==target.fingerprint)throw Error('Mirror index differs from publisher '+kind)
   const copy=(name,hash,max)=>{
    download(mirror+row.tag+'/'+name,name,max,60)
    if(digest(name)!==hash)throw Error('Mirror checksum failed '+name)
   }
   copy('SHA256SUMS',row.sha256,200000)
   const sums=new Map(fs.readFileSync('SHA256SUMS','utf8').trim().split('\n').map(s=>s.split(/\s+/).reverse()))
   for(const file of ['statistics.json','allow.txt','block.txt'])copy(file,sums.get(file),5000000)
   const stats=json('statistics.json')
   if(stats.channel!==(kind==='regular'?'full':kind)||!Number.isSafeInteger(stats.serial)||stats.serial>row.published+300)
     throw Error('Inconsistent statistics '+kind)
   const included=[],omitted=[]
   for(const [name,meta] of Object.entries(stats.categories)){
    if(!allowed(name,meta)){omitted.push(name);continue}
    const file=name+'.txt.gz'
    if(meta.sha256!==sums.get(file))throw Error('Inconsistent category '+name)
    copy(file,meta.sha256,150000000)
    included.push(name)
   }
   result[kind]={tag:row.tag,expires:row.expires,included,omitted}
  }
  return result
 }finally{process.chdir(before);fs.rmSync(dir,{recursive:true,force:true})}
}
if(require.main===module){
 const repo='garxpuji/gardev-rpz'
 console.log(JSON.stringify(audit(repo,'https://github.com/'+repo+'/releases/download/',
   process.argv[2]||'https://garxpuji.github.io/gardev-rpz/',fs.readFileSync(__dirname+'/../config/release.pem')),null,2))
}
module.exports={audit}
