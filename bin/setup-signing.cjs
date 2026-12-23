'use strict'
const crypto=require('node:crypto'),fs=require('node:fs'),{execFileSync}=require('node:child_process')
const repo=process.argv[2]
if(!/^[\w.-]+\/[\w.-]+$/.test(repo))throw Error('Expected OWNER/REPO')
const names=JSON.parse(execFileSync('gh',['secret','list','-R',repo,'--json','name']))
if(names.some(x=>x.name==='GARDEV_SIGNING_KEY'))throw Error('Existing key, refusing rotation')
const pair=crypto.generateKeyPairSync('ed25519')
const pub=pair.publicKey.export({format:'pem',type:'spki'})
fs.writeFileSync('config/release.pem.new',pub,{flag:'wx'})
execFileSync('gh',['secret','set','GARDEV_SIGNING_KEY','-R',repo],{
  input:pair.privateKey.export({format:'pem',type:'pkcs8'}),stdio:['pipe','ignore','inherit']})
fs.renameSync('config/release.pem.new','config/release.pem')
console.log('Public verification key saved. Commit config/release.pem before publishing.')
