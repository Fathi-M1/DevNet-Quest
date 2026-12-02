import './practice.css'
import {
  advance, finishSession, getPool, matchingFeedback, selectAnswer, selectMatch, startSession, submitAnswer, submitExam, toggleBookmark,
} from './engine/index'
import type { Bank, Format, Item, Mode, Option, Progress, Question, Session, SessionOptions } from './engine/model'

export interface PracticeContext {
  questions: Question[]
  progress: Progress
  save: () => void
  go: (view: 'practice' | 'session' | 'campaign' | 'settings') => void
  play: (cue: 'click' | 'correct' | 'incorrect' | 'level-up' | 'reward' | 'streak') => void
}

const emblems = {
  gem: new URL('../assets/icons/gem.svg', import.meta.url).href,
  shield: new URL('../assets/icons/shield.svg', import.meta.url).href,
  flame: new URL('../assets/icons/flame.svg', import.meta.url).href,
  crown: new URL('../assets/icons/crown.svg', import.meta.url).href,
  star: new URL('../assets/icons/star.svg', import.meta.url).href,
  bolt: new URL('../assets/icons/bolt.svg', import.meta.url).href,
  chest: new URL('../assets/icons/chest.svg', import.meta.url).href,
}
type Activity = Exclude<Mode, 'campaign'>
const activities: Record<Activity, { name: string; icon: keyof typeof emblems; description: string }> = {
  set: { name: 'Practice set', icon: 'gem', description: 'Choose a 10, 25, or 50-question round.' },
  topic: { name: 'By topic', icon: 'shield', description: 'Focus your round on one topic.' },
  randomized: { name: 'Randomized', icon: 'bolt', description: 'Draw questions in a new order.' },
  endless: { name: 'Endless', icon: 'flame', description: 'Keep practicing until you end the round.' },
  bookmarked: { name: 'Bookmarked', icon: 'star', description: 'Revisit questions you have saved.' },
  unanswered: { name: 'Unanswered', icon: 'chest', description: 'Practice questions you have yet to attempt.' },
  redemption: { name: 'Redemption', icon: 'flame', description: 'Revisit questions you previously missed.' },
  boss: { name: 'Boss exam', icon: 'crown', description: 'Sit a 100-question mock exam. Review your answers after submission.' },
}
const bankNames: Record<Bank, string> = { original: 'Original campaign', bonus: 'Bonus assessments' }
const setup: { mode: Activity; bank: Bank; format: Format; count: number | null; topic: string; list: boolean } = {
  mode: 'set', bank: 'original', format: 'learning', count: 10, topic: '', list: false,
}
let keys: AbortController | undefined
let mixedExamCount = 25

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', content?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (content !== undefined) node.textContent = content
  return node
}
function button(label: string, run: () => void, cls = 'pr-button') {
  const node = el('button', cls, label)
  node.type = 'button'
  node.addEventListener('click', event => { if (event.detail <= 1) run() })
  return node
}
function emblem(icon: keyof typeof emblems, cls = '') {
  const image = el('img', cls)
  image.alt = ''
  image.src = emblems[icon]
  return image
}
function field(label: string) {
  const group = el('fieldset', 'pr-field')
  group.append(el('legend', '', label))
  return group
}
function chip(label: string, active: boolean, run: () => void) {
  const choice = button(label, run, 'pr-chip')
  choice.setAttribute('aria-pressed', String(active))
  return choice
}
function choose<T extends string | number | null>(
  title: string, values: readonly T[], label: (value: T) => string, current: T, change: (value: T) => void,
) {
  const group = field(title)
  const choices = el('div', 'pr-row')
  for (const value of values) choices.append(chip(label(value), value === current, () => change(value)))
  group.append(choices)
  return group
}
function pageHeading(title: string, kicker: string, subtitle?: string) {
  const wrap = el('header', 'pr-head')
  const titles = el('div')
  const heading = el('h1', '', title)
  heading.tabIndex = -1
  titles.append(el('p', 'pr-kicker', kicker), heading)
  if (subtitle) titles.append(el('p', '', subtitle))
  wrap.append(titles)
  return wrap
}
function factList(rows: [string, string][]) {
  const list = el('dl', 'pr-facts')
  for (const [key, value] of rows) {
    const row = el('div')
    row.append(el('dt', '', key), el('dd', '', value))
    list.append(row)
  }
  return list
}
function resetView(host: HTMLElement) {
  keys?.abort()
  const screen = el('section', 'pr-screen')
  host.replaceChildren(screen)
  return screen
}
function info(text: string, cls = 'pr-note pr-muted') { return el('p', cls, text) }
function notice(text: string) {
  const node = info(text, 'pr-alert')
  node.setAttribute('role', 'status')
  return node
}
function questionCount(count: number) { return count + (count === 1 ? ' question' : ' questions') }
// Draw once per module each pass. The session engine shuffles the resulting question order.
function mixedModuleIds(pool: Question[], count: number) {
  const modules = new Map<string, string[]>()
  for (const q of pool) {
    const group = modules.get(q.module) ?? []
    group.push(q.id)
    modules.set(q.module, group)
  }
  const groups = [...modules.values()]
  for (let i = groups.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1))
    ;[groups[i], groups[other]] = [groups[other], groups[i]]
  }
  const ids: string[] = []
  while (ids.length < count && groups.length) {
    for (const group of groups) {
      const random = Math.floor(Math.random() * group.length)
      ids.push(group.splice(random, 1)[0])
      if (ids.length === count) break
    }
    for (let i = groups.length - 1; i >= 0; i--) if (!groups[i].length) groups.splice(i, 1)
  }
  return ids
}
function returnFocus(host: HTMLElement, label: string) {
  Array.from(host.querySelectorAll<HTMLElement>('button, select')).find(node =>
    node.textContent === label || node.getAttribute('aria-label') === label,
  )?.focus({ preventScroll: true })
}

