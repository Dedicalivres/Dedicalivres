import {execFileSync} from 'node:child_process';

// Parse Git's byte counts, never split payloads on line endings.
export function gitBlobs(root,commit,paths){
  const files=new Map();
  for(let i=0;i<paths.length;i+=100){
    const batch=paths.slice(i,i+100);
    if(batch.some(p=>/[\r\n\0]/.test(p)))throw Error('STOP chemin Git ambigu');
    const data=execFileSync('git',['cat-file','--batch'],{cwd:root,maxBuffer:64*1024*1024,
      input:batch.map(p=>commit+':'+p+'\n').join('')});
    let start=0;
    for(const p of batch){
      const end=data.indexOf(10,start);
      const header=data.toString('ascii',start,end).match(/^[0-9a-f]{40} blob (\d+)$/);
      if(!header||end<0)throw Error('STOP blob Git absent '+p);
      start=end+1+Number(header[1]);
      if(data[start]!==10)throw Error('STOP blob Git tronqué');
      files.set(p,data.subarray(end+1,start++));
    }
    if(start!==data.length)throw Error('STOP flux Git incohérent');
  }
  return files;
}
