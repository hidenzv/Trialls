import { readdirSync, statSync } from 'fs';
import path from 'path';
const root = path.resolve('./build');
function walk(dir){let res=[];for(const f of readdirSync(dir)){const full=path.join(dir,f);if(statSync(full).isDirectory())res=res.concat(walk(full));else if(/\.(js|mjs|ts)$/.test(f))res.push(full);}return res;}
(async()=>{
  const files = walk(root);
  for(const file of files){
    const url = 'file://'+file.replace(/\\/g,'/');
    try{
      await import(url);
      console.log('OK:', file);
    }catch(e){
      console.error('FAIL:', file, e && e.message ? e.message : e);
      break;
    }
  }
})();
