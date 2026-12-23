'use strict'
const fs=require('node:fs'),assert=require('node:assert/strict')
const {counts}=require('../lib/evidence.cjs')
const cwd=process.cwd(),tmp=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'evidence-'))
try{
  process.chdir(tmp)
  fs.writeFileSync('src-malware-0','a.test\nb.test\n')
  fs.writeFileSync('src-malware-1','a.test\nc.test\n')
  const malware={total:3,sources:[{},{}]}
  counts({malware})
  assert.equal(require('node:zlib').gunzipSync(Buffer.from(malware.evidence,'base64')).toString(),'211')
  malware.stale=true
  counts({malware})
  assert.equal(malware.evidence,undefined)
}finally{process.chdir(cwd);fs.rmSync(tmp,{recursive:true})}
