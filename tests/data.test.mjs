import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { parseBank, verified } from '../src/engine/bank.ts'

const file = name => new URL(`../${name}`, import.meta.url)
const read = name => JSON.parse(readFileSync(file(name), 'utf8'))
const audit = read('data-audit.json')
const privateBank = file('local-data/questions.json')
const recovered = '.qa/upstream/'
const pinned = '254d3202eff7bb7cf8b4ba0fba59ace304d9cee5'

test('the public module atlas indexes the eight supplied course decks', () => {
  const atlas = read('public/data/modules.json')
  assert.deepEqual(atlas.map(m => m.id), Array.from({length: 8}, (_, i) => `m${i + 1}`))
  assert.equal(atlas.reduce((n, m) => n + m.pages, 0), 616)
  for (const m of atlas) {
    assert.ok(m.title && m.path.endsWith('.pdf') && m.topics.length >= 2)
    assert.ok(m.topics.every((t, i) => t.page > (m.topics[i - 1]?.page ?? 0) && t.page <= m.pages))
  }
})

test('audit accounts separately for playable records and all assessment appearances', () => {
  const {original, bonus, playable} = audit.totals
  assert.equal(original + bonus, playable)
  assert.equal(Object.values(audit.byType).reduce((sum, n) => sum + n, 0), playable)
  const appearances = audit.assessmentAppearances
  assert.equal(appearances.added + appearances['existing-devnet'] + appearances['duplicate-assessment'] +
    appearances['needs-review'], appearances.sourceOccurrences)
  if (audit.source.commit === pinned) {
    assert.deepEqual([original, bonus, appearances.sourceOccurrences], [421, 157, 392])
    assert.deepEqual(audit.upstreamConflicts.toSorted((a, b) => a - b), [124, 160, 336, 352])
  }
})

test('all 421 original IDs have primary placements in the eight official modules', () => {
  const modules = new Set(read('public/data/modules.json').map(m => m.title))
  const {mapping} = read('public/data/reviewer-index.json')
  const originals = Object.entries(mapping).filter(([, q]) => q.bank === 'original')
  assert.deepEqual(originals.map(([id]) => Number(id)), Array.from({length:421}, (_, i) => i + 1))
  assert.ok(originals.every(([,q]) => modules.has(q.module)))
  const mixed = originals.filter(([,q]) => q.mappingBasis === 'reviewed primary module')
  assert.equal(mixed.length,206)
  assert.ok(mixed.every(([,q]) => q.mappingNote && /section [1-8]\.\d+/.test(q.courseCitation)))
})

test('private bank loads with unique stable IDs, valid keys, accessible text and ledger references',
  {skip: !existsSync(privateBank)}, () => {
    const data = read('local-data/questions.json')
    const questions = parseBank(data)
    assert.equal(questions.length, audit.totals.playable)
    const numericIds = new Set(questions.map(q => Number(q.sourceId)))
    assert.equal(numericIds.size, questions.length)
    for (const q of questions) {
      assert.equal(q.id, `${q.bank}-${q.sourceId}`)
      assert.ok(q.prompt.length || q.assets.length)
      assert.ok(q.correctOptionIds === null || q.correctOptionIds.every(k => q.options.some(o => o.id === k)))
    }
    for (const bank of ['original', 'bonus']) {
      const rows = questions.filter(q => q.bank === bank)
      assert.equal(rows.length, audit.totals[bank])
      assert.equal(rows.filter(verified).length, audit.verifiedEligible[bank])
    }
    assert.equal(data.occurrences.length, audit.assessmentAppearances.sourceOccurrences)
    assert.equal(new Set(data.occurrences.map(o => o.occurrenceId)).size, data.occurrences.length)
    assert.ok(data.occurrences.every(o => o.occurrenceId.startsWith('appearance-')))
    assert.ok(data.occurrences.every(o => o.status === 'needs-review' || numericIds.has(o.questionId)))
    for (const [group, ids] of Object.entries(audit.duplicates)) {
      assert.equal(ids.length, questions.filter(q => q.duplicateGroup === group).length)
    }
  })

test('recovery matches upstream bonus blob IDs and preserves all source choices, exhibits and answer mappings',
  {skip: !existsSync(privateBank) || !existsSync(file(recovered + 'raw-original.json')) || audit.source.commit !== pinned}, () => {
    for (const [name, expected] of Object.entries({
      'assessments.json': '32a5574', 'import-report.json': '3d34f99'
    })) {
      const bytes = Buffer.from(readFileSync(file(recovered + 'question-banks/' + name), 'utf8').replace(/\r\n/g, '\n'))
      const blob = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')
      assert.equal(blob.slice(0, expected.length), expected)
    }
    const original = read(recovered + 'raw-original.json')
    const bonus = read(recovered + 'question-banks/assessments.json').questions
    const normalized = parseBank(read('local-data/questions.json'))
    assert.deepEqual(normalized.map(r => Number(r.sourceId)), original.concat(bonus).map(r => r.id))
    const byId = new Map(normalized.map(q => [Number(q.sourceId), q]))
    for (const source of original.concat(bonus)) {
      const q = byId.get(source.id)
      assert.equal(q.prompt, source.q)
      assert.equal(q.exhibit, source.exhibit)
      assert.equal(q.explanation || '', source.explanation || '')
      const rightLabels = q.correctOptionIds?.map(k => q.options.find(o => o.id === k).text)
      if (source.type === 'match') {
        assert.deepEqual(q.matchPrompts, source.pairs.map(p => p.left))
        assert.deepEqual(rightLabels, source.pairs.map(p => p.right))
        assert.ok((source.distractors || []).every(d => q.options.some(o => o.text === d)))
      } else {
        assert.deepEqual(q.options.map(o => o.text), source.options)
        assert.deepEqual(rightLabels, source.answer?.map(i => source.options[i]))
      }
    }
  })
