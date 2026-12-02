import test from 'node:test'
import assert from 'node:assert/strict'
import { Learning, LEARNING_KEY } from '../src/learning.ts'
import { LEGACY_KEY } from '../src/learning-store.ts'

const modules = [{number: 0, title: 'Orientation'}, {number: 1, title: 'Foundations'}, {number: 2, title: 'Design'}]
const options = ['a', 'b', 'c'].map(id => ({id, text: id}))
function bank(n) {
  return Array.from({length: n}, (_, i) => ({
    id: 'q' + i, module: modules[1 + i % 2].title, type: 'single', options, correctOptionIds: ['a']
  }))
}
function app(questions, storage = null, random = () => 0) {
  return new Learning(questions, modules, storage, random)
}
function memory() {
  const values = new Map()
  return {getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value)}
}

test('two consecutive correct answers master a card; a miss resets mastery and streak until recovered', () => {
  const study = app(bank(1))
  assert.deepEqual(study.counts(), {total: 1, unseen: 1, familiar: 0, mastered: 0})
  study.select('a')
  assert.equal(study.counts().familiar, 1)
  study.select('b')
  study.submit()
  assert.equal(study.state.turn, 1)
  study.next()
  study.select('a')
  assert.equal(study.counts().mastered, 1)
  study.next()
  study.select('b')
  assert.equal(study.counts().mastered, 0)
  assert.equal(study.state.streak, 0)
  study.setFilter('missed')
  assert.equal(study.pool().length, 1)
  study.select('a')
  assert.equal(study.pool().length, 1)
  study.next()
  study.select('a')
  assert.equal(study.pool().length, 0)
  assert.equal(study.card.result, true, 'feedback on a newly mastered missed card remains visible')
  study.next()
  assert.equal(study.question, null)
})

test('a mistake comes back after three distinct intervening cards wherever the filter permits', () => {
  for (const n of [1, 2, 3, 4, 14]) {
    const study = app(bank(n)), firstId = study.question.id
    study.select('b')
    const intervening = new Set()
    for (let i = 0; i < Math.min(3, n - 1); i++) {
      study.next()
      assert.notEqual(study.question.id, firstId)
      intervening.add(study.question.id)
      study.select('a')
    }
    study.next()
    assert.equal(study.question.id, firstId)
    assert.equal(intervening.size, Math.min(3, n - 1))
  }
})

test('empty M0 stays empty, numbered modules use the catalog, and counts retain the full denominator', () => {
  const study = app(bank(5))
  study.setFilter('m0')
  assert.equal(study.question, null)
  assert.equal(study.counts('m0').total, 0)
  study.setFilter('m1')
  assert.equal(study.counts().total, 5)
  assert.equal(study.pool().length, 3)
  assert.equal(study.moduleId(study.question), 'm1')
})

test('multipart answers are graded on explicit submission; matching equal labels preserves multiplicity', () => {
  const [base] = bank(1)
  const cases = [
    {q: {...base, type: 'multiple', correctOptionIds: ['b', 'a']}, responses: ['a', 'b'], result: true},
    {q: {...base, type: 'multiple', correctOptionIds: ['b', 'a']}, responses: ['b'], result: false},
    {q: {...base, type: 'order', correctOptionIds: ['b', 'a', 'c']}, responses: ['b', 'a', 'c'], result: true},
    {q: {...base, type: 'order', correctOptionIds: ['b', 'a', 'c']}, responses: ['a', 'b', 'c'], result: false},
    {q: {...base, type: 'match', matchPrompts: ['x','x','y'], correctOptionIds: ['a','b','c']}, responses: ['b','a','c'], result: true},
    {q: {...base, type: 'match', matchPrompts: ['x','x','y'], correctOptionIds: ['a','b','c']}, responses: ['a','a','c'], result: false}
  ]
  for (const {q, responses, result} of cases) {
    const study = app([q])
    assert.equal(study.canSubmit, false)
    responses.forEach((id, index) => study.select(id, index))
    assert.equal(study.state.turn, 0)
    study.submit()
    assert.equal(study.card.result, result)
  }
})

