// Checks docs/index.html contains exactly the current src files (so the page and the script share one set of rules).
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');const page=fs.readFileSync(path.join(root,'docs/index.html'),'utf8');
let bad=0;for(const f of ['core.gs','MemStore.gs']){if(!page.includes(fs.readFileSync(path.join(root,'src',f),'utf8'))){console.log('  FAIL page is out of date with src/'+f+'. Run: node tools/build.js');bad++}else console.log('  ok   page contains current src/'+f)}
process.exit(bad?1:0);
