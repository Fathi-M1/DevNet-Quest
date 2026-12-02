import './style.css'
import { Learning, LEARNING_KEY } from './learning'
import { loadStudyBank, type StudyModule } from './study-bank'
import { renderStudyCard, renderExamSummary } from './study-card'
import { button, el, icon } from './ui'

const app = document.querySelector<HTMLElement>('#app')!
const header = el('header', 'masthead')
const bar = el('div', 'topbar')
const identity = el('div', 'brand')
const mark = el('span', 'brand-icon')
mark.append(icon('book'))
identity.append(mark, el('span', 'wordmark', 'DevNet Quest'))

const mastery = el('div', 'mastery')
const masteryTitle = el('div', 'mastery-heading')
const masteryPercent = el('strong')
masteryTitle.append(el('span', '', 'Bank mastery'), masteryPercent)
const track = el('div', 'mastery-track')
track.setAttribute('role', 'progressbar')
track.setAttribute('aria-label', 'Bank mastery')
track.setAttribute('aria-valuemin', '0')
track.setAttribute('aria-valuemax', '100')
const masteredBar = el('span', 'mastered-bar'), familiarBar = el('span', 'familiar-bar')
track.append(masteredBar, familiarBar)
const legend = el('div', 'mastery-legend')
const stages = ['unseen', 'familiar', 'mastered'] as const
const counts = stages.map(stage => {
  const item = el('span', 'legend-item ' + stage)
  const count = el('b', '', '–')
  item.append(el('i'), count, document.createTextNode(' ' + stage))
  legend.append(item)
  return count
})
mastery.append(masteryTitle, track, legend)
const streak = el('div', 'streak')
streak.title = 'Consecutive correct answers'
const streakNumber = el('b', '', '0')
streak.append(icon('flame'), streakNumber, el('span', '', 'streak'))
const theme = button('', 'theme-control', () => {
  if (lesson) {
    lesson.setTheme(lesson.state.theme === 'light' ? 'dark' : 'light')
    render()
  }
})
theme.id = 'theme-toggle'
function applyTheme(dark: boolean) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#16241e' : '#f6f5ee')
  theme.replaceChildren(icon(dark ? 'sun' : 'moon'))
  theme.setAttribute('aria-label', dark ? 'Use light theme' : 'Use dark theme')
  theme.title = theme.getAttribute('aria-label')!
}
applyTheme(false)
theme.disabled = true
const tools = el('div', 'header-tools')
tools.append(streak, theme)
bar.append(identity, mastery, tools)
header.append(bar)

