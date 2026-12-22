// 要確認: one click per candidate, undo, and 「第一候補で出席にする」 for all of them.
// 0.9.3: 未照合 (add to roster, leave out, put back), the absence card, a default roster name.
// 0.9.4: to-do colours, the checking order and 「未照合の確認を完了」.
const {chromium}=require('playwright-core'),path=require('path'),fs=require('fs'),assert=require('node:assert/strict');
const {dir,exe,out,pasteRoster}=require('./env.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const fake='https://meet.google.com/rev-iew-abc';
const meet=['王小明','石井健太郎','水野花蓮（ミズノ カレン）','野村美咲'];
const rows=meet.map((n,i)=>`<div data-participant-id="p${i}" role="listitem"><span class="zWGUib">${n}</span></div>`).join('');
const scene=`<!doctype html><html lang="ja"><title>Meet - 水曜定例</title><body><div id="call"><button aria-label="通話から退出">退出</button>
<button aria-label="全員を表示">${meet.length}</button><div role="list" aria-label="通話中">${rows}</div></div>
<script>document.querySelector('[aria-label=通話から退出]').onclick=()=>document.body.innerHTML='<h1>会議から退出しました</h1>'</script></body></html>`;
const roster='石井 健太\n野村\n水野花蓮\n欠席 太郎';
async function profile(run){
  const c=await chromium.launchPersistentContext('',{executablePath:exe,headless:true,viewport:{width:1300,height:900},locale:'ja-JP',
    acceptDownloads:true,args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--no-first-run']});
  const errs=[];
  try{
    c.setDefaultTimeout(8000);c.on('page',p=>p.on('pageerror',e=>errs.push(e.message)));
    await c.route(/^https?:/,r=>r.request().url()===fake?r.fulfill({body:scene,contentType:'text/html; charset=utf-8'}):r.abort());
    const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
    await run(c,w);assert.deepEqual(errs,[]);
  }finally{await c.close()}
}
const counts=async a=>Object.fromEntries((await a.locator('#filters button').allInnerTexts()).map(t=>t.match(/^(.+?) (\d+)$/)).filter(Boolean).map(m=>[m[1],+m[2]]));
const filter=async(a,k)=>{await a.locator('#filters button',{hasText:new RegExp('^'+k+' \\d')}).click()};
const row=(a,name)=>a.locator('#table tbody tr').filter({hasText:name});
async function download(a,click){
  const [d]=await Promise.all([a.waitForEvent('download'),a.click(click)]);
  const file=path.join(out,d.suggestedFilename());await d.saveAs(file);return file;
}
(async()=>{
  await profile(async c=>{
    const p=await c.newPage();await p.goto(fake);await sleep(2000);
    const report=c.waitForEvent('page');await p.click('[aria-label=通話から退出]');
    const a=await report;await a.waitForSelector('#table tbody tr:nth-child(4)');
    assert(!(await a.locator('#table thead').innerText()).includes('発言'),'speaking estimate column removed');
    await a.click('#manage');await a.fill('#groupName','水曜定例');await pasteRoster(a,roster);
    await a.click('#rosterForm button[type=submit]');await a.waitForSelector('#filters button');
    assert.deepEqual(await counts(a),{'名簿全員':4,'欠席候補':1,'要確認':2,'出席':1,'欠席':0,'未照合':3});
    // 0.9.4: categories still to check are coloured, the first one is opened, and a line says what is left.
    const todo=()=>a.locator('#filters button.todo').allInnerTexts();
    assert.deepEqual(await todo(),['欠席候補 1','要確認 2','未照合 3']);
    assert.match(await a.locator('#filters button.active').innerText(),/^欠席候補/);
    assert.equal(await a.locator('#flow').innerText(),'確認が必要：欠席候補 1名 → 要確認 2名 → 未照合 3名（色の付いた項目。確認すると色が消えます）');
    console.log('PASS to-do colours and order');
    await filter(a,'要確認');await a.screenshot({path:path.join(out,'review-v09.png')});
    await row(a,'石井 健太').getByRole('button',{name:'出席：石井健太郎'}).click();
    await a.waitForFunction(()=>document.querySelectorAll('#table tbody tr').length===1);
    assert.deepEqual(await counts(a),{'名簿全員':4,'欠席候補':1,'要確認':1,'出席':2,'欠席':0,'未照合':2});
    const aliases=()=>c.serviceWorkers()[0].evaluate(async()=>Object.fromEntries(Object.values((await chrome.storage.local.get('groups')).groups)[0].rows.filter(r=>r.aliases.length).map(r=>[r.name,r.aliases])));
    assert.deepEqual(await aliases(),{'石井 健太':['石井健太郎']},'the confirmed Meet name is remembered');
    console.log('PASS one click 要確認 → 出席, Meet name remembered');
    await filter(a,'出席');
    await row(a,'石井 健太').getByRole('button',{name:'紐付けを外す'}).click();
    await a.waitForFunction(()=>document.querySelectorAll('#table tbody tr').length===1);
    assert.equal((await counts(a))['要確認'],2);
    assert.deepEqual(await aliases(),{},'unlinking forgets it');
    console.log('PASS undo link');
    await filter(a,'要確認');
    let asked='';a.once('dialog',d=>{asked=d.message();d.accept()});
    await a.locator('#filters button',{hasText:'第一候補で出席にする'}).click();
    await a.waitForFunction(()=>!document.querySelector('#table tbody tr'));
    assert(asked.includes('石井 健太 → 石井健太郎')&&asked.includes('野村 → 野村美咲'),asked);
    assert.deepEqual(await counts(a),{'名簿全員':4,'欠席候補':1,'要確認':0,'出席':3,'欠席':0,'未照合':1});
    assert.deepEqual(await aliases(),{'石井 健太':['石井健太郎'],'野村':['野村美咲']});
    console.log('PASS all 要確認 → 出席 with confirmation');
    // 0.9.3: the absence card shows the confirmed number, candidates as a note.
    const card=async()=>(await a.locator('#stats .stat').nth(3).innerText()).replace(/\s+/g,' ');
    assert.equal(await card(),'欠席（確定） 0名 ほかに欠席候補 1名（未確定）');
    await filter(a,'欠席候補');await row(a,'欠席 太郎').getByRole('button',{name:'欠席にする'}).click();
    await a.waitForFunction(()=>!document.querySelector('#table tbody tr'));
    assert.equal(await card(),'欠席（確定） 1名 未確定の欠席候補なし');
    console.log('PASS absence card');
    // 0.9.3: 未照合 → 照合から外す / 戻す / 名簿に追加.
    await filter(a,'未照合');await a.screenshot({path:path.join(out,'unmatched-v093.png')});
    await row(a,'王小明').getByRole('button',{name:'照合から外す'}).click();
    await a.waitForFunction(()=>[...document.querySelectorAll('#filters button')].some(b=>b.textContent==='除外 1'));
    assert.deepEqual(await counts(a),{'名簿全員':4,'欠席候補':0,'要確認':0,'出席':3,'欠席':1,'未照合':0,'除外':1});
    await filter(a,'除外');assert.equal(await row(a,'王小明').locator('td').nth(3).innerText(),'照合から外した');
    await a.click('#copyPresent');assert(!(await a.inputValue('#presentText')).includes('王小明'));await a.keyboard.press('Escape');
    await row(a,'王小明').getByRole('button',{name:'戻す'}).click();
    await a.waitForFunction(()=>![...document.querySelectorAll('#filters button')].some(b=>b.textContent.startsWith('除外')));
    assert.equal((await counts(a))['未照合'],1);
    console.log('PASS leave out and put back');
    await filter(a,'未照合');
    assert.deepEqual(await todo(),['未照合 1']);
    assert.equal(await a.locator('#filters button',{hasText:'名簿に追加'}).count(),0,'no bulk buttons for 未照合');
    await a.locator('#filters button',{hasText:'未照合の確認を完了'}).click();
    await a.waitForFunction(()=>!document.querySelector('#filters button.todo'));
    assert.match(await a.locator('#flow').innerText(),/^確認が終わりました/);
    assert.equal(await a.locator('#filters button',{hasText:'未照合の確認を完了'}).count(),0);
    await a.screenshot({path:path.join(out,'flow-done-v094.png')});
    // Narrow windows: card text wraps inside its card instead of running out of it.
    for(const width of [1000,820,640]){
      await a.setViewportSize({width,height:800});
      const over=await a.$$eval('#stats .stat',cards=>cards.filter(c=>c.scrollWidth>c.clientWidth+1).map(c=>c.innerText.replace(/\s+/g,' ')));
      assert.deepEqual(over,[],'card text overflows at '+width+'px');
    }
    await a.screenshot({path:path.join(out,'cards-narrow.png')});await a.setViewportSize({width:1300,height:900});
    console.log('PASS cards fit narrow windows');
    console.log('PASS 未照合 checked, nothing left to do');
    asked='';a.once('dialog',d=>{asked=d.message();d.accept()});
    await row(a,'王小明').getByRole('button',{name:'名簿に追加'}).click();
    await a.waitForFunction(()=>[...document.querySelectorAll('#filters button')].some(b=>b.textContent==='名簿全員 5'));
    assert(asked.includes('名簿「水曜定例」')&&asked.includes('王小明'),asked);
    assert.deepEqual(await counts(a),{'名簿全員':5,'欠席候補':0,'要確認':0,'出席':4,'欠席':1,'未照合':0});
    const saved=await c.serviceWorkers()[0].evaluate(async()=>Object.values((await chrome.storage.local.get('groups')).groups).map(g=>g.rows.map(r=>r.name)));
    assert.deepEqual(saved,[['石井 健太','野村','水野花蓮','欠席 太郎','王小明']]);
    console.log('PASS add to roster');
    // 0.9.3: a new roster gets a default name, so it can be saved without typing one.
    // 0.9.13: the default name has today's date (local time).
    const today=await a.evaluate(()=>{const d=new Date(),t=n=>String(n).padStart(2,'0');return '予定名簿 '+d.getFullYear()+'-'+t(d.getMonth()+1)+'-'+t(d.getDate())});
    assert.match(today,/^予定名簿 \d{4}-\d{2}-\d{2}$/);
    await a.click('#manage');await a.selectOption('#editGroup','');
    assert.equal(await a.inputValue('#groupName'),today);
    await a.fill('#groupName','');await a.fill('#rosterPaste','森川拓');
    await a.click('#rosterForm button[type=submit]');await a.waitForSelector('#editor',{state:'hidden'});
    await a.click('#manage');await a.selectOption('#editGroup','');
    assert.equal(await a.inputValue('#groupName'),today+' (2)');
    const names=await c.serviceWorkers()[0].evaluate(async()=>Object.values((await chrome.storage.local.get('groups')).groups).map(g=>g.name).sort());
    assert.deepEqual(names,[today,'水曜定例'].sort());
    console.log('PASS default roster name');
  });
})().catch(e=>{console.error(e);process.exitCode=1});
