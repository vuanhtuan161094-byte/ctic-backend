import { mkdtempSync,writeFileSync,rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createHash } from 'crypto';
import { validateReportPhotoSet } from './report-photo-set';
function zip(entries:Record<string,Buffer>){
 const local:Buffer[]=[],central:Buffer[]=[];let off=0;
 for(const [name,data] of Object.entries(entries)){
  const n=Buffer.from(name),l=Buffer.alloc(30),c=Buffer.alloc(46);
  l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt32LE(data.length,18);l.writeUInt32LE(data.length,22);l.writeUInt16LE(n.length,26);
  c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(data.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(off,42);
  local.push(l,n,data);central.push(c,n);off+=l.length+n.length+data.length;
 }
 const cd=Buffer.concat(central),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(Object.keys(entries).length,8);e.writeUInt16LE(Object.keys(entries).length,10);e.writeUInt32LE(cd.length,12);e.writeUInt32LE(off,16);
 return Buffer.concat([...local,cd,e]);
}
describe('F09 photo set archive validation',()=>{
 it('checks exact report and each original/derivative hash, rejects traversal and tamper',()=>{
  const dir=mkdtempSync(join(tmpdir(),'photo-set-')),path=join(dir,'set.zip');
  try{
   const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=','base64');
   const sha=createHash('sha256').update(png).digest('hex');
   const m={schema:1,report_id:'report-a',photos:[{source_name:'test.png',caption:'fixture',profile:'photo',width:1,height:1,original:'original/1.png',report:'report/1.png',original_bytes:png.length,report_bytes:png.length,original_sha256:sha,report_sha256:sha}]};
   const entries={'original/1.png':png,'report/1.png':png,'manifest.json':Buffer.from(JSON.stringify(m))};
   writeFileSync(path,zip(entries));expect(validateReportPhotoSet(path,'report-a').count).toBe(1);
   expect(()=>validateReportPhotoSet(path,'report-b')).toThrow();
   writeFileSync(path,zip({...entries,'report/1.png':Buffer.concat([png,Buffer.from('x')])}));expect(()=>validateReportPhotoSet(path,'report-a')).toThrow();
   writeFileSync(path,zip({...entries,'../bad.png':png}));expect(()=>validateReportPhotoSet(path,'report-a')).toThrow();
  }finally{rmSync(dir,{recursive:true,force:true});}
 });
});
