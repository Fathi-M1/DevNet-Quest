import './account.css'
import { achievements, stats } from './engine/index'
import type { Progress, Question } from './engine/model'

export interface AccountContext {
  questions: Question[]
  progress: Progress
  save: () => void
  go: (view: 'practice' | 'campaign' | 'settings') => void
  play: (cue: 'click' | 'reward') => void
  importProgress: (raw: unknown) => void | Promise<void>
  reset: () => void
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
export const TREASURES = [
  { xp: 200, title: 'Moonstone seal', emblem: 'gem' },
  { xp: 600, title: 'Gilded compass', emblem: 'star' },
  { xp: 1200, title: 'Astral crown', emblem: 'crown' },
] as const
const number = (n: number) => n.toLocaleString()

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', value?: string) {
  const node = document.createElement(tag)
  node.className = className
  if (value !== undefined) node.textContent = value
  return node
}
function emblem(name: keyof typeof emblems, cls = 'account-emblem') {
  const image = el('img', cls)
  image.src = emblems[name]
  image.alt = ''
  return image
}
function action(label: string, handler: () => void, cls = '') {
  const b = el('button', 'account-action ' + cls, label)
  b.type = 'button'
  b.addEventListener('click', handler)
  return b
}
function section(title: string, css = '') {
  const card = el('section', 'account-card ' + css)
  card.append(el('h2', '', title))
  return card
}
function row(label: string, value: string) {
  const line = el('div', 'account-stat-row')
  line.append(el('dt', '', label), el('dd', '', value))
  return line
}
function meter(value: number, max: number, label: string) {
  const bar = el('progress', 'account-meter')
  bar.max = Math.max(1, max)
  bar.value = value
  bar.setAttribute('aria-label', label)
  return bar
}
function title(heading: string) {
  const h = el('header', 'account-heading')
  h.append(el('h1','',heading))
  return h
}
function message(host: HTMLElement, content: string, error = false) {
  const node = host.querySelector<HTMLElement>('[data-account-message]')
  if (!node) return
  node.textContent = content
  node.classList.toggle('is-error', error)
  node.hidden = !content
}
function exportFile(data: Progress) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = el('a')
  a.href = url
  a.download = 'devnet-quest-progress.json'
  document.body.append(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function upload(host: HTMLElement, id: string, label: string, onImport: (raw: unknown) => void | Promise<void>, success: string) {
  const wrapper = el('div', 'account-upload')
  const fileInput = el('input', 'account-file-input')
  fileInput.id = id
  fileInput.type = 'file'
  fileInput.accept = 'application/json,.json'
  const fileLabel = el('label', 'account-action', label)
  fileLabel.htmlFor = id
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0]
    if (!file) return
    try {
      fileInput.disabled = true
      message(host, 'Reading ' + file.name + '…')
      let raw: unknown
      try { raw = JSON.parse((await file.text()).replace(/^\uFEFF/, '')) }
      catch { throw Error('This file could not be read as JSON. Choose a complete JSON export.') }
      await onImport(raw)
      message(host, success)
    } catch (error) {
      message(host, error instanceof Error ? error.message : 'The import could not be completed.', true)
    } finally {
      fileInput.value = ''
      fileInput.disabled = false
    }
  })
  wrapper.append(fileInput, fileLabel)
  return wrapper
}
function switchControl(label: string, description: string, checked: boolean, update: (next: boolean) => void) {
  const line = el('label', 'account-control')
  const copy = el('span', 'account-control-copy')
  copy.append(el('strong','',label), el('small','',description))
  const input = el('input', 'account-switch')
  input.type = 'checkbox'
  input.setAttribute('role', 'switch')
  input.setAttribute('aria-label', label)
  input.checked = checked
  input.addEventListener('change', () => update(input.checked))
  line.append(copy, input)
  return line
}

