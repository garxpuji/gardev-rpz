'use strict'
const fs=require('node:fs'),crypto=require('node:crypto')
const {download,digest,json}=require('./io.cjs')
function verify(doc,repo,kind,key) {
  if(typeof doc.payload!=='string'||![doc.signatureV2,doc.signature].some(s=>typeof s==='string'&&crypto.verify(null,Buffer.from(doc.payload),key,Buffer.from(s,'base64'))))
    throw Error('Invalid release index signature')
  const data=JSON.parse(doc.payload)
  const row=data.channels[kind]
  const prefix={regular:'rpz-v2',base:'base',threats:'security'}[kind]
  if(data.repository!==repo||!prefix||!new RegExp('^'+prefix+'-[0-9]+-[0-9]+$').test(row?.tag)||!/^[a-f0-9]{64}$/.test(row?.sha256))
    throw Error('Invalid channel or repository')
  return row
}
// Signature-only verify() is also used for historical key-transition proofs.
// Live metadata must additionally pass the clock and per-channel checks below.
const clock=()=>Math.floor(Date.now()/1000)
function inspect(doc,repo,kind,key,prior,now=clock()){
  const row=verify(doc,repo,kind,key)
  const {issued,expires,schema}=JSON.parse(doc.payload)
  const {published,tag,sha256}=row
  if(schema!==3||![issued,expires,published].every(Number.isSafeInteger)||
     published<=0||published>issued+300||issued>now+300||published>now+300||
     expires<=issued||expires-issued>86400||expires<=now||
     now-published>(kind==='threats'?7200:86400))throw Error('Invalid signed metadata time or schema')
  const fingerprint=crypto.createHash('sha256').update(doc.payload).digest('hex')
  if(prior!==undefined){
    if(prior?.repository!==repo||prior.kind!==kind||
       ![prior.issued,prior.published,prior.serial].every(Number.isSafeInteger)||
       ![prior.sha256,prior.fingerprint].every(v=>/^[0-9a-f]{64}$/.test(v))||
       typeof prior.tag!=='string')throw Error('Invalid signed channel checkpoint')
    if(issued<prior.issued||published<prior.published||
       (issued===prior.issued&&fingerprint!==prior.fingerprint)||
       (published===prior.published&&tag!==prior.tag)||
       (tag===prior.tag&&(sha256!==prior.sha256||published!==prior.published)))
      throw Error('Invalid signed metadata rollback or conflict')
  }
  return {repository:repo,kind,issued,expires,published,tag,sha256,fingerprint}
}
function failure(e){
  const msg=e.message||''
  if(/signature/i.test(msg))return 'signature'
  if(/rollback|conflict|snapshot serial/i.test(msg))return 'rollback'
  if(/checksum|digest/i.test(msg))return 'checksum'
  if(/time or schema/.test(msg))return 'expired_or_clock'
  return 'transport_or_format'
}
function channel(cfg,kind,root,preview=false) {
  // Diagnostics must never interrupt an update or write during preview.
  const record=event=>{
    if(preview)return
    try{
      const file=root+'/.distribution-'+kind+'.json'
      const stats=fs.existsSync(file)?json(file):{}
      stats[event]=(stats[event]||0)+1
      fs.writeFileSync(file+'.new',JSON.stringify(stats),{mode:0o600})
      fs.renameSync(file+'.new',file)
    }catch{console.warn('Distribution telemetry unavailable')}
  }
  const repo=cfg.repository
  if(!/^[\w-]+\/[\w.-]+$/.test(repo)||repo.endsWith('/..')||repo.endsWith('/.'))throw Error('Invalid repository')
  const bases=['https://github.com/'+repo+'/releases/download/']
  if(cfg.mirror){
    const u=new URL(cfg.mirror)
    if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('Invalid mirror')
    bases.push(u.href.replace(/\/?$/,'/'))
  }
  if(!cfg.mirror&&cfg.mirror!==false&&repo==='garxpuji/gardev-rpz')
    bases.push('https://garxpuji.github.io/gardev-rpz/')
  const key=fs.readFileSync(__dirname+'/../config/release.pem')
  const checkpoint=root+'/.verified-'+kind+'.json'
  const prior=fs.existsSync(checkpoint)?json(checkpoint):undefined
  let row,doc
  for(const base of bases){
    try{
      const hint=process.env.GARDEV_BASE_URL?.match(/\/(security-\d+-\d+)\/$/)?.[1]
      download(base+'gardev-index/index.json'+(hint?'?tag='+hint+'&slot='+Math.floor(clock()/60):''),'index',32768,20)
      doc=json('index')
      row=inspect(doc,repo,kind,key,prior)
      if(process.env.GARDEV_BASE_URL && process.env.GARDEV_BASE_URL!==bases[0]+row.tag+'/')
        throw Error('Signed index and pinned release differ. Retry after publication.')
      if(base!==bases[0])record('fallback')
      break
    }catch(e){record(failure(e));if(base===bases.at(-1))throw e}
  }
  const cache=root+'/.downloads'
  if(!preview)fs.mkdirSync(cache,{recursive:true,mode:0o700})
  function fetch(name,out,max,expected){
    const hash=name==='SHA256SUMS'?row.sha256:expected
    if(!/^[a-f0-9]{64}$/.test(hash)||!/^[\w.-]+$/.test(name))throw Error('Missing digest '+name)
    const file=cache+'/'+name
    if(name.endsWith('.gz')&&fs.existsSync(file)&&digest(file)===hash){
      fs.copyFileSync(file,out)
      return
    }
    for(const base of bases){
      try{
        download(base+row.tag+'/'+name,out,max)
        if(digest(out)!==hash)throw Error('Invalid signed checksum '+name)
        if(!preview&&name.endsWith('.gz')){
          fs.copyFileSync(out,file+'.tmp')
          fs.renameSync(file+'.tmp',file)
        }
        if(base!==bases[0])record('fallback')
        return
      }catch(e){record(failure(e));if(base===bases.at(-1))throw e}
    }
  }
  // Called under sync.lock only after snapshot, local policy and content checks.
  // A zone rollback must not roll back the trusted distribution checkpoint.
  function accept(serial){
    inspect(doc,repo,kind,key,prior)
    if(!Number.isSafeInteger(serial)||serial<=0||serial>row.published+300||
       (prior&&(serial<prior.serial||(row.tag===prior.tag&&serial!==prior.serial)||
         (row.tag!==prior.tag&&serial===prior.serial&&row.sha256!==prior.sha256))))
      throw Error('Invalid signed snapshot serial')
    if(preview||prior?.fingerprint===row.fingerprint)return
    const tmp=checkpoint+'.new'
    fs.writeFileSync(tmp,JSON.stringify({...row,serial})+'\n',{mode:0o600})
    fs.renameSync(tmp,checkpoint)
  }
  fetch.accept=serial=>{try{accept(serial)}catch(e){record(failure(e));throw e}}
  fetch.metadata=row
  return fetch
}
module.exports={verify,channel,inspect}