export function renderPractice(host: HTMLElement, ctx: PracticeContext) {
  const screen = resetView(host)
  const redraw = (label: string) => {
    renderPractice(host, ctx)
    returnFocus(host, label)
  }
  const { questions, progress } = ctx
  const banks = (['original', 'bonus'] as const).filter(bank => questions.some(q => q.bank === bank))
  if (banks.length && !banks.includes(setup.bank)) setup.bank = banks[0]
  const topicNames = [...new Set(questions.filter(q => q.bank === setup.bank).map(q => q.topic))].sort()
  if (!topicNames.includes(setup.topic)) setup.topic = topicNames[0] || ''
  const activity = activities[setup.mode]
  const exam = setup.mode === 'boss' || (setup.mode !== 'endless' && setup.format === 'exam')
  const options: SessionOptions = {
    mode: setup.mode, bank: setup.bank, format: exam ? 'exam' : 'learning', topic: setup.topic,
    title: setup.mode === 'topic' ? setup.topic : activity.name,
    list: setup.mode !== 'endless' && setup.list,
  }
  const pool = getPool(questions, progress, options)
  const count = setup.mode === 'boss' ? 100 : setup.mode === 'endless' ? null : setup.count
  if (count !== null) options.count = count
  const short = count !== null && count > pool.length
  const head = pageHeading('Practice hall', 'DevNet Quest', 'Choose your question pool and how you want to study.')
  screen.append(head)
  if (progress.session && !progress.session.finished) {
    const resume = el('div', 'pr-line pr-panel')
    resume.append(el('strong', '', 'Round in progress · ' + progress.session.title),
      button('Resume round', () => ctx.go('session'), 'pr-button pr-primary'))
    screen.append(resume)
  } else if (progress.session?.finished) {
    head.append(button('Review last round', () => ctx.go('session')))
  }
  const mixed = el('section', 'pr-panel pr-mixed')
  const mixedIntro = el('div', 'pr-mixed-intro')
  const mixedText = el('div')
  mixedText.append(el('h2', '', 'Mixed-module exam'), info('Practice across the original campaign modules. See your score and explanations when you submit.'))
  mixedIntro.append(emblem('crown', 'pr-emblem'), mixedText)
  const originalPool = questions.filter(q => q.bank === 'original')
  const mixedSize = el('select', 'pr-select')
  mixedSize.setAttribute('aria-label', 'Mixed-module exam length')
  for (const size of [10, 25, 50, 100]) {
    const entry = el('option', '', questionCount(size) + (size === 100 ? ' · Boss exam' : ''))
    entry.value = String(size)
    mixedSize.append(entry)
  }
  mixedSize.value = String(mixedExamCount)
  const mixedActions = el('div', 'pr-actions')
  const mixedNotice = el('div')
  const startMixed = button('Start mixed exam', () => {
    const options: SessionOptions = {
      mode: mixedExamCount === 100 ? 'boss' : 'randomized', format: 'exam', bank: 'original',
      title: mixedExamCount === 100 ? 'Mixed-module boss exam' : 'Mixed-module exam',
      ids: mixedModuleIds(originalPool, mixedExamCount), count: mixedExamCount,
    }
    tryStart(options, mixedNotice)
  }, 'pr-button pr-primary')
  function updateMixed() {
    startMixed.disabled = originalPool.length < mixedExamCount
    mixedNotice.replaceChildren()
    if (startMixed.disabled) mixedNotice.append(notice(questionCount(mixedExamCount) + ' requested. The original campaign has ' + questionCount(originalPool.length) + '.'))
  }
  mixedSize.onchange = () => { mixedExamCount = Number(mixedSize.value); updateMixed() }
  updateMixed()
  mixedActions.append(mixedSize, startMixed)
  mixed.append(mixedIntro, mixedActions, mixedNotice)
  screen.append(mixed)
  const grid = el('div', 'pr-grid')
  const config = el('div', 'pr-panel pr-config')
  const modes = field('Activity')
  const buttons = el('div', 'pr-mode-grid')
  for (const [key, item] of Object.entries(activities) as [Activity, typeof activity][]) {
    const option = button(item.name, () => {
      setup.mode = key
      setup.count = key === 'set' ? 10 : null
      redraw(item.name)
    }, 'pr-mode')
    option.setAttribute('aria-pressed', String(key === setup.mode))
    option.prepend(emblem(item.icon))
    buttons.append(option)
  }
  modes.append(buttons)
  config.append(modes)
  if (banks.length > 1) config.append(choose('Question bank', banks, v => bankNames[v], setup.bank, v => {
    setup.bank = v
    redraw(bankNames[v])
  }))
  if (setup.mode === 'topic') {
    const label = el('label', 'pr-field')
    label.append(el('span', 'pr-field-label', 'Topic'))
    const select = el('select', 'pr-select')
    select.setAttribute('aria-label', 'Topic')
    if (!topicNames.length) select.append(el('option', '', 'No topics available'))
    for (const name of topicNames) {
      const option = el('option', '', name)
      option.value = name
      select.append(option)
    }
    select.value = setup.topic
    select.disabled = !topicNames.length
    select.addEventListener('change', () => { setup.topic = select.value; redraw('Topic') })
    label.append(select)
    config.append(label)
  }
  if (setup.mode !== 'boss' && setup.mode !== 'endless') {
    const sizes = setup.mode === 'set' ? [10, 25, 50] : [null, 10, 25, 50]
    const sizeLabel = (v: number | null) => v === null ? 'Full pool' : String(v)
    config.append(choose('Questions per round', sizes, sizeLabel, setup.count, v => {
      setup.count = v
      redraw(sizeLabel(v))
    }))
    const formatLabel = (v: Format) => v === 'learning' ? 'Learning' : 'Exam'
    config.append(choose('Feedback', ['learning', 'exam'] as const, formatLabel, setup.format, v => {
      setup.format = v
      redraw(formatLabel(v))
    }))
  }
  if (setup.mode !== 'endless') {
    const formatLabel = (v: string) => v === 'list' ? 'All questions in a list' : 'One at a time'
    config.append(choose('Layout', ['one', 'list'] as const, formatLabel, setup.list ? 'list' : 'one', v => {
      setup.list = v === 'list'
      redraw(formatLabel(v))
    }))
  }
  const side = el('aside', 'pr-panel pr-side')
  side.append(emblem(activity.icon, 'pr-emblem'), el('h2', '', activity.name), info(activity.description),
    factList([['Bank', bankNames[setup.bank]], ['Available', questionCount(pool.length)],
      ['Round', count === null ? (setup.mode === 'endless' ? 'Endless' : 'Full pool') : questionCount(count)],
      ['Feedback', exam ? 'After submission' : 'After each answer']]))
  const message = el('div')
  function launch(round: SessionOptions, target: HTMLElement) {
    try {
      startSession(progress, questions, round)
      ctx.save()
      ctx.play('click')
      ctx.go('session')
    } catch (error) { target.replaceChildren(notice((error as Error).message)) }
  }
  function tryStart(round = options, target = message) {
    if (!progress.session || progress.session.finished) { launch(round, target); return }
    const confirm = el('div', 'pr-side')
    confirm.append(notice('Replace your current round? Submitted answers will stay in your progress.'),
      button('Replace round', () => launch(round, target), 'pr-button pr-primary'),
      button('Keep current round', () => target.replaceChildren()))
    target.replaceChildren(confirm)
    confirm.querySelector('button')?.focus()
  }
  if (!pool.length) {
    const empty: Partial<Record<Activity, string>> = {
      bookmarked: 'Bookmark a question during a round to practice it here.',
      redemption: 'Questions you miss become available for redemption.',
      unanswered: 'You have attempted every question in this bank.',
    }
    side.append(notice(empty[setup.mode] || 'No questions match this pool.'))
  } else if (short) {
    side.append(notice('This round requests ' + questionCount(count!) + '. The selected pool contains ' + pool.length + '.'))
    if (setup.mode !== 'boss') side.append(button('Practice all ' + pool.length, () => tryStart({ ...options, count: pool.length }), 'pr-button pr-primary'))
  } else {
    side.append(button(exam ? 'Start exam' : 'Start practice', () => tryStart(), 'pr-button pr-primary'))
  }
  side.append(message, button('Open campaign map', () => ctx.go('campaign')))
  grid.append(config, side)
  screen.append(grid)
}

