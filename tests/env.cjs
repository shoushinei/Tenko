// Shared paths for the browser tests.
// Chromium: CHROME_PATH if set, else tests/browsers/chromium-*/ (a local copy, not committed),
// else the browser installed by `npx playwright-core install chromium`.
const fs=require('fs'),path=require('path');
const dir=path.resolve(__dirname,'../extension');
const out=path.join(__dirname,'out');fs.mkdirSync(out,{recursive:true});
function findChrome(){
  if(process.env.CHROME_PATH)return process.env.CHROME_PATH;
  const base=path.join(__dirname,'browsers');
  if(!fs.existsSync(base))return undefined;
  for(const d of fs.readdirSync(base).filter(d=>d.startsWith('chromium-')).sort().reverse())
    for(const exe of ['chrome-win64/chrome.exe','chrome-linux/chrome','chrome-linux64/chrome','chrome-mac/Chromium.app/Contents/MacOS/Chromium'])
      if(fs.existsSync(path.join(base,d,exe)))return path.join(base,d,exe);
  return undefined;
}
module.exports={dir,out,exe:findChrome()};
