// Run: node scripts/make-icons.cjs — renders the Tenko icon (person raising a hand) to icon16/32/48/128.png.
const {chromium}=require('playwright-core'),path=require('path');
const out=path.resolve(__dirname,'../extension'),{exe}=require('../tests/env.cjs');
const big='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#3C3489"/><circle cx="14" cy="12" r="3.6" fill="#fff"/><path d="M8.5 27v-4.5a5.5 5.5 0 0 1 11 0V27z" fill="#fff"/><path d="M19.5 17.5L23.5 6" stroke="#FAC775" stroke-width="2.8" stroke-linecap="round"/><circle cx="23.8" cy="5.6" r="2.2" fill="#FAC775"/></svg>';
const small='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#3C3489"/><circle cx="13.5" cy="12" r="4.4" fill="#fff"/><path d="M7 29v-5.5a6.5 6.5 0 0 1 13 0V29z" fill="#fff"/><path d="M20.5 17L24.5 5" stroke="#FAC775" stroke-width="4" stroke-linecap="round"/></svg>';
(async()=>{
  const b=await chromium.launch({executablePath:exe});
  const p=await b.newPage();
  for(const n of [16,32,48,128]){
    await p.setViewportSize({width:n,height:n});
    await p.setContent(`<html><body style="margin:0;background:transparent"><img width="${n}" height="${n}" src="data:image/svg+xml;base64,${Buffer.from(n<=32?small:big).toString('base64')}"></body></html>`);
    await p.screenshot({path:path.join(out,'icon'+n+'.png'),omitBackground:true});
  }
  await b.close();console.log('icons written');
})();
