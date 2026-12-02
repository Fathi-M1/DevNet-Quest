import { choice, flag, id, ids, list, object, text, unique, verified } from './bank.ts'
import { scoreAnswer } from './game.ts'
import { newProgress } from './model.ts'
import type { Item, MockScore, Progress, Question, QuestionRecord, Session } from './model.ts'

export const PROGRESS_KEY = 'devnet-quest.progress.v1'

function integer(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw Error(`Invalid ${field} count.`)
  return value
}
function iso(value: unknown, field: string): string {
  const date = text(value, field)
  if (!/^\d{4}-\d{2}-\d{2}T/.test(date) || !Number.isFinite(Date.parse(date))) throw Error(`Invalid ${field} timestamp.`)
  return date
}
function result(value: unknown, field: string): boolean | null {
  return value === null ? null : flag(value, field)
}
function parseRecord(raw: unknown, q: Question): QuestionRecord {
  const r = object(raw, q.id)
  const record: QuestionRecord = {
    attempts: integer(r.attempts, 'attempts'), correct: integer(r.correct, 'correct'), incorrect: integer(r.incorrect, 'incorrect'),
    mastered: flag(r.mastered, 'mastered'), everMastered: flag(r.everMastered, 'everMastered'),
    distinctCorrect: integer(r.distinctCorrect, 'distinctCorrect'), bookmarked: flag(r.bookmarked, 'bookmarked'),
    recovered: flag(r.recovered, 'recovered'), lastResult: result(r.lastResult, 'lastResult'),
    lastAnswered: r.lastAnswered === null ? null : iso(r.lastAnswered, 'lastAnswered'),
    lastCreditedRound: r.lastCreditedRound === null ? null : id(r.lastCreditedRound, 'lastCreditedRound'),
    lastWrongRound: r.lastWrongRound === null ? null : id(r.lastWrongRound, 'lastWrongRound')
  }
  if (record.correct + record.incorrect > record.attempts || record.distinctCorrect > Math.min(3, record.correct) ||
    record.mastered !== (record.distinctCorrect === 3) || (record.mastered && !record.everMastered) ||
    !!record.lastAnswered !== !!record.attempts || (record.recovered && (!record.correct || !record.incorrect))) {
    throw Error(`Inconsistent answer history for ${q.id}.`)
  }
  // A source review can withdraw a question from the verified denominator.
  // Its historical scores, earned XP and first-mastery reward must survive.
  if (!verified(q) && record.distinctCorrect > 0) {
    record.distinctCorrect = 0
    record.mastered = false
    record.lastCreditedRound = null
  }
  return record
}
function parseSession(raw: unknown, questions: Map<string,Question>): Session | null {
  if (raw === null) return null
  const s = object(raw, 'session')
  const mode = choice(s.mode, ['campaign','endless','randomized','topic','bookmarked','unanswered','redemption','set','boss'] as const, 'mode')
  const format = choice(s.format, ['learning','exam'] as const, 'format')
  const poolIds = ids(s.poolIds, 'session pool IDs')
  if (poolIds.some(id => !questions.has(id))) throw Error('The session references questions missing from the current campaign.')
  const pool = new Set(poolIds)
  const finished = flag(s.finished, 'finished')
  const items: Item[] = list(s.items, 'session items').map(rawItem => {
    const item = object(rawItem, 'session item')
    const questionId = id(item.questionId, 'questionId')
    const q = questions.get(questionId)
    if (!q || !pool.has(questionId)) throw Error('A session question is missing from its pool.')
    const optionOrder = ids(item.optionOrder, 'option order')
    if (optionOrder.length !== q.options.length || !q.options.every(o => optionOrder.includes(o.id))) throw Error('Session option IDs differ from this bank.')
    if (!q.shuffleSafe && !q.options.every((o, i) => optionOrder[i] === o.id)) throw Error('A fixed-order question has reordered options.')
    const selection = q.type === 'match' ? list(item.selection, 'matching selections').map(value => text(value, 'matching response', true)) : ids(item.selection, 'selected options')
    if (selection.some(key => (q.type !== 'match' || key !== '') && !optionOrder.includes(key)) ||
      (q.type === 'match' && selection.length !== q.matchPrompts!.length) ||
      (['single', 'true-false'].includes(q.type) && selection.length > 1)) throw Error('Invalid saved selection.')
    const submitted = flag(item.submitted, 'submitted'), correct = result(item.correct, 'correct')
    const grade = submitted ? scoreAnswer(q, selection) : null
    // Earlier saves graded repeated matching labels by absolute row position.
    // Keep the recorded historical result when an equivalent permutation now passes.
    const historicalMatch = q.type === 'match' && correct === false && grade === true && q.correctOptionIds!.some((key, i) => selection[i] !== key)
    if ((format === 'exam' && submitted !== finished) || (correct !== grade && !historicalMatch)) {
      throw Error('The saved feedback differs from the session state or source key.')
    }
    return {questionId, optionOrder, selection, submitted, correct, retry: flag(item.retry, 'retry')}
  })
  const cursor = integer(s.cursor, 'session position')
  if (!items.length || cursor >= items.length || (mode === 'boss' && (format !== 'exam' || items.length !== 100)) ||
    (mode === 'endless' && format !== 'learning')) throw Error('Invalid session length, format or position.')
  if (format === 'exam') unique(items.map(item => item.questionId), 'exam question')
  return {id:id(s.id, 'session ID'), title:text(s.title, 'session title'), mode, format, list:flag(s.list, 'list'), items, cursor, finished, poolIds}
}
export function parseProgress(raw: unknown, questions: Question[]): Progress {
  const data = object(typeof raw === 'string' ? JSON.parse(raw) : raw, 'Progress')
  if (data.version !== 1) throw Error('Unsupported progress version. Expected version 1.')
  const progress = newProgress()
  progress.xp = integer(data.xp, 'XP')
  progress.combo = integer(data.combo, 'combo')
  progress.bestCombo = integer(data.bestCombo, 'best combo')
  if (progress.combo > progress.bestCombo) throw Error('Best combo cannot be smaller than the current combo.')
  progress.dailyDates = unique(list(data.dailyDates, 'daily dates').map(value => {
    const day = text(value, 'daily date'), date = new Date(day + 'T00:00:00.000Z')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) throw Error('Invalid calendar date.')
    return day
  }), 'daily date')
  const settings = object(data.settings, 'settings')
  const volume = settings.volume
  if (typeof volume !== 'number' || !Number.isFinite(volume) || volume < 0 || volume > 1) throw Error('Volume must be between 0 and 1.')
  progress.settings = {volume, muted:flag(settings.muted, 'muted'), reducedMotion:flag(settings.reducedMotion, 'reducedMotion')}
  const byId = new Map(questions.map(q => [q.id, q]))
  for (const [questionId, row] of Object.entries(object(data.records, 'records'))) {
    const q = byId.get(questionId)
    if (!q) throw Error(`Question ${questionId} is missing from the current campaign. This progress file belongs to a different question bank.`)
    progress.records[questionId] = parseRecord(row, q)
  }
  progress.mockScores = list(data.mockScores, 'mock scores').map((raw): MockScore => {
    const m = object(raw, 'mock score')
    const correct = integer(m.correct, 'mock correct'), scored = integer(m.scored, 'mock scored'), total = integer(m.total, 'mock total')
    if (total !== 100 || scored > total || correct > scored) throw Error('Invalid boss score.')
    return {correct, scored, total, sessionId:id(m.sessionId, 'mock ID'), date:iso(m.date, 'mock date')}
  })
  unique(progress.mockScores.map(m => m.sessionId), 'mock session')
  progress.session = parseSession(data.session, byId)
  return progress
}
type Store = Pick<Storage, 'getItem' | 'setItem'>
export function saveProgress(progress: Progress, storage: Store = localStorage): void {
  storage.setItem(PROGRESS_KEY, JSON.stringify(progress))
}
export function loadProgress(questions: Question[], storage: Store = localStorage): Progress {
  const json = storage.getItem(PROGRESS_KEY)
  return json === null ? newProgress() : parseProgress(json, questions)
}