export function renderSettings(host: HTMLElement, ctx: AccountContext) {
  const main = el('div', 'account-view')
  const notice = el('p', 'account-notice')
  notice.dataset.accountMessage = ''
  notice.setAttribute('role','status')
  notice.hidden = true
  const settings = ctx.progress.settings
  const preferences = section('Sound & motion')
  preferences.append(switchControl('Mute sound', 'Silence interface, answer and reward sounds.', settings.muted, value => {
    settings.muted = value
    ctx.save()
    if (!value) ctx.play('click')
  }))
  const volume = el('div', 'account-volume')
  const label = el('label', '', 'Volume')
  label.htmlFor = 'sound-volume'
  const level = el('output', '', Math.round(settings.volume * 100) + '%')
  level.htmlFor = 'sound-volume'
  const slider = el('input')
  slider.type = 'range'
  slider.id = 'sound-volume'
  slider.min = '0'
  slider.max = '100'
  slider.value = String(Math.round(settings.volume * 100))
  slider.addEventListener('input', () => {
    settings.volume = slider.valueAsNumber / 100
    level.value = slider.value + '%'
    ctx.save()
  })
  slider.addEventListener('change', () => ctx.play('click'))
  volume.append(label, level, slider)
  preferences.append(volume, switchControl('Reduce motion', 'Limit map animation and interface transitions.', settings.reducedMotion, value => {
    settings.reducedMotion = value
    ctx.save()
  }))

  const bank = section('Question bank')
  const originalCount = ctx.questions.filter(q => q.bank === 'original').length
  bank.append(el('p','account-copy', `${number(originalCount)} original questions and ${number(ctx.questions.length - originalCount)} bonus questions available.`))
  const sources = el('ul','account-sources')
  const repository = 'https://github.com/itsriffchan/devnet-finals-reviewer'
  const revision = '254d3202eff7bb7cf8b4ba0fba59ace304d9cee5'
  for (const [label, href] of [
    ['DevNet Finals Reviewer by itsriffchan', repository + '/tree/' + revision],
    ['Assessment source records', repository + '/blob/' + revision + '/question-banks/import-report.json'],
  ]) {
    const item = el('li')
    const link = el('a','',label)
    link.href = href
    item.append(link)
    sources.append(item)
  }
  bank.append(sources)

  const backups = section('Progress backup')
  backups.append(el('p','account-copy','Export your answers, bookmarks, settings and current session. Restoring a backup replaces the progress on this device.'))
  const actions = el('div','account-actions')
  actions.append(action('Export progress', () => { exportFile(ctx.progress); message(host, 'Progress exported.') }),
    upload(host, 'import-progress', 'Import progress', ctx.importProgress, 'Progress restored.'))
  backups.append(actions)
  const resetCard = section('Reset progress')
  resetCard.append(el('p','account-copy','Clear the answer history, rewards, bookmarks, preferences and active session saved on this device. Your question bank stays available.'))
  const confirm = el('div','account-confirm')
  confirm.hidden = true
  const reset = action('Reset progress', () => {
    reset.hidden = true
    confirm.hidden = false
    keep.focus()
  }, 'account-danger')
  reset.id = 'reset-progress'
  const keep = action('Keep progress', () => {
    confirm.hidden = true
    reset.hidden = false
    reset.focus()
  })
  const accept = action('Confirm reset', () => {
    try {
      ctx.reset()
      if (confirm.isConnected) renderSettings(host,ctx)
      host.querySelector<HTMLButtonElement>('#reset-progress')?.focus()
      message(host, 'Progress reset.')
    } catch (error) {
      message(host, error instanceof Error ? error.message : 'Progress could not be reset.', true)
    }
  }, 'account-danger')
  confirm.append(el('p','account-copy','Reset all saved progress on this device?'), keep, accept)
  resetCard.append(reset,confirm)
  const grid = el('div','account-grid')
  grid.append(preferences,bank,backups,resetCard)
  main.append(title('Settings'), notice, grid)
  host.replaceChildren(main)
}

