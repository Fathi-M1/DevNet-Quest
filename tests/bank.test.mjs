import test from 'node:test'
import assert from 'node:assert/strict'
import { parseBank, parseBankDocument } from '../src/engine/bank.ts'

function row(id, fields = {}) {
  return {
    id, sourceId: id, sourcePath: 'fixture', bank: 'original', type: 'single',
    module: 'Test module', topic: 'Test topic', prompt: 'Sample ' + id,
    options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }, { id: 'c', text: 'C' }],
    correctOptionIds: ['a'], ...fields,
  }
}

test('bank preserves source whitespace, duplicate occurrences and safe images', () => {
  const original = row('fixed', {
    prompt: '  <b>\n\tx</b>  ', exhibit: 'x\n    y', correctOptionIds: null, duplicateGroup: 'g',
  })
  const [first, second] = parseBank({ questions: [original, { ...original, id: 'other' }] })
  assert.equal(first.prompt, original.prompt)
  assert.equal(first.exhibit, original.exhibit)
  assert.equal(first.duplicateGroup, second.duplicateGroup)
  assert.throws(() => parseBank([original, original]), /Duplicate/)
  assert.throws(() => parseBank([row('__proto__')]), /ID/)
  assert.throws(() => parseBank([row('x', { correctOptionIds: ['z'] })]), /keys/)
  for (const path of ['https://example.org/a.png', '//example.org/b.png', 'foo/../other.png', 'data:text/html;base64,AAA=', 'javascript:alert(1)']) {
    assert.throws(() => parseBank([row('x', { assets: [path] })]), /local relative/)
  }
  assert.equal(parseBank([row('x', { assets: ['data:image/png;base64,QQ=='] })])[0].assets.length, 1)
})

test('position-dependent options retain their source ordering', () => {
  for (const text of ['Both A and B', 'All of the above', 'The previous option']) {
    const question = row('positional', { shuffleSafe: true })
    question.options[2].text = text
    assert.equal(parseBank([question])[0].shuffleSafe, false)
  }
})

test('bank round-trips occurrences, sources, disputed keys and answer-only exhibits', () => {
  const record = row('q', {
    courseCitation: 'Course p. 8', assetNote: 'Prompt diagram unavailable.', answerAssetNote: 'Answer diagram unavailable.',
    answerAssets: ['answer.png'], sourceModule: 'Source module', mappingBasis: 'Slide heading',
    sources: [{ source: 'assessment.html', number: 'F5-24', assessment: 'Final' }],
    sourceKeyNotes: ['An earlier key differed.'], disputed: true, disputeNote: 'A retained key is under review.',
  })
  const source = { repository: 'source', commit: 'verified' }
  const occurrences = [{ status: 'needs-review', questionId: null }]
  const bank = parseBankDocument({ source, occurrences, questions: [record], assessmentBanks: [{ label: 'Final' }] })
  const reloaded = parseBankDocument(JSON.stringify(bank))
  assert.deepEqual(reloaded, bank)
  assert.deepEqual(reloaded.occurrences, occurrences)
  assert.deepEqual(reloaded.source, source)
  for (const [key, value] of Object.entries(record)) {
    if (key !== 'options') assert.deepEqual(reloaded.questions[0][key], value)
  }
  const former = parseBank([row('old', { assetNote: 'The source answer image is unavailable in this copy.' })])[0]
  assert.equal(former.assetNote, undefined)
  assert.match(former.answerAssetNote, /answer image/)
  assert.throws(() => parseBank({ version: 2, questions: [record] }), /version/)
})