function diagram(src: string, label: string) {
  // parseBank validates local paths and embedded raster data before they reach this view.
  const image = el('img', 'pr-diagram')
  image.alt = label
  image.loading = 'lazy'
  image.src = src
  image.addEventListener('error', () => image.replaceWith(notice(label + ' could not be loaded.')))
  return image
}
function ready(q: Question, item: Item) {
  if (q.type === 'match') return q.matchPrompts!.every((_, i) => !!item.selection[i])
  if (q.type === 'order') return item.selection.length === item.optionOrder.length
  return item.selection.length > 0
}
function verdict(item: Item) { return item.correct === null ? 'Unscored' : item.correct ? 'Correct' : 'Incorrect' }
function resultClass(item: Item) { return item.correct === null ? '' : item.correct ? ' is-correct' : ' is-incorrect' }
function optionName(q: Question, id: string) {
  const num = q.options.findIndex(o => o.id === id)
  return q.options[num]?.text || (num < 0 ? 'Unanswered' : 'Image option ' + (num + 1))
}
function bookmarkButton(q: Question, ctx: PracticeContext) {
  const control = button('', () => {
    toggleBookmark(ctx.progress, q.id)
    ctx.save()
    // A retry or a review can show the same question twice.
    for (const other of document.querySelectorAll<HTMLButtonElement>('[data-pr-bookmark]')) {
      if (other.dataset.prBookmark === q.id) update(other)
    }
  }, 'pr-button pr-icon-button')
  function update(target: HTMLButtonElement) {
    const saved = !!ctx.progress.records[q.id]?.bookmarked
    target.textContent = saved ? 'Bookmarked' : 'Bookmark'
    target.setAttribute('aria-pressed', String(saved))
  }
  control.dataset.prBookmark = q.id
  update(control)
  return control
}
function optionRationale(option: Option) {
  const wrap = el('span', 'pr-option-note')
  wrap.append(el('span', 'pr-source-text', option.rationale || 'An explanation for this choice is unavailable.'))
  if (option.rationale) wrap.append(el('small', 'pr-meta', option.rationaleSource || 'Rationale source unspecified'))
  return wrap
}
function feedback(q: Question, item: Item, ctx: PracticeContext) {
  const block = el('div', 'pr-feedback' + resultClass(item))
  block.setAttribute('role', 'status')
  block.append(el('strong', '', item.correct === null ? 'Unscored · source key unavailable' : verdict(item)))
  if(q.disputed || q.correctOptionIds === null)block.append(info('Excluded from verified mastery.','pr-meta'))
  else {
    const credits=ctx.progress.records[q.id]?.distinctCorrect ?? 0
    const bar=el('progress','pr-question-mastery')
    bar.value=credits
    bar.max=3
    bar.setAttribute('aria-label','Verified mastery credits for this question')
    block.append(info('Current mastery · '+credits+' of 3 distinct rounds','pr-meta'),bar)
  }
  if (q.type === 'order' && q.correctOptionIds) {
    const key = el('ol', 'pr-source-text')
    q.correctOptionIds.forEach(id => key.append(el('li', '', optionName(q, id))))
    block.append(el('strong', '', 'Correct order'), key)
  }
  for (const [i, path] of (q.answerAssets ?? []).entries()) block.append(diagram(path, 'Source answer diagram ' + (i + 1)))
  if (q.type === 'match') {
    if (item.correct === false && matchingFeedback(q, item.selection)?.every(row => row.correct)) {
      block.append(info('This saved result used the earlier row-order rule. Matching answers can now be exchanged between identical labels.', 'pr-meta'))
    }
    block.append(el('strong', '', 'Matching choice explanations'))
    for (const id of item.optionOrder) {
      const option = q.options.find(o => o.id === id)!
      const choice = el('div', 'pr-match-note')
      choice.append(el('strong', 'pr-source-text', option.text || optionName(q, id)))
      if (q.correctOptionIds) {
        const labels = [...new Set(q.matchPrompts?.filter((_, left) => q.correctOptionIds![left] === id))]
        choice.append(info(labels.length ? 'Source match · ' + labels.join(' / ') : 'Unused choice in this matching set', 'pr-meta'))
      }
      choice.append(optionRationale(option))
      block.append(choice)
    }
  }
  if (q.answerAssetNote) block.append(info(q.answerAssetNote, 'pr-alert'))
  if (q.disputed && q.disputeNote) block.append(info(q.disputeNote, 'pr-alert pr-source-text'))
  for (const note of q.sourceKeyNotes ?? []) {
    if (!q.disputeNote?.includes(note)) block.append(info(note, 'pr-meta pr-source-text'))
  }
  if (q.explanation) {
    block.append(el('p', 'pr-source-text', q.explanation), el('small', 'pr-meta', q.explanationSource || 'Explanation source unavailable'))
  } else {
    block.append(info('Explanation unavailable in the source.', 'pr-meta'))
  }
  if (q.courseCitation) block.append(el('small', 'pr-meta', 'Course reading · ' + q.courseCitation))
  if (q.mappingNote) block.append(el('small', 'pr-meta', q.mappingNote))
  block.append(el('small', 'pr-meta', 'Source · ' + q.sourcePath + ' · ' + q.sourceId))
  if (q.sources?.length) {
    const sources = el('details', 'pr-sources')
    sources.append(el('summary', '', 'Assessment references'))
    const entries = el('ul', 'pr-meta')
    for (const source of q.sources) entries.append(el('li', '', source.assessment + ' · ' + source.source + ' #' + source.number))
    sources.append(entries)
    block.append(sources)
  }
  return block
}
interface CardControls {
  pick: (optionId: string, focus: string) => void
  match: (left: number, optionId: string) => void
  check?: () => void
  checkAllowed: boolean
}
function questionCard(q: Question, item: Item, index: number, graded: boolean, ctx: PracticeContext, controls?: CardControls) {
  const card = el('article', 'pr-panel pr-card')
  card.dataset.prIndex = String(index)
  card.tabIndex = -1
  const tools = el('div', 'pr-line')
  const num = String(index + 1).padStart(2, '0')
  tools.append(el('span', 'pr-card-label', 'Question ' + num + (item.retry ? ' · Practice again' : '') + ' · ' + q.module),
    bookmarkButton(q, ctx))
  const title = el('h3', 'pr-prompt', q.prompt)
  title.id = 'pr-question-' + index
  card.setAttribute('aria-labelledby', title.id)
  card.append(tools, title)
  if (q.exhibit) card.append(el('pre', 'pr-code', q.exhibit))
  for (const [i, path] of q.assets.entries()) card.append(diagram(path, 'Question diagram ' + (i + 1)))
  if (q.assetNote) card.append(notice(q.assetNote))
  if (q.disputed) card.append(notice('Disputed source key. This question is scored with the source key and excluded from verified mastery.'))

  const choices = el('div', 'pr-choices')
  if (q.type === 'match') {
    card.append(info('Choose a match for each entry.'))
    const results = graded ? matchingFeedback(q, item.selection) : null
    for (const [left, label] of (q.matchPrompts ?? []).entries()) {
      const row = el('label', 'pr-match')
      row.append(el('span', 'pr-source-text', label))
      const select = el('select', 'pr-select')
      const prompt = el('option', '', 'Choose a match')
      prompt.value = ''
      select.append(prompt)
      for (const optionId of item.optionOrder) {
        const option = el('option', '', optionName(q, optionId))
        option.value = optionId
        select.append(option)
      }
      select.value = item.selection[left] || ''
      select.disabled = graded
      select.dataset.prFocus = 'match' + left
      select.addEventListener('change', () => controls?.match(left, select.value))
      row.append(select)
      if (results) row.append(el('span', 'pr-meta pr-source-text',
        results[left].correct ? 'Correct match' : 'Source match · ' + optionName(q, results[left].expectedId)))
      choices.append(row)
    }
  } else {
    const instruction = q.type === 'order' ? 'Select every option in order. Select an option again to remove it.'
      : q.type === 'multiple' ? 'Select all that apply.' : 'Select one answer.'
    if (!graded) card.append(info(instruction))
    const optionMap = new Map(q.options.map(o => [o.id, o]))
    for (const [position, id] of item.optionOrder.entries()) {
      const option = optionMap.get(id)!
      const selected = item.selection.includes(id)
      const inKey = !!q.correctOptionIds?.includes(id)
      const mark = graded && q.type !== 'order' && q.correctOptionIds ? inKey ? ' is-correct' : selected ? ' is-incorrect' : '' : ''
      const focusKey = 'choice' + position
      const choice = button('', () => controls?.pick(id, focusKey), 'pr-choice' + mark)
      choice.dataset.prFocus = focusKey
      choice.setAttribute('aria-pressed', String(selected))
      choice.disabled = graded
      const key = el('span', 'pr-key', String(position + 1))
      key.setAttribute('aria-hidden', 'true')
      const body = el('span', 'pr-choice-content')
      if (option.text) body.append(el('span', 'pr-source-text', option.text))
      if (option.asset) body.append(diagram(option.asset, 'Option ' + (position + 1) + ' diagram'))
      if (graded) body.append(optionRationale(option))
      choice.append(key, body)
      const marker = graded && q.type === 'order' && q.correctOptionIds
        ? (selected ? 'Your position ' + (item.selection.indexOf(id) + 1) : 'Unselected') + ' · Source position ' + (q.correctOptionIds.indexOf(id) + 1)
        : q.type === 'order' && selected ? 'Position ' + (item.selection.indexOf(id) + 1)
        : graded && inKey && selected ? 'Your answer · Key'
        : graded && inKey ? 'Source key' : graded && selected && q.correctOptionIds ? 'Your answer · Incorrect'
        : graded && selected ? 'Your answer' : graded && q.correctOptionIds ? 'Incorrect choice' : ''
      if (marker) choice.append(el('span', 'pr-status', marker))
      choices.append(choice)
    }
  }
  card.append(choices)
  if (graded) card.append(feedback(q, item, ctx))
  else if (controls?.check) {
    const actions = el('div', 'pr-actions')
    const check = button('Check answer', controls.check, 'pr-button pr-primary')
    check.disabled = !ready(q, item) || !controls.checkAllowed
    check.dataset.prFocus = 'check'
    actions.append(check)
    if (!controls.checkAllowed) actions.append(info('Check the earlier questions first.', 'pr-meta'))
    card.append(actions)
  }
  return card
}

