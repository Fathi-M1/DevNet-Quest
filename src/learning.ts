import type { Question } from './engine/model.ts'
import { scoreAnswer } from './learning-scoring.ts'
import { completeSelection, emptyHistory, initialState, LEARNING_KEY, LEGACY_KEY, makeCard, migrateLegacy, restore, validFilter } from './learning-store.ts'
import type { Card, LearningState } from './learning-store.ts'

export { LEARNING_KEY } from './learning-store.ts'
export type { Card, Exam, LearningState } from './learning-store.ts'

type Store = Pick<Storage, 'getItem' | 'setItem'>
type ModuleInfo = {id?: string; number?: number; title: string}

export class Learning {
  readonly questions: Question[]
  readonly byId: Map<string, Question>
  private moduleIds: Map<string, string>
  private storage: Store | null = null
  private saved: string | null = null
  private random: () => number
  state: LearningState = initialState()
  storageWarning = ''

  constructor(questions: Question[], modules: ModuleInfo[], storage?: Store | null, random = Math.random) {
    this.questions = questions
    this.byId = new Map(questions.map(q => [q.id, q]))
    this.moduleIds = new Map(modules.map(m => [m.title, m.number === undefined ? String(m.id).toLowerCase() : 'm' + m.number]))
    this.random = random
    try {
      this.storage = storage === undefined && typeof window !== 'undefined' ? window.localStorage : storage ?? null
      this.saved = this.storage?.getItem(LEARNING_KEY) ?? null
      if (this.saved !== null) this.state = restore(this.saved, this.byId)
      else {
        const legacy = this.storage?.getItem(LEGACY_KEY)
        if (legacy) this.state = migrateLegacy(legacy, this.byId)
      }
    } catch {
      this.storageWarning = 'Saved progress could not be read. This session is available in memory.'
      this.storage = null
    }
    const needsCard = !this.state.practice && this.pool().length > 0
    if (needsCard) this.deal()
    if (this.saved === null || needsCard) this.persist()
  }

  private persist() {
    if (!this.storage) return
    const next = JSON.stringify(this.state)
    if (next === this.saved) return
    try {
      if (this.reload()) return
      if (!this.storage) return
      this.storage.setItem(LEARNING_KEY, next)
      this.saved = next
    } catch {
      this.storageWarning = 'This browser could not save progress. Keep this tab open to continue your session.'
    }
  }

  // Return true if another tab replaced the saved card. A click for the previous
  // card must never grade the replacement.
  reload(): boolean {
    if (!this.storage) return false
    try {
      const latest = this.storage.getItem(LEARNING_KEY)
      if (latest === this.saved) return false
      this.state = latest === null ? initialState() : restore(latest, this.byId)
      this.saved = latest
      if (!this.state.practice) this.deal()
      return true
    } catch {
      this.storageWarning = 'Saved progress could not be read. This session is available in memory.'
      this.storage = null
      return false
    }
  }

  moduleId(q: Question): string {
    return this.moduleIds.get(q.module) ?? 'unmapped'
  }

  pool(filter = this.state.filter): Question[] {
    if (filter === 'all') return this.questions
    if (filter === 'missed') return this.questions.filter(q => this.state.records[q.id]?.missed)
    return this.questions.filter(q => this.moduleId(q) === filter)
  }

  counts(filter = 'all') {
    const pool = this.pool(filter)
    let unseen = 0, mastered = 0
    for (const q of pool) {
      const record = this.state.records[q.id]
      if (!record?.attempts) unseen++
      else if (record.run === 2) mastered++
    }
    return {total: pool.length, unseen, mastered, familiar: pool.length - unseen - mastered}
  }

  get card(): Card | null {
    if (this.state.mode === 'practice') return this.state.practice
    const exam = this.state.exam
    if (!exam) return null
    if (!exam.finished) return exam.items[exam.cursor]
    return exam.reviewIndex === null ? null : exam.items.filter(item => item.result === false)[exam.reviewIndex] ?? null
  }

  get question(): Question | null {
    const item = this.card
    return item ? this.byId.get(item.id) ?? null : null
  }

  get canSubmit(): boolean {
    const q = this.question, item = this.card
    return !!q && !!item && !item.submitted && completeSelection(item, q)
  }

  get summary() {
    const exam = this.state.exam
    if (!exam?.finished) return null
    const missed = exam.items.filter(item => item.result === false).map(item => item.id)
    const correct = exam.items.filter(item => item.result === true).length
    return {total: exam.items.length, correct, scored: correct + missed.length, missed}
  }

