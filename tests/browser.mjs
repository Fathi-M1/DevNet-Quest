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
const failures = []
const progressKey = 'devnet-quest.progress.v1'
const revision = '254d3202eff7bb7cf8b4ba0fba59ace304d9cee5'
const repo = 'itsriffchan/devnet-finals-reviewer'
const assetUrl = 'https://itexamanswers.net/wp-content/uploads/2021/02/2021-09-15_170110.jpg'
const paths = ['index.html', 'question-banks/assessments.json', 'question-banks/import-report.json']
const sourceUrls = new Map(paths.flatMap(path => [
  ['https://raw.githubusercontent.com/' + repo + '/' + revision + '/' + path, { service: 'raw', path }],
  ['https://api.github.com/repos/' + repo + '/contents/' + path + '?ref=' + revision, { service: 'api', path }]
]))

// This bridge uses only the ignored private capture. The tracked suite has no exam text.
async function loadSourceCapture() {
  const folder = '.qa/upstream/'
  let raw
  try { raw = await readFile(folder + 'raw-original.json', 'utf8') }
  catch (error) { if (error.code === 'ENOENT') return null; throw error }
  const [metadata, assessments, report] = await Promise.all([
    readFile(folder + 'capture.json', 'utf8'),
    readFile(folder + paths[1], 'utf8'),
    readFile(folder + paths[2], 'utf8')
  ])
  const capture = JSON.parse(metadata)
  assert.equal(capture.commit, revision)
  const records = JSON.parse(raw)
  assert.equal(records.length, 421)
  const sections = [
    ['QUESTIONS', records.slice(0, 221)], ['PRACTICE_QUESTIONS', records.slice(221, 320)],
    ['MODULE_QUIZ_QUESTIONS', records.slice(320, 408)], ['MODULE_EXAM_QUESTIONS', records.slice(408)]
  ]
  const declarations = sections.map(([name, rows]) => 'const ' + name + ' = ' + JSON.stringify(rows, null, 2) + ';')
  declarations.push('const EMBEDDED_IMAGES = ' + JSON.stringify(capture.imageMap) + ';')
  const html = '<!doctype html><script>\n' + declarations.join('\n') + '\n</script>'
  return new Map([[paths[0], html], [paths[1], assessments], [paths[2], report]])
}
function monitor(page) {
  page.setDefaultTimeout(12000)
  page.on('pageerror', error => failures.push(error.message))
  page.on('response', response => {
    if (response.url().startsWith(base) && response.status() >= 400) failures.push(response.status() + ' ' + response.url())
  })
}
async function sourceBridge(context, capture, initialMode) {
  const gate = { mode: initialMode, calls: [] }
  await context.route('**/*', async route => {
    const url = route.request().url()
    if (url.startsWith(base) || !/^https?:/.test(url)) return route.continue()
    const source = sourceUrls.get(url)
    if (source) {
      const available = !!capture && (gate.mode === 'raw' || gate.mode === 'api' && source.service === 'api')
      gate.calls.push({ ...source, available, mode: gate.mode })
      if (source.service === 'api') {
        const accept = route.request().headers().accept || ''
        if (!accept.includes('application/vnd.github.raw')) failures.push('The GitHub Contents request omitted the raw response media type.')
      }
      return route.fulfill({
        status: available ? 200 : 503, contentType: source.path.endsWith('.html') ? 'text/html' : 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' }, body: available ? capture.get(source.path) : 'Service unavailable'
      })
    }
    if (url === assetUrl) {
      gate.calls.push({ service: 'diagram', mode: gate.mode, available: false })
      return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' }, body: '' })
    }
    failures.push('Unexpected external or root-relative request: ' + url)
    await route.abort()
  })
  return gate
}
async function fit(page) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'Unexpected horizontal overflow at ' + JSON.stringify(page.viewportSize()))
}
function checkSources(gate, service) {
  const loaded = gate.calls.filter(call => call.service === service && call.available).map(call => call.path)
  assert.deepEqual([...new Set(loaded)].sort(), [...paths].sort())
}
async function submitFirstQuestion(page) {
  const card = page.locator('.pr-card').first()
  const pairs = card.locator('select')
  if (await pairs.count()) {
    for (let i = 0; i < await pairs.count(); i++) await pairs.nth(i).selectOption({index: 1})
  } else {
    const choices = card.locator('button.pr-choice')
    const count = await card.getByText(/^Select every option in order/).count() ? await choices.count() : 1
    for (let i = 0; i < count; i++) await choices.nth(i).click()
  }
  await card.getByRole('button', {name: 'Check answer'}).click()
  await card.locator('.pr-feedback').waitFor()
}
async function firstVisit(browser, capture) {
  const context = await browser.newContext({ viewport: {width: 1440, height: 900} })
  try {
    const gate = await sourceBridge(context, capture, 'raw')
    const page = await context.newPage()
    monitor(page)
    await page.goto(base)
    await page.getByRole('button', {name: 'Start mission', exact: true}).waitFor()
    checkSources(gate, 'raw')
    assert.equal(gate.calls.some(call => call.service === 'api'), false)
    assert.equal(await page.locator('#import-bank').count(), 0)
    await page.getByRole('button', {name: 'Next chapter'}).click()
    await page.locator('.map-titlebar').getByText('CHAPTER II').waitFor()
    await page.getByLabel('Campaign bank').selectOption('bonus')
    await page.getByRole('button', {name: 'Start mission', exact: true}).click()
    const prompt = page.locator('.pr-prompt').first()
    await prompt.waitFor()
    const text = await prompt.innerText()
    await submitFirstQuestion(page)
    const save = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), progressKey)
    assert.equal(Object.values(save.records).reduce((n, record) => n + record.attempts, 0), 1)
    assert.equal(save.session.items[save.session.cursor].submitted, true)
    const callCount = gate.calls.length
    gate.mode = 'outage'
    await page.reload()
    await page.locator('.pr-feedback').waitFor()
    assert.equal(await prompt.innerText(), text)
    assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), progressKey), save)
    await page.goto(base + '#journal')
    await page.getByText(/578 questions in your bank/).waitFor()
    await page.locator('.journal-overall').getByText(/421 total questions/).waitFor()
    const modules = JSON.parse(await readFile('public/data/modules.json', 'utf8'))
    for (const mod of modules) assert.equal(await page.getByRole('progressbar', {name: mod.title + ' round credits', exact: true}).count(), 1)
    assert.equal(gate.calls.length, callCount, 'Cached study should not reacquire upstream data on reload.')
    console.log('PASS · fresh production visit acquired all 578 source records, opened the bonus campaign, scored a real question and resumed from local cache with upstream blocked')
    await page.goto(base+'#practice')
    await page.getByLabel('Mixed-module exam length').selectOption('10')
    await page.getByRole('button',{name:'Start mixed exam'}).click()
    await page.getByRole('button',{name:'Replace round'}).click()
    await page.locator('.pr-card').first().waitFor()
    const mixed=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).session,progressKey)
    const {mapping}=JSON.parse(await readFile('public/data/reviewer-index.json','utf8'))
    assert.equal(mixed.items.length,10)
    assert.equal(new Set(mixed.items.map(item=>mapping[item.questionId.replace('original-','')].module)).size,8)
    assert.equal(await page.locator('.pr-option-note').count(),0)
    for(let i=1;i<10;i++)await page.getByRole('button',{name:'Next question',exact:true}).click()
    await page.getByRole('button',{name:'Submit exam',exact:true}).click()
    await page.getByRole('button',{name:'Submit with blanks',exact:true}).click()
    await page.getByRole('heading',{name:'Exam results'}).waitFor()
    const first=page.locator('details.pr-review').first()
    await first.locator('summary').click()
    await first.locator('.pr-option-note').first().waitFor()
    assert(await first.locator('.pr-option-note').count()>=2)
    assert.equal(await first.locator('.pr-option-note').count(),await first.getByText('DevNet Quest study note',{exact:true}).count())
    assert.equal(await first.getByText('An explanation for this choice is unavailable.').count(),0)
    assert.equal(gate.calls.length,callCount)
    console.log('PASS · 10 real originals spanned all eight modules and showed authored option explanations only after submission, while upstream was offline')
  } finally { await context.close() }
}
async function checkMastery(browser) {
  const context = await browser.newContext()
  try {
    const gate = await sourceBridge(context, null, 'outage')
    const page = await context.newPage()
    monitor(page)
    const module = 'Network Fundamentals'
    await page.addInitScript(module => {
      if (localStorage.getItem('devnet-quest.bank.v1')) return
      const questions = ['eligible', 'disputed'].map(id => ({
        id, sourceId: id, sourcePath: 'browser test', bank: 'original', module, topic: id, type: 'single',
        prompt: 'Journal test ' + id, options: [{id: 'a', text: 'First'}, {id: 'b', text: 'Second'}],
        correctOptionIds: ['a'], disputed: id === 'disputed', shuffleSafe: false
      }))
      localStorage.setItem('devnet-quest.bank.v1', JSON.stringify({questions}))
    }, module)
    async function check(credits, mastered) {
      await page.goto(base + '#journal')
      for (const label of ['All original questions', module]) {
        const line = page.locator('.journal-module').filter({has: page.getByRole('heading', {name: label, exact: true})})
        await line.getByText(mastered + ' / 1 verified mastered', {exact: true}).waitFor()
        await line.getByText('2 total questions · ' + credits + ' / 3 round credits', {exact: true}).waitFor()
        assert.deepEqual(await line.locator('progress').evaluate(n => [n.value, n.max]), [credits, 3])
      }
    }
    async function answer(topic, choice) {
      await page.goto(base + '#practice')
      await page.getByRole('button', {name: 'By topic', exact: true}).click()
      await page.getByLabel('Topic', {exact: true}).selectOption(topic)
      await page.getByRole('button', {name: 'Start practice', exact: true}).click()
      await page.getByRole('button', {name: choice, exact: true}).click()
      await page.getByRole('button', {name: 'Check answer', exact: true}).click()
      await page.locator('.pr-feedback').waitFor()
      await page.keyboard.press('Enter')
    }
    await check(0, 0)
    for (let credits = 1; credits <= 3; credits++) {
      await answer('eligible', 'First')
      await check(credits, credits === 3 ? 1 : 0)
    }
    await answer('disputed', 'First')
    await check(3, 1)
    await answer('eligible', 'Second')
    await check(0, 0)
    assert.equal(gate.calls.length, 0)
    console.log('PASS · original and module bars advance over three distinct rounds, exclude a disputed answer and reset on a wrong answer')
  } finally { await context.close() }
}
async function failedFirstVisit(browser, capture) {
  const context = await browser.newContext()
  try {
    const gate = await sourceBridge(context, capture, 'outage')
    const page = await context.newPage()
    monitor(page)
    await page.goto(base)
    const retry = page.getByRole('button', {name: 'Retry connection', exact: true})
    await retry.waitFor()
    assert.equal(await page.getByRole('button', {name: 'Start mission', exact: true}).count(), 0)
    assert.equal(await page.locator('#import-bank').count(), 0)
    assert.equal(await page.evaluate(() => localStorage.getItem('devnet-quest.bank.v1')), null)
    assert(gate.calls.some(call => call.service === 'raw'))
    assert(gate.calls.some(call => call.service === 'api'))
    const priorCalls = gate.calls.length
    gate.mode = capture ? 'api' : 'outage'
    await retry.click()
    if (capture) {
      await page.getByRole('button', {name: 'Start mission', exact: true}).waitFor()
      checkSources(gate, 'api')
      console.log('PASS · failed cold start exposed a retry; retry acquired the pinned source through the GitHub Contents fallback')
    } else {
      await retry.waitFor()
      assert(gate.calls.length > priorCalls)
      console.log('PASS · failed cold start reports upstream unavailability, offers retry and preserves empty storage')
    }
  } finally { await context.close() }
}
async function checkSettings(page) {
  await page.goto(base + '#settings')
  const switchMute = page.getByRole('switch', {name: 'Mute sound'})
  await switchMute.check()
  assert.equal(await page.locator('#quick-mute').getAttribute('aria-label'), 'Unmute sound')
  await page.getByRole('switch', {name: 'Reduce motion'}).check()
  await page.reload()
  await switchMute.waitFor()
  assert(await switchMute.isChecked())
  assert(await page.locator('html').evaluate(n => n.classList.contains('reduce-motion')))
  assert.equal(await page.locator('#import-bank').count(), 0)
  const backup = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), progressKey)
  await page.locator('#reset-progress').click()
  await page.getByRole('button', {name: 'Keep progress'}).click()
  assert(await switchMute.isChecked())
  await page.locator('#reset-progress').click()
  await page.getByRole('button', {name: 'Confirm reset'}).click()
  await page.getByText('Progress reset.', {exact: true}).waitFor()
  assert.equal(await switchMute.isChecked(), false)
  const restore = async value => page.locator('#import-progress').setInputFiles({
    name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value))
  })
  await restore({version: 99})
  await page.getByText(/Unsupported progress version/).waitFor()
  await restore(backup)
  await page.getByText('Progress restored.', {exact: true}).waitFor()
  assert(await switchMute.isChecked())
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', {name: 'Export progress'}).click()
  const file = await downloading
  assert.deepEqual(JSON.parse(await readFile(await file.path(), 'utf8')), backup)
  console.log('PASS · mute, reduced motion, canceled and confirmed reset, invalid progress rejection, export and restore')
}
try {
  browser = await launch()
  const capture = await loadSourceCapture()
  await failedFirstVisit(browser, capture)
  await checkMastery(browser)
  if (capture) await firstVisit(browser, capture)
  else console.log('SKIP · private upstream capture absent; real-source first visit and fallback success require .qa/upstream')
  const mobile = await browser.newContext({viewport: {width: 384, height: 800}, isMobile: true, hasTouch: true})
  try {
    const gate = await sourceBridge(mobile, null, 'outage')
    const page = await mobile.newPage()
    monitor(page)
    await runPracticeChecks(page, base)
    await fit(page)
    await checkSettings(page)
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({width, height: 844})
      for (const view of ['campaign', 'practice', 'journal', 'settings']) {
        await page.goto(base + '#' + view)
        await page.locator('main[data-route="' + view + '"] h1').waitFor()
        await fit(page)
      }
    }
    assert.equal(gate.calls.length, 0, 'Existing banks should be usable without source requests.')
    console.log('PASS · cached-bank mobile practice, keyboard, exact sets, matching, blind exams, bookmarks and review; four views fit 320–1440 px')
  } finally { await mobile.close() }
  assert.deepEqual(failures, [])
  console.log('PASS · static subpath serving, local interface assets and zero browser exceptions')
} finally {
  await browser?.close()
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
}