function renderResults(screen: HTMLElement, ctx: PracticeContext, session: Session, byId: Map<string, Question>) {
  screen.append(pageHeading(session.format === 'exam' ? 'Exam results' : 'Round complete', session.title))
  const graded = session.items.filter(item => item.submitted)
  const scored = graded.filter(item => item.correct !== null)
  const correct = scored.filter(item => item.correct)
  const percent = scored.length ? Math.round(correct.length / scored.length * 100) + '%' : '—'
  const summary = el('div', 'pr-panel pr-side')
  summary.append(el('h2', '', percent + ' accuracy'), factList([
    ['Correct', correct.length + ' / ' + scored.length + ' scored'],
    ['Incorrect', String(scored.length - correct.length)],
    ['Unscored', String(graded.length - scored.length)],
    ['Submitted questions', String(graded.length)],
  ]))
  const actions = el('div', 'pr-actions')
  actions.append(button('Choose practice', () => ctx.go('practice'), 'pr-button pr-primary'), button('Campaign map', () => ctx.go('campaign')))
  summary.append(actions)
  screen.append(summary)
  const report = el('section', 'pr-panel')
  report.append(el('h2', '', 'Answer review'))
  if (!graded.length) report.append(info('You finished before checking any answers.'))
  for (const [index, item] of session.items.entries()) {
    if (!item.submitted) continue
    const q = byId.get(item.questionId)!
    const entry = el('details', 'pr-review')
    const title = el('summary', '', (index + 1) + '. ' + verdict(item) + ' · ' + (q.prompt || q.topic))
    entry.append(title)
    entry.addEventListener('toggle', () => {
      if (entry.open && entry.children.length === 1) entry.append(questionCard(q, item, index, true, ctx))
    })
    report.append(entry)
  }
  screen.append(report)
}

