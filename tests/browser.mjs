import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { chromium } from 'playwright'
import { LEARNING_KEY, makeCard } from '../src/learning-store.ts'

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
async function saved(page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)), LEARNING_KEY)
}

async function rawFirstVisit(browser, capture) {
  if (!capture) return
  const context = await browser.newContext()
  try {
    const gate = await sourceBridge(context, capture, 'raw')
    const page = await context.newPage()
    monitor(page)
    await page.goto(base)
    await page.locator('.study-card').waitFor()
    checkSources(gate, 'raw')
    assert(!gate.calls.some(call => call.service === 'api'))
    assert.equal(await page.locator('.legend-item.unseen b').textContent(), '421')
    console.log('PASS unseeded production first visit loads all 421 original questions from the pinned raw source')
  } finally { await context.close() }
}

async function coldStart(browser, capture) {
  const context = await browser.newContext()
  try {
    const gate = await sourceBridge(context, capture, 'outage')
    const page = await context.newPage()
    monitor(page)
    await page.goto(base)
    const retry = page.getByRole('button', { name: /retry|try again/i })
    await retry.waitFor()
    assert.equal(await page.locator('.study-card').count(), 0)
    assert.equal(await page.evaluate(() => localStorage.getItem('devnet-quest.bank.v1')), null)
    for (const service of ['raw', 'api']) assert(gate.calls.some(call => call.service === service))
    gate.mode = 'api'
    const n = gate.calls.length
    const retried = page.waitForRequest(req => sourceUrls.has(req.url()))
    await retry.click()
    await retried
    if (capture) {
      await page.locator('.study-card').waitFor()
      checkSources(gate, 'api')
      assert.equal(await page.locator('.study-card').count(), 1)
      const prompt = await page.locator('.question-title').textContent()
      const original = (await saved(page)).practice.id
      const calls = gate.calls.length
      gate.mode = 'outage'
      await page.reload()
      await page.locator('.study-card').waitFor()
      assert.equal((await saved(page)).practice.id, original)
      assert.equal(await page.locator('.question-title').textContent(), prompt)
      assert.equal(gate.calls.length, calls, 'Cached questions must be usable while GitHub is offline.')
      console.log('PASS production cold start, retry through the pinned GitHub fallback and cached reload')
    } else {
      await retry.waitFor()
      assert(gate.calls.length > n)
      console.log('PASS production outage and retry (successful download check requires the private source capture)')
    }
  } finally { await context.close() }
}

async function loadTestBank() {
  try { return JSON.parse(await readFile('local-data/questions.json', 'utf8')) }
  catch (error) { if (error.code !== 'ENOENT') throw error }
  // A clean public checkout contains the index. Exercise the UI with isolated
  // test records using that same set of IDs, without shipping source questions.
  const {mapping} = JSON.parse(await readFile('public/data/reviewer-index.json', 'utf8'))
  const questions = Object.entries(mapping).filter(([, row]) => row.bank === 'original').map(([id, row]) => {
    const type = id === '2' ? 'multiple' : id === '3' ? 'match' : 'single'
    return {
      id: 'original-' + id, sourceId: id, bank: 'original', module: row.module, topic: 'Test topic',
      sourcePath: 'Browser fixture', type, prompt: 'Browser fixture ' + id, assets: [],
      options: [{id:'o1',text:'First'}, {id:'o2',text:'Second'}, {id:'o3',text:'Third'}],
      correctOptionIds: type === 'single' ? ['o1'] : ['o1','o2'],
      matchPrompts: type === 'match' ? ['First row','Second row'] : undefined,
      explanation: id === '4' ? null : 'Supplied fixture explanation.', explanationSource: 'Test fixture',
    }
  })
  return {version: 1, questions}
}

async function pressAction(page, key) {
  // Native controls get their normal key behaviour. Exercise the global next
  // shortcut from neutral focus, as when a learner uses only the keyboard.
  await page.locator('.question-title').focus()
  await page.keyboard.press(key)
}

