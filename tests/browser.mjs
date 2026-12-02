import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { chromium } from 'playwright'
import { GAME_KEY, NetworkGame } from '../src/game.js'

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
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)), GAME_KEY)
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
    assert.equal(await page.locator('.pw-progress').getAttribute('aria-valuemax'), '421')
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
      const original = (await saved(page)).card.id
      const calls = gate.calls.length
      gate.mode = 'outage'
      await page.reload()
      await page.locator('.study-card').waitFor()
      assert.equal((await saved(page)).card.id, original)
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


// Advance the actual engine to difficult-to-reach landmarks. Only the
// disposable browser profile is seeded; all subsequent browser actions go
// through the visible game and use the preserved source bank.
function checkpoints(questions, modules) {
  let seed = 721
  const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32)
  const game = new NetworkGame(questions, modules, {storage:null, random})
  const found = {}
  const remember = (name, condition) => {
    if (condition && !found[name]) found[name] = structuredClone(game.state)
  }
  while (game.question) {
    const q = game.question
    remember('multi', q.type === 'multiple')
    remember('match', q.type === 'match' && q.options.length <= 9)
    remember('noExplanation', !q.explanation && q.type === 'single')
    remember('rich', game.state.bandwidth >= 350 && q.type === 'single' && q.explanation &&
      q.options.length >= 3 && game.state.records[q.id].bars > 0)
    remember('boss', game.state.bossTickets === 1 && game.mastered === 30)
    remember('final', game.mastered === 420 && game.state.records[q.id].bars === 2)
    if (Object.keys(found).length === 6) return found
    q.correctOptionIds.forEach((key, row) => game.select(key, row))
    game.submit()
    game.next()
    assert(game.state.answered <= questions.length * 3)
  }
  throw Error('Failed to reach all browser checkpoints: ' + Object.keys(found).join(', '))
}

async function openCheckpoint(page, state) {
  await page.evaluate(({key,state}) => localStorage.setItem(key, JSON.stringify(state)), {key: GAME_KEY, state})
  await page.reload()
  await page.locator('.study-card').waitFor()
  assert.equal((await saved(page)).card.id, state.card.id)
}

