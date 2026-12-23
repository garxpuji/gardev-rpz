'use strict'
// In-memory HTTPS transport fixture. Real Ed25519 verification and disk cache.
const fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto')
const assert=require('assert/strict')
const io=require('../lib/io.cjs')
const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519')
const sha=x=>crypto.createHash('sha256').update(x).digest('hex')
const root=fs.mkdtempSync(path.join(os.tmpdir(),'gardev-dist-'))
const before=process.cwd()
const cacheRoot=root.split(path.sep).join('/')
const cfg={repository:'test/data',mirror:'https://example.org/releases/'}
const tag='security-12-1',asset='malware.txt.gz',content='test archive'
const sums=sha(content)+'  '+asset+'\n'
const now=Math.floor(Date.now()/1000)
const payload=JSON.stringify({schema:3,issued:now,expires:now+3600,repository:cfg.repository,channels:{threats:{tag,published:now,sha256:sha(sums)}}})
const signed=JSON.stringify({payload,signature:crypto.sign(null,Buffer.from(payload),privateKey).toString('base64')})
let requests=0,corrupt=false
io.download=(url,file)=>{
 if(process.env.GARDEV_BASE_URL&&url.includes('index.json'))assert.match(url,/[?]tag=security-11-1&slot=[0-9]+$/)
 if(url.startsWith('https://github.com/'))throw Error('simulate outage')
 assert.ok(url.startsWith(cfg.mirror))
 const name=new URL(url).pathname.split('/').pop()
 const body={'index.json':signed,SHA256SUMS:sums,[asset]:content}[name]
 if(name===asset)requests++
 fs.writeFileSync(file,corrupt?'invalid':body)
}
try{
 fs.mkdirSync(root+'/lib')
 fs.mkdirSync(root+'/config')
 fs.writeFileSync(root+'/config/release.pem',publicKey.export({type:'spki',format:'pem'}))
 fs.copyFileSync(path.join(__dirname,'../lib/public.cjs'),root+'/lib/public.cjs')
 fs.writeFileSync(root+'/lib/io.cjs','module.exports=require('+JSON.stringify(require.resolve('../lib/io.cjs'))+')')
 process.chdir(root)
 const {channel}=require(root+'/lib/public.cjs')
 const get=channel(cfg,'threats',cacheRoot)
 get('SHA256SUMS','sums',200000)
 const file=root+'/.verified-threats.json'
 assert(!fs.existsSync(file))
 get.accept(now-30)
 const checkpoint=fs.readFileSync(file,'utf8')
 const preview=channel(cfg,'threats',cacheRoot,true)
 preview.accept(now-30)
 assert.throws(()=>preview.accept(now-31),/serial/)
 assert.equal(fs.readFileSync(file,'utf8'),checkpoint)
 get(asset,'first',100,sha(content))
 get(asset,'second',100,sha(content))
 assert.equal(requests,1)
 fs.writeFileSync(root+'/.downloads/'+asset,'damaged')
 get(asset,'third',100,sha(content))
 assert.equal(requests,2)
 assert.equal(fs.readFileSync('third','utf8'),content)
 process.env.GARDEV_BASE_URL='https://github.com/test/data/releases/download/security-11-1/'
 assert.throws(()=>channel(cfg,'threats',cacheRoot),/pinned release/)
 delete process.env.GARDEV_BASE_URL
 corrupt=true
 assert.throws(()=>get('SHA256SUMS','sums',200000),/checksum/)
 assert.throws(()=>channel(cfg,'threats',cacheRoot))
 console.log('Mirror fallback, cache hit, corrupt cache recovery, pin and checksum checks passed')
}finally{
 process.chdir(before)
 fs.rmSync(root,{recursive:true,force:true})
}