function answers(q, correct) {
  const key = q.correctOptionIds
  if (correct) return key
  if (q.type === 'match') {
    const alternate = q.options.find(option => option.id !== key[0]).id
    return [alternate, ...key.slice(1)]
  }
  const other = q.options.find(option => !key.includes(option.id))
  return other ? [other.id] : key.slice(0, -1)
}

async function selectAnswer(page, q, correct) {
  const selection = answers(q, correct)
  if (q.type === 'match') {
    const rows = page.locator('.match-select')
    for (const [index, value] of selection.entries()) await rows.nth(index).selectOption(value)
  } else {
    for (const value of selection) {
      const index = q.options.findIndex(option => option.id === value)
      if (index < 9) {
        await page.locator('.question-title').focus()
        await page.keyboard.press(String(index + 1))
      } else {
        await page.locator('.answer-option').nth(index).click()
      }
    }
  }
}

async function setPracticeCard(page, q) {
  // Select a known question type deterministically; leave the actual bank and
  // the learner's accumulated history untouched.
  await page.evaluate(({key, card}) => {
    const state = JSON.parse(localStorage.getItem(key))
    state.mode = 'practice'
    state.filter = 'all'
    state.practice = card
    localStorage.setItem(key, JSON.stringify(state))
  }, {key: LEARNING_KEY, card: makeCard(q)})
  await page.reload()
  await page.locator('.question-title').waitFor()
  assert.equal(await page.locator('.question-title').textContent(), q.prompt)
}

async function checkModuleMilestone(page, questions) {
  const module = questions.filter(q => q.module === 'Course Introduction')
  const last = module.find(q => q.type === 'single' && !q.disputed)
  const record = run => ({attempts:run, correct:run, run, missed:false, lastTurn:0, due:null})
  const records = Object.fromEntries(module.map(q => [q.id, record(q === last ? 1 : 2)]))
  const total = module.length * 2 - 1
  const nextMilestone = Math.ceil((total + 1) / 10) * 10
  const extra = nextMilestone - 1 - total
  const other = records[module.find(q => q !== last).id]
  other.correct += extra
  other.attempts += extra
  await page.evaluate(({key, records, card}) => {
    const state = JSON.parse(localStorage.getItem(key))
    Object.assign(state, {mode:'practice', filter:'m1', records, practice:card, exam:null, streak:0})
    localStorage.setItem(key, JSON.stringify(state))
  }, {key:LEARNING_KEY, records, card:makeCard(last)})
  await page.reload()
  await page.locator('.study-card').waitFor()
  const modulePill = page.locator('[data-filter="m1"]')
  assert.equal(await modulePill.locator('.mastered-badge').count(), 0)
  await selectAnswer(page, last, true)
  await modulePill.locator('.mastered-badge').waitFor()
  assert.match(await modulePill.getAttribute('aria-label'), /module mastered/i)
  await page.locator('.milestone.visible').getByText(nextMilestone + ' correct answers!').waitFor()
  assert.equal(await page.locator('.legend-item.mastered b').textContent(), String(module.length))
  assert.equal(await page.locator('.streak b').textContent(), '1')
  console.log('PASS every-ten-correct celebration and completed-module badge')
}

