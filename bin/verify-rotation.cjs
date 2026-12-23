'use strict'
const fs=require('fs'),crypto=require('crypto')
function migration(current,next,doc,repository){
  const data=Buffer.from(doc.payload)
  if(!crypto.verify(null,data,current,Buffer.from(doc.signature,'base64'))||
     !crypto.verify(null,data,next,Buffer.from(doc.signatureV2,'base64')))throw Error('Rotation proof failed')
  const policy=JSON.parse(doc.payload)
  if(policy.repository!==repository||policy.successor!==next.toString()||current.equals(next))throw Error('Unknown key transition')
}
if(require.main===module){
 const [installed,local]=process.argv.slice(2)
 migration(fs.readFileSync(installed),fs.readFileSync('config/release.pem'),require('../config/rotation.json'),JSON.parse(fs.readFileSync(local)).repository)
}
module.exports={migration}
