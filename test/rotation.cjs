'use strict'
const {migration}=require('../bin/verify-rotation.cjs')
const {allowed}=require('../bin/mirror.cjs')
const {verify}=require('../lib/public.cjs')
const assert=require('node:assert/strict'),fs=require('fs'),crypto=require('crypto')
const read=f=>fs.readFileSync('config/'+f+'.pem')
const previous=read('previous'),current=read('release'),doc=require('../config/rotation.json')
const repo='garxpuji/gardev-rpz'
if(JSON.parse(doc.payload).successor===current.toString()){
  migration(previous,current,doc,repo)
  for(const kind of ['base','threats','regular'])
    assert.deepEqual(verify(doc,repo,kind,current),verify(doc,repo,kind,previous))
  assert.throws(()=>verify({...doc,signatureV2:null},repo,'base',current))
  assert.throws(()=>migration(current,previous,doc,repo))
  assert.throws(()=>migration(previous,current,{...doc,payload:doc.payload+' '},repo))
  assert.throws(()=>migration(previous,current,doc,'other/project'))
  assert.throws(()=>migration(previous,Buffer.from(crypto.randomBytes(32)),doc,repo))
}
const feeds=require('../config/feeds.json')
for(const [name,conf] of Object.entries(feeds)){
 const data={origin:'primary',sources:conf.urls.map(url=>({url})),supplements:conf.supplements||[]}
 assert.equal(allowed(name,data),['adult','gambling','fakenews','doh-bypass'].includes(name))
 assert.equal(allowed(name,{...data,origin:'mirror'}),false)
 assert.equal(allowed(name,{...data,stale:true}),false)
 assert.equal(allowed(name,{...data,supplements:[...data.supplements,{url:'unexpected'}]}),false)
}
assert.equal(allowed('unknown',{}),false)
console.log('Rotation and source policies passed')