async function studyChecks(browser, bank) {
  const context = await browser.newContext({viewport:{width:390,height:844}, isMobile:true, hasTouch:true})
  try {
    const gate = await sourceBridge(context, null, 'outage')
    await context.addInitScript(({name, json}) => {
      if (!localStorage.getItem(name)) localStorage.setItem(name, json)
    }, {name:'devnet-quest.bank.v1', json:JSON.stringify(bank)})
    const page = await context.newPage()
    monitor(page)
    await page.goto(base)
    await page.locator('.study-card').waitFor()
    const questions = bank.questions.filter(q => q.bank === 'original')
    const byId = new Map(questions.map(q => [q.id, q]))
    const single = questions.find(q => q.type === 'single' && !q.disputed && q.explanation)
    const multi = questions.find(q => q.type === 'multiple')
    const match = questions.find(q => q.type === 'match')
    assert.equal(await page.locator('.legend-item.unseen b').textContent(), '421')
    assert.equal(await page.locator('.legend-item.familiar b').textContent(), '0')
    assert.equal(await page.locator('.legend-item.mastered b').textContent(), '0')
    for (const filter of ['all', ...Array.from({length:9}, (_,i) => 'm' + i), 'missed']) {
      assert.equal(await page.locator('[data-filter="' + filter + '"]').count(), 1)
    }
    await page.locator('[data-filter="m0"]').click()
    assert.equal(await page.locator('.study-card').count(), 0)
    await page.locator('[data-filter="m1"]').click()
    await page.locator('.study-card').waitFor()
    assert.equal(byId.get((await saved(page)).practice.id).module, 'Course Introduction')

    const toggle = page.locator('#theme-toggle')
    await toggle.click()
    assert.equal((await saved(page)).theme, 'dark')
    await page.reload()
    await page.locator('.study-card').waitFor()
    assert.equal((await saved(page)).theme, 'dark')
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
    await toggle.click()
    assert.equal((await saved(page)).theme, 'light')

    await setPracticeCard(page, single)
    const questionTop = () => page.locator('.question-title').evaluate(el => el.getBoundingClientRect().top + scrollY)
    const beforeGrading = await questionTop()
    await selectAnswer(page, single, false)
    await page.locator('.answer-feedback.is-wrong').waitFor()
    assert(Math.abs(await questionTop() - beforeGrading) < 1, 'The question text moved during grading.')
    assert.equal(await page.locator('.explanation-text').textContent(), single.explanation)
    assert(await page.locator('details.explanation').evaluate(node => node.open))
    assert.equal(await page.locator('.answer-option.is-wrong').count(), 1)
    assert.equal(await page.locator('.answer-option.is-correct').count(), 1)
    const snapshot = await saved(page)
    assert.equal(snapshot.records[single.id].attempts, 1)
    assert.equal(snapshot.records[single.id].missed, true)
    await page.reload()
    await page.locator('.answer-feedback.is-wrong').waitFor()
    assert.deepEqual(await saved(page), snapshot)
    await pressAction(page, 'Space')
    assert.notEqual((await saved(page)).practice.id, single.id)

    await page.locator('[data-filter="missed"]').click()
    for (let attempt = 1; attempt <= 2; attempt++) {
      assert.equal((await saved(page)).practice.id, single.id)
      await selectAnswer(page, single, true)
      await page.locator('.answer-feedback.is-correct').waitFor()
      assert.equal((await saved(page)).records[single.id].run, attempt)
      await page.keyboard.press(attempt === 1 ? 'Enter' : 'Space')
    }
    assert.equal((await saved(page)).records[single.id].missed, false)
    assert.equal(await page.locator('.study-card').count(), 0)

    for (const q of [multi, match]) {
      await setPracticeCard(page, q)
      const title = page.locator('.question-title')
      if (q.type === 'multiple') {
        await title.focus()
        await page.keyboard.press('Tab')
        const first = page.locator('.answer-option').first()
        assert(await first.evaluate(el => document.activeElement === el))
        await page.keyboard.press('Space')
        assert.equal(await first.getAttribute('aria-pressed'), 'true', 'Tab + Space must select a focused option.')
        await page.keyboard.press('Space')
        assert.equal(await first.getAttribute('aria-pressed'), 'false')
        await selectAnswer(page, q, true)
      } else if (q.options.length <= 9) {
        await title.focus()
        for (const [i, id] of q.correctOptionIds.entries()) {
          const row = page.locator('.match-select').nth(i)
          const number = await row.evaluate((select, value) => Array.from(select.options).findIndex(o => o.value === value), id)
          assert(number > 0 && number < 10)
          await page.keyboard.press(String(number))
          assert.equal(await row.inputValue(), id)
          const next = i + 1 < q.correctOptionIds.length ? page.locator('.match-select').nth(i + 1) : page.locator('.card-next')
          assert(await next.evaluate(el => document.activeElement === el), 'Numeric matching should move focus to the next empty row or the submit button.')
        }
      } else await selectAnswer(page, q, true)
      assert.equal(await page.locator('.answer-feedback').count(), 0)
      const pending = (await saved(page)).practice
      await page.reload()
      await page.locator('.study-card').waitFor()
      assert.deepEqual((await saved(page)).practice, pending)
      await pressAction(page, 'Enter')
      await page.locator('.answer-feedback.is-correct').waitFor()
      for (const width of [320, 390, 768, 1024, 1440]) {
        await page.setViewportSize({width, height:844})
        await fit(page)
      }
    }

    const withoutExplanation = questions.find(q => q.type === 'single' && !q.explanation)
    if (withoutExplanation) {
      await setPracticeCard(page, withoutExplanation)
      await selectAnswer(page, withoutExplanation, true)
      await page.locator('.answer-feedback').waitFor()
      assert.equal(await page.locator('.explanation-text').count(), 0)
      if (bank.source?.commit === revision) await page.locator('.choice-reasons').waitFor()
      else if (!withoutExplanation.options.some(o => o.rationale)) assert.equal(await page.locator('.explanation').count(), 0)
    }

    await page.setViewportSize({width:390,height:844})
    await page.locator('#mock-mode').click()
    await page.locator('#exam-size').fill('3')
    await page.locator('#start-exam').click()
    await page.locator('.study-card').waitFor()
    const opening = await saved(page)
    const items = opening.exam.items
    assert.equal(new Set(items.map(item => item.id)).size, 3)
    for (let i = 0; i < items.length; i++) {
      const q = byId.get(items[i].id)
      assert.equal(await page.locator('.question-title').textContent(), q.prompt)
      await selectAnswer(page, q, i !== 0)
      assert.equal(await page.locator('.answer-feedback, .explanation, .is-correct, .is-wrong').count(), 0)
      assert.deepEqual((await saved(page)).records, opening.records)
      if (i === 1) {
        const before = await saved(page)
        await page.reload()
        await page.locator('.study-card').waitFor()
        assert.deepEqual(await saved(page), before)
      }
      const key = i % 2 ? 'Space' : 'Enter'
      if (q.type === 'match') await pressAction(page, key)
      else await page.keyboard.press(key)
    }
    await page.locator('.exam-summary').waitFor()
    await page.getByText('67%', {exact:true}).waitFor()
    const completed = await saved(page)
    assert.equal(completed.turn - opening.turn, 3)
    await page.locator('.review-missed').click()
    await page.locator('.answer-feedback.is-wrong').waitFor()
    assert.equal(await page.locator('.question-title').textContent(), byId.get(items[0].id).prompt)
    await pressAction(page, 'Space')
    await page.locator('.exam-summary').waitFor()
    assert.deepEqual((await saved(page)).records, completed.records)
    assert.equal(new URL(page.url()).hash, '')
    await checkModuleMilestone(page, questions)
    assert.equal(gate.calls.length, 0)
    console.log('PASS filters M0–M8 and Missed, two-answer mastery, keyboard, instant feedback, matching, saved drafts, blind mock and missed review')
    console.log('PASS persisted themes, cached bank, mobile and desktop overflow checks at 320–1440 px')
  } finally { await context.close() }
}

try {
  browser = await launch()
  const [capture, bank] = await Promise.all([loadSourceCapture(), loadTestBank()])
  await rawFirstVisit(browser, capture)
  await coldStart(browser, capture)
  await studyChecks(browser, bank)
  assert.deepEqual(failures, [])
  console.log('PASS static subdirectory delivery with no unexpected requests or browser exceptions')
} finally {
  await browser?.close()
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
}