const main = el('main', 'desk')
main.id = 'main'
main.tabIndex = -1
const titleRow = el('div', 'desk-heading')
const headingGroup = el('div')
const title = el('h1', '', 'Practice')
const context = el('p', 'pool-context')
headingGroup.append(title, context)
const toggle = button('', 'exam-toggle', () => {
  if (!lesson) return
  lesson.setMode(lesson.state.mode === 'exam' ? 'practice' : 'exam')
  render()
})
toggle.id = 'mock-mode'
toggle.setAttribute('role','switch')
toggle.setAttribute('aria-checked','false')
toggle.disabled = true
const switchTrack = el('span', 'switch-track')
switchTrack.append(el('i'))
toggle.append(switchTrack, document.createTextNode('Mock Exam'))
titleRow.append(headingGroup, toggle)
const filters = el('div', 'filters')
filters.setAttribute('role','group')
filters.setAttribute('aria-label','Question filters')
const warning = el('p', 'notice')
warning.setAttribute('role','status')
warning.hidden = true
const panel = el('div', 'card-slot')
const keys = el('p', 'key-guide')
keys.setAttribute('aria-label','Keyboard shortcuts')
keys.append(el('kbd','','1–9'), document.createTextNode(' Pick an answer'), el('i'), el('kbd','','Enter'), el('kbd','','Space'), document.createTextNode(' Continue'))
keys.hidden = true
const toast = el('div', 'milestone')
toast.setAttribute('role','status')
toast.setAttribute('aria-live','polite')
main.append(titleRow, filters, warning, panel, keys)
app.append(header, main, toast)
if (/^#(campaign|practice|session|journal|settings)$/.test(location.hash)) history.replaceState(null,'',location.pathname + location.search)

let lesson: Learning | undefined
let modules: StudyModule[] = []
let cacheNotice = ''
let toastTimer = 0
const filterButtons = new Map<string, HTMLButtonElement>()
const numberOfQuestions = (n: number) => n + (n === 1 ? ' question' : ' questions')
function nameOf(filter: string) {
  if (filter === 'all') return 'All modules'
  if (filter === 'missed') return 'Missed questions'
  return modules.find(m => m.id === filter)?.title ?? filter.toUpperCase()
}
function initFilters() {
  const ids = ['all', ...Array.from({length:9}, (_, i) => 'm' + i), 'missed']
  for (const id of ids) {
    const label = id === 'all' ? 'All' : id === 'missed' ? 'Missed' : id.toUpperCase()
    const pill = button('', 'pill', () => {
      lesson!.setFilter(id)
      render()
    })
    pill.dataset.filter = id
    if (id === 'all' || id === 'missed') pill.append(icon(id === 'all' ? 'grid' : 'repeat'))
    pill.append(el('span','',label))
    const detail = el('span','pill-extra')
    pill.append(detail)
    filterButtons.set(id,pill)
    filters.append(pill)
  }
}

function updateChrome(study: Learning) {
  const {state} = study
  const overall = study.counts()
  const percent = (n: number) => overall.total ? n * 100 / overall.total : 0
  for (const [i,stage] of stages.entries()) counts[i].textContent = String(overall[stage])
  const rate = String(Math.floor(percent(overall.mastered)))
  masteryPercent.textContent = rate + '%'
  mastery.title = 'A question is mastered after two correct answers in a row.'
  track.setAttribute('aria-valuenow',rate)
  track.setAttribute('aria-valuetext',overall.mastered + ' of ' + overall.total + ' mastered')
  masteredBar.style.width = percent(overall.mastered) + '%'
  familiarBar.style.width = percent(overall.familiar) + '%'
  streakNumber.textContent = String(state.streak)
  theme.disabled = toggle.disabled = false
  applyTheme(state.theme === 'dark')
  toggle.setAttribute('aria-checked', String(state.mode === 'exam'))
  const activeExam = state.mode === 'exam' ? state.exam : null
  for (const [id,pill] of filterButtons) {
    const scope = study.counts(id)
    const badge = pill.lastElementChild!
    badge.replaceChildren()
    const complete = id.startsWith('m') && id !== 'missed' && scope.total > 0 && scope.mastered === scope.total
    if (id === 'missed') badge.textContent = String(scope.total)
    else if (complete) badge.append(icon('check'))
    badge.classList.toggle('mastered-badge', complete)
    badge.setAttribute('aria-hidden', 'true')
    const text = nameOf(id) + (complete ? ' · Module mastered' : '') + ' · ' + scope.mastered + ' of ' + scope.total + ' mastered'
    pill.title = text
    pill.setAttribute('aria-label', (id.startsWith('m') && id !== 'missed' ? id.toUpperCase() + ', ' : '') + text)
    pill.setAttribute('aria-pressed', String(state.filter === id))
    pill.disabled = !!activeExam
  }
  const scope = study.counts(state.filter)
  title.textContent = activeExam?.reviewIndex != null ? 'Review missed' : state.mode === 'exam' ? 'Mock exam' : 'Practice'
  context.textContent = activeExam ? numberOfQuestions(activeExam.items.length) + ' in this exam'
    : nameOf(state.filter) + ' · ' + numberOfQuestions(scope.total) + (state.filter !== 'all' && state.filter !== 'missed' && scope.total ? ' · ' + scope.mastered + ' mastered' : '')
  const message = [study.storageWarning,cacheNotice].filter(Boolean).join(' ')
  warning.textContent = message
  warning.hidden = !message
}

function messageCard(heading: string, detail: string, control?: HTMLButtonElement) {
  const section = el('section','empty-card')
  section.append(el('h2','',heading), el('p','',detail))
  if (control) section.append(control)
  return section
}
function emptyPanel() {
  const filter = lesson!.state.filter
  const back = button('Use all modules','primary',() => { lesson!.setFilter('all'); render() })
  return filter === 'missed'
    ? messageCard('No missed questions', 'A missed answer appears here until you answer that question correctly twice in a row.',back)
    : messageCard('No questions in ' + filter.toUpperCase(), 'The current question bank has no questions assigned to this module.',back)
}
function examSetup(study: Learning) {
  const total = study.pool().length
  if (!total) return emptyPanel()
  const section = el('section', 'exam-setup')
  section.append(el('h2','','Set up your exam'), el('p','','Questions are drawn at random from your selected pool. Your score and explanations appear after the last answer.'))
  const form = el('form','exam-form')
  const label = el('label','','Number of questions')
  const input = el('input')
  input.type = 'number'
  input.inputMode = 'numeric'
  input.id = label.htmlFor = 'exam-size'
  input.required = true
  input.min = input.step = '1'
  input.max = String(total)
  input.value = String(Math.min(10,total))
  const helper = el('small','','1–' + total + ' available')
  helper.id = 'exam-limit'
  input.setAttribute('aria-describedby',helper.id)
  const row = el('div','size-row')
  const start = el('button','primary','Start exam')
  start.id = 'start-exam'
  start.type = 'submit'
  row.append(input,start)
  form.append(label,row,helper)
  form.onsubmit = event => {
    event.preventDefault()
    if (!form.reportValidity()) return
    study.startExam(input.valueAsNumber)
    render()
    focusCard(true)
  }
  section.append(form)
  return section
}
function focusCard(allowScroll: boolean) {
  const next = panel.querySelector<HTMLElement>('.question-title,#exam-results')
  next?.focus({preventScroll:true})
  if (allowScroll && panel.getBoundingClientRect().top < -12) panel.scrollIntoView({block:'start',behavior:'instant'})
}

function celebrate(before: number, after: number) {
  const milestone = Math.floor(after / 10) * 10
  if (milestone <= before) return
  clearTimeout(toastTimer)
  toast.replaceChildren(icon('award'), el('strong','',milestone + ' correct answers!'))
  toast.classList.add('visible')
  toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 2600)
}
function render() {
  const study = lesson
  if (!study) return
  updateChrome(study)
  const {state,card,question,summary} = study
  keys.hidden = !card
  if (!card || !question) {
    if (state.mode === 'exam' && summary) {
      panel.replaceChildren(renderExamSummary({...summary, missed:summary.missed.length},{
        reviewMissed() { study.startReview(); render(); focusCard(true) },
        restart() { study.newExam(); render(); panel.querySelector('input')?.focus() }
      }))
    } else panel.replaceChildren(state.mode === 'exam' ? examSetup(study) : emptyPanel())
    return
  }
  const exam = state.mode === 'exam' ? state.exam : null
  const review = exam?.reviewIndex != null
  const mode = review ? 'review' : state.mode
  const last = review ? exam!.reviewIndex === summary!.missed.length - 1 : exam && exam.cursor === exam.items.length - 1
  const check = mode === 'practice' && !card.submitted && !['single','true-false'].includes(question.type)
  const actionLabel = review ? (last ? 'Back to results' : 'Next missed') : exam && last ? 'Finish exam' : check ? 'Check answer' : 'Next question'
  const history = state.records[question.id]
  let label = !history?.attempts ? 'Unseen' : history.run === 2 ? 'Mastered · 2/2' : 'Familiar · ' + history.run + '/2'
  if (review) label = 'Missed ' + (exam!.reviewIndex! + 1) + ' / ' + summary!.missed.length
  else if (exam) label = 'Question ' + (exam.cursor + 1) + ' / ' + exam.items.length
  const module = study.moduleId(question)
  const focusAfterPick = (selector:string) => {
    render()
    if (study.card?.submitted) panel.querySelector<HTMLButtonElement>('.card-next')?.focus({preventScroll:true})
    else panel.querySelector<HTMLElement>(selector)?.focus({preventScroll:true})
  }
  const node = renderStudyCard({
    question, selected:card.selection, mode, result:card.submitted ? card.result : undefined, label,
    moduleLabel: (module === 'unmapped' ? '' : module.toUpperCase() + ' · ') + question.module,
    canAdvance: review || card.submitted || study.canSubmit, actionLabel
  }, {
    pick(option) {
      const before = state.totalCorrect
      study.select(option)
      focusAfterPick('.answer-option[data-option-index="' + question.options.findIndex(o => o.id === option) + '"]')
      celebrate(before, study.state.totalCorrect)
    },
    match(row,option) {
      study.select(option,row)
      focusAfterPick('.match-select[data-match-index="' + row + '"]')
    },
    advance() {
      const before = state.totalCorrect
      if (check) study.submit()
      else study.next()
      render()
      if (check) panel.querySelector<HTMLButtonElement>('.card-next')?.focus({preventScroll:true})
      else focusCard(true)
      celebrate(before, study.state.totalCorrect)
    }
  })
  panel.replaceChildren(node)
}

