'use strict'
// Optional counts only, one byte per sorted category row before compression.
// Do not export source list contents or domain names in statistics.
const fs=require('node:fs')
const {run,rm}=require('./io.cjs')
function counts(categories){
  for(const [cat,meta] of Object.entries(categories)){
    delete meta.evidence
    if(meta.stale||!['malware','phishing','cryptomining','gambling'].includes(cat))continue
    const files=meta.sources.map((_,i)=>'src-'+cat+'-'+i)
    for(const s of meta.supplements||[])if(!s.skipped&&!s.expired)files.push('src-'+s.sha256)
    if(files.length<2||files.length>9||meta.total>5000000)continue
    try{
      run('bash',['-o','pipefail','-c',
        'sort -m "$@" | uniq -c | awk \'{printf "%d",$1}\' | gzip -n -6','counts',...files],'counts.gz')
      if(fs.statSync('counts.gz').size<=140000)
        meta.evidence=fs.readFileSync('counts.gz').toString('base64')
      if(Buffer.byteLength(JSON.stringify(categories))>660000)delete meta.evidence
    }catch{
      console.warn('::warning::Source multiplicity unavailable for '+cat)
    }finally{rm('counts.gz')}
  }
}
module.exports={counts}
