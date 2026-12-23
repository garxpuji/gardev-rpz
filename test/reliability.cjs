'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os')
const {busy,matches,audit}=require('../lib/reliability.cjs')
const {guard}=require('../lib/policy.cjs')
const r={available:20*2**30,free:10*2**30,load:0,cpu:0,io:0,memory:0}
assert.equal(busy(r,'base',true),'')
for(const key of ['available','free','cpu','io','memory','load'])
  assert(busy({...r,[key]:['free','available'].includes(key)?0:99},'base',true))
assert.throws(()=>guard(1,1,100))
assert.throws(()=>guard(300,1,100))
const tmp=fs.mkdtempSync(os.tmpdir()+'/rpz-'),cwd=process.cwd()
try {
  process.chdir(tmp)
  const sample=require('../lib/registry.cjs').normal.slice().sort()
  fs.writeFileSync('names',sample.join('\n')+'\n')
  for(const d of sample)assert(matches('names',d),d)
  for(const d of ['0.example','probe.bet365.com','zzzz.zz'])assert(!matches('names',d))
  assert.throws(()=>audit('names',[]),/Protected control/)
  fs.writeFileSync('names','bad.example\n')
  assert.throws(()=>audit('names',['go.id']),/Protected wildcard/)
  audit('names',['bet365.com'])
  console.log(sample.length,'unique normal controls')
}finally{process.chdir(cwd);fs.rmSync(tmp,{recursive:true})}
