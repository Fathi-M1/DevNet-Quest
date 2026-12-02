import { list, object, parseBankDocument, text } from './engine/bank.ts'
import type { Bank, BankDocument } from './engine/model.ts'

export const REVIEWER_COMMIT = '254d3202eff7bb7cf8b4ba0fba59ace304d9cee5'
export const REVIEWER_EXHIBIT_URL = 'https://itexamanswers.net/wp-content/uploads/2021/02/2021-09-15_170110.jpg'
const repository = 'https://github.com/itsriffchan/devnet-finals-reviewer'
const arrays = ['QUESTIONS', 'PRACTICE_QUESTIONS', 'MODULE_QUIZ_QUESTIONS', 'MODULE_EXAM_QUESTIONS']
const override = /EMBEDDED_IMAGES\["318"\]\s*=\s*\{\s*exhibit\s*:\s*"([^"]+)"\s*\}\s*;/
type Row = Record<string, unknown>

/** Isolate a JSON-compatible literal. The surrounding page is never parsed into a live DOM. */
function literal(page: string, name: string, opener: '[' | '{'): unknown {
  const declaration = new RegExp('\\b(?:const|let|var)\\s+' + name + '\\s*=\\s*').exec(page)
  if (!declaration) throw Error(`The reviewer is missing its ${name} declaration.`)
  const start = declaration.index + declaration[0].length
  if (page[start] !== opener) throw Error(`Invalid reviewer declaration ${name}.`)
  let depth = 0, quoted = false
  for (let i = start; i < page.length; i++) {
    const c = page[i]
    if (quoted) {
      if (c === '\\') i++
      else if (c === '"') quoted = false
      continue
    }
    if (c === '"') quoted = true
    else if (c === '[' || c === '{') depth++
    else if (c === ']' || c === '}') {
      if (--depth !== 0) continue
      let after = i + 1
      while (after < page.length && /\s/.test(page[after])) after++
      if (page[after] !== ';') throw Error(`Unexpected expression in reviewer data ${name}.`)
      const json = page.slice(start, i + 1)
      try { return JSON.parse(json) }
      catch {
        // A few original object literals have a trailing comma. Preserve commas inside strings.
        const cleaned = json.replace(/"(?:\\[\s\S]|[^"\\])*"|,(?=\s*[}\]])/g, part => part === ',' ? '' : part)
        return JSON.parse(cleaned)
      }
    }
  }
  throw Error(`Incomplete reviewer declaration ${name}.`)
}

function integer(v: unknown, label: string): number {
  if (typeof v !== 'number' || !Number.isSafeInteger(v)) throw Error(`Invalid ${label}.`)
  return v
}
function strings(v: unknown, label: string): string[] {
  return list(v, label).map(s => text(s, label))
}

function append(notes: Map<number, string[]>, target: number, note: string) {
  const existing = notes.get(target) ?? []
  if (!existing.includes(note)) existing.push(note)
  notes.set(target, existing)
}

async function occurrenceId(row: Row): Promise<string> {
  const source = text(row.source, 'assessment filename')
  const assessment = text(row.assessment, 'assessment name')
  const number = typeof row.number === 'number' ? String(integer(row.number, 'appearance number')) : text(row.number, 'appearance number')
  // Match the Python importer's UTF-8 json.dumps(..., ensure_ascii=False) representation.
  const identity = '[' + [source, assessment, number].map(s => JSON.stringify(s)).join(', ') + ']'
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity))
  const hex = Array.from(new Uint8Array(hash, 0, 8), b => b.toString(16).padStart(2, '0')).join('')
  return 'appearance-' + hex
}

