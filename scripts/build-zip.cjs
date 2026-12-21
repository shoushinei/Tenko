// Run: npm run zip — writes dist/Tenko-v<version>.zip (Tenko/ folder with LICENSE.txt + はじめに.txt) for people who
// install the extension by hand. The release workflow attaches it to a draft GitHub Release; never commit it.
// Also: node scripts/build-zip.cjs --notes writes dist/release-notes.md from that version's CHANGELOG section.
const fs=require('fs'),path=require('path'),{zipSync}=require('fflate');
const root=path.resolve(__dirname,'..'),ext=path.join(root,'extension');
const {version}=JSON.parse(fs.readFileSync(path.join(ext,'manifest.json'),'utf8'));
const files={};
for(const f of fs.readdirSync(ext).sort())files['Tenko/'+f]=fs.readFileSync(path.join(ext,f));
// はじめに.txt also at the top, so it is the first thing seen after unzipping.
files['はじめに.txt']=fs.readFileSync(path.join(ext,'はじめに.txt'));
// The MIT license must travel with copies, so it goes inside the Tenko/ folder people keep.
files['Tenko/LICENSE.txt']=fs.readFileSync(path.join(root,'LICENSE'));
fs.mkdirSync(path.join(root,'dist'),{recursive:true});
const out=path.join(root,'dist',`Tenko-v${version}.zip`);
fs.writeFileSync(out,zipSync(files,{level:9}));
console.log(out,Object.keys(files).length+' files');
if(process.argv.includes('--notes')){
  const log=fs.readFileSync(path.join(root,'CHANGELOG.md'),'utf8');
  const m=log.match(new RegExp('^## '+version.replace(/\./g,'\\.')+'\\b.*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))','m'));
  if(!m)throw Error('CHANGELOG.md has no section for '+version);
  const notes=m[1].trim()+`

## 導入・更新

1. 下の **Tenko-v${version}.zip** をダウンロードして、すべて展開します
2. 初めての方は、展開した Tenko フォルダーの「使い方.html」の「配布・導入・更新」に沿って Chrome に追加します
3. 更新の方は、**今使っているフォルダーに中身を上書き**し、\`chrome://extensions/\` で「再読み込み」を押してから、開いている Meet のタブも再読み込みします（フォルダーの場所や名前を変えると、名簿と履歴が引き継がれません）
`;
  fs.writeFileSync(path.join(root,'dist','release-notes.md'),notes);
  console.log('dist/release-notes.md');
}
