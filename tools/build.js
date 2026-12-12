// Puts the shared rules into the page so docs/index.html is one self-contained file.
const fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');
let p=fs.readFileSync(path.join(__dirname,'page.src.html'),'utf8');
p=p.replace('/*@@CORE@@*/',()=>fs.readFileSync(path.join(root,'src/core.gs'),'utf8')).replace('/*@@TYPESPACING@@*/',()=>fs.readFileSync(path.join(__dirname,'type-spacing.css'),'utf8')).replace('/*@@MEMSTORE@@*/',()=>fs.readFileSync(path.join(root,'src/MemStore.gs'),'utf8'));
fs.writeFileSync(path.join(root,'docs/index.html'),p);console.log('built docs/index.html',p.length,'bytes');