test('unknown keys remain unscored, with no streak, mastery or Missed credit', () => {
  const study = app([{...bank(1)[0], correctOptionIds: null}])
  study.select('a')
  assert.equal(study.card.submitted, true)
  assert.equal(study.card.result, null)
  assert.equal(study.state.streak, 0)
  assert.equal(study.counts().familiar, 1)
  assert.equal(study.pool('missed').length, 0)
})

test('exams sample unique questions, reject invalid sizes, defer all grading, and review misses inline', () => {
  const qs = bank(12), storage = memory()
  let study = app(qs, storage, () => 0.62)
  study.startExam(5)
  const order = study.state.exam.items.map(i => i.id)
  assert.equal(new Set(order).size, 5)
  assert.notDeepEqual(order, qs.slice(0, 5).map(q => q.id))
  assert.throws(() => study.startExam(13))
  assert.throws(() => study.startExam(1.5))
  study.next()
  assert.equal(study.state.exam.cursor, 0)
  study.select('a')
  study.select('b')
  study.next()
  study.setMode('practice')
  study.setFilter('m2')
  study.setMode('exam')
  assert.deepEqual(study.state.exam.items.map(i => i.id), order)
  study = app(qs, storage)
  assert.equal(study.state.exam.cursor, 1)
  assert.deepEqual(study.state.exam.items[0].selection, ['b'])
  for (let i = 1; i < order.length; i++) {
    assert.equal(study.summary, null)
    assert.equal(study.state.turn, 0)
    assert.equal(study.state.streak, 0)
    assert.ok(study.state.exam.items.every(item => !item.submitted && item.result === null))
    study.select('a')
    study.next()
  }
  assert.deepEqual(study.summary, {total: 5, scored: 5, correct: 4, missed: [order[0]]})
  assert.equal(study.state.turn, 5)
  study.next()
  study.startReview()
  assert.equal(study.question.id, order[0])
  assert.equal(study.card.result, false)
  study = app(qs, storage)
  assert.equal(study.question.id, order[0])
  study.select('a')
  study.next()
  assert.equal(study.card, null)
  assert.equal(study.state.turn, 5)
  study.newExam()
  assert.equal(study.state.exam, null)
  study.startExam(study.pool('m2').length)
  assert.ok(study.state.exam.items.every(i => study.moduleId(study.byId.get(i.id)) === 'm2'))
})

test('theme, selections, feedback, mastery, streak and lifetime ten-correct milestones survive reloads', () => {
  const qs = bank(1), storage = memory()
  const study = app(qs, storage)
  study.setTheme('dark')
  for (let i = 0; i < 10; i++) {
    study.select('a')
    if (i < 9) study.next()
  }
  const loaded = app(qs, storage)
  assert.equal(loaded.state.theme, 'dark')
  assert.equal(loaded.state.totalCorrect, 10)
  assert.equal(loaded.state.streak, 10)
  assert.equal(loaded.card.submitted, true)
  assert.equal(loaded.counts().mastered, 1)
  loaded.select('a')
  assert.equal(loaded.state.totalCorrect, 10)
})

test('another tab cannot grade stale cards or overwrite newer progress', () => {
  const qs = bank(3), store = memory(), a = app(qs, store), b = app(qs, store)
  a.select('a')
  a.next()
  b.select('b')
  assert.equal(b.state.streak, 1)
  assert.equal(b.question.id, a.question.id)
  assert.equal(b.card.submitted, false)
})

