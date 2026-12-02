import { blankRecord, localDate } from './model.ts'
import type { Item, Progress, Question, Session, SessionOptions } from './model.ts'
import { verified } from './bank.ts'

function shuffle<T>(values: readonly T[]): T[] {
  const result = [...values]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}
function priority(progress: Progress, q: Question): number {
  const record = progress.records[q.id]
  if (!record?.attempts) return 0
  if (record.lastResult === false) return 1
  return record.mastered ? 5 : 2 + Math.min(2, record.distinctCorrect)
}
export function getPool(questions: Question[], progress: Progress, options: SessionOptions): Question[] {
  const allowed = options.ids && new Set(options.ids)
  return questions.filter(q => {
    if ((options.bank && options.bank !== q.bank) || (allowed && !allowed.has(q.id))) return false
    const record = progress.records[q.id]
    switch (options.mode) {
      case 'topic': return q.topic === options.topic
      case 'bookmarked': return !!record?.bookmarked
      case 'redemption': return record?.lastResult === false
      case 'unanswered': return !record?.attempts
      default: return true
    }
  })
}
function newItem(q: Question, retry = false): Item {
  const order = q.options.map(o => o.id)
  return {
    questionId: q.id, optionOrder: q.shuffleSafe ? shuffle(order) : order,
    selection: q.type === 'match' ? Array(q.matchPrompts!.length).fill('') : [], submitted: false, correct: null, retry
  }
}
export function startSession(progress: Progress, questions: Question[], options: SessionOptions): Session {
  const pool = getPool(questions, progress, options)
  const count = options.mode === 'boss' ? 100 : options.count ?? pool.length
  if (!pool.length) throw Error('No questions match this practice selection.')
  if (!Number.isSafeInteger(count) || count < 1) throw Error('Choose a positive whole number of questions.')
  if (count > pool.length) throw Error(`This session needs ${count} questions. Only ${pool.length} match your selection.`)
  let candidates = shuffle(pool)
  if (options.mode !== 'randomized' && options.mode !== 'boss') {
    candidates.sort((a, b) => priority(progress, a) - priority(progress, b))
  }
  candidates = candidates.slice(0, count)
  const session: Session = {
    id: crypto.randomUUID(), mode: options.mode,
    format: options.mode === 'boss' ? 'exam' : (options.mode === 'endless' ? 'learning' : options.format ?? 'learning'),
    title: options.title ?? 'Practice session', list: options.list ?? false,
    poolIds: (options.mode === 'endless' ? pool : candidates).map(q => q.id),
    items: candidates.map(q => newItem(q)), cursor: 0, finished: false
  }
  progress.session = session
  return session
}
export function matchingFeedback(q: Question, selection: string[]): {correct: boolean; expectedId: string}[] | null {
  const key = q.correctOptionIds
  if (q.type !== 'match' || !q.matchPrompts || !key) return null
  const expected = key.slice()
  const groups = new Map<string, number[]>()
  q.matchPrompts.forEach((label, index) => {
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label)!.push(index)
  })
  for (const group of groups.values()) {
    if (group.length < 2) continue
    // Preserve exact matches first, then allocate each remaining source answer
    // to at most one identically labeled row. This also handles repeated values.
    const unmatched = group.filter(i => selection[i] !== key[i])
    const available = unmatched.map(i => key[i])
    const missed: number[] = []
    for (const i of unmatched) {
      const at = available.indexOf(selection[i])
      if (at < 0) missed.push(i)
      else expected[i] = available.splice(at, 1)[0]
    }
    missed.forEach((i, j) => { expected[i] = available[j] })
  }
  return expected.map((expectedId, i) => ({correct: selection[i] === expectedId, expectedId}))
}
export function scoreAnswer(q: Question, selected: string[]): boolean | null {
  const key = q.correctOptionIds
  if (!key) return null
  if (q.type === 'match') return key.length === selected.length && !!matchingFeedback(q, selected)?.every(row => row.correct)
  if (selected.length !== key.length || new Set(selected).size !== selected.length) return false
  return q.type === 'order' ? key.every((id, i) => selected[i] === id) : key.every(id => selected.includes(id))
}
export function selectAnswer(progress: Progress, questions: Question[], index: number, optionId: string): void {
  const session = progress.session
  const item = session?.items[index]
  if (!session || session.finished || !item || item.submitted || !item.optionOrder.includes(optionId)) return
  const q = questions.find(q => q.id === item.questionId)
  if (!q || q.type === 'match') return
  if (q.type === 'order' || q.type === 'multiple') {
    item.selection = item.selection.includes(optionId) ? item.selection.filter(id => id !== optionId) : [...item.selection, optionId]
  } else {
    item.selection = [optionId]
  }
}
export function selectMatch(progress: Progress, questions: Question[], index: number, leftIndex: number, optionId: string): void {
  const session = progress.session
  const item = session?.items[index]
  if (!session || session.finished || !item || item.submitted || (optionId && !item.optionOrder.includes(optionId))) return
  const q = questions.find(q => q.id === item.questionId)
  if (q?.type === 'match' && Number.isInteger(leftIndex) && leftIndex >= 0 && leftIndex < q.matchPrompts!.length) item.selection[leftIndex] = optionId
}
export function toggleBookmark(progress: Progress, questionId: string): void {
  const record = progress.records[questionId] ??= blankRecord()
  record.bookmarked = !record.bookmarked
}
function applyAnswer(progress: Progress, session: Session, item: Item, q: Question, now: Date): void {
  if (item.submitted) return
  const record = progress.records[q.id] ??= blankRecord()
  const correct = scoreAnswer(q, item.selection)
  item.correct = correct
  item.submitted = true
  record.attempts++
  record.lastAnswered = now.toISOString()
  const today = localDate(now)
  if (!progress.dailyDates.includes(today)) progress.dailyDates.push(today)
  if (correct === null) return
  if (correct) {
    if (record.attempts === 1) progress.xp += 10
    record.correct++
    if (record.incorrect > 0) record.recovered = true
    progress.combo++
    progress.bestCombo = Math.max(progress.combo, progress.bestCombo)
    if ([5, 10, 20].includes(progress.combo)) progress.xp += progress.combo
    if (verified(q) && record.lastCreditedRound !== session.id && record.lastWrongRound !== session.id) {
      record.distinctCorrect = Math.min(3, record.distinctCorrect + 1)
      record.lastCreditedRound = session.id
      record.mastered = record.distinctCorrect === 3
      if (record.mastered && !record.everMastered) {
        record.everMastered = true
        progress.xp += 30
      }
    }
  } else {
    record.incorrect++
    progress.combo = 0
    record.distinctCorrect = 0
    record.mastered = false
    record.lastWrongRound = session.id
  }
  record.lastResult = correct
}

