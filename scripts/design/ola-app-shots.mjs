import { chromium } from 'playwright'
const b = await chromium.launch()
for (const f of (process.argv[3]||'a,b').split(',')) for (const [w,h,n] of [[1440,900,'desk'],[390,844,'phone']]) {
  const p = await b.newPage({ viewport:{width:w,height:h}, deviceScaleFactor: n==='phone'?2:1 })
  await p.goto('file://'+process.cwd()+'/public/design/ola-app/'+f.replace(/\?.*/,'')+'.html'+(f.includes('?')?f.slice(f.indexOf('?')):'')); await p.waitForTimeout(400)
  await p.screenshot({ path: `${process.argv[2]}/${f.replace(/\W/g,'_')}-${n}.png` })
}
await b.close()