export function renderJournal(host: HTMLElement, ctx: AccountContext & {modules: {title: string}[]}) {
  const p = ctx.progress, questions = ctx.questions, s = stats(p, questions)
  const main = el('div', 'account-view')
  main.append(title('Quest journal'))
  const hero = el('section','journal-level')
  const seal = el('div','journal-seal')
  seal.append(emblem('shield'))
  const xp = el('div','journal-xp')
  xp.append(el('h2','', 'Level ' + s.level), el('p','account-copy', `${number(p.xp)} total XP · ${number(200 - p.xp % 200)} XP to level ${s.level + 1}`),
    meter(p.xp % 200, 200, 'Experience towards next level'))
  hero.append(seal, xp)
  const streak = el('div','journal-streak')
  streak.append(emblem('flame'), el('span','',`${s.dailyStreak}-day streak`))
  hero.append(streak)
  const campaign = section('Original campaign mastery')
  const originals = questions.filter(q => q.bank === 'original')
  const groupProgress = (name: string, group: Question[], cls: string) => {
    const eligible = group.filter(q => !q.disputed && q.correctOptionIds !== null)
    const credits = eligible.reduce((n, q) => n + (p.records[q.id]?.distinctCorrect ?? 0), 0)
    const mastered = eligible.filter(q => p.records[q.id]?.mastered).length
    const max = eligible.length * 3
    const line = el('div', 'journal-module ' + cls)
    const score = el('p', 'journal-module-score')
    score.append(el('strong','',`${mastered} / ${eligible.length}`), document.createTextNode(' verified mastered'))
    line.append(el('h3','',name), score, el('small','',`${group.length} total questions · ${credits} / ${max} round credits`),
      meter(credits, max, name + ' round credits'))
    return line
  }
  campaign.append(groupProgress('All original questions', originals, 'journal-overall'),
    el('p','account-copy','Each bar counts correct answers earned in separate rounds, up to three per verified question. An incorrect answer resets that question’s credits.'))
  const groups = new Map(ctx.modules.map(module => [module.title, [] as Question[]]))
  for (const q of originals) {
    if (!groups.has(q.module)) groups.set(q.module, [])
    groups.get(q.module)!.push(q)
  }
  const moduleList = el('div', 'journal-module-grid')
  for (const [name, group] of groups) moduleList.append(groupProgress(name, group, ''))
  campaign.append(moduleList)
  const grid = el('div','account-grid')
  const mastery = section('Mastery')
  const score = el('p','journal-number', number(s.mastered))
  score.append(el('small','', ` / ${number(s.verifiedTotal)} verified questions`))
  mastery.append(score, meter(s.mastered,s.verifiedTotal,'Verified mastery'),
    el('p','account-copy',`${number(s.total)} questions in your bank. Verified mastery counts questions with a known, undisputed key.`))
  const tracking = el('dl','account-stat-list')
  tracking.append(row('Unique attempted', number(s.attempted)),row('Unanswered',number(s.unanswered)),row('Recovered questions',number(s.recovered)))
  mastery.append(tracking)
  const rules=el('details','account-details')
  rules.append(el('summary','','How to earn mastery stars'),
    el('p','account-copy','Master a question by answering correctly in three separate rounds since your last mistake. A wrong answer resets that question’s mastery.'),
    el('p','account-copy','Earn one star by attempting every question in a mission, two at 80% verified mastery, and three at 100%.'))
  mastery.append(rules)
  const performance = section('Answer history')
  const scored = s.correct + s.incorrect
  const accuracy = el('p','journal-number',scored ? s.accuracy + '%' : '—')
  accuracy.append(el('small','',' accuracy'))
  performance.append(accuracy,
    el('p','account-copy', scored ? `${number(s.correct)} correct from ${number(scored)} scored answers.` : 'Accuracy appears after your first scored answer.'))
  const history = el('dl','account-stat-list')
  history.append(row('Lifetime attempts',number(s.attempts)),row('Incorrect answers',number(s.incorrect)),row('Current combo',number(p.combo)),row('Best combo',number(p.bestCombo)))
  performance.append(history)
  const weaknesses = section('Review priorities')
  if (!s.weakModules.length) weaknesses.append(el('p','account-copy',scored
    ? 'Every module you have attempted has at least 80% accuracy.' : 'Modules below 80% accuracy will appear here after a scored answer.'))
  else {
    const weak = el('dl','account-stat-list')
    for (const m of s.weakModules) weak.append(row(m.module, `${m.accuracy}% · ${number(m.attempts)} scored`))
    weaknesses.append(weak)
  }
  const topicMisses = new Map<string, number>()
  for (const q of questions) if (p.records[q.id]?.lastResult === false) topicMisses.set(q.topic,(topicMisses.get(q.topic) ?? 0) + 1)
  if (topicMisses.size) {
    weaknesses.append(el('h3','','Topics with missed questions'))
    const list = el('dl','account-stat-list')
    for (const [topic,count] of [...topicMisses].sort((a,b)=> b[1] - a[1] || a[0].localeCompare(b[0]))) {
      list.append(row(topic, `${count} missed`))
    }
    weaknesses.append(list)
  }
  const mocks = section('Boss exam scores')
  if (p.mockScores.length) {
    const list = el('ol','journal-mocks')
    for (const mock of [...p.mockScores].reverse()) {
      const entry = el('li')
      const stamp = el('time','',new Date(mock.date).toLocaleString(undefined, {dateStyle:'medium',timeStyle:'short'}))
      stamp.dateTime = mock.date
      entry.append(stamp, el('strong','',`${mock.correct} / ${mock.scored} scored`))
      if (mock.total !== mock.scored) entry.append(el('small','',`${mock.total - mock.scored} unscored`))
      list.append(entry)
    }
    mocks.append(list)
  } else mocks.append(el('p','account-copy','Complete a 100-question boss exam to record your first score.'))
  grid.append(mastery,performance,weaknesses,mocks)
  const badges = section('Achievements')
  const badgeList = el('ul','journal-achievements')
  const icons = ['bolt','flame','shield','gem','crown','star'] as const
  achievements(p, questions).forEach((a,i) => {
    const li = el('li',a.unlocked ? 'is-earned' : '')
    const copy = el('div')
    copy.append(el('strong','',a.title),el('small','',a.description))
    li.append(emblem(icons[i]), copy, el('span','journal-status',a.unlocked ? 'Earned' : 'Locked'))
    badgeList.append(li)
  })
  badges.append(badgeList)
  const treasures = section('Treasure collection')
  const shelf = el('ul','journal-treasures')
  for (const reward of TREASURES) {
    const earned = p.xp >= reward.xp
    const li = el('li', earned ? 'is-earned' : '')
    li.append(emblem(earned ? reward.emblem : 'chest'), el('strong','',reward.title),
      el('small','',earned ? 'Collected' : `Unlock at ${number(reward.xp)} XP`))
    shelf.append(li)
  }
  treasures.append(shelf)
  main.append(hero,campaign,grid,badges,treasures)
  host.replaceChildren(main)
}
