export type Bank = 'original' | 'bonus'
export type QuestionType = 'single' | 'multiple' | 'true-false' | 'order' | 'match'
export interface Option { id: string; text: string; asset?: string; rationale?: string; rationaleSource?: string }
export interface AssessmentSource { source: string; number: string | number; assessment: string }
export interface Question {
  id: string
  sourceId: string
  bank: Bank
  module: string
  topic: string
  type: QuestionType
  prompt: string
  matchPrompts?: string[]
  exhibit?: string
  answerAssets?: string[]
  courseCitation?: string
  assetNote?: string
  answerAssetNote?: string
  sourceModule?: string
  mappingBasis?: string
  mappingNote?: string
  sourceKeyNotes?: string[]
  sources?: AssessmentSource[]
  options: Option[]
  correctOptionIds: string[] | null
  assets: string[]
  explanation: string | null
  explanationSource: string | null
  sourcePath: string
  duplicateGroup: string | null
  disputed: boolean
  disputeNote: string | null
  shuffleSafe: boolean
}
export interface BankDocument {
  version: 1
  questions: Question[]
  source?: Record<string, unknown>
  occurrences?: unknown[]
  assessmentBanks?: unknown[]
}
export type Mode = 'campaign' | 'endless' | 'randomized' | 'topic' | 'bookmarked' | 'unanswered' | 'redemption' | 'set' | 'boss'
export type Format = 'learning' | 'exam'
export interface SessionOptions {
  mode: Mode
  format?: Format
  title?: string
  list?: boolean
  bank?: Bank
  topic?: string
  ids?: string[]
  count?: number
}
export interface Item {
  questionId: string
  optionOrder: string[]
  selection: string[]
  submitted: boolean
  correct: boolean | null
  retry: boolean
}
export interface Session {
  id: string
  mode: Mode
  format: Format
  title: string
  list: boolean
  items: Item[]
  cursor: number
  finished: boolean
  poolIds: string[]
}
export interface QuestionRecord {
  attempts: number
  correct: number
  incorrect: number
  mastered: boolean
  everMastered: boolean
  distinctCorrect: number
  lastCreditedRound: string | null
  lastWrongRound: string | null
  lastAnswered: string | null
  lastResult: boolean | null
  bookmarked: boolean
  recovered: boolean
}
export interface MockScore {
  sessionId: string
  date: string
  correct: number
  scored: number
  total: number
}
export interface Progress {
  version: 1
  xp: number
  combo: number
  bestCombo: number
  dailyDates: string[]
  records: Record<string, QuestionRecord>
  mockScores: MockScore[]
  settings: { muted: boolean; volume: number; reducedMotion: boolean }
  session: Session | null
}
export function newProgress(): Progress {
  return {
    version: 1, xp: 0, combo: 0, bestCombo: 0, dailyDates: [], records: Object.create(null),
    mockScores: [], settings: { muted: false, volume: 0.55, reducedMotion: false }, session: null
  }
}
export function blankRecord(): QuestionRecord {
  return {
    attempts: 0, correct: 0, incorrect: 0, mastered: false, everMastered: false, distinctCorrect: 0,
    lastCreditedRound: null, lastWrongRound: null, lastAnswered: null, lastResult: null,
    bookmarked: false, recovered: false
  }
}
export function localDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
