'use strict'
const fs = require('node:fs')
const os = require('node:os')
const {run, rules, digest, json} = require('./io.cjs')
const {domain, targetName} = require('./policy.cjs')
const {normalizeProtected, suffixPattern} = require('./quality.cjs')
const registry = require('./registry.cjs')
const now = () => Math.floor(Date.now()/1000)

function resources(root) {
  const disk = fs.statfsSync(root)
  const psi = type => {
    const file = '/proc/pressure/'+type
    return fs.existsSync(file) ? Number(fs.readFileSync(file,'utf8').match(/some avg10=([\d.]+)/)[1]) : null
  }
  return {
    available: Number(fs.readFileSync('/proc/meminfo','utf8').match(/MemAvailable:\s+(\d+)/)[1])*1024,
    free: disk.bavail*disk.bsize, load: os.loadavg()[0]/os.cpus().length,
    cpu: psi('cpu'), memory: psi('memory'), io: psi('io')
  }
}
function busy(r,k,sidecar) {
  const base = k==='base'
  if(r.available < (base ? (sidecar ? 18 : 8) : 1)*2**30) return 'memory'
  if(r.free < (base ? 6 : 1)*2**30) return 'disk'
  if(r.memory>=5 || r.io>=25 || r.cpu>=70 || r.load>=1.5) return 'pressure'
  return ''
}
function audit(names,selective,extraProtected=[]) {
  const extra = normalizeProtected(extraProtected)
  const controls = new Set([...registry.normal,...registry.protected,...extra])
  if(controls.size<2000) throw Error('Regression sample too small')
  for(const d of controls)
    if(selective.some(w=>d===w || d.endsWith('.'+w))) throw Error('Protected wildcard')
  fs.writeFileSync('controls',[...controls].join('\n')+'\n')
  const status=run('bash',['-c','grep -Fqxf controls "$1"; echo $?','audit',names]).trim()
  if(status==='0') throw Error('Protected control matched')
  if(status!=='1') throw Error('Control scan failed')
  if(extra.length) {
    const sub=run('bash',['-c','grep -Eqx "$2" "$1"; echo $?','audit',names,suffixPattern(extra)]).trim()
    if(sub==='0') throw Error('Protected control matched')
    if(sub!=='1') throw Error('Control scan failed')
  }
}
function matches(file,name) {
  // Binary search in LC_ALL=C indexes, including multi-million-line categories.
  const fd=fs.openSync(file,'r')
  try {
    let lo=0, hi=fs.fstatSync(fd).size
    const buf=Buffer.alloc(512)
    while(lo<hi) {
      const mid=Math.floor((lo+hi)/2), pos=Math.max(0,mid-250)
      const n=fs.readSync(fd,buf,0,buf.length,pos)
      const start=mid===pos ? 0 : buf.lastIndexOf(10,mid-pos-1)+1
      const end=buf.subarray(0,n).indexOf(10,mid-pos)
      if(end<0) throw Error('Invalid sorted index')
      const value=buf.toString('ascii',start,end)
      if(value===name)return true
      if(value<name)lo=pos+end+1
      else hi=pos+start
    }
    return false
  } finally {fs.closeSync(fd)}
}
function inspect(root,cfg,s,zones,cmd,arg,serial) {
  const out={}, allow=rules(root+'/allow.txt'), block=rules(root+'/block.txt')
  const conflicts=[...block].filter(d=>allow.has(d))
  if(['lookup','explain'].includes(cmd)){
    const d=domain(arg||'')
    if(!d || !/^[a-z0-9.-]+$/i.test(arg))throw Error('Expected domain')
    Object.assign(out,{domain:d,localAllow:allow.has(d),localBlock:block.has(d),matches:[]})
    for(const [k,[name,,cats]] of Object.entries(zones)){
      if(serial(name)!==s[k].serial)throw Error('Active serial drift')
      const exact=matches(root+'/'+k+'.names',d)
      const parent=s[k].selective.find(w=>d.endsWith('.'+w))
      if(!exact && !parent)continue
      const owner=exact?d:parent
      const row={zone:k,rule:exact?d:'*.'+parent,target:s[k].target||targetName(cfg.target)}
      if(cmd==='explain')row.categories=cats.filter(c=>matches(root+'/category-'+c+'.txt',owner))
      out.matches.push(row)
    }
    if(!out.matches.length)out.diagnosis='Penyebab belum teridentifikasi'
    else out.diagnosis='Kecocokan kebijakan GarDev. Verifikasi jawaban DNS aktual.'
  } else if(cmd==='sources') {
    for(const k of Object.keys(zones))out[k]=Object.fromEntries(
      Object.entries(s[k].freshness).map(([cat,{evidence,...info}])=>[cat,{...info,multiplicity:!!evidence}]))
  } else {
    out.conflicts=conflicts
    out.resources=resources(root)
    out.issues=[]
    if(conflicts.length)out.issues.push('Conflicting local rules')
    for(const marker of ['.guard-active','.guard-failed','.guard-drain'])
      if(fs.existsSync(root+'/'+marker))out.issues.push(marker)
    for(const [k,[name,file]] of Object.entries(zones)){
      const z=s[k], previous=root+'/previous-'+k+'.json'
      if(cmd==='diff'){
        const old=fs.existsSync(previous)?json(previous)[k]:null
        out[k]={serial:z.serial,previous:old?.serial??null,delta:old?z.count-old.count:null,
          wildcardAdded:z.selective.filter(d=>!old?.selective.includes(d)),wildcardRemoved:old?.selective.filter(d=>!z.selective.includes(d))}
        continue
      }
      out[k]={serial:z.serial,count:z.count,age:now()-z.fetched,skipped:z.skipped||0,
        deferred:z.deferred||0,quarantine:z.quarantine||null,reload:z.reloadSeconds}
      if(!z.success || z.deferred || z.quarantine || out[k].age>(k==='base'?32400:4500))out.issues.push(k+' update')
      try {if(serial(name)!==z.serial)out.issues.push(k+' serial')} catch {out.issues.push(k+' rndc')}
      if(cmd==='doctor'){
        if(digest(root+'/'+file)!==z.zone || digest(root+'/'+k+'.names')!==z.namesHash)out.issues.push(k+' checksum')
        const reason=busy(out.resources,k,fs.existsSync(root+'/.guard-enabled'))
        if(reason)out.issues.push(k+' '+reason)
      }
    }
    if(out.issues.length)process.exitCode=1
  }
  console.log(JSON.stringify(out,null,2))
}
module.exports={resources,busy,audit,matches,inspect}
