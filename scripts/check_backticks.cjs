const fs=require('fs');
const path=require('path');
function walk(dir){let res=[];for(const f of fs.readdirSync(dir)){const full=path.join(dir,f);if(fs.statSync(full).isDirectory())res=res.concat(walk(full));else if(/\.(js|ts|jsx|tsx)$/.test(f))res.push(full);}return res;}
const files=walk('build');
const odd=[];
for(const file of files){
  const txt=fs.readFileSync(file,'utf8');
  const backticks=(txt.match(/`/g)||[]).length;
  if(backticks%2===1) odd.push({file,backticks});
}
if(odd.length){
  console.log('Files with odd number of backticks:');
  console.log(JSON.stringify(odd,null,2));
}else console.log('No files with odd number of backticks');