  private deal() {
    const pool = this.pool()
    if (!pool.length) {
      this.state.practice = null
      return
    }
    const {records, turn} = this.state
    const gap = Math.min(3, pool.length - 1)
    const eligible = pool.filter(q => !records[q.id]?.lastTurn || turn - records[q.id].lastTurn >= gap)
    let candidates: Question[]
    if (eligible.length) {
      const due = eligible.filter(q => {
        const time = records[q.id]?.due
        return time != null && time <= turn
      })
      if (due.length) {
        const earliest = Math.min(...due.map(q => records[q.id].due!))
        candidates = due.filter(q => records[q.id].due === earliest)
      } else {
        const unseen = eligible.filter(q => !records[q.id]?.attempts)
        const familiar = eligible.filter(q => records[q.id]?.attempts && records[q.id].run < 2)
        // Mix first encounters with second passes so mastery advances throughout a large bank.
        if (unseen.length && (!familiar.length || this.random() < 0.65)) candidates = unseen
        else candidates = familiar.length ? familiar : eligible
      }
    } else {
      const oldest = Math.min(...pool.map(q => records[q.id].lastTurn))
      candidates = pool.filter(q => records[q.id].lastTurn === oldest)
    }
    const pick = candidates[Math.floor(this.random() * candidates.length)]
    this.state.practice = makeCard(pick)
  }

  private grade(card: Card, q: Question) {
    if (card.submitted) return
    card.result = scoreAnswer(q, card.selection)
    card.submitted = true
    const history = this.state.records[q.id] ??= emptyHistory()
    history.attempts++
    history.lastTurn = ++this.state.turn
    history.due = null
    if (card.result === null) return
    if (card.result) {
      history.correct++
      history.run = Math.min(2, history.run + 1)
      if (history.run === 2) history.missed = false
      this.state.streak++
      this.state.totalCorrect++
    } else {
      history.run = 0
      history.missed = true
      history.due = this.state.turn + 3
      this.state.streak = 0
    }
  }

  setFilter(filter: string) {
    if (!validFilter(filter) || this.reload() || filter === this.state.filter) return
    this.state.filter = filter
    this.deal()
    this.persist()
  }

  setTheme(theme: 'light' | 'dark') {
    if (this.reload()) return
    this.state.theme = theme
    this.persist()
  }

  setMode(mode: 'practice' | 'exam') {
    if (this.reload()) return
    this.state.mode = mode
    if (mode === 'practice' && (!this.card || (!this.card.submitted && !this.pool().some(q => q.id === this.card!.id)))) this.deal()
    this.persist()
  }

  select(optionId: string, matchRow?: number) {
    if (this.reload()) return
    const q = this.question, card = this.card
    if (!q || !card || card.submitted || !q.options.some(o => o.id === optionId)) return
    if (q.type === 'match') {
      if (matchRow === undefined || !Number.isInteger(matchRow) || matchRow < 0 || matchRow >= card.selection.length) return
      card.selection[matchRow] = optionId
    } else if (q.type === 'multiple' || q.type === 'order') {
      card.selection = card.selection.includes(optionId) ? card.selection.filter(id => id !== optionId) : [...card.selection, optionId]
    } else {
      card.selection = [optionId]
      if (this.state.mode === 'practice') this.grade(card, q)
    }
    this.persist()
  }

  submit() {
    if (this.reload() || this.state.mode !== 'practice' || !this.canSubmit) return
    this.grade(this.card!, this.question!)
    this.persist()
  }

  startExam(n: number) {
    if (this.reload()) return
    const pool = this.pool().slice()
    if (!Number.isSafeInteger(n) || n < 1 || n > pool.length) {
      throw Error(`Choose a whole number from 1 to ${pool.length} for this question pool.`)
    }
    if (this.state.exam && !this.state.exam.finished) return
    for (let i = 0; i < n; i++) {
      const j = i + Math.floor(this.random() * (pool.length - i))
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }
    this.state.exam = {items: pool.slice(0, n).map(makeCard), cursor: 0, finished: false, reviewIndex: null}
    this.state.mode = 'exam'
    this.persist()
  }

  newExam() {
    if (this.reload() || (this.state.exam && !this.state.exam.finished)) return
    this.state.mode = 'exam'
    this.state.exam = null
    this.persist()
  }

  next() {
    if (this.reload()) return
    if (this.state.mode === 'practice') {
      if (!this.card?.submitted) return
      this.deal()
    } else {
      const exam = this.state.exam
      if (!exam) return
      if (exam.finished) {
        if (exam.reviewIndex === null) return
        exam.reviewIndex++
        if (exam.reviewIndex >= this.summary!.missed.length) exam.reviewIndex = null
      } else if (!this.canSubmit) return
      else if (exam.cursor < exam.items.length - 1) exam.cursor++
      else {
        for (const item of exam.items) this.grade(item, this.byId.get(item.id)!)
        exam.finished = true
        const pausedId = this.state.practice?.id
        if (!pausedId || exam.items.some(item => item.id === pausedId)) this.deal()
      }
    }
    this.persist()
  }

  startReview() {
    if (this.reload() || !this.summary?.missed.length) return
    this.state.mode = 'exam'
    this.state.exam!.reviewIndex = 0
    this.persist()
  }

  closeReview() {
    if (this.reload() || !this.state.exam?.finished) return
    this.state.exam.reviewIndex = null
    this.persist()
  }
}
