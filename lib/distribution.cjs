'use strict'
const fs=require('node:fs'),crypto=require('node:crypto'),cp=require('node:child_process')
const {inspect,verify}=require('./public.cjs')
const {json}=require('./io.cjs')
const root=process.env.GARDEV_ROOT||'/etc/bind/gardev-rpz'
function read(base){
  const url=new URL(base.replace(/\/?$/,'/')+'gardev-index/index.json?slot='+Math.floor(Date.now()/60000))
  if(url.protocol!=='https:'||url.username||url.password||url.hash)throw Error('Invalid HTTPS endpoint')
  return JSON.parse(cp.execFileSync('curl',['-q','-fsSL','--proto','=https','--max-time','12','--max-filesize','32768','--',url.href],
    {encoding:'utf8',timeout:14000,maxBuffer:32768,stdio:['ignore','pipe','ignore']}))
}
function audit(cmd){
  const cfg=json(root+'/local.json'),state=json(root+'/split.json'),repo=cfg.repository
  const key=fs.readFileSync(__dirname+'/../config/release.pem')
  const result={signed:!!cfg.signedIndex,keySha256:crypto.createHash('sha256').update(key).digest('hex'),channels:{}}
  const online=cmd!=='distribution-status'
  const mirror=cfg.mirror===false?null:cfg.mirror||(repo==='garxpuji/gardev-rpz'?'https://garxpuji.github.io/gardev-rpz/':null)
  const docs={}
  if(online){
    for(const [name,url] of Object.entries({primary:'https://github.com/'+repo+'/releases/download/',mirror})){
      if(!url||cmd==='verify'&&name==='mirror')continue
      try{docs[name]=read(url)}catch{docs[name]=null}
    }
  }
  for(const k of ['base','threats']){
    const f=root+'/.verified-'+k+'.json'
    const last=fs.existsSync(f)?json(f):null
    const c=result.channels[k]={last,localValid:!!(cfg.signedIndex&&last&&last.repository===repo&&last.kind===k&&
      last.serial===state[k].release&&last.expires>Date.now()/1000)}
    for(const [name,doc] of Object.entries(docs)){
      const data=c[name]={reachable:!!doc,valid:false}
      if(!doc)continue
      try{
        const row=inspect(doc,repo,k,key,undefined)
        Object.assign(data,{tag:row.tag,issued:row.issued,expires:row.expires,fingerprint:row.fingerprint,
          activeTag:last?.tag===row.tag&&last.sha256===row.sha256})
        inspect(doc,repo,k,key,last||undefined)
        data.valid=true
        try{verify({...doc,signature:null},repo,k,key);data.v2=true}catch{data.v2=false}
      }catch(e){data.error=e.message.slice(0,110)}
    }
    if(cmd==='mirror-status'){
      c.inSync=!!(c.primary?.valid&&c.mirror?.valid&&c.primary.fingerprint===c.mirror.fingerprint)
      c.lag=c.primary?.issued&&c.mirror?.issued?Math.max(0,c.primary.issued-c.mirror.issued):null
    }
  }
  return result
}
if(require.main===module){
 const cmd=process.argv[2],report=audit(cmd)
 console.log(JSON.stringify(report,null,2))
 if(Object.values(report.channels).some(c=>!c.localValid||cmd==='verify'&&(!c.primary?.valid||!c.primary.activeTag)||
     cmd==='mirror-status'&&!c.inSync))process.exitCode=1
}
module.exports={audit}
