import assert from 'node:assert/strict'

// These UI fixtures live only in the disposable browser context used by the test runner.
function fixture(id, prompt, extra = {}) {
  return {
    id, sourceId: id, bank: 'original', module: 'UI test module', topic: 'UI test topics',
    type: 'single', prompt, options: [
      { id: 'a', text: 'Choice A', rationale: 'Fixture explanation for A.', rationaleSource: 'Authored test fixture' },
      { id: 'b', text: 'Choice B', rationale: 'Fixture explanation for B.', rationaleSource: 'Authored test fixture' },
    ],
    correctOptionIds: ['a'], assets: [], explanation: 'Fixture feedback ' + id,
    explanationSource: 'Browser test fixture', sourcePath: 'tests/practice-browser.mjs',
    duplicateGroup: null, disputed: false, disputeNote: null, shuffleSafe: false, ...extra,
  }
}
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aAy8AAAAASUVORK5CYII='
const fixtures = [
  fixture('ui-key', 'Keyboard fixture', { topic: 'Keyboard fixture only' }),
  fixture('ui-multi', 'Multi-select fixture', { type: 'multiple', correctOptionIds: ['a', 'b'] }),
  fixture('ui-pairs', 'Matching fixture', { type: 'match', matchPrompts: ['First row', 'Second row'], correctOptionIds: ['b', 'a'] }),
  fixture('ui-order', 'Ordering fixture', { type: 'order', correctOptionIds: ['b', 'a'], exhibit: 'line 1\n  line 2' }),
  fixture('ui-flag', 'Disputed fixture', {
    disputed: true, disputeNote: 'Private dispute detail', answerAssets: [image],
    answerAssetNote: 'Second answer diagram unavailable', sourceKeyNotes: ['Secondary source key note'],
  }),
  fixture('ui-null', 'Literal fixture <b>safe text</b>', { correctOptionIds: null }),
]

