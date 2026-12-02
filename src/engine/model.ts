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
