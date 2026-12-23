'use strict'
const assert=require('node:assert/strict'),crypto=require('node:crypto')
const {inspect}=require('../lib/public.cjs')
const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519')
const repo='sample/test',now=1798026000
function signed(fields={},channel={}){
 const row={tag:'security-42-1',published:now-90,sha256:'1'.repeat(64),...channel}
 const payload=JSON.stringify({schema:3,repository:repo,issued:now-10,expires:now+3600,channels:{threats:row},...fields})
 return {payload,signatureV2:crypto.sign(null,Buffer.from(payload),privateKey).toString('base64')}
}
const check=(doc,prior)=>inspect(doc,repo,'threats',publicKey,prior,now)
const last={...check(signed()),serial:now-120}
assert.equal(check(signed(),last).fingerprint,last.fingerprint)
assert.equal(check(signed({issued:now}),last).tag,last.tag)
for(const doc of [
 signed({schema:2}),signed({expires:now}),signed({expires:now+86401}),
 signed({issued:now+301}),signed({}, {published:now-7201}),signed({issued:now-11}),
 signed({issued:now},{published:now-100,tag:'security-41-1'}),
 signed({issued:now},{sha256:'2'.repeat(64)}),signed({expires:now+5}),
 signed({issued:now},{tag:'security-43-1'}),signed({},{published:now+600}),
 {...signed(),signatureV2:'bad'}
])assert.throws(()=>check(doc,last))
assert.throws(()=>check(signed(),null))
assert.throws(()=>check(signed(),{...last,kind:'base'}))
assert.equal(check(signed({issued:now},{published:now-5,tag:'security-43-1'}),last).tag,'security-43-1')
console.log('Signed freshness, replay, equivocation and rollback checks passed')
