import type { AssessmentSource, BankDocument, Option, Question } from './model.ts'

export function object(value: unknown, field: string): Record<string, unknown> {
  if (!value || Array.isArray(value) || typeof value !== 'object') throw Error(`${field} must be an object.`)
  return value as Record<string, unknown>
}
export function list(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) throw Error(`${field} must be a list.`)
  return value
}
export function text(value: unknown, field: string, empty = false): string {
  if (typeof value !== 'string' || (!empty && !value.trim())) throw Error(`${field} must contain text.`)
  return value
}
export function id(value: unknown, field: string): string {
  const result = text(value, field)
  if (Object.hasOwn(Object.prototype, result) || result === 'prototype' || /[\x00-\x1f]/.test(result)) {
    throw Error(`Invalid ID for ${field}.`)
  }
  return result
}
export function flag(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') throw Error(`${field} must be true or false.`)
  return value
}
export function choice<T extends string>(value: unknown, allowed: readonly T[], field: string): T {
  if (!allowed.includes(value as T)) throw Error(`Invalid ${field}; expected ${allowed.join(', ')}.`)
  return value as T
}
export function ids(value: unknown, field: string): string[] {
  return unique(list(value, field).map(v => id(v, field)), field)
}
export function unique<T>(values: T[], field: string): T[] {
  if (new Set(values).size !== values.length) throw Error(`Duplicate ${field}.`)
  return values
}
function optionalText(value: unknown, field: string): string | null {
  return value == null ? null : text(value, field, true)
}
function assessmentSource(value: unknown, field: string): AssessmentSource {
  const ref = object(value, field)
  const number = typeof ref.number === 'number' && Number.isSafeInteger(ref.number) ? ref.number : text(ref.number, field)
  return { source: text(ref.source, field), number, assessment: text(ref.assessment, field) }
}
function asset(value: unknown, field: string): string {
  const path = text(value, field)
  if (/^data:image\/(?:png|jpeg|gif|webp|avif);base64,[a-zA-Z0-9+/]+=*$/i.test(path)) return path
  let decoded: string
  try { decoded = decodeURIComponent(path) } catch { throw Error(`Invalid asset path at ${field}.`) }
  if (path !== path.trim() || /[\x00-\x1f\\:#?%]/.test(decoded) || /^\//.test(decoded) || decoded.split('/').includes('..')) {
    throw Error(`${field} needs a local relative path or embedded raster image.`)
  }
  return path
}
function positionSensitive(prompt: string, options: Option[]): boolean {
  const contents = [prompt, ...options.map(option => option.text)]
  return contents.some(value =>
    /\b(?:all|none|both|any) (?:of )?(?:the )?(?:above|below|preceding|following answers)\b/i.test(value) ||
    /\b(?:options?|choices?|answers?)\s+[a-i1-9]\b/i.test(value) ||
    /\b(?:[A-I1-9]\s*(?:,\s*[A-I1-9]\s*)*,?\s*(?:and|or|&)\s*[A-I1-9])\b/.test(value) ||
    /\b(?:first|second|third|fourth|last|previous|next)\s+(?:choice|option|answer)s?\b/i.test(value))
}
function parseQuestion(raw: unknown, index: number): Question {
  const label = `Question ${index + 1}`
  const q = object(raw, label)
  const questionId = id(q.id, `${label} ID`)
  const field = (name: string) => `${label} (${questionId}) ${name}`
  const type = choice(q.type, ['single', 'multiple', 'true-false', 'order', 'match'] as const, field('type'))
  const assets = list(q.assets ?? [], field('assets')).map(v => asset(v, field('asset')))
  const options: Option[] = list(q.options, field('options')).map(rawOption => {
    const o = object(rawOption, field('option'))
    const optionAsset = o.asset == null ? undefined : asset(o.asset, field('option asset'))
    return { id: id(o.id, field('option ID')), text: text(o.text, field('option text'), !!optionAsset), asset: optionAsset,
      rationale: optionalText(o.rationale, field('option rationale')) ?? undefined,
      rationaleSource: optionalText(o.rationaleSource, field('option rationale source')) ?? undefined }
  })
  const optionIds = unique(options.map(o => o.id), field('option ID'))
  if (options.length < 2) throw Error(`${label} needs at least two options.`)
  const matchPrompts = type === 'match' ? list(q.matchPrompts, field('matching prompts')).map(v => text(v, field('matching prompt'))) : undefined
  if (matchPrompts && !matchPrompts.length) throw Error(`${label} needs matching prompts.`)
  const correctOptionIds = q.correctOptionIds === null ? null :
    type === 'match' ? list(q.correctOptionIds, field('correct keys')).map(v => id(v, field('correct key'))) : ids(q.correctOptionIds, field('correct keys'))
  if (correctOptionIds && (
    !correctOptionIds.length || correctOptionIds.some(key => !optionIds.includes(key)) ||
    (['single', 'true-false'].includes(type) && correctOptionIds.length !== 1) ||
    (type === 'match' && correctOptionIds.length !== matchPrompts!.length) ||
    (type === 'order' && correctOptionIds.length !== options.length)
  )) throw Error(`${field('correct keys')} do not match its options and type.`)
  if (type === 'true-false' && options.length !== 2) throw Error(`${label} needs two true/false options.`)
  const prompt = text(q.prompt, field('prompt'), !!assets.length)
  const note = optionalText(q.assetNote, field('asset note')) ?? undefined
  // Early portable exports used the same field for missing prompt and answer diagrams.
  const oldAnswerNote = note === 'The source answer image is unavailable in this copy.' ? note : undefined
  return {
    id: questionId, sourceId: id(q.sourceId, field('sourceId')), sourcePath: text(q.sourcePath, field('sourcePath')),
    bank: choice(q.bank, ['original', 'bonus'] as const, field('bank')), module: text(q.module, field('module')),
    topic: text(q.topic, field('topic')), type, prompt,
    options, correctOptionIds, assets, matchPrompts,
    exhibit: optionalText(q.exhibit, field('exhibit')) ?? undefined,
    answerAssets: list(q.answerAssets ?? [], field('answer images')).map(v => asset(v, field('answer image'))),
    courseCitation: optionalText(q.courseCitation, field('course reading')) ?? undefined,
    assetNote: oldAnswerNote ? undefined : note,
    answerAssetNote: optionalText(q.answerAssetNote, field('answer asset note')) ?? oldAnswerNote,
    sourceModule: optionalText(q.sourceModule, field('source module')) ?? undefined,
    mappingBasis: optionalText(q.mappingBasis, field('mapping basis')) ?? undefined,
    mappingNote: optionalText(q.mappingNote, field('mapping note')) ?? undefined,
    sourceKeyNotes: q.sourceKeyNotes == null ? undefined : list(q.sourceKeyNotes, field('source key notes')).map(v => text(v, field('source key note'))),
    sources: q.sources == null ? undefined : list(q.sources, field('sources')).map(v => assessmentSource(v, field('assessment source'))),
    explanation: optionalText(q.explanation, field('explanation')),
    explanationSource: optionalText(q.explanationSource, field('explanationSource')),
    duplicateGroup: optionalText(q.duplicateGroup, field('duplicateGroup')),
    disputed: flag(q.disputed ?? false, field('disputed')), disputeNote: optionalText(q.disputeNote, field('disputeNote')),
    shuffleSafe: flag(q.shuffleSafe ?? false, field('shuffleSafe')) && !positionSensitive(prompt, options)
  }
}
export function parseBank(raw: unknown): Question[] {
  return parseBankDocument(raw).questions
}
export function parseBankDocument(raw: unknown): BankDocument {
  const data = typeof raw === 'string' ? JSON.parse(raw) : raw
  const document = Array.isArray(data) ? { questions: data } : object(data, 'Bank')
  if (document.version !== undefined && document.version !== 1) throw Error('Unsupported question bank version. Expected version 1.')
  const rows = list(document.questions, 'questions')
  const questions = rows.map(parseQuestion)
  unique(questions.map(q => q.id), 'question ID')
  // The occurrence ledger includes assessment appearances that have no playable key.
  // Keep it intact alongside the playable records when storing a portable bank.
  return {
    version: 1, questions,
    source: document.source == null ? undefined : object(document.source, 'source metadata'),
    occurrences: document.occurrences == null ? undefined : list(document.occurrences, 'source occurrences'),
    assessmentBanks: document.assessmentBanks == null ? undefined : list(document.assessmentBanks, 'assessment banks')
  }
}
export function verified(q: Question): boolean {
  return !q.disputed && q.correctOptionIds !== null
}
