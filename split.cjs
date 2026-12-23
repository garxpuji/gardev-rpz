'use strict'
// Family/raw only. Caller holds sync.lock for the whole transaction.
const fs = require('node:fs')
const {run, download, digest, json, save, unpack, rm, count, sort, rules, scan, zone} = require('./lib/io.cjs')
const {guard, targetName} = require('./lib/policy.cjs')
const {assess, localProtected} = require('./lib/quality.cjs')
const {normal} = require('./lib/registry.cjs')
const {resources,busy,audit,inspect}=require('./lib/reliability.cjs')
const feeds = require('./config/feeds.json')
const zones = {
  base: ['gardev-rpz', 'rpz.zone', ['trustpositif','adult','gambling']],
  threats: ['gardev-threats','threats.zone',['malware','phishing','cryptomining']]
}
const root = process.env.GARDEV_ROOT || '/etc/bind/gardev-rpz'
const cfg = json(root+'/local.json')
const protectedBase = fs.existsSync(root+'/.guard-enabled') && process.argv[2]==='update' && process.argv[3]==='base'
function protect(step) {
  if(protectedBase) run('python3',[__dirname+'/guard.py',step])
}
const mode = process.argv[2]
const dry=mode==='preview'
function capacity(k) {
  const reason=busy(resources(root),k,fs.existsSync(root+'/.guard-enabled'))
  if(reason)throw Object.assign(Error('Deferred: '+reason),{defer:reason})
}
const now = () => Math.floor(Date.now()/1000)
const read = file => fs.existsSync(file) ? json(file) : {}
const state = () => read(root+'/split.json')
const put = (file,x) => { save(file+'.new',x); fs.renameSync(file+'.new',file) }
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms))
function serial(name) {
  const value = run('rndc',['zonestatus',name]).match(/^\s*serial:\s*(\d+)/m)
  if (!value) throw Error('Missing active serial '+name)
  return Number(value[1])
}
async function reload(name,expected) {
  const start = now()-1
  run('rndc',['reload',name])
  for (let i=0;i<150;i++) {
    await wait(2000)
    if (serial(name)!==expected) continue
    const log=run('journalctl',['-u','named.service','--since','@'+start,'-o','cat','--no-pager','-g','^(zone '+name+'/IN: loaded serial |rpz: '+name+': reload done:)'])
    const at=log.lastIndexOf('zone '+name+'/IN: loaded serial '+expected+'\n')
    if (at>=0 && log.slice(at).includes('rpz: '+name+': reload done: success')) return
  }
  throw Error('RPZ index timeout '+name)
}
function metrics(s) {
  if (!cfg.metricsFile || !s.base || !s.threats) return
  const out=[]
  for (const k of Object.keys(zones)) {
    const z=s[k]
    for (const field of ['count','serial','release','checked','reloadSeconds','success','changed','fetched','applied'])
      out.push('gardev_rpz_zone_'+field.replace('reloadSeconds','reload_seconds')+'{zone="'+k+'"} '+z[field])
    for (const [cat,info] of Object.entries(z.freshness)) {
      out.push('gardev_rpz_category_fetched_timestamp_seconds{category="'+cat+'"} '+info.fetched,
        'gardev_rpz_category_unchanged_since_seconds{category="'+cat+'"} '+info.unchangedSince)
    }
  }
  const summary={
    sync_success:Math.min(s.base.success,s.threats.success),last_sync_timestamp_seconds:Math.max(s.base.checked,s.threats.checked),
    release_serial:s.base.release,'domains_total{profile="family"}':s.count,selective_wildcards:s.base.selective.length,
    critical_matches:0,review_candidates:s.review.length,scoped_exceptions:s.base.exceptions.length,
    reload_seconds:s[s.last].reloadSeconds
  }
  for (const [k,v] of Object.entries(summary)) out.push('gardev_rpz_'+k+' '+v)
  fs.writeFileSync(cfg.metricsFile+'.new',out.join('\n')+'\n',{mode:0o644})
  fs.renameSync(cfg.metricsFile+'.new',cfg.metricsFile)
}
function publish(s) {
  const entries=new Map()
  for(const r of [...s.base.review,...s.threats.review]) {
    if(!entries.has(r.name)) entries.set(r.name,{...r,sources:[]})
    entries.get(r.name).sources.push(...r.sources)
  }
  s.review=[...entries.values()].sort((a,b)=>a.name.localeCompare(b.name))
  s.hash=require('node:crypto').createHash('sha256').update(s.base.hash+s.threats.hash).digest('hex')
  put(root+'/split.json',s)
  put(root+'/state.json',{...s,release:s.base.release,exceptions:s.base.exceptions,selective:s.base.selective,format:'raw',checked:now()})
  metrics(s)
}
function source(k) {
  const repo=cfg.repository
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw Error('Bad repository')
  const releases='https://github.com/'+repo+'/releases/'
  const pattern=k==='base'?/^base-\d+-\d+$/:/^security-\d+-\d+$/
  download('https://api.github.com/repos/'+repo+'/releases?per_page=60','index',12000000,30)
  const tag=json('index').sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at)).find(r=>r.prerelease && !r.draft && pattern.test(r.tag_name))
  if(!tag) throw Error('No release for '+k)
  return releases+'download/'+tag.tag_name+'/'
}
async function update(k,init) {
  const [name,file,cats]=zones[k], dst=root+'/'+file
  const s=state(), old=s[k]
  if (init ? old || fs.existsSync(dst) : !old || !fs.existsSync(dst)) throw Error('Unexpected zone state')
  if (!init && serial(name)!==old.serial) throw Error('Active zone drift')
  if(!init)capacity(k)
  const signed=cfg.signedIndex && require('./lib/public.cjs').channel(cfg,k,root,dry)
  const base=signed || process.env.GARDEV_BASE_URL || source(k)
  function phase(n) {
    if(k==='threats' && process.env.GARDEV_PHASE) fs.writeFileSync(process.env.GARDEV_PHASE,String(n))
  }
  function get(n,max=150000000) {
    phase(1)
    if(signed)signed(n,n,max,n==='SHA256SUMS'?null:sums.get(n))
    else if(base.startsWith('file://')) fs.copyFileSync(new URL(n,base),n)
    else download(base+n,n,max)
    phase(2)
    if(n!=='SHA256SUMS' && digest(n)!==sums.get(n)) throw Error('Checksum '+n)
  }
  get('SHA256SUMS',200000)
  const sums=new Map(fs.readFileSync('SHA256SUMS','utf8').trim().split('\n').map(l=>l.trim().split(/\s+/).reverse()))
  get('statistics.json',1000000)
  const stats=json('statistics.json'), maxAge=k==='base'?86400:7200
  if(stats.version!==2 || stats.channel!==k || stats.health!=='fresh' ||
     !(stats.normalControls>=500) || stats.familyAudit.criticalMatches!==0 || !Number.isSafeInteger(stats.serial) ||
     stats.serial<(old?.release||0) || stats.serial>now()+300 || now()-stats.serial>maxAge) throw Error('Rejected snapshot '+k)
  const target=targetName(cfg.target)
  const extraProtected=localProtected(cfg,root)
  const freshness={}
  for(const cat of cats) {
    const m=stats.categories[cat]
    if(!Number.isSafeInteger(m.fetched)||m.stale||now()-m.fetched>maxAge||m.fetched>now()+300)throw Error('Stale '+cat)
    if(!/^[a-f0-9]{64}$/.test(m.sha256)||m.sha256!==sums.get(cat+'.txt.gz'))throw Error('Category hash '+cat)
    freshness[cat]={evidence:m.evidence,sha256:m.sha256,sources:[...m.sources,...(m.supplements||[])],total:m.total,fetched:m.fetched,unchangedSince:m.unchangedSince||m.fetched,origin:m.origin}
  }
  const fetched=Math.min(...Object.values(freshness).map(c=>c.fetched))
  const inputs=JSON.stringify([target,extraProtected,...cats.map(c=>[stats.categories[c].sha256,stats.categories[c].total]),
    ...['allow.txt','block.txt'].map(f=>[sums.get(f),digest(root+'/'+f)]),digest(__filename),
    ...['registry','quality','policy','io','reliability'].map(f=>digest(require.resolve('./lib/'+f+'.cjs'))),digest(require.resolve('./config/feeds.json'))])
  if(old && old.inputs===inputs && digest(dst)===old.zone && digest(root+'/'+k+'.names')===old.namesHash) {
    if(signed)signed.accept(stats.serial)
    if(!dry){
      Object.assign(old,{checked:now(),success:1,changed:0,release:stats.serial,freshness,fetched,
        skipped:(old.skipped||0)+1,deferred:0,quarantine:null})
      s.last=k
      publish(s)
    }
    console.log(k,'unchanged',stats.serial)
    return
  }
  for(const cat of cats) {
    const m=stats.categories[cat]
    const path=cat+'.txt'
    get(path+'.gz')
    if(digest(path+'.gz')!==m.sha256)throw Error('Category hash '+cat)
    unpack(path+'.gz',path)
    const n=count(path)
    if(n!==m.total)throw Error('Count mismatch')
    guard(n,process.env.GARDEV_FIXTURE==='1' && typeof base==='string' && base.startsWith('file://')?1:feeds[cat].min,old?.freshness[cat].total,feeds[cat].minRatio,feeds[cat].maxRatio)
  }
  for(const f of ['allow.txt','block.txt'])get(f,5000000)
  const allow=rules('allow.txt'),block=rules('block.txt')
  for(const d of rules(root+'/block.txt')){allow.delete(d);block.add(d)}
  const localBlock=rules(root+'/block.txt')
  for(const d of rules(root+'/allow.txt')){
    if(localBlock.has(d))throw Error('Protected local allow/block conflict')
    allow.add(d)
  }
  const policy=assess(cats,allow,block,target,extraProtected)
  if(policy.review.some(r=>r.critical))throw Error('Protected service matched')
  const selective=[...policy.wildcard].sort()
  for(const d of policy.exceptions)allow.add(d)
  allow.add(target.replace(/\.$/,''))
  fs.writeFileSync('extra',k==='base'?[...block].map(d=>d+'\n').join(''):'')
  sort([...cats.map(c=>c+'.txt'),'extra'],'merged')
  fs.writeFileSync('allow', [...allow].map(d=>d+'\n').join(''))
  run('bash',['-ec','grep -Fvx -f allow merged'],'names')
  audit('names',selective,extraProtected)
  const n=count('names')
  guard(n,1,old?.count,0.6,1.65)
  const namesHash=digest('names')
  const hash=require('node:crypto').createHash('sha256').update(namesHash+target+JSON.stringify(selective)).digest('hex')
  const changed=!old || hash!==old.hash || digest(dst)!==old.zone
  const next=changed?Math.max(now(),(old?.serial||0)+1):old.serial
  const z={...old,inputs,namesHash,target,deferred:0,quarantine:null,skipped:(old?.skipped||0)+Number(!changed),hash,serial:next,release:stats.serial,count:n,selective,exceptions:[...policy.exceptions],review:policy.review,
    freshness,fetched,success:1,changed:+changed,checked:now()}
  s[k]=z;s.last=k
  if(signed)signed.accept(stats.serial)
  if(dry) {
    console.log(JSON.stringify({zone:k,changed,release:stats.serial,count:n,delta:n-old.count,selective,review:z.review.length}))
    return
  }
  if(changed) {
    if(!init)capacity(k)
    if(await zone('names','raw',next,false,new Set(),{target,origin:name,format:'raw',selective:policy.wildcard})!==n)throw Error('Compilation mismatch')
    run('named-checkzone',['-f','raw',name,'raw'])
    fs.chmodSync('raw',0o644)
    z.zone=digest('raw')
    if(!init) {
      fs.copyFileSync(dst,root+'/previous-'+k+'.zone')
      fs.copyFileSync(root+'/split.json',root+'/previous-'+k+'.json')
    }
    if(!init)capacity(k)
    phase(3)
    protect('begin')
    fs.renameSync('raw',dst)
    const start=Date.now()
    if(!init) {
      try { await reload(name,next); protect('check') }
      catch(err) {
        if(protectedBase) throw err
        fs.copyFileSync(root+'/previous-'+k+'.zone','restore')
        fs.renameSync('restore',dst)
        await reload(name,old.serial)
        throw err
      }
    }
    z.reloadSeconds=(Date.now()-start)/1000; z.applied=now()
  }
  // Keep sorted, normalized inputs for private classification of BIND events.
  for(const cat of cats) fs.renameSync(cat+'.txt',root+'/category-'+cat+'.txt')
  fs.renameSync('names',root+'/'+k+'.names')
  if(s.base && s.threats) {
    const overlap=Number(run('bash',['-o','pipefail','-c','comm -12 "$1" "$2" | wc -l','overlap',root+'/base.names',root+'/threats.names']))
    s.count=s.base.count+s.threats.count-overlap
    publish(s)
  } else put(root+'/split.json',s)
  if(changed) protect('commit')
  console.log(k,n,stats.serial,changed?'updated':'unchanged',z.reloadSeconds)
}
async function main() {
  if(cfg.profile!=='family'||cfg.format!=='raw'||cfg.wildcard||!cfg.qualityPolicy)throw Error('Expected selective Family/raw')
  if(['lookup','explain','health','doctor','sources','diff'].includes(mode))
    return inspect(root,cfg,state(),zones,mode,process.argv[3],serial)
  if(mode==='status') {
    const s=state()
    for(const k of Object.keys(zones))if(serial(zones[k][0])!==s[k].serial)throw Error('Serial drift '+k)
    console.log(JSON.stringify({count:s.count,hash:s.hash,base:s.base.release,threats:s.threats.release}))
    return
  }
  if(mode==='metrics')return publish(state())
  const k=process.argv[3]
  if(!Object.hasOwn(zones,k)||!['init','update','preview'].includes(mode))throw Error('Expected init/update base/threats')
  if(mode==='update' && fs.existsSync(root+'/.guard-active'))throw Error('Pending recovery')
  const tmp=fs.mkdtempSync(root+'/.split-')
  process.chdir(tmp)
  try { await update(k,mode==='init') }
  catch(e) {
    if(protectedBase && fs.existsSync(root+'/.guard-active'))protect('recover')
    if(mode==='update') {
      const s=state()
      if(s[k]){
        const z=s[k]
        if(e.defer){
          z.deferred ||= now()
          z.deferrals=(z.deferrals||0)+1
          process.exitCode=75
          console.error(e.message)
        }else{
          z.success=0
          z.deferred=0
          if(/^(Protected|Unexpected domain count|Rejected snapshot|Stale |Count mismatch|Category hash|Checksum|Invalid signed|Invalid release index|Compilation mismatch|Invalid normalized)/.test(e.message)){
            z.quarantine={time:now(),reason:e.message.slice(0,100),manifest:fs.existsSync('SHA256SUMS')?digest('SHA256SUMS'):null}
            put(root+'/quarantine-'+k+'.json',z.quarantine)
          }
        }
        s.last=k
        put(root+'/split.json',s)
        metrics(s)
        if(e.defer)return
      }
    }
    throw e
  } finally {process.chdir(root);rm(tmp)}
}
main().catch(e=>{console.error(e);process.exitCode=1})
