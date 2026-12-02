import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { chromium } from 'playwright'
import { runPracticeChecks } from './practice-browser.mjs'

// A real subdirectory deployment catches accidental root-relative asset URLs.
const prefix='/devnet-quest/'
const root=resolve('dist')
await stat(resolve(root,'index.html'))
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.wav':'audio/wav'}
const server=createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost')
    if(!url.pathname.startsWith(prefix)) throw Error()
    const file=resolve(root,decodeURIComponent(url.pathname.slice(prefix.length))||'index.html')
    if(!file.startsWith(root+sep))throw Error()
    const data=await readFile(file)
    res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'});res.end(data)
  } catch{res.writeHead(404);res.end()}
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const base='http://127.0.0.1:'+server.address().port+prefix
let browser
async function launch(){
  for(const channel of [undefined,'msedge','chrome']){
    try{return await chromium.launch({channel,headless:true})}
    catch(error){if(channel==='chrome')throw Error('A Chromium browser is required. Run npx playwright install chromium. '+error.message)}
  }
}
const failures=[]
function monitor(page) {
  page.setDefaultTimeout(8000)
  page.on('pageerror',err=>failures.push(err.message))
  page.on('response',r=>{if(r.status()>=400)failures.push(r.status()+' '+r.url())})
  page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(base))failures.push('External or root-relative request: '+r.url())})
}
async function fit(page){
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'Unexpected horizontal overflow at '+JSON.stringify(page.viewportSize()))
}
const progressKey='devnet-quest.progress.v1'
try {
  browser=await launch()
  const ctx=await browser.newContext({viewport:{width:1440,height:900}})
  const page=await ctx.newPage();monitor(page)
  await page.goto(base)
  await page.getByRole('button',{name:'Import question bank'}).waitFor()
  assert.equal(await page.locator('.waypoint').count(),8)
  await page.getByRole('button',{name:/^Module 3 ·/}).click()
  await page.locator('.mission-card h2',{hasText:'Software Development and Design'}).waitFor()
  await page.getByRole('button',{name:'Import question bank'}).click()
  await page.locator('#import-bank').waitFor({state:'attached'})
  const switchMute=page.getByRole('switch',{name:'Mute sound'})
  await switchMute.check()
  assert.equal(await page.locator('#quick-mute').getAttribute('aria-label'),'Unmute sound')
  await page.getByRole('switch',{name:'Reduce motion'}).check()
  await page.reload();await switchMute.waitFor()
  assert(await switchMute.isChecked())
  assert(await page.locator('html').evaluate(n=>n.classList.contains('reduce-motion')))
  const backup=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),progressKey)
  await page.locator('#reset-progress').click()
  await page.getByRole('button',{name:'Keep progress'}).click()
  assert(await switchMute.isChecked())
  await page.locator('#reset-progress').click()
  await page.getByRole('button',{name:'Confirm reset'}).click()
  await page.getByText('Progress reset.',{exact:true}).waitFor()
  assert.equal(await switchMute.isChecked(),false)
  const upload=async(id,value)=>page.locator(id).setInputFiles({name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))})
  await upload('#import-progress',{version:99})
  await page.getByText(/Unsupported progress version/).waitFor()
  await upload('#import-progress',backup)
  await page.getByText('Progress restored.',{exact:true}).waitFor()
  assert(await switchMute.isChecked())
  const downloadEvent=page.waitForEvent('download')
  await page.getByRole('button',{name:'Export progress'}).click()
  const file=await downloadEvent
  assert.deepEqual(JSON.parse(await readFile(await file.path(),'utf8')),backup)
  console.log('PASS · empty campaign, module selection, mute, reduced motion, canceled/confirmed reset, validated progress export and restore')
  for(const width of [320,390,768,1024,1440]){
    await page.setViewportSize({width,height:844})
    for(const view of ['campaign','practice','journal','settings']){
      await page.goto(base+'#'+view)
      await page.locator('main[data-route="'+view+'"] h1').waitFor()
      await fit(page)
    }
  }
  console.log('PASS · all four views fit 320, 390, 768, 1024 and 1440 pixels')
  let real
  try{real=JSON.parse(await readFile('local-data/questions.json','utf8'))}
  catch(error){if(error.code!=='ENOENT')throw error}
  if(real){
    await upload('#import-bank',real)
    await page.getByText('Question bank imported.',{exact:true}).waitFor()
    await page.goto(base+'#campaign')
    await page.getByRole('button',{name:'Next chapter'}).click()
    await page.locator('.map-titlebar').getByText('CHAPTER II').waitFor()
    await page.getByLabel('Campaign bank').selectOption('bonus')
    await page.getByRole('button',{name:'Start mission'}).click()
    await page.locator('.pr-card').first().waitFor()
    const question=await page.locator('.pr-prompt').first().innerText()
    await page.reload()
    await page.getByText(question,{exact:true}).first().waitFor()
    await page.goto(base+'#journal')
    await page.getByText(/578 questions in your bank/).waitFor()
    console.log('PASS · private import of 578 source records, chapter navigation, separate bonus campaign, real mission and exact reload')
  } else console.log('SKIP · private source bank is absent')
  await ctx.close()
  const mobile=await browser.newContext({viewport:{width:384,height:800},isMobile:true,hasTouch:true})
  const practice=await mobile.newPage();monitor(practice)
  await runPracticeChecks(practice,base);await fit(practice)
  console.log('PASS · mobile practice, pool shortages, keyboard, exact sets, matching, ordering, blind exams, reload, bookmarks and review')
  await mobile.close()
  assert.deepEqual(failures,[])
  console.log('PASS · production subpath loaded all runtime assets locally with zero browser errors')
} finally {
  await browser?.close()
  server.closeAllConnections()
  await new Promise(resolve=>server.close(resolve))
}
