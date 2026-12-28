// Shared paths for the browser tests.
// Chromium: CHROME_PATH if set, else tests/browsers/chromium-*/ (a local copy, not committed),
// else the full Chromium installed by `npx playwright-core install chromium`.
const fs=require('fs'),path=require('path');
const dir=path.resolve(__dirname,'../extension');
const out=path.join(__dirname,'out');fs.mkdirSync(out,{recursive:true});
function findChrome(){
  if(process.env.CHROME_PATH)return process.env.CHROME_PATH;
  const base=path.join(__dirname,'browsers');
  if(fs.existsSync(base))
    for(const d of fs.readdirSync(base).filter(d=>d.startsWith('chromium-')).sort().reverse())
      for(const exe of ['chrome-win64/chrome.exe','chrome-linux/chrome','chrome-linux64/chrome','chrome-mac/Chromium.app/Contents/MacOS/Chromium'])
        if(fs.existsSync(path.join(base,d,exe)))return path.join(base,d,exe);
  // Full Chromium from `npx playwright-core install chromium` (used on GitHub Actions). Extensions need the
  // full browser: the default headless shell cannot load them.
  const pw=require('playwright-core').chromium.executablePath();
  if(fs.existsSync(pw))return pw;
  throw Error('Chromium が見つかりません。npx playwright-core install chromium を実行してください');
}
// Pastes text into the roster editor as Ctrl+V does: into the big box of an empty roster, otherwise into the
// blank last row (several lines become several rows).
async function pasteRoster(page,text){
  await page.waitForSelector('#rosterPaste, #rosterTable tr.blank input.name');
  await page.evaluate(t=>{
    const d=new DataTransfer();d.setData('text/plain',t);
    document.querySelector('#rosterPaste, #rosterTable tr.blank input.name').dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}));
  },text);
}
// 書き出す menu of a meeting: opens it and presses one of its buttons.
async function outMenu(page,id){await page.click('#outMenu summary');await page.click(id)}
// The list in a row (選び直す, 参加者から選ぶ, 名簿から選ぶ): choose the entry that starts with the text.
async function pickIn(row,text){
  const list=row.locator('select'),i=(await list.locator('option').allTextContents()).findIndex((v,i)=>i&&v.startsWith(text));
  if(i<0)throw Error(text+' is not in the list');
  await list.selectOption({index:i});
}
// The guide opens by itself after installation and takes the front: the page under test would then be drawn only
// once a second, as a background tab. Close it first.
async function closeGuide(c){
  for(let i=0;i<50;i++){
    const guide=c.pages().find(p=>decodeURI(p.url()).endsWith('使い方.html'));
    if(guide)return guide.close();
    await new Promise(r=>setTimeout(r,100));
  }
}
module.exports={closeGuide,dir,out,exe:findChrome(),pasteRoster,outMenu,pickIn};