export function renderSession(host: HTMLElement, ctx: PracticeContext) {
  const screen = resetView(host)
  const { progress, questions } = ctx
  const current = progress.session
  if (!current) {
    screen.append(pageHeading('No round in progress', 'Practice hall'), button('Choose practice', () => ctx.go('practice')))
    return
  }
  const session: Session = current
  const byId = new Map(questions.map(q => [q.id, q]))
  if (session.items.some(item => !byId.has(item.questionId))) {
    screen.append(notice('This round contains questions that are no longer available.'), button('Choose practice', () => ctx.go('practice')))
    return
  }
  if (session.finished) { renderResults(screen, ctx, session, byId); return }
  const exam = session.format === 'exam'
  const head = pageHeading(session.title, exam ? 'Exam mode' : 'Learning mode')
  head.append(button('Pause round', () => ctx.go('practice')))
  screen.append(head)
  head.querySelector('h1')?.focus({ preventScroll: true })
  const status = el('section', 'pr-player-header')
  const line = el('div', 'pr-line')
  const place = el('strong')
  const answered = el('span', 'pr-meta')
  const meter = el('progress', 'pr-progress')
  meter.setAttribute('aria-label', exam ? 'Questions answered' : 'Questions checked')
  line.append(place, answered)
  status.append(line, meter)
  if (exam) status.append(info('Answers and explanations appear after you submit the exam.'))
  screen.append(status)
  const error = el('div')
  screen.append(error)
  const list = el('div', 'pr-list')
  screen.append(list)
  const footer = el('div', 'pr-actions')
  const confirm = el('div')
  screen.append(footer, confirm)
  if (!session.list) {
    const hint = el('p', 'pr-shortcuts')
    hint.append(el('kbd', '', '1–9'), ' select an option · ', el('kbd', '', 'Enter'), ' check or continue')
    screen.append(hint)
  }
  function syncPosition() {
    const total = session.items.length
    const answeredCount = session.items.filter(item => exam ? ready(byId.get(item.questionId)!, item) : item.submitted).length
    place.textContent = session.list ? questionCount(total) : 'Question ' + (session.cursor + 1) + ' of ' + total
    answered.textContent = answeredCount + (exam ? ' answered' : ' checked')
    meter.max = total
    meter.value = answeredCount
  }
  function persistAndRender(index?: number, key?: string) {
    ctx.save()
    renderSession(host, ctx)
    const card = index === undefined ? null : host.querySelector<HTMLElement>('[data-pr-index="' + index + '"]')
    const focus = key ? card?.querySelector<HTMLElement>('[data-pr-focus="' + key + '"]') : card
    ;(focus || host.querySelector<HTMLElement>('h1'))?.focus()
  }
  function moveTo(index: number) {
    session.cursor = index
    persistAndRender(index)
  }
  function check(index: number) {
    const item = session.items[index]
    if (item.submitted || !ready(byId.get(item.questionId)!, item)) return
    if (session.list && session.items.findIndex(i => !i.submitted) !== index) return
    const xp = progress.xp
    try {
      session.cursor = index
      const result = submitAnswer(progress, questions, index)
      const gainedLevel = Math.floor(progress.xp / 200) > Math.floor(xp / 200)
      ctx.play(gainedLevel ? 'level-up' : result === null ? 'click' : !result ? 'incorrect'
        : [5, 10, 20].includes(progress.combo) ? 'streak' : 'correct')
      persistAndRender(index)
    } catch (exception) { error.replaceChildren(notice((exception as Error).message)) }
  }
  function finishExam() {
    submitExam(progress, questions)
    ctx.play('reward')
    persistAndRender()
  }
  function requestSubmit() {
    const remaining = session.items.filter(item => !ready(byId.get(item.questionId)!, item)).length
    if (!remaining) { finishExam(); return }
    const panel = el('div', 'pr-panel pr-side')
    panel.append(notice(questionCount(remaining) + ' incomplete. Submit with the current answers?'))
    const controls = el('div', 'pr-actions')
    controls.append(button('Keep answering', () => {
      const first = session.items.findIndex(item => !ready(byId.get(item.questionId)!, item))
      moveTo(first)
    }), button('Submit with blanks', finishExam, 'pr-button pr-primary'))
    panel.append(controls)
    confirm.replaceChildren(panel)
    controls.querySelector('button')?.focus()
  }
  function next() {
    const index = session.cursor
    if (exam && index === session.items.length - 1) { requestSubmit(); return }
    advance(progress, questions)
    persistAndRender(session.finished ? undefined : session.cursor)
  }
  function buildCard(index: number): HTMLElement {
    const item = session.items[index]
    const q = byId.get(item.questionId)!
    const graded = !exam && item.submitted
    function refreshCard(key: string) {
      ctx.save()
      const replacement = buildCard(index)
      card.replaceWith(replacement)
      replacement.querySelector<HTMLElement>('[data-pr-focus="' + key + '"]')?.focus({ preventScroll: true })
      syncPosition()
      confirm.replaceChildren()
    }
    const card = questionCard(q, item, index, graded, ctx, {
      pick: (id, key) => {
        session.cursor = index
        selectAnswer(progress, questions, index, id)
        refreshCard(key)
      },
      match: (left, id) => {
        session.cursor = index
        selectMatch(progress, questions, index, left, id)
        refreshCard('match' + left)
      },
      check: exam ? undefined : () => check(index),
      checkAllowed: !session.list || session.items.findIndex(i => !i.submitted) === index,
    })
    card.addEventListener('focusin', () => {
      if (session.cursor !== index) { session.cursor = index; ctx.save() }
    })
    return card
  }
  syncPosition()
  if (session.list) {
    session.items.forEach((_, i) => list.append(buildCard(i)))
    if (exam) footer.append(button('Submit exam', requestSubmit, 'pr-button pr-primary'))
    else if (session.items.every(item => item.submitted)) footer.append(button('View results', () => {
      finishSession(progress)
      persistAndRender()
    }, 'pr-button pr-primary'))
  } else {
    list.append(buildCard(session.cursor))
    if (session.cursor > 0) footer.append(button('Previous question', () => moveTo(session.cursor - 1)))
    const last = session.cursor === session.items.length - 1
    if (exam || session.items[session.cursor].submitted) {
      footer.append(button(last && exam ? 'Submit exam' : last && session.mode !== 'endless' ? 'View results' : 'Next question',
        next, 'pr-button pr-primary'))
    }
  }
  if (session.mode === 'endless') footer.append(button('Finish round', () => {
    finishSession(progress)
    persistAndRender()
  }))
  keys = new AbortController()
  window.addEventListener('keydown', (event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null
    if (event.defaultPrevented || event.repeat || !screen.isConnected || event.ctrlKey || event.metaKey || event.altKey ||
        !target || target.closest('input,textarea,[contenteditable="true"],dialog') || confirm.children.length ||
        (!screen.contains(target) && target !== document.body && target !== host)) return
    const index = session.cursor
    const item = session.items[index]
    const digit = /^[1-9]$/.test(event.key) ? Number(event.key) - 1 : -1
    if (digit >= 0 && !item.submitted && digit < item.optionOrder.length) {
      const currentCard = list.querySelector<HTMLElement>('[data-pr-index="' + index + '"]')
      if (byId.get(item.questionId)?.type === 'match') {
        const rows = currentCard?.querySelectorAll<HTMLSelectElement>('select')
        const row = target instanceof HTMLSelectElement ? target : [...(rows ?? [])].find(select => !select.value)
        if (row) {
          event.preventDefault()
          row.value = item.optionOrder[digit]
          row.dispatchEvent(new Event('change'))
        }
      } else {
        const choice = currentCard?.querySelector<HTMLButtonElement>('[data-pr-focus="choice' + digit + '"]')
        if (choice) { event.preventDefault(); choice.click() }
      }
    } else if (event.key === 'Enter') {
      if (target instanceof HTMLSelectElement) return
      const control = target.closest('button,a,summary')
      if (control && !control.classList.contains('pr-choice')) return
      event.preventDefault()
      if (exam && session.list) {
        const pending = session.items.findIndex((entry, i) => i > index && !ready(byId.get(entry.questionId)!, entry))
        if (pending >= 0) moveTo(pending)
        else requestSubmit()
      } else if (!exam && !item.submitted) check(index)
      else if (session.list) {
        const pending = session.items.findIndex(entry => !entry.submitted)
        if (pending < 0) { finishSession(progress); persistAndRender() } else moveTo(pending)
      } else next()
    }
  }, { signal: keys.signal })
}
