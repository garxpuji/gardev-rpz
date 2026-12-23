'use strict'
const assert=require('node:assert/strict'), crypto=require('node:crypto')
const {verify}=require('../lib/public.cjs')
const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519')
const repo='public/test'
const payload=JSON.stringify({repository:repo,channels:{base:{tag:'base-123-1',sha256:'a'.repeat(64)}}})
const doc={payload,signature:crypto.sign(null,Buffer.from(payload),privateKey).toString('base64')}
assert.equal(verify(doc,repo,'base',publicKey).tag,'base-123-1')
assert.throws(()=>verify({...doc,payload:payload+' '},repo,'base',publicKey))
assert.throws(()=>verify(doc,'other/test','base',publicKey))
assert.throws(()=>verify(doc,repo,'threats',publicKey))
assert.throws(()=>verify(doc,repo,'base',crypto.generateKeyPairSync('ed25519').publicKey))
