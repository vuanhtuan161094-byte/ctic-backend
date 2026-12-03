'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
function fileHash(file){
 const fd=fs.openSync(file,'r'),hash=crypto.createHash('sha256'),buf=Buffer.allocUnsafe(1024*1024);
 try{for(;;){const size=fs.readSync(fd,buf,0,buf.length,null);if(!size)break;hash.update(buf.subarray(0,size));}return hash.digest('hex');}
 finally{fs.closeSync(fd);}
}
function storageTree(root){
 if(!fs.lstatSync(root).isDirectory()||fs.lstatSync(root).isSymbolicLink())throw Error('Invalid storage root');
 const rows=[];
 function walk(dir,prefix){
  for(const name of fs.readdirSync(dir).sort()){
   const file=path.join(dir,name),rel=prefix+name,stat=fs.lstatSync(file);
   if(stat.isSymbolicLink())throw Error('Redirected storage entry prohibited');
   if(stat.isDirectory()){rows.push({path:rel,type:'dir'});walk(file,rel+'/');}
   else if(stat.isFile()){rows.push({path:rel,type:'file',size:stat.size,sha256:fileHash(file)});}
   else throw Error('Unsupported storage entry');
  }
 }
 walk(root,'');
 return crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
}
module.exports={storageTree};