test('legacy history and compatible active exam migrate by stable IDs without modifying the old save', () => {
  const qs = bank(2), storage = memory()
  const raw = JSON.stringify({version: 1, combo: 1, records: {
    q0: {attempts: 6, correct: 4, incorrect: 2, distinctCorrect: 2, lastResult: true},
    q1: {attempts: 2, correct: 0, incorrect: 2, distinctCorrect: 0, lastResult: false},
    'bonus-4': {attempts: 3}
  }, session: {format: 'exam', cursor: 1, finished: false, items: [
    {questionId: 'q0', selection: ['a'], submitted: false, correct: null},
    {questionId: 'q1', selection: ['b'], submitted: false, correct: null}
  ]}})
  storage.setItem(LEGACY_KEY, raw)
  const study = app(qs, storage)
  assert.equal(study.state.mode, 'exam')
  assert.equal(study.state.totalCorrect, 4)
  assert.equal(study.counts().mastered, 1)
  assert.equal(study.pool('missed')[0].id, 'q1')
  assert.equal(study.question.id, 'q1')
  study.next()
  assert.equal(study.summary.correct, 1)
  assert.equal(storage.getItem(LEGACY_KEY), raw)
})

test('a damaged active exam can be discarded without losing validated per-question records', () => {
  const qs = bank(2), store = memory(), study = app(qs, store)
  study.select('a')
  study.startExam(2)
  const saved = JSON.parse(store.getItem(LEARNING_KEY))
  saved.exam.items[0].selection = ['nonexistent']
  store.setItem(LEARNING_KEY, JSON.stringify(saved))
  const loaded = app(qs, store)
  assert.equal(loaded.state.exam, null)
  assert.equal(loaded.counts().familiar, 1)
})

test('finishing a mock invalidates superseded practice feedback and immediately empties a recovered Missed filter', () => {
  const study = app(bank(2))
  for (let run = 0; run < 2; run++) {
    study.startExam(2)
    for (let i = 0; i < 2; i++) {
      study.select('a')
      study.next()
    }
  }
  assert.equal(study.counts().mastered, 2)
  study.setMode('practice')
  study.setFilter('m1')
  study.select('b')
  assert.equal(study.counts().mastered, 1)
  study.setFilter('missed')
  study.select('a')
  assert.equal(study.card.submitted, true)
  study.startExam(1)
  study.select('a')
  study.next()
  study.setMode('practice')
  assert.equal(study.counts().mastered, 2)
  assert.equal(study.card, null)
  assert.equal(study.pool().length, 0)
})

test('starting again leaves suspended exam selections intact until the exam is completed', () => {
  const study = app(bank(5))
  study.startExam(3)
  study.select('b')
  study.next()
  const items = structuredClone(study.state.exam)
  study.setMode('practice')
  study.setFilter('m1')
  study.newExam()
  study.startExam(1)
  study.setMode('exam')
  assert.deepEqual(study.state.exam, items)
})

test('legacy consecutive answers in a single round count when the history proves every answer was correct', () => {
  const store = memory()
  store.setItem(LEGACY_KEY, JSON.stringify({version: 1, combo: 2, records: {
    q0: {attempts: 2, correct: 2, incorrect: 0, distinctCorrect: 1, lastResult: true}
  }}))
  assert.equal(app(bank(1), store).counts().mastered, 1)
})

test('a second tab that saves during grading wins the final pre-write conflict check', () => {
  const qs = bank(2), store = memory()
  let overwriteOnRead = 0, winning = null
  const racy = {
    getItem(key) {
      if (key === LEARNING_KEY && overwriteOnRead && --overwriteOnRead === 0) store.setItem(key, winning)
      return store.getItem(key)
    },
    setItem(key, value) { store.setItem(key, value) }
  }
  const study = app(qs, racy), otherStore = memory()
  otherStore.setItem(LEARNING_KEY, store.getItem(LEARNING_KEY))
  const other = app(qs, otherStore)
  other.select('a')
  winning = otherStore.getItem(LEARNING_KEY)
  overwriteOnRead = 2
  study.select('b')
  assert.equal(study.state.turn, 1)
  assert.equal(study.state.streak, 1)
  assert.equal(study.card.result, true)
  assert.equal(store.getItem(LEARNING_KEY), winning)
})
