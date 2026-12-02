import type { Question } from './engine/model.ts'
import { scoreAnswer } from './learning-scoring.ts'

export const LEARNING_KEY = 'devnet-quest.learning.v2'
export const LEGACY_KEY = 'devnet-quest.progress.v1'

export interface Card {
  id: string
  selection: string[]
  submitted: boolean
  result: boolean | null
}

export interface Exam {
  items: Card[]
  cursor: number
  finished: boolean
  reviewIndex: number | null
}

export interface History {
  attempts: number
  correct: number
  run: number
  missed: boolean
  lastTurn: number
  due: number | null
}

export interface LearningState {
  version: 2
  mode: 'practice' | 'exam'
  theme: 'light' | 'dark'
  filter: string
  records: Record<string, History>
  turn: number
  streak: number
  totalCorrect: number
  practice: Card | null
  exam: Exam | null
}

export function makeCard(q: Question): Card {
  return {id: q.id, submitted: false, result: null,
    selection: q.type === 'match' ? Array(q.matchPrompts!.length).fill('') : []}
}

export function completeSelection(card: Card, q: Question): boolean {
  if (!card.selection.length) return false
  if (q.type === 'match') return card.selection.every(Boolean)
  if (q.type === 'order') return card.selection.length === q.options.length
  return true
}

export function emptyHistory(): History {
  return {attempts: 0, correct: 0, run: 0, missed: false, lastTurn: 0, due: null}
}

export function initialState(): LearningState {
  return {version: 2, mode: 'practice', theme: 'light', filter: 'all', records: Object.create(null),
    streak: 0, totalCorrect: 0, turn: 0, practice: null, exam: null}
}

export function validFilter(filter: unknown): filter is string {
  return typeof filter === 'string' && /^(all|missed|m[0-8])$/.test(filter)
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid saved study progress.')
  return value as Record<string, unknown>
}

function count(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw Error('Invalid saved count.')
  return value
}

function readCard(value: unknown, bank: Map<string, Question>): Card {
  const raw = object(value)
  const q = typeof raw.id === 'string' && bank.get(raw.id)
  if (!q || typeof raw.submitted !== 'boolean' || !Array.isArray(raw.selection)) throw Error('Invalid saved question.')
  const options = new Set(q.options.map(option => option.id))
  const selection: string[] = raw.selection.map((id: unknown) => {
    if (typeof id !== 'string' || (!options.has(id) && !(q.type === 'match' && id === ''))) throw Error('Invalid saved option.')
    return id
  })
  if (q.type === 'match' ? selection.length !== q.matchPrompts!.length :
    new Set(selection).size !== selection.length || (['single', 'true-false'].includes(q.type) && selection.length > 1)) {
    throw Error('Invalid saved selection.')
  }
  const result = raw.submitted ? scoreAnswer(q, selection) : null
  if (result !== raw.result) throw Error('Invalid saved answer.')
  return {id: q.id, selection, submitted: raw.submitted, result}
}

function readExam(value: unknown, bank: Map<string, Question>): Exam {
  const raw = object(value)
  if (typeof raw.finished !== 'boolean' || !Array.isArray(raw.items) || !raw.items.length) throw Error('Invalid exam.')
  const items = raw.items.map(item => readCard(item, bank))
  const cursor = count(raw.cursor)
  if (cursor >= items.length || new Set(items.map(item => item.id)).size !== items.length ||
    items.some(item => item.submitted !== raw.finished)) throw Error('Invalid exam state.')
  const reviewIndex = raw.reviewIndex === null ? null : count(raw.reviewIndex)
  if (reviewIndex !== null && (!raw.finished || reviewIndex >= items.filter(item => item.result === false).length)) {
    throw Error('Invalid exam review position.')
  }
  // Legacy exams allowed jumping ahead or skipping questions. Resume at the
  // first unanswered item rather than silently grading a blank on submission.
  const skipped = raw.finished ? -1 : items.findIndex((item, index) => index < cursor && !completeSelection(item, bank.get(item.id)!))
  return {items, cursor: skipped >= 0 ? skipped : cursor, finished: raw.finished, reviewIndex}
}

function restoreHistory(value: unknown): History {
  const r = object(value)
  const attempts = count(r.attempts), correct = count(r.correct), run = count(r.run)
  if (correct > attempts || run > Math.min(2, correct) || typeof r.missed !== 'boolean') throw Error('Invalid question history.')
  return {attempts, correct, run, missed: r.missed && run < 2,
    lastTurn: count(r.lastTurn), due: r.due === null ? null : count(r.due)}
}

export function restore(raw: string, bank: Map<string, Question>): LearningState {
  const data = object(JSON.parse(raw))
  if (data.version !== 2) throw Error('Unknown study save version.')
  const state = initialState()
  state.mode = data.mode === 'exam' ? 'exam' : 'practice'
  state.theme = data.theme === 'dark' ? 'dark' : 'light'
  state.filter = validFilter(data.filter) ? data.filter : 'all'
  for (const [id, value] of Object.entries(object(data.records))) {
    if (!bank.has(id)) continue
    const row = restoreHistory(value)
    state.records[id] = row
    state.totalCorrect += row.correct
    state.turn += row.attempts
  }
  state.streak = Math.min(count(data.streak), state.totalCorrect)
  // A changed or unavailable bank item only invalidates the open card or exam.
  if (data.practice) {
    try { state.practice = readCard(data.practice, bank) } catch { /* Deal a fresh card. */ }
  }
  if (data.exam) {
    try { state.exam = readExam(data.exam, bank) } catch { /* Keep lifetime progress. */ }
  }
  return state
}

export function migrateLegacy(raw: string, bank: Map<string, Question>): LearningState {
  const data = object(JSON.parse(raw))
  if (data.version !== 1) throw Error('Unknown legacy save version.')
  const state = initialState()
  for (const [id, value] of Object.entries(object(data.records))) {
    if (!bank.has(id)) continue
    const old = object(value)
    const attempts = count(old.attempts)
    if (!attempts) continue
    const correct = Math.min(count(old.correct), attempts)
    const incorrect = count(old.incorrect)
    // The old distinct-round count is a lower bound on the consecutive run.
    // If every scored attempt was correct, its exact run is already known.
    const consecutive = incorrect ? Math.max(1, count(old.distinctCorrect)) : correct
    const run = old.lastResult === true ? Math.min(2, correct, consecutive) : 0
    state.records[id] = {attempts, correct, run, missed: incorrect > 0 && run < 2, lastTurn: 0, due: null}
    state.turn += attempts
    state.totalCorrect += correct
  }
  state.streak = Math.min(count(data.combo), state.totalCorrect)
  if (data.session) {
    // Selections in the old sessions already used the stable question/option IDs.
    // The old bank could also include bonus rows outside the reviewer's scope.
    try {
      const session = object(data.session)
      if (!Array.isArray(session.items)) return state
      const cards = session.items.map(value => {
        const item = object(value)
        return {id: item.questionId, submitted: item.submitted, result: item.correct, selection: item.selection}
      })
      if (session.format === 'exam') {
        state.exam = readExam({...session, items: cards, reviewIndex: null}, bank)
        state.mode = 'exam'
      } else if (!session.finished) state.practice = readCard(cards[count(session.cursor)], bank)
    } catch { /* Preserve history if the previous round used a different pool. */ }
  }
  return state
}
