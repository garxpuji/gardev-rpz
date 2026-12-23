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
function channel(cfg,kind,root) {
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
  let row
  for(const base of bases){
    try{
      const hint=process.env.GARDEV_BASE_URL?.match(/\/(security-\d+-\d+)\/$/)?.[1]
      download(base+'gardev-index/index.json'+(hint?'?tag='+hint:''),'index',32768,20)
      row=verify(json('index'),repo,kind,key)
      break
    }catch(e){if(base===bases.at(-1))throw e}
  }
  if(process.env.GARDEV_BASE_URL && process.env.GARDEV_BASE_URL!==bases[0]+row.tag+'/')
    throw Error('Signed index and pinned release differ. Retry after publication.')
  const cache=root+'/.downloads'
  fs.mkdirSync(cache,{recursive:true,mode:0o700})
  return (name,out,max,expected)=>{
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
        if(name.endsWith('.gz')){
          fs.copyFileSync(out,file+'.tmp')
          fs.renameSync(file+'.tmp',file)
        }
        return
      }catch(e){if(base===bases.at(-1))throw e}
    }
  }
}
module.exports={verify,channel}