// A finite learning set offers one follow-up per missed initial question.
// Near the end, previously seen questions provide spacing before that follow-up.
function scheduleRetry(session: Session, index: number, q: Question, questions: Question[]): void {
  const gap = Math.min(3, session.poolIds.length - 1)
  const byId = new Map(questions.map(question => [question.id, question]))
  let after = index + 1
  const seen = new Set<string>()
  while (after < session.items.length && seen.size < gap && session.items[after].questionId !== q.id) {
    seen.add(session.items[after++].questionId)
  }
  const later = session.items[after]
  const fillers = session.poolIds.filter(id => id !== q.id && !seen.has(id)).slice(0, gap - seen.size)
  const inserted = fillers.map(id => newItem(byId.get(id)!, true))
  if (later?.questionId !== q.id) inserted.push(newItem(q, true))
  session.items.splice(after, 0, ...inserted)
}
export function submitAnswer(progress: Progress, questions: Question[], index: number): boolean | null {
  const session = progress.session
  const item = session?.items[index]
  if (!session || session.format !== 'learning' || !item || session.finished || item.submitted) return item?.correct ?? null
  if (!item.selection.length) throw Error('Select an answer first.')
  const q = questions.find(q => q.id === item.questionId)
  if (!q) throw Error('This round includes a question missing from the current campaign.')
  if (q.type === 'match' && item.selection.some(value => !value)) throw Error('Choose an answer for each matching prompt.')
  if (q.type === 'order' && item.selection.length !== item.optionOrder.length) throw Error('Select every option in the intended order.')
  applyAnswer(progress, session, item, q, new Date())
  if (item.correct === false && !item.retry) scheduleRetry(session, index, q, questions)
  return item.correct
}
export function submitExam(progress: Progress, questions: Question[]): void {
  const session = progress.session
  if (!session || session.finished || session.format !== 'exam') return
  const byId = new Map(questions.map(q => [q.id, q]))
  if (!session.items.every(item => byId.has(item.questionId))) throw Error('This exam includes a question missing from the current campaign.')
  const now = new Date()
  session.items.forEach(item => applyAnswer(progress, session, item, byId.get(item.questionId)!, now))
  session.finished = true
  if (session.mode === 'boss') progress.mockScores.push({
    sessionId: session.id, date: now.toISOString(), total: session.items.length,
    scored: session.items.filter(item => item.correct !== null).length, correct: session.items.filter(item => item.correct).length
  })
}
export function finishSession(progress: Progress): void {
  const session = progress.session
  if (session?.format === 'learning') session.finished = true
}
export function advance(progress: Progress, questions: Question[]): void {
  const session = progress.session
  if (!session || session.finished) return
  if (session.format === 'learning' && !session.items[session.cursor].submitted) return
  if (session.cursor < session.items.length - 1) {
    session.cursor++
  } else if (session.mode === 'endless') {
    const gap = Math.min(3, session.poolIds.length - 1)
    const recent = new Set((gap ? session.items.slice(-gap) : []).map(item => item.questionId))
    const pool = new Set(session.poolIds)
    const candidates = shuffle(questions.filter(q => pool.has(q.id) && !recent.has(q.id)))
    candidates.sort((a, b) => priority(progress, a) - priority(progress, b))
    if (candidates[0]) {
      session.items.push(newItem(candidates[0]))
      session.cursor++
    }
  } else if (session.format === 'learning' && session.items.every(item => item.submitted)) {
    session.finished = true
  } else if (session.format === 'learning') {
    session.cursor = session.items.findIndex(item => !item.submitted)
  }
}
