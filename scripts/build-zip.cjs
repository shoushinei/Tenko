// Run: npm run zip — writes dist/Tenko-v<version>.zip (Tenko/ folder + 確認手順.txt) for people who
// install the extension by hand. Attach the file to a GitHub Release instead of committing it.
const fs=require('fs'),path=require('path'),{zipSync}=require('fflate');
const root=path.resolve(__dirname,'..'),ext=path.join(root,'extension');
const {version}=JSON.parse(fs.readFileSync(path.join(ext,'manifest.json'),'utf8'));
const files={};
for(const f of fs.readdirSync(ext).sort())files['Tenko/'+f]=fs.readFileSync(path.join(ext,f));
files['確認手順.txt']=fs.readFileSync(path.join(root,'docs/確認手順.txt'));
fs.mkdirSync(path.join(root,'dist'),{recursive:true});
const out=path.join(root,'dist',`Tenko-v${version}.zip`);
fs.writeFileSync(out,zipSync(files,{level:9}));
console.log(out,Object.keys(files).length+' files');
