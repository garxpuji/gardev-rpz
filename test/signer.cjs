'use strict'
const fs=require('fs'),crypto=require('crypto'),assert=require('assert/strict'),vm=require('vm')
const source=fs.readFileSync(__dirname+'/../bin/sign-index.cjs','utf8')
const pair=()=>crypto.generateKeyPairSync('ed25519',{privateKeyEncoding:{format:'pem',type:'pkcs8'},publicKeyEncoding:{format:'pem',type:'spki'}})
const first=pair(),second=pair(),repo='test/project'
const workflows=['update','base','threats']
const rows=['rpz-v2','base','security'].map((prefix,i)=>({tag_name:prefix+'-'+(i+1)+'-1',
  published_at:new Date().toISOString(),prerelease:i>0,target_commitish:'abc',assets:[{name:'SHA256SUMS',digest:'sha256:'+'a'.repeat(64)}]}))
function simulate(retire,partial=false,single=false){
  let doc
  const env={GITHUB_REPOSITORY:repo,GARDEV_SIGNING_KEY_V2:second.privateKey,GARDEV_RETIRE_LEGACY:retire?'1':'0'}
  if(single)delete env.GARDEV_SIGNING_KEY_V2
  if(!retire)env.GARDEV_SIGNING_KEY=first.privateKey
  function execFileSync(cmd,args){
    if(args[0]==='release')return ''
    if(args[1].includes('/releases?'))return JSON.stringify(partial?rows.slice(1):rows)
    const id=Number(args[1].split('/').at(-3))
    return JSON.stringify({head_branch:'main',conclusion:'success',head_sha:'abc',path:'.github/workflows/'+workflows[id-1]+'.yml'})
  }
  const mocks={'node:child_process':{execFileSync},'node:crypto':crypto,'node:fs':{
    existsSync:()=>false,readFileSync:f=>single||f.endsWith('previous.pem')?first.publicKey:second.publicKey,
    writeFileSync:(file,body)=>{doc=JSON.parse(body)}
  }}
  vm.runInNewContext(source,{require:n=>mocks[n],process:{env},console:{log(){}},Buffer})
  const data=JSON.parse(doc.payload)
  assert.equal(data.expires-data.issued,86400)
  assert.equal(data.schema,3)
  if(!single)assert(crypto.verify(null,Buffer.from(doc.payload),second.publicKey,Buffer.from(doc.signatureV2,'base64')))
  if(retire)assert.equal(doc.signature,undefined)
  else assert(crypto.verify(null,Buffer.from(doc.payload),first.publicKey,Buffer.from(doc.signature,'base64')))
}
simulate(false)
simulate(true)
simulate(false,false,true)
assert.throws(()=>simulate(false,true),/Incomplete/)
console.log('Dual, retired and incomplete publication checks passed')
