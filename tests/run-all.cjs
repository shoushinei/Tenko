// npm test: runs the unit test first, then each browser test one after another, and prints a summary.
// Run one only: node tests/run-all.cjs net   (matches file names)
const {spawnSync}=require('child_process'),path=require('path');
const all=['merge-test','markdown-test','meetings-unit-test','zip-test','test','roster-test','guide-test','tile-test','chip-test','net-test','present-test','meeting-file-test','review-test','live-test','tour-test','reload-test'];
const pick=process.argv.slice(2),list=pick.length?all.filter(t=>pick.some(p=>t.includes(p))):all;
const results=[];
for(const t of list){
  const start=Date.now();
  console.log(`\n── ${t} ──`);
  const r=spawnSync(process.execPath,[path.join(__dirname,t+'.cjs')],{stdio:['inherit','inherit','pipe'],encoding:'utf8',timeout:300000});
  process.stderr.write(r.stderr||'');
  // On GitHub: show the reason on the run's page (the full log needs a sign-in).
  if(r.status!==0&&process.env.GITHUB_ACTIONS)console.log('::error title='+t+'::'+(r.stderr||'exit '+r.status+' '+(r.signal||'')).slice(0,900).replace(/%/g,'%25').replace(/\r?\n/g,'%0A'));
  results.push([t,r.status===0,((Date.now()-start)/1000).toFixed(1)+'s']);
}
console.log('\n結果');
for(const [t,ok,time] of results)console.log(`  ${ok?'PASS':'FAIL'}  ${t.padEnd(14)} ${time}`);
const failed=results.filter(r=>!r[1]).length;
console.log(failed?`\n${failed} 件失敗`:`\nすべて成功（${results.length} 件）`);
process.exitCode=failed?1:0;
