// One-click 欠席, and moving a finished meeting to another PC with its roster decisions.
const {chromium}=require('playwright-core'),path=require('path'),fs=require('fs'),assert=require('node:assert/strict');
const {closeGuide,dir,exe,out,pasteRoster,outMenu}=require('./env.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const fake='https://meet.google.com/rec-file-abc';
const meet=['王小明','石井健太郎','水野花蓮（ミズノ カレン）','野村美咲'];
const rows=meet.map((n,i)=>`<div data-participant-id="p${i}" role="listitem"><span class="zWGUib">${n}</span></div>`).join('');
const scene=`<!doctype html><html lang="ja"><title>Meet - 月曜定例</title><body><div id="call"><button aria-label="通話から退出">退出</button>
<button aria-label="全員を表示">${meet.length}</button><div role="list" aria-label="通話中">${rows}</div></div>
<script>document.querySelector('[aria-label=通話から退出]').onclick=()=>document.body.innerHTML='<h1>会議から退出しました</h1>'</script></body></html>`;
const roster='王 小明\n石井 健太郎\n水野花蓮\n欠席 太郎\n欠席 花子\n佐藤 翼\n佐藤 翼';
async function profile(run){
  const c=await chromium.launchPersistentContext('',{executablePath:exe,headless:true,viewport:{width:1300,height:900},locale:'ja-JP',
    acceptDownloads:true,args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--no-first-run']});
  const errs=[];
  try{
    c.setDefaultTimeout(8000);c.on('page',p=>p.on('pageerror',e=>errs.push(e.message)));
    await c.route(/^https?:/,r=>r.request().url()===fake?r.fulfill({body:scene,contentType:'text/html; charset=utf-8'}):r.abort());
    const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');await closeGuide(c);
    await run(c,w);assert.deepEqual(errs,[]);
  }finally{await c.close()}
}
const counts=async a=>Object.fromEntries((await a.locator('#filters button').allInnerTexts()).map(t=>t.match(/^(.+?) (\d+)$/)).filter(Boolean).map(m=>[m[1],+m[2]]));
const filter=async(a,k)=>{await a.locator('#filters button',{hasText:new RegExp('^'+k+' \\d')}).click()};
const row=(a,name)=>a.locator('#table tbody tr').filter({has:a.locator('td:nth-child(-n+2)',{hasText:name})});
async function download(a,click){
  const [d]=await Promise.all([a.waitForEvent('download'),a.click(click)]);
  const file=path.join(out,d.suggestedFilename());await d.saveAs(file);return file;
}
(async()=>{
  let meetingFile,rosterFile;
  await profile(async c=>{
    const p=await c.newPage();await p.goto(fake);await sleep(2000);
    const report=c.waitForEvent('page');await p.click('[aria-label=通話から退出]');
    const a=await report;await a.waitForSelector('#table tbody tr:nth-child(4)');
    await a.click('#manage');await a.fill('#groupName','月曜定例');await pasteRoster(a,roster);
    await a.click('#rosterForm button[type=submit]');await a.waitForSelector('#filters button');
    assert.deepEqual(await counts(a),{'名簿全員':7,'欠席候補':4,'要確認':0,'出席':3,'欠席':0,'未照合':1});
    // One click: the row leaves 欠席候補 and shows up under 欠席.
    await filter(a,'欠席候補');await a.screenshot({path:path.join(out,'absent-v08.png')});
    await row(a,'欠席 太郎').getByRole('button',{name:'欠席にする'}).click();
    await a.waitForFunction(()=>document.querySelectorAll('#table tbody tr').length===3);
    assert.equal((await counts(a))['欠席'],1);
    assert(!(await a.locator('#table').innerText()).includes('欠席 太郎'));
    console.log('PASS one click 欠席');
    await filter(a,'欠席');
    await row(a,'欠席 太郎').getByRole('button',{name:'欠席を取り消す'}).click();
    await a.waitForFunction(()=>[...document.querySelectorAll('#filters button')].some(b=>b.textContent==='欠席候補 4'));
    console.log('PASS undo');
    await filter(a,'欠席候補');
    await a.locator('#barActions button',{hasText:'まとめて欠席にする'}).click();
    await a.waitForFunction(()=>[...document.querySelectorAll('#filters button')].some(b=>b.textContent==='欠席 4'));
    // Keep only the second 佐藤 翼 absent, to check same-name members survive the move.
    await filter(a,'欠席');
    await row(a,'佐藤 翼').first().getByRole('button',{name:'欠席を取り消す'}).click();
    await a.waitForFunction(()=>document.querySelectorAll('#table tbody tr').length===3);
    assert.deepEqual(await counts(a),{'名簿全員':7,'欠席候補':1,'要確認':0,'出席':3,'欠席':3,'未照合':1});
    console.log('PASS bulk 欠席');
    await a.click('#outMenu summary');meetingFile=await download(a,'#exportMeeting');
    assert.match(path.basename(meetingFile),/^Tenko_記録_\d{8}_\d{4}_月曜定例\.tenko-meeting\.json$/);
    const data=JSON.parse(fs.readFileSync(meetingFile,'utf8'));
    assert.equal(data.type,'Tenko.meetings');assert.equal(data.meetings[0].roster,'月曜定例');
    assert.deepEqual(data.meetings[0].choices.map(c=>[c.name,c.n,c.pick]).sort(),[['佐藤 翼',1,'absent'],['欠席 太郎',0,'absent'],['欠席 花子',0,'absent']]);
    assert(!('tab' in data.meetings[0].meeting),'tab id is not exported');
    const all=JSON.parse(fs.readFileSync((await a.click('#historyTools summary'),await download(a,'#exportAll')),'utf8'));assert.equal(all.meetings.length,1);
    await a.click('#manage');await a.click('#exportMenu summary');
    rosterFile=await download(a,'#exportRoster');
    console.log('PASS export',path.basename(meetingFile));
  });
  // A second PC: roster first, then the meeting. Decisions follow the roster by name.
  await profile(async(c,w)=>{
    const a=await c.newPage();await a.goto(w.url().replace('worker.js','index.html'));await a.waitForSelector('#welcome');
    await a.click('#manage');
    const [r]=await Promise.all([a.waitForEvent('filechooser'),a.click('#importRoster')]);await r.setFiles(rosterFile);
    await a.waitForFunction(()=>document.querySelector('#rosterCount').textContent==='7名');
    await a.click('#rosterForm button[type=submit]');await a.waitForSelector('#editor',{state:'hidden'});
    const [m]=await Promise.all([a.waitForEvent('filechooser'),a.click('#historyTools summary').then(()=>a.click('#importMeetings'))]);await m.setFiles(meetingFile);
    await a.waitForSelector('#report:not([hidden])');
    assert.equal(await a.innerText('#title'),'月曜定例');
    assert.match(await a.innerText('#toast'),/1件を取り込みました/);
    // With a roster, a meeting opens on 出欠確認 (0.9.7); 参加者一覧 is one click away.
    assert(await a.locator('#cmp.active').count(),'opens on 出欠確認');
    await a.click('#att');assert.equal(await a.locator('#table tbody tr').count(),4);
    await a.click('#cmp');await a.waitForSelector('#filters button');
    assert.deepEqual(await counts(a),{'名簿全員':7,'欠席候補':1,'要確認':0,'出席':3,'欠席':3,'未照合':1});
    await filter(a,'欠席候補');assert.equal(await row(a,'佐藤 翼').count(),1);
    console.log('PASS import on another PC keeps decisions');
    a.once('dialog',d=>d.dismiss());
    const [again]=await Promise.all([a.waitForEvent('filechooser'),a.click('#historyTools summary').then(()=>a.click('#importMeetings'))]);await again.setFiles(meetingFile);
    await a.waitForFunction(()=>document.querySelector('#toast').textContent.includes('そのままにしました'));
    assert.equal(await a.locator('.history').count(),1);
    console.log('PASS re-import asks before overwriting');
  });
})().catch(e=>{console.error(e);process.exitCode=1});
