import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { parseBankDocument } from '../src/engine/bank.ts'
import { decodeReviewer, REVIEWER_COMMIT, REVIEWER_EXHIBIT_URL } from '../src/reviewer-decode.ts'

const url = path => new URL('../' + path, import.meta.url)
const json = path => JSON.parse(readFileSync(url(path), 'utf8'))
const index = json('public/data/reviewer-index.json')
const hasCapture = existsSync(url('.qa/upstream/raw-original.json')) && existsSync(url('local-data/questions.json'))
const pixel = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='

function recoveredFixture() {
  const source = json('.qa/upstream/raw-original.json')
  const names = ['QUESTIONS','PRACTICE_QUESTIONS','MODULE_QUIZ_QUESTIONS','MODULE_EXAM_QUESTIONS']
  const chunks = [source.slice(0,221), source.slice(221,320), source.slice(320,408), source.slice(408)]
  const declarations = names.map((name, i) =>
    `const ${name} = ${JSON.stringify(chunks[i], null, 2)};`)
  // A real source array includes trailing commas between its object members and closing braces.
  declarations[1] = declarations[1].replace('"module": "Practice Final"\n', '"module": "Practice Final",\n')
  const html = '<script>globalThis.outsideTheLiteral = true;\n' +
    `const EMBEDDED_IMAGES = ${JSON.stringify({1:{exhibit:pixel,answer:pixel}, 318:{exhibit:pixel}})};\n` +
    `EMBEDDED_IMAGES["318"] = { exhibit: "${REVIEWER_EXHIBIT_URL}" };\n` +
    declarations.join('\n') + '\n</script>'
  return {html, assessments:json('.qa/upstream/question-banks/assessments.json'),
    report:json('.qa/upstream/question-banks/import-report.json')}
}

test('public acquisition metadata contains no upstream question content or answer fields', () => {
  assert.equal(index.commit, REVIEWER_COMMIT)
  const allowed = new Set(['bank','module','topic','courseCitation','mappingBasis','duplicateGroup',
    'shuffleSafe','flaggedSourceNotes','reviewNote','conflictingDuplicate','mappingNote'])
  assert.equal(Object.keys(index.mapping).length, 578)
  for (const [id, metadata] of Object.entries(index.mapping)) {
    assert.ok(/^\d+$/.test(id))
    assert.ok(Object.keys(metadata).every(key => allowed.has(key)))
  }
})

test('decoder rejects stale classifications and nonliteral source declarations', async () => {
  await assert.rejects(decodeReviewer('', {}, {}, {...index,commit:'other'}), /different reviewer revision/)
  const zero = {schemaVersion:1}
  await assert.rejects(decodeReviewer('let QUESTIONS = [] || [];',zero,zero,index), /Unexpected expression/)
  await assert.rejects(decodeReviewer('let QUESTIONS = [window.alert(1)];',zero,zero,index), SyntaxError)
})

test('browser decoder preserves the complete local corpus and ledger with separately scoped prompt and answer diagrams',
  {skip:!hasCapture}, async () => {
    const {html,assessments,report} = recoveredFixture()
    const doc = await decodeReviewer(html,assessments,report,index)
    const local = parseBankDocument(json('local-data/questions.json'))
    assert.equal(doc.questions.length,578)
    assert.deepEqual(doc.occurrences,local.occurrences)
    assert.deepEqual(doc.assessmentBanks,local.assessmentBanks)
    const omitAssetFields = q => {
      const {assets,answerAssets,assetNote,answerAssetNote,...fields} = q
      return fields
    }
    assert.deepEqual(doc.questions.map(omitAssetFields),local.questions.map(omitAssetFields))
    assert.deepEqual(doc.questions[0].assets,[pixel])
    assert.deepEqual(doc.questions[0].answerAssets,[pixel])
    const missing = doc.questions.find(q => q.id === 'original-318')
    assert.ok(missing.disputed && missing.assetNote && missing.assets.length === 0)
    const cached = await decodeReviewer(html,assessments,report,index,{[REVIEWER_EXHIBIT_URL]:pixel})
    const restored = cached.questions.find(q => q.id === missing.id)
    assert.deepEqual(restored.assets,[pixel])
    assert.equal(restored.disputed,false)
    assert.equal(restored.assetNote,undefined)
    assert.equal(globalThis.outsideTheLiteral,undefined)
  })