async function studyChecks(browser, bank, modules) {
  const context = await browser.newContext({viewport:{width:390,height:844}, reducedMotion:'reduce'})
  try {
    const gate = await sourceBridge(context, null, 'outage')
    await context.addInitScript(({name, json}) => {
      if (!localStorage.getItem(name)) localStorage.setItem(name, json)
    }, {name:'devnet-quest.bank.v1', json:JSON.stringify(bank)})
    const page = await context.newPage()
    monitor(page)
    const visited = new Set()
    page.on('framenavigated', frame => { if (frame === page.mainFrame()) visited.add(frame.url()) })
    const questions = bank.questions.filter(q => q.bank === 'original')
    const byId = new Map(questions.map(q => [q.id, q]))
    const checkpoint = checkpoints(questions, modules)
    await page.goto(base)
    await page.locator('.study-card').waitFor()
    const first = questions[0]
    const initial = await saved(page)
    assert.equal(initial.card.id, first.id)
    assert.equal(initial.settings.sound, false)
    assert.equal(await page.locator('.pw-server').count(), 10)
    assert.equal(await page.locator('.pw-server[data-id]').count(), 10)
    assert.equal(await page.locator('.pw-progress').getAttribute('aria-valuenow'), '0')
    assert.equal(await page.locator('.question-title').textContent(), first.prompt)
    assert.equal(await page.locator('.answer-feedback, .explanation').count(), 0)
    for (const region of ['all', ...Array.from({length:9}, (_,i) => 'm' + i)]) {
      assert.equal(await page.locator('[data-region="' + region + '"]').count(), 1)
    }
    await page.locator('[data-region="m0"]').click()
    assert.equal((await saved(page)).region, 'm0')
    assert.equal((await saved(page)).card.id, first.id)
    await page.locator('[data-region="all"]').click()
    await page.locator('#game-settings').click()
    await page.locator('#settings-dialog').waitFor()
    await page.locator('#sound').click()
    await page.locator('#motion').click()
    const prefs = (await saved(page)).settings
    assert.deepEqual(prefs, {sound:true, motion:false})
    await page.keyboard.press('Escape')
    await page.locator('#settings-dialog').waitFor({state:'hidden'})
    const top = () => page.locator('.question-title').evaluate(el => scrollY + el.getBoundingClientRect().top)
    const beforeTop = await top()
    await selectAnswer(page, first, true)
    await page.locator('.answer-feedback.is-correct').waitFor()
    assert(Math.abs((await top()) - beforeTop) < 1, 'Question moved when feedback appeared.')
    assert.equal(await page.locator('.explanation-text').textContent(), first.explanation)
    assert.equal(await page.locator('.pw-server[data-id="' + first.id + '"]').getAttribute('data-bars'), '1')
    const answered = await saved(page)
    assert.deepEqual([answered.bandwidth, answered.uptime, answered.bestUptime, answered.answered], [10,1,1,1])
    assert.ok(answered.badges.includes('First Packet'))
    await page.reload()
    await page.locator('.answer-feedback.is-correct').waitFor()
    assert.deepEqual(await saved(page), answered)
    await pressAction(page, 'Space')
    assert.notEqual((await saved(page)).card.id, first.id)
    await page.locator('#badges summary').click()
    assert.equal(await page.locator('#badges').evaluate(el => el.open), true)
    await page.locator('#badges summary').click()
    console.log('PASS single-page region/settings controls, unchanged source prompt, correct-choice feedback, three-bar rack and saved progress')

    for (const key of ['multi','match']) {
      const state = checkpoint[key]
      await openCheckpoint(page, state)
      const q = byId.get(state.card.id)
      if (q.type === 'match') {
        await page.locator('.question-title').focus()
        for (const [index,value] of q.correctOptionIds.entries()) {
          const select = page.locator('.match-select').nth(index)
          const number = await select.evaluate((el,id) => Array.from(el.options).findIndex(o => o.value === id), value)
          assert(number > 0 && number < 10)
          await page.keyboard.press(String(number))
          assert.equal(await select.inputValue(), value)
        }
      } else await selectAnswer(page, q, true)
      assert.equal(await page.locator('.answer-feedback').count(), 0)
      await page.reload()
      await page.locator('.study-card').waitFor()
      assert.deepEqual((await saved(page)).card.selection, q.correctOptionIds)
      await pressAction(page, 'Enter')
      await page.locator('.answer-feedback.is-correct').waitFor()
      for (const width of [320,390,768,1024,1440]) {
        await page.setViewportSize({width, height:844})
        await fit(page)
      }
    }
    console.log('PASS numbered answers, matching and multi-select drafts, keyboard submit/next, mobile and desktop widths 320–1440')

    await openCheckpoint(page, checkpoint.noExplanation)
    const withoutExplanation = byId.get(checkpoint.noExplanation.card.id)
    assert.equal(await page.locator('.power[data-power="trace"]').isDisabled(), true)
    await selectAnswer(page, withoutExplanation, true)
    await page.locator('.answer-feedback').waitFor()
    assert.equal(await page.locator('.explanation-text').count(), 0, 'Unavailable source explanations must stay absent.')

    await openCheckpoint(page, checkpoint.rich)
    const rich = await saved(page)
    const richQ = byId.get(rich.card.id)
    const beforeBars = rich.records[rich.card.id].bars
    await pressAction(page, 'f')
    let current = await saved(page)
    assert.equal(current.bandwidth, rich.bandwidth - 40)
    assert.equal(current.card.hidden.length, Math.min(2,richQ.options.length - 1))
    assert.equal(await page.locator('.answer-option:visible').count(), richQ.options.length - current.card.hidden.length)
    await pressAction(page, 'p')
    current = await saved(page)
    assert.ok(current.card.hint.includes(richQ.module))
    assert.equal(current.bandwidth, rich.bandwidth - 65)
    await pressAction(page, 't')
    assert.equal((await saved(page)).card.traced, true)
    assert((await page.locator('.study-card').textContent()).includes(richQ.explanation))
    await selectAnswer(page, richQ, true)
    assert.equal((await saved(page)).records[rich.card.id].bars, beforeBars)
    await openCheckpoint(page, checkpoint.rich)
    await selectAnswer(page, richQ, false)
    await page.locator('.answer-feedback.is-wrong').waitFor()
    await pressAction(page, 'r')
    current = await saved(page)
    assert.equal(current.records[richQ.id].bars, beforeBars)
    assert.equal(current.uptime, rich.uptime)
    assert.equal(current.bandwidth, rich.bandwidth - 150)
    console.log('PASS F/P/T/R purchased effects, source explanation, Traceroute bar suppression and Retransmit recovery')

    await openCheckpoint(page, checkpoint.boss)
    await page.locator('#start-boss').click()
    const bossStart = await saved(page)
    assert.equal(new Set(bossStart.boss.ids).size, 10)
    for (let i = 0; i < 10; i++) {
      const q = byId.get(bossStart.boss.ids[i])
      assert.equal(await page.locator('.question-title').textContent(), q.prompt)
      assert.equal(await page.locator('.power:enabled').count(), 0)
      await selectAnswer(page, q, i >= 2)
      assert.equal(await page.locator('.study-card .answer-feedback, .study-card .explanation, .study-card .is-wrong, .study-card .is-correct').count(), 0)
      const draft = await saved(page)
      assert.equal(draft.answered, bossStart.answered)
      assert.equal(draft.boss.health, 100)
      if (i === 2) {
        await page.reload()
        await page.locator('.study-card').waitFor()
        assert.deepEqual((await saved(page)).boss, draft.boss)
      }
      await pressAction(page, 'Enter')
    }
    await page.locator('#boss-result').waitFor()
    const result = await saved(page)
    assert.equal(result.boss.score, 8)
    assert.equal(result.boss.health, 80)
    assert.equal(result.earned, bossStart.earned + 200)
    assert.equal(result.answered, bossStart.answered + 10)
    for (const id of result.boss.missed) assert.equal(result.records[id].bars, 2)
    await page.locator('#end-boss').click()
    assert.equal((await saved(page)).boss, null)
    await page.locator('.study-card').waitFor()
    console.log('PASS ten-question blind Boss, resume, health and reward, missed-server demotion, inline return to network')

    await openCheckpoint(page, checkpoint.final)
    const finalQuestion = byId.get(checkpoint.final.card.id)
    await selectAnswer(page, finalQuestion, true)
    if (!['single','true-false'].includes(finalQuestion.type)) await pressAction(page, 'Enter')
    await page.locator('#master-ending').waitFor()
    assert.equal(await page.locator('.pw-progress').getAttribute('aria-valuenow'), '421')
    assert.equal(await page.locator('.pw-region.pw-region-done').count(), 10)
    await page.locator('.pw-depot').click()
    await page.locator('#pw-data-center').waitFor()
    assert.match(await page.locator('#pw-data-center').textContent(), /421\s*\/\s*421/)
    await page.locator('.pw-depot').click()
    assert.equal((await saved(page)).completed, true)
    await page.reload()
    await page.locator('#master-ending').waitFor()
    assert((await page.locator('#master-ending').textContent()).includes('DevNet Master'))
    await page.locator('#game-settings').click()
    await page.locator('#reset-game').click()
    await page.locator('#confirm-reset').waitFor()
    assert.equal((await saved(page)).completed, true, 'Reset must await confirmation.')
    await page.locator('#confirm-reset').click()
    await page.locator('.study-card').waitFor()
    const fresh = await saved(page)
    assert.equal(fresh.card.id, first.id)
    assert.equal(fresh.earned, 0)
    assert.equal(fresh.answered, 0)
    assert.equal(fresh.bossTickets, 0)
    assert.equal(fresh.completed, false)
    assert.equal(fresh.settings.sound, false)
    assert.deepEqual(fresh.badges, [])
    assert.equal(await page.locator('#master-ending:visible').count(), 0)
    assert.equal(page.url(), base)
    assert.deepEqual([...visited], [base])
    assert.equal(gate.calls.length, 0, 'Existing bank cache should not make any source requests.')
    console.log('PASS single-sitting 421/421 Master ending, persisted summary and confirmed full reset to question 1')
  } finally { await context.close() }
}

try {
  browser = await launch()
  const [capture, bank, moduleText] = await Promise.all([loadSourceCapture(), loadTestBank(), readFile('public/data/modules.json', 'utf8')])
  await rawFirstVisit(browser, capture)
  await coldStart(browser, capture)
  await studyChecks(browser, bank, JSON.parse(moduleText))
  assert.deepEqual(failures, [])
  console.log('PASS production subdirectory, local assets and zero page exceptions')
} finally {
  await browser?.close()
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
}