export async function runPracticeChecks(page, baseURL) {
  await page.addInitScript(questions => {
    const key = 'devnet-quest.bank.v1'
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ questions }))
  }, fixtures)
  await page.goto(baseURL + '#practice')
  const click = name => page.getByRole('button', { name, exact: true }).click()
  const showing = async text => {
    const match = page.getByText(text, { exact: true }).first()
    await match.waitFor({ state: 'visible' })
  }
  const card = prompt => page.locator('.pr-card').filter({ has: page.getByRole('heading', { name: prompt, exact: true }) })
  await click('Boss exam')
  await showing('This round requests 100 questions. The selected pool contains 6.')
  assert.equal(await page.getByRole('button', { name: 'Start exam', exact: true }).count(), 0)
  await click('Practice set')
  await showing('This round requests 10 questions. The selected pool contains 6.')
  assert.equal(await page.getByRole('button', { name: 'Practice all 6', exact: true }).count(), 1)

  await click('By topic')
  await page.getByLabel('Topic', { exact: true }).selectOption('Keyboard fixture only')
  await click('Start practice')
  await card('Keyboard fixture').waitFor()
  assert.equal(await page.getByText('Fixture explanation for A.', { exact: true }).count(), 0)
  await page.keyboard.press('1')
  const first = page.getByRole('button', { name: 'Choice A', exact: true })
  assert.equal(await first.getAttribute('aria-pressed'), 'true')
  await page.reload()
  await card('Keyboard fixture').waitFor()
  assert.equal(await first.getAttribute('aria-pressed'), 'true')
  await click('Bookmark')
  await click('Pause round')
  await click('Resume round')
  await card('Keyboard fixture').waitFor()
  assert.equal(await first.getAttribute('aria-pressed'), 'true')
  await page.keyboard.press('Enter')
  await showing('Fixture feedback ui-key')
  await showing('Fixture explanation for A.')
  await showing('Fixture explanation for B.')
  await showing('Current mastery · 1 of 3 distinct rounds')
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: 'Round complete' }).waitFor()
  await click('Choose practice')
  await click('Bookmarked')
  await showing('1 question')

  await click('Randomized')
  await click('Exam')
  await click('All questions in a list')
  await click('Start exam')
  await page.locator('.pr-card').first().waitFor()
  assert.equal(await page.locator('.pr-card').count(), fixtures.length)
  assert.equal(await page.getByText('Fixture feedback ui-key', { exact: true }).count(), 0)
  assert.equal(await page.getByText('Fixture explanation for A.', { exact: true }).count(), 0)
  assert.equal(await page.getByText(/Current mastery ·/).count(), 0)
  assert.equal(await page.getByText('Private dispute detail', { exact: true }).count(), 0)
  assert.equal(await page.getByText('Secondary source key note', { exact: true }).count(), 0)
  assert.equal(await page.getByText('Second answer diagram unavailable', { exact: true }).count(), 0)
  assert.equal(await page.getByAltText('Source answer diagram 1', { exact: true }).count(), 0)
  assert.equal(await card('Literal fixture <b>safe text</b>').locator('h3 b').count(), 0)
  assert.equal(await card('Ordering fixture').locator('pre').textContent(), 'line 1\n  line 2')

  for (const prompt of ['Multi-select fixture', 'Ordering fixture']) {
    await card(prompt).getByRole('button', { name: 'Choice B', exact: true }).click()
    await card(prompt).getByRole('button', { name: 'Choice A', exact: true }).click()
  }
  await card('Keyboard fixture').getByRole('button', { name: 'Choice A', exact: true }).click()
  await card('Disputed fixture').getByRole('button', { name: 'Choice B', exact: true }).click()
  await card('Matching fixture').getByLabel('First row').focus()
  await page.keyboard.press('2')
  await card('Matching fixture').getByLabel('Second row').selectOption('a')
  const orderBefore = await page.locator('.pr-prompt').allTextContents()
  await page.reload()
  await card('Matching fixture').waitFor()
  assert.deepEqual(await page.locator('.pr-prompt').allTextContents(), orderBefore)
  assert.equal(await card('Matching fixture').getByLabel('First row').inputValue(), 'b')
  assert.equal(await card('Matching fixture').getByLabel('Second row').inputValue(), 'a')
  assert.equal(await page.locator('.is-correct, .is-incorrect, .pr-feedback').count(), 0)
  await click('Submit exam')
  await showing('1 question incomplete. Submit with the current answers?')
  await click('Submit with blanks')
  await page.getByRole('heading', { name: 'Exam results' }).waitFor()
  await showing('4 / 5 scored')
  const dispute = page.locator('details').filter({ has: page.locator('summary', { hasText: 'Disputed fixture' }) })
  await dispute.locator('summary').click()
  await showing('Private dispute detail')
  await showing('Secondary source key note')
  await showing('Second answer diagram unavailable')
  await dispute.getByAltText('Source answer diagram 1', { exact: true }).waitFor()
  assert.equal(await dispute.getByText('Fixture feedback ui-flag', { exact: true }).count(), 1)
  await dispute.getByText('Excluded from verified mastery.', { exact: true }).waitFor()
  const matchReview = page.locator('details').filter({ has: page.locator('summary', { hasText: 'Matching fixture' }) })
  await matchReview.locator('summary').click()
  await matchReview.getByText('Fixture explanation for B.', { exact: true }).waitFor()

  const moreQuestions = Array.from({ length: 105 }, (_, i) =>
    fixture('ui-mixed-' + i, 'Mixed round fixture ' + i, { module: 'UI module ' + (i % 5) }))
  const all = [...fixtures, ...moreQuestions, fixture('ui-bonus', 'Bonus-only fixture', { bank: 'bonus' })]
  await page.evaluate(questions => {
    localStorage.setItem('devnet-quest.bank.v1', JSON.stringify({ questions }))
  }, all)
  await page.goto(baseURL + '#practice')
  await page.reload()
  await page.getByLabel('Mixed-module exam length').selectOption('100')
  await click('Start mixed exam')
  await page.getByRole('heading', { name: 'Mixed-module boss exam', exact: true }).waitFor()
  async function checkMixed(count, mode) {
    const session = await page.evaluate(() => JSON.parse(localStorage.getItem('devnet-quest.progress.v1')).session)
    assert.equal(session.format, 'exam')
    assert.equal(session.mode, mode)
    assert.equal(session.items.length, count)
    const byId = new Map(all.map(q => [q.id, q]))
    const ids = session.items.map(item => item.questionId)
    assert.equal(new Set(ids).size, count)
    assert(ids.every(id => byId.get(id).bank === 'original'))
    assert.equal(new Set(ids.map(id => byId.get(id).module)).size, 6)
    assert.equal(await page.locator('.pr-option-note, .pr-feedback').count(), 0)
  }
  await checkMixed(100, 'boss')
  await click('Pause round')
  await page.getByLabel('Mixed-module exam length').selectOption('10')
  await click('Start mixed exam')
  await click('Replace round')
  await page.getByRole('heading', { name: 'Mixed-module exam', exact: true, level: 1 }).waitFor()
  await checkMixed(10, 'randomized')
}
