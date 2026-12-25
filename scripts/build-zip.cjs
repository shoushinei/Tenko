// Run: npm run zip — writes dist/Tenko-v<version>.zip (Tenko/ folder with LICENSE.txt + はじめに.txt) for people who
// install the extension by hand. The release workflow attaches it to a draft GitHub Release; never commit it.
// Also: node scripts/build-zip.cjs --notes writes dist/release-notes.md from that version's CHANGELOG section.
const fs=require('fs'),path=require('path'),{zipSync}=require('fflate');
const root=path.resolve(__dirname,'..'),ext=path.join(root,'extension');
const {version}=JSON.parse(fs.readFileSync(path.join(ext,'manifest.json'),'utf8'));
// Public key (not a secret) that fixes the extension ID of the distributed ZIP. Without it Chrome derives the ID from
// the folder path, and rosters and history are lost when a new version is unpacked somewhere else. Never change it.
// Only the ZIP has it: extension/ loaded from the repository keeps its path-based ID (and its data).
const id='bfcjpkaibdhomngpkjfoklmnpmadcahh';
const key='MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAkdDP7EPszKcGoCM2t95dFSORoUuhFQ8BO6wrlL9MfeHx9qTHgADhCpEYex2lX8BiaK1yNWlA5wLqUrfK3DC7cdjssi7BV4RNBWtJWC3VpOFDLer1UmYzqa+b9e7aVqXYiLtqXJN2nrez1+XEgexAfujICUihLGYwI2yEj7CPdGr8lnJ5i061l25KxdxCcyPWjbfEQtucf5pmKic+RYVbTHLepoLYqImoHJCe/7QYt5tDRYSRHS04tIE8OdcX5Rc4EuDR1R4PP/nnOZeDPqHc9HZPU5JVGLpn1cZsAylTJ65QbKkUvEkD9Btd8VOuVxhP0GTFsmJbfLXYnMD+NNP5/wIDAQAB';
const files={};
for(const f of fs.readdirSync(ext).sort())files['Tenko/'+f]=fs.readFileSync(path.join(ext,f));
files['Tenko/manifest.json']=Buffer.from(JSON.stringify({...JSON.parse(files['Tenko/manifest.json']),key},null,2)+'\n');
// はじめに.txt also at the top, so it is the first thing seen after unzipping.
files['はじめに.txt']=fs.readFileSync(path.join(ext,'はじめに.txt'));
// The MIT license must travel with copies, so it goes inside the Tenko/ folder people keep.
files['Tenko/LICENSE.txt']=fs.readFileSync(path.join(root,'LICENSE'));
fs.mkdirSync(path.join(root,'dist'),{recursive:true});
const out=path.join(root,'dist',`Tenko-v${version}.zip`);
fs.writeFileSync(out,zipSync(files,{level:9}));
console.log(out,Object.keys(files).length+' files, ID '+id);
if(process.argv.includes('--notes')){
  const log=fs.readFileSync(path.join(root,'CHANGELOG.md'),'utf8');
  const m=log.match(new RegExp('^## '+version.replace(/\./g,'\\.')+'\\b.*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))','m'));
  if(!m)throw Error('CHANGELOG.md has no section for '+version);
  const notes=m[1].trim()+`

## 導入・更新

1. 下の **Tenko-v${version}.zip** をダウンロードして、すべて展開します
2. 初めての方は、展開した Tenko フォルダーの「使い方.html」の「導入・更新」に沿って Chrome に追加します
3. 1.0.0 以降から更新する方は、今使っているフォルダーに中身を上書きし、\`chrome://extensions/\` で「再読み込み」を押してから、開いている Meet のタブも再読み込みします
4. **0.9.x 以前から更新する方は、上書きしないでください。** 名簿と記録を書き出し、新しいフォルダーに展開して追加してから取り込みます。手順は「使い方.html」の「0.9.x から移る」にあります（この移行は一度だけです）
`;
  fs.writeFileSync(path.join(root,'dist','release-notes.md'),notes);
  console.log('dist/release-notes.md');
}
