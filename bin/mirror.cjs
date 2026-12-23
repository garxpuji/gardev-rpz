'use strict'
const fs=require('fs'),path=require('path'),crypto=require('crypto')
const {inspect}=require('../lib/public.cjs')
const {download,digest}=require('../lib/io.cjs')
const policy=require('../config/redistribution.json')
const repo='garxpuji/gardev-rpz'
function allowed(name,meta) {
  if(!Object.hasOwn(policy,name)||!meta||meta.stale||meta.origin!=='primary')return false
  const rule=policy[name]
  const match=(items,expected)=>Array.isArray(items)&&items.length===expected.length&&
    items.every((x,i)=>x.url===expected[i]&&!x.skipped&&!x.expired)
  return rule.license==='GPL-3.0-only'&&match(meta.sources,rule.sources)&&match(meta.supplements||[],rule.supplements)
}
function main(){
  const root='site',assets='https://github.com/'+repo+'/releases/download/'
  fs.mkdirSync(root+'/gardev-index',{recursive:true})
  const manifest=root+'/gardev-index/index.json'
  download(assets+'gardev-index/index.json?run='+process.env.GITHUB_RUN_ID,manifest,32768,25)
  const doc=JSON.parse(fs.readFileSync(manifest)),key=fs.readFileSync('config/release.pem')
  const files=[]
  for(const kind of ['regular','base','threats']){
    const row=inspect(doc,repo,kind,key)
    const dir=path.join(root,row.tag)
    fs.mkdirSync(dir)
    function copy(name,hash,max=150000000){
      const out=path.join(dir,name)
      if(!/^[0-9a-f]{64}$/.test(hash))throw Error('Missing checksum '+name)
      download(assets+row.tag+'/'+name,out,max)
      if(digest(out)!==hash)throw Error('Mismatch '+name)
      files.push(row.tag+'/'+name)
    }
    copy('SHA256SUMS',row.sha256,200000)
    const sums=new Map(fs.readFileSync(dir+'/SHA256SUMS','utf8').trim().split('\n').map(s=>s.split(/\s+/).reverse()))
    for(const file of ['statistics.json','allow.txt','block.txt'])copy(file,sums.get(file),5000000)
    const info=JSON.parse(fs.readFileSync(dir+'/statistics.json'))
    for(const [name,meta] of Object.entries(info.categories)){
      if(!allowed(name,meta))continue
      const file=name+'.txt.gz'
      if(meta.sha256!==sums.get(file))throw Error('Unverified category')
      copy(file,meta.sha256)
    }
  }
  for(const file of ['HaGeZi-GPL-3.0.txt','JudolGuard.txt'])fs.copyFileSync('upstream-licenses/'+file,root+'/'+file)
  fs.copyFileSync('REDISTRIBUTION.md',root+'/REDISTRIBUTION.txt')
  fs.copyFileSync('config/redistribution.json',root+'/sources.json')
  const notice='GarDev RPZ partial public mirror | '+new Date().toISOString()+
    '\nHaGeZi DNS Blocklists, GPL-3.0. Modified by GarDev via filtering, normalization and deduplication. Gambling incorporates JudolGuard by FysoraDNS, CC BY 4.0. No endorsement. See sources.json and license files.\n'
  fs.writeFileSync(root+'/NOTICE.txt',notice)
  fs.writeFileSync(root+'/index.html','<!doctype html><html lang="id"><meta charset="utf-8"><title>GarDev RPZ · Mirror</title><h1>GarDev RPZ</h1><p>Mirror publik terbatas. Aset yang tidak terdaftar tetap memerlukan sumber utama.</p><pre>'+notice+'</pre><ul>'+
    ['gardev-index/index.json','NOTICE.txt','HaGeZi-GPL-3.0.txt','JudolGuard.txt','REDISTRIBUTION.txt','sources.json',...files].map(x=>'<li><a href="'+x+'">'+x+'</a></li>').join('')+'</ul></html>')
  console.log(files)
}
if(require.main===module)main()
module.exports={allowed}
