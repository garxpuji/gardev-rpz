'use strict'
const crypto=require('node:crypto'),fs=require('node:fs'),{execFileSync}=require('node:child_process')
const repo=process.argv[2]
if(!/^[\w.-]+\/[\w.-]+$/.test(repo))throw Error('Expected OWNER/REPO')
const names=JSON.parse(execFileSync('gh',['secret','list','-R',repo,'--json','name']))
const rotate=process.argv[3]==='--rotate'
const secret=rotate?'GARDEV_SIGNING_KEY_V2':'GARDEV_SIGNING_KEY'
const target=rotate?'config/next.pem':'config/release.pem'
if(rotate&&(!names.some(x=>x.name==='GARDEV_SIGNING_KEY')||fs.existsSync(target)))throw Error('Check existing signing keys')
if(names.some(x=>x.name===secret))throw Error('Existing key, refusing rotation')
const pair=crypto.generateKeyPairSync('ed25519')
const pub=pair.publicKey.export({format:'pem',type:'spki'})
fs.writeFileSync(target+'.new',pub,{flag:'wx'})
execFileSync('gh',['secret','set',secret,'-R',repo],{
  input:pair.privateKey.export({format:'pem',type:'pkcs8'}),stdio:['pipe','ignore','inherit']})
fs.renameSync(target+'.new',target)
console.log('Public verification key saved',target)