async function readLedger(report: Row, owners: Map<number, Bank>, notes: Map<number, string[]>) {
  const rows = list(report.occurrences, 'assessment appearances')
  if (rows.length !== 392 || object(report.summary, 'assessment summary').sourceOccurrences !== rows.length) {
    throw Error('The pinned assessment ledger must contain 392 source appearances.')
  }
  const repeats = new Map<string, number>()
  const records = await Promise.all(rows.map(async input => {
    const row = object(input, 'assessment appearance')
    let canonicalId: string | null = null
    if (row.questionId != null) {
      const id = integer(row.questionId, 'canonical question ID')
      const bank = owners.get(id)
      if (!bank) throw Error('The assessment ledger references a missing question.')
      canonicalId = `${bank}-${id}`
      repeats.set(canonicalId, (repeats.get(canonicalId) ?? 0) + 1)
      if (row.answerConflict != null) {
        const conflict = object(row.answerConflict, 'answer disagreement')
        const source = strings(conflict.sourceAnswer, 'source answer').join(' / ')
        const retained = strings(conflict.retainedAnswer, 'retained answer').join(' / ')
        append(notes, id, `${row.assessment} #${row.number} gives “${source}”. The reviewer retains “${retained}”.`)
      }
      if (row.sourceNote && (bank === 'bonus' || row.answerConflict)) {
        append(notes, id, text(row.sourceNote, 'reviewer note'))
      }
    } else if (row.status !== 'needs-review') throw Error('Unresolved assessment reference.')
    return { ...row, occurrenceId: await occurrenceId(row), canonicalId, duplicateGroup: null as string | null }
  }))
  if (new Set(records.map(row => row.occurrenceId)).size !== records.length) throw Error('Duplicate appearance identity.')
  for (const row of records) {
    const id = row.canonicalId
    if (id && (id.startsWith('original-') || (repeats.get(id) ?? 0) > 1)) row.duplicateGroup = 'canonical-' + id
  }
  return records
}

function readChoices(row: Row) {
  if (row.type === 'match') {
    const pairs = list(row.pairs, 'matching pairs').map(pair => object(pair, 'matching pair'))
    const matchPrompts = pairs.map(p => text(p.left, 'matching prompt'))
    const right = pairs.map(p => text(p.right, 'matching choice'))
    const labels = [...new Set([...right, ...strings(row.distractors ?? [], 'matching distractors')])]
    return { type: 'match', labels, matchPrompts, correctOptionIds: right.map(s => 'o' + (labels.indexOf(s) + 1)) }
  }
  if (row.type !== 'single' && row.type !== 'multi') throw Error('Unrecognized reviewer question type.')
  const labels = strings(row.options, 'reviewer options')
  const isBoolean = labels.length === 2 && labels.map(s => s.trim().toLowerCase()).sort().join('|') === 'false|true'
  const type = row.type === 'multi' ? 'multiple' : isBoolean ? 'true-false' : 'single'
  const answers = row.answer == null ? [] : list(row.answer, 'reviewer answers')
  const correctOptionIds = answers.length ? answers.map(value => {
    const i = integer(value, 'answer index')
    if (i < 0 || i >= labels.length) throw Error('A reviewer answer index falls outside its original choices.')
    return 'o' + (i + 1)
  }) : null
  return { type, labels, matchPrompts: undefined, correctOptionIds }
}

function imageDictionary(html: string): Row {
  const images = object(literal(html, 'EMBEDDED_IMAGES', '{'), 'image dictionary')
  const update = override.exec(html)
  if (update) {
    if (update[1] !== REVIEWER_EXHIBIT_URL) throw Error('The pinned reviewer exhibit address has changed.')
    images['318'] = { exhibit: REVIEWER_EXHIBIT_URL }
  }
  return images
}

function questionImages(value: unknown, overrides: Record<string, string>) {
  const assets: string[] = [], answerAssets: string[] = []
  let assetNote: string | undefined, answerAssetNote: string | undefined
  for (const [role, address] of Object.entries(object(value ?? {}, 'image entries'))) {
    if (role !== 'exhibit' && role !== 'answer') throw Error('Invalid reviewer image role.')
    const locator = text(address, 'image locator')
    const data = locator.startsWith('data:') ? locator : Object.hasOwn(overrides, locator) ? overrides[locator] : undefined
    if (data && /^data:image\/(?:png|jpeg|gif|webp|avif);base64,[A-Za-z0-9+/]+=*$/i.test(data)) {
      const target = role === 'exhibit' ? assets : answerAssets
      target.push(data)
    } else if (role === 'exhibit') assetNote = 'The source exhibit image is unavailable in this copy.'
    else answerAssetNote = 'The source answer image is unavailable in this copy.'
  }
  return { assets, answerAssets, assetNote, answerAssetNote }
}

