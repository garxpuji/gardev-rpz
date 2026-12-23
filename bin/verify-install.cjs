'use strict'
// The expected commit must come from a trusted channel, not this checkout.
const fs=require('fs'),crypto=require('crypto'),cp=require('child_process')
const git=(...args)=>cp.execFileSync('git',['--no-replace-objects',...args],{encoding:'utf8'})
const commit=process.argv[2]||''
if(!/^[0-9a-f]{40}$/.test(commit)||git('rev-parse','HEAD').trim()!==commit)
  throw Error('Expected a trusted full commit ID matching HEAD')
const inputs=['install.sh','uninstall.sh','split.cjs','sync.cjs','build.cjs','bin','config','lib','examples','systemd','monitoring']
const paths=git('ls-tree','-r','--name-only','-z',commit,'--',...inputs).split('\0').filter(Boolean)
const components=[]
for(const file of paths){
  const data=fs.readFileSync(file)
  if(!fs.lstatSync(file).isFile()||!data.equals(cp.execFileSync('git',['--no-replace-objects','show',commit+':'+file])))
    throw Error('Changed installation file '+file)
  components.push({type:'file',name:file,hashes:[{alg:'SHA-256',content:crypto.createHash('sha256').update(data).digest('hex')}]})
}
for(const dir of inputs.filter(x=>!x.includes('.'))){
 if(!fs.lstatSync(dir).isDirectory())throw Error('Unexpected directory '+dir)
 for(const file of fs.readdirSync(dir))if(!paths.includes(dir+'/'+file)&&file!=='__pycache__')
   throw Error('Unexpected installation input '+dir+'/'+file)
}
for(const pkg of ['nodejs','bind9','bind9-utils','bind9-dnsutils','curl','coreutils','util-linux','gzip','bash','python3']){
 const result=cp.spawnSync('dpkg-query',['-W','-f=${Version}',pkg],{encoding:'utf8'})
 if(result.status===0)components.push({type:'application',name:pkg,version:result.stdout})
}
console.log(JSON.stringify({bomFormat:'CycloneDX',specVersion:'1.5',version:1,
 metadata:{component:{type:'application',name:'gardev-rpz',version:'2.7.0',properties:[{name:'git:commit',value:commit}]}},
 components},null,2))