document.addEventListener('keydown', event => {
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !lesson?.card) return
  const target = event.target
  if (!(target instanceof HTMLElement) || target.isContentEditable || target.closest('input,textarea')) return
  const row = target.closest<HTMLSelectElement>('.match-select')
  if (/^[1-9]$/.test(event.key)) {
    const n = Number(event.key)
    const match = row ?? panel.querySelector<HTMLSelectElement>('.match-select:enabled:has(option:checked[value=""])')
    if (match && !match.disabled && match.options[n]) {
      event.preventDefault()
      match.value = match.options[n].value
      match.dispatchEvent(new Event('change',{bubbles:true}))
      const remaining = panel.querySelector<HTMLSelectElement>('.match-select:enabled:has(option:checked[value=""])')
      const next = remaining ?? panel.querySelector<HTMLButtonElement>('.card-next:enabled')
      next?.focus({preventScroll:true})
    } else {
      const option = panel.querySelector<HTMLButtonElement>('.answer-option[data-option-index="' + (n - 1) + '"]:enabled')
      if (option) {
        event.preventDefault()
        option.click()
        if (!lesson.card?.submitted) focusCard(false)
      }
    }
  } else if (event.key === 'Enter' || event.key === ' ') {
    if (target.closest('select,summary,a') || (target.closest('button') && !target.closest('.card-next'))) return
    const advance = panel.querySelector<HTMLButtonElement>('.card-next:enabled')
    if (advance) { event.preventDefault(); advance.click() }
  }
})
window.addEventListener('storage', event => {
  if ((event.key === LEARNING_KEY || event.key === null) && lesson?.reload()) render()
})

async function open() {
  panel.replaceChildren(messageCard('Loading questions…','Opening your saved question bank.'))
  try {
    const bank = await loadStudyBank()
    modules = bank.modules
    cacheNotice = bank.cacheNotice ?? ''
    lesson = new Learning(bank.questions,modules)
    initFilters()
    render()
  } catch (error) {
    const retry = button('Try again','primary',() => void open())
    panel.replaceChildren(messageCard('Questions couldn’t load', (error instanceof Error ? error.message : 'Check your connection.') + ' Try again to open the reviewer.', retry))
  }
}
void open()
