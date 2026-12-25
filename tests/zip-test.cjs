// The distribution ZIP: same files as extension/, plus the key that fixes the extension ID. No browser.
const assert=require('assert'),fs=require('fs'),path=require('path'),crypto=require('crypto'),{spawnSync}=require('child_process'),{unzipSync}=require('fflate');
const root=path.resolve(__dirname,'..'),ext=path.join(root,'extension');
const r=spawnSync(process.execPath,[path.join(root,'scripts/build-zip.cjs'),'--notes'],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);
const source=JSON.parse(fs.readFileSync(path.join(ext,'manifest.json'),'utf8'));
const zip=unzipSync(fs.readFileSync(path.join(root,'dist',`Tenko-v${source.version}.zip`)));
// People's rosters and history hang on this ID: it must never change.
const {key,...rest}=JSON.parse(Buffer.from(zip['Tenko/manifest.json']));
const id=[...crypto.createHash('sha256').update(Buffer.from(key,'base64')).digest().subarray(0,16)].map(b=>String.fromCharCode(97+(b>>4),97+(b&15))).join('');
assert.equal(id,'bfcjpkaibdhomngpkjfoklmnpmadcahh');assert.deepEqual(rest,source);
assert(!('key' in source),'extension/ keeps its path-based ID');
for(const f of fs.readdirSync(ext))if(f!=='manifest.json')assert(Buffer.from(zip['Tenko/'+f]).equals(fs.readFileSync(path.join(ext,f))),f);
assert(zip['Tenko/LICENSE.txt']&&zip['はじめに.txt']);
assert(!Object.keys(zip).some(f=>/\.(pem|csv|xlsx|json)$/.test(f)&&f!=='Tenko/manifest.json'),Object.keys(zip).join());
// Version numbers agree everywhere.
const v=source.version,has=(f,s)=>assert(fs.readFileSync(path.join(root,f),'utf8').includes(s),f);
has('extension/使い方.html','id="version">'+v+'<');has('extension/はじめに.txt','出欠　'+v+'\n');has('CHANGELOG.md','\n## '+v+' ');
assert.equal(require('../package.json').version,v);assert.equal(require('../package-lock.json').version,v);
console.log('PASS ZIP contents, fixed ID '+id+', version '+v);