/** Decode the three pinned source documents without executing source JavaScript or loading image URLs. */
export async function decodeReviewer(
  html: string, assessmentsInput: unknown, reportInput: unknown, indexInput: unknown,
  imageOverrides: Record<string, string> = {}
): Promise<BankDocument> {
  const index = object(indexInput, 'course classification index')
  if (index.version !== 1 || index.commit !== REVIEWER_COMMIT) throw Error('The course index targets a different reviewer revision.')
  const mapping = object(index.mapping, 'question classifications')
  const assessments = object(assessmentsInput, 'assessment bank')
  const report = object(reportInput, 'assessment report')
  if (assessments.schemaVersion !== 1 || report.schemaVersion !== 1) throw Error('Unsupported assessment schema.')
  const originals = arrays.flatMap(name => list(literal(html, name, '['), name))
  const bonus = list(assessments.questions, 'assessment questions')
  if (originals.length !== 421 || bonus.length !== 157 || Object.keys(mapping).length !== 578) {
    throw Error('The pinned reviewer must contain 421 original and 157 bonus questions.')
  }
  const owners = new Map<number, Bank>()
  const source = [...originals, ...bonus].map((value, position) => {
    const row = object(value, 'reviewer question')
    const id = integer(row.id, 'reviewer ID')
    const bank = position < originals.length ? 'original' : 'bonus'
    if (!Object.hasOwn(mapping, String(id)) || owners.has(id)) throw Error('Unknown or duplicate reviewer ID.')
    const meta = object(mapping[String(id)], 'question classification')
    if (meta.bank !== bank) throw Error('Question bank and classification disagree.')
    owners.set(id, bank)
    return { row, id, bank, meta }
  })
  const assessmentBanks = list(assessments.banks, 'assessment banks')
  const members = assessmentBanks.flatMap(raw => list(object(raw, 'assessment category').questionIds, 'category IDs'))
  if (members.length !== bonus.length || new Set(members).size !== members.length ||
      members.some(id => owners.get(integer(id, 'bonus ID')) !== 'bonus')) throw Error('Bonus bank membership is incomplete.')
  const notes = new Map<number, string[]>()
  const occurrences = await readLedger(report, owners, notes)
  const images = imageDictionary(html)
  const questions = source.map(({ row, id, bank, meta }) => {
    const choices = readChoices(row)
    const diagrams = questionImages(images[String(id)], imageOverrides)
    const sourceModule = text(row.module, 'source module')
    if (typeof row.explanation === 'string' && /ITexams incorrectly identified/i.test(row.explanation)) {
      append(notes, id, 'The reviewer explanation records a disagreement with the earlier key.')
    }
    const sourceKeyNotes = notes.get(id) ?? []
    const flags = list(meta.flaggedSourceNotes, 'flagged source notes').map(n => {
      const note = sourceKeyNotes[integer(n, 'source note index')]
      if (!note) throw Error('A study classification references a missing source note.')
      return note
    })
    if (meta.reviewNote) flags.push(text(meta.reviewNote, 'course review note'))
    if (diagrams.assetNote) flags.push('Source exhibit image unavailable in this copy.')
    if (meta.conflictingDuplicate === true) flags.push('Duplicate source occurrences have different keys.')
    const path = bank === 'original' ? 'index.html' : 'question-banks/assessments.json'
    return {
      id: `${bank}-${id}`, sourceId: String(id), bank, sourceModule, sourcePath: `${path} · ${sourceModule} · ID ${id}`,
      module: meta.module, topic: meta.topic, courseCitation: meta.courseCitation, mappingBasis: meta.mappingBasis, mappingNote: meta.mappingNote,
      duplicateGroup: meta.duplicateGroup, shuffleSafe: meta.shuffleSafe, sources: row.sources ?? [], sourceKeyNotes,
      prompt: row.q, exhibit: row.exhibit, explanation: row.explanation || null,
      explanationSource: row.explanation ? 'Upstream reviewer' : null,
      type: choices.type, matchPrompts: choices.matchPrompts, correctOptionIds: choices.correctOptionIds,
      options: choices.labels.map((label, i) => ({ id: 'o' + (i + 1), text: label })),
      ...diagrams, disputed: flags.length > 0, disputeNote: flags.join(' ') || null
    }
  })
  return parseBankDocument({ version: 1, source: { repository, commit: REVIEWER_COMMIT,
    retrieval: 'pinned upstream import', paths: ['index.html', 'question-banks/assessments.json', 'question-banks/import-report.json'] },
    questions, occurrences, assessmentBanks })
}
