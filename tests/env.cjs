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
module.exports={dir,out,exe:findChrome()};
