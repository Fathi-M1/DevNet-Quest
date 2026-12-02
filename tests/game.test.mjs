import assert from 'node:assert/strict'
import test from 'node:test'
import { GAME_KEY, NetworkGame, multiplier, rankFor } from '../src/game.js'
import { chooseServer } from '../src/mastery.js'

const modules = [
  {id: 'm1', number: 1, title: 'Foundations'},
  {id: 'm2', number: 2, title: 'Systems'}
]
function bank(n) {
  return Array.from({length: n}, (_, i) => ({
    id: 'q' + (i + 1), sourceId: String(i + 1), bank: 'original', type: 'single',
    module: modules[i % 2].title, topic: 'Protocols', prompt: 'What does protocol TCP provide?',
    explanation: 'TCP provides reliable delivery.', assets: [],
    options: ['a','b','c','d'].map(id => ({id, text: 'Test ' + id})), correctOptionIds: ['a']
  }))
}
function seededRandom(seed = 341) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}
function memory() {
  const values = new Map()
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  }
}
function play(questions = bank(100), storage = null, random = seededRandom()) {
  return new NetworkGame(questions, modules, {storage, random})
}
function choose(game, keys) {
  for (const [row, key] of keys.entries()) game.select(key, row)
}
function grade(game, correct = true) {
  assert.ok(game.question, 'Expected a playable question')
  choose(game, correct ? game.question.correctOptionIds : ['d'])
  game.submit()
}
function step(game, correct = true) {
  grade(game, correct)
  game.next()
}
function until(game, condition, maxSteps = 2000) {
  for (let i = 0; i < maxSteps && !condition(); i++) step(game)
  assert.ok(condition(), 'Expected the requested game milestone to be reachable')
}
function budget(game, amount = 1000) {
  game.state.earned = amount
  game.state.bandwidth = amount
}

test('the initial network starts at question 1 with the first ten questions in bank order', () => {
  const questions = bank(42)
  const game = play(questions)
  assert.equal(game.question.id, questions[0].id)
  assert.deepEqual(game.state.pool, questions.slice(0, 10).map(q => q.id))
  assert.equal(game.mastered, 0)
  assert.equal(game.state.settings.sound, false)
})

test('three consecutive correct answers master a server; a miss resets bars before a redemption', () => {
  const game = play(bank(1))
  step(game)
  step(game)
  assert.equal(game.state.records.q1.bars, 2)
  const earned = game.state.earned
  step(game, false)
  assert.equal(game.state.records.q1.bars, 0)
  assert.equal(game.state.earned, earned)
  assert.equal(game.state.uptime, 0)
  assert.equal(game.state.records.q1.mistake, true)
  step(game)
  step(game)
  const beforeRedemption = game.state.earned
  grade(game)
  assert.equal(game.state.earned - beforeRedemption, 10 + 75)
  assert.equal(game.state.records.q1.bars, 3)
  assert.equal(game.state.redeemed, 1)
  assert.equal(game.mastered, 1)
  game.submit()
  assert.equal(game.state.redeemed, 1, 'Double submission cannot redeem a server twice.')

  const clean = play(bank(1))
  step(clean)
  step(clean)
  const beforeMastery = clean.state.earned
  grade(clean)
  assert.equal(clean.state.earned - beforeMastery, 10 + 50)
})

test('multiple misses return on their own third subsequent card, with exactly two intervening cards', () => {
  const game = play(bank(10))
  const first = game.question.id
  step(game, false)
  const second = game.question.id
  assert.notEqual(second, first)
  step(game, false)
  assert.ok(![first, second].includes(game.question.id))
  step(game)
  assert.equal(game.question.id, first)
  step(game)
  assert.equal(game.question.id, second)
})

test('refills add the next three unseen servers at seven and the pool never exceeds ten', () => {
  const questions = bank(14)
  const game = play(questions)
  const seen = new Set(game.state.pool)
  let firstRefill = false
  for (let turn = 0; game.mastered < questions.length && turn < questions.length * 3; turn++) {
    const before = game.mastered
    step(game)
    const {pool} = game.state
    assert.ok(pool.length <= 10)
    assert.equal(new Set(pool).size, pool.length)
    assert.ok(pool.every(id => game.state.records[id]?.bars !== 3))
    const additions = pool.filter(id => !seen.has(id))
    if (!firstRefill && additions.length) {
      assert.equal(before, 2)
      assert.equal(game.mastered, 3)
      assert.deepEqual(additions, questions.slice(10, 13).map(q => q.id))
      assert.equal(pool.length, 10)
      firstRefill = true
    }
    for (const id of additions) seen.add(id)
  }
  assert.ok(firstRefill)
  assert.equal(game.mastered, 14)
  assert.equal(seen.size, 14)
})

test('no back-to-back cards while other servers remain, including the end of the bank', () => {
  for (const n of [1, 2, 3, 22]) {
    const game = play(bank(n))
    let turns = 0
    while (game.question && turns++ < n * 5) {
      const previous = game.question.id
      step(game)
      if (game.question && game.state.pool.some(id => id !== previous)) assert.notEqual(game.question.id, previous)
    }
    assert.equal(game.mastered, n)
  }
})

test('servers with fewer bars have a higher draw probability than stronger active servers', () => {
  const game = play(bank(4))
  const s = game.state
  s.lastId = 'q4'
  s.records.q1.bars = 0
  s.records.q2.bars = 1
  s.records.q3.bars = 2
  const hits = {q1:0, q2:0, q3:0, q4:0}
  // Sweep equal-sized intervals across the whole random range, avoiding statistical flakes.
  for (let i = 0; i < 1200; i++) hits[chooseServer(s, () => (i + .5) / 1200)]++
  assert.equal(hits.q4, 0)
  assert.ok(hits.q1 > hits.q2 && hits.q2 > hits.q3 && hits.q3 > 0)
})

test('region selection constrains incoming servers and zero-question M0 cannot complete a region', () => {
  const questions = bank(40)
  const game = play(questions)
  const existing = new Set(game.state.pool)
  game.setRegion('m2')
  until(game, () => game.state.pool.some(id => !existing.has(id)), 60)
  const incoming = game.state.pool.filter(id => !existing.has(id))
  assert.ok(incoming.every(id => game.moduleId(questions.find(q => q.id === id)) === 'm2'))
  assert.deepEqual(game.regionStats('m0'), {total: 0, mastered: 0})
  game.setRegion('all')
  until(game, () => game.mastered === 40)
  assert.ok(game.state.badges.includes('Region Restored'))
})

test('the earning multiplier uses the new uptime on the 5th, 10th and 20th answers', () => {
  const boundaries = [[0,1],[4,1],[5,1.5],[9,1.5],[10,2],[19,2],[20,3],[70,3]]
  for (const [uptime, factor] of boundaries) assert.equal(multiplier(uptime), factor)
  const game = play(bank(100))
  for (let i = 1; i <= 21; i++) {
    const before = game.state.earned
    const bars = game.state.records[game.question.id]?.bars ?? 0
    step(game)
    assert.equal(game.state.earned - before, 10 * multiplier(i) + (bars === 2 ? 50 : 0))
    assert.equal(game.state.bandwidth, game.state.earned)
  }
  assert.equal(game.state.bestUptime, 21)
})

test('failover links are earned at each 20, capped at 3, and auto-spent to preserve uptime', () => {
  const game = play(bank(100))
  for (let i = 1; i <= 80; i++) {
    step(game)
    assert.equal(game.state.links, Math.min(3, Math.floor(i / 20)))
  }
  assert.ok(['First Packet','Stable Link','Redundancy','Five Nines','Clean Run'].every(b => game.state.badges.includes(b)))
  const earned = game.state.earned
  for (let left = 2; left >= 0; left--) {
    const id = game.question.id
    step(game, false)
    assert.equal(game.state.uptime, 80)
    assert.equal(game.state.records[id].bars, 0)
    assert.equal(game.state.links, left)
    assert.equal(game.state.earned, earned)
  }
  step(game, false)
  assert.equal(game.state.uptime, 0)
  assert.equal(game.state.bestUptime, 80)
})

test('rank thresholds use lifetime earnings and reserve DevNet Master for 421 mastered', () => {
  const thresholds = [[0,'Packet'],[250,'Frame'],[750,'Switch'],[1800,'Router'],[4500,'Firewall'],[9000,'Architect']]
  for (const [index, [minimum, rank]] of thresholds.entries()) {
    assert.equal(rankFor(minimum, 0), rank)
    if (index) assert.equal(rankFor(minimum - 1, 0), thresholds[index - 1][1])
  }
  assert.equal(rankFor(1000000, 420), 'Architect')
  assert.equal(rankFor(1000000, 421), 'DevNet Master')
  const game = play()
  budget(game, 250)
  game.usePower('ping')
  assert.equal(game.state.bandwidth, 225)
  assert.equal(game.rank, 'Frame')
})

test('Packet Filter only removes incorrect choices, costs 40, and never charges for a duplicate or unsupported use', () => {
  for (const [type, keys, count] of [['single',['a'],2],['multiple',['a','b'],1]]) {
    const q = {...bank(1)[0], type, correctOptionIds: keys}
    const game = play([q])
    assert.equal(game.powerStatus('filter').available, false)
    budget(game, 100)
    game.usePower('filter')
    assert.equal(game.state.bandwidth, 60)
    assert.equal(game.card.hidden.length, count)
    assert.equal(new Set(game.card.hidden).size, count)
    assert.ok(game.card.hidden.every(id => !keys.includes(id)))
    game.select(game.card.hidden[0])
    assert.deepEqual(game.card.selection, [])
    game.usePower('filter')
    assert.equal(game.state.bandwidth, 60)
  }
  const match = play([{...bank(1)[0], type:'match', matchPrompts:['X'], correctOptionIds:['a']}])
  budget(match)
  assert.equal(match.powerStatus('filter').available, false)
})

test('Ping uses a module/term from the existing content and falls back to the module for empty source text', () => {
  for (const empty of [false,true]) {
    const q = {...bank(1)[0], prompt: empty ? '' : 'TCP', explanation: empty ? null : 'TCP'}
    const game = play([q])
    budget(game)
    game.usePower('ping')
    assert.equal(game.state.bandwidth, 975)
    assert.ok(game.card.hint.includes(q.module))
    if (empty) assert.equal(game.card.hint, q.module)
    else assert.match(game.card.hint, /TCP/i)
    game.usePower('ping')
    assert.equal(game.state.bandwidth, 975)
  }
})

test('Traceroute opens an existing explanation for 60, prevents a correct bar, and still resets bars on a mistake', () => {
  const game = play(bank(1))
  step(game)
  budget(game)
  game.usePower('trace')
  assert.equal(game.card.traced, true)
  assert.equal(game.state.bandwidth, 940)
  step(game)
  assert.equal(game.state.records.q1.bars, 1)
  game.usePower('trace')
  step(game, false)
  assert.equal(game.state.records.q1.bars, 0)
  assert.equal(game.state.uptime, 0)
  const noExplanation = play([{...bank(1)[0], explanation:null}])
  budget(noExplanation)
  assert.equal(noExplanation.powerStatus('trace').available, false)
  noExplanation.usePower('trace')
  assert.equal(noExplanation.state.bandwidth, 1000)
})

test('Retransmit restores bars and uptime for 150, at most once before a real pool refill', () => {
  const game = play(bank(30))
  budget(game)
  until(game, () => (game.state.records[game.question.id]?.bars ?? 0) > 0)
  const id = game.question.id
  const before = {bars: game.state.records[id].bars, uptime: game.state.uptime, balance: game.state.bandwidth}
  grade(game, false)
  assert.equal(game.state.records[id].bars, 0)
  assert.equal(game.powerStatus('retransmit').available, true)
  game.usePower('retransmit')
  assert.equal(game.state.records[id].bars, before.bars)
  assert.equal(game.state.uptime, before.uptime)
  assert.equal(game.state.bandwidth, before.balance - 150)
  game.next()
  grade(game, false)
  assert.equal(game.powerStatus('retransmit').available, false)
  game.next()
  const current = new Set(game.state.pool)
  until(game, () => game.state.pool.some(id => !current.has(id)))
  grade(game, false)
  assert.equal(game.powerStatus('retransmit').available, true)
})

test('Retransmit after an automatic failover restores the consumed link and keeps the delayed retry', () => {
  const game = play()
  until(game, () => game.state.links === 1 && game.state.bandwidth >= 150)
  const before = game.state.uptime
  const id = game.question.id
  grade(game, false)
  assert.equal(game.state.links, 0)
  game.usePower('retransmit')
  assert.equal(game.state.links, 1)
  assert.equal(game.state.uptime, before)
  game.next()
  for (let n = 0; n < 2; n++) {
    assert.notEqual(game.question.id, id)
    step(game)
  }
  assert.equal(game.question.id, id)
})

test('multipart selections wait for Submit and equal matching labels preserve answer multiplicity', () => {
  const cases = [
    {type:'multiple', key:['a','c'], selected:['c','a'], result:true},
    {type:'multiple', key:['a','c'], selected:['a'], result:false},
    {type:'order', key:['b','a','c','d'], selected:['a','b','c','d'], result:false},
    {type:'match', key:['a','b','c'], selected:['b','a','c'], result:true},
    {type:'match', key:['a','b','c'], selected:['a','a','c'], result:false}
  ]
  for (const {type,key,selected,result} of cases) {
    const q = {...bank(1)[0], type, correctOptionIds:key, matchPrompts:type === 'match' ? ['Group','Group','Other'] : undefined}
    const game = play([q])
    choose(game, selected)
    assert.equal(game.state.answered, 0)
    assert.equal(game.canSubmit, true)
    game.submit()
    assert.equal(game.card.result, result)
  }
})

test('Boss draws ten unique mastered questions, hides grading until the end, pays only at 8/10, and demotes every miss', () => {
  for (const target of [7,8]) {
    const game = play(bank(60))
    until(game, () => game.mastered === 29)
    assert.equal(game.state.bossTickets, 0)
    until(game, () => game.mastered === 30)
    assert.equal(game.state.bossTickets, 1)
    const earned = game.state.earned
    game.startBoss()
    const ids = [...game.state.boss.ids]
    assert.equal(new Set(ids).size, 10)
    assert.ok(ids.every(id => game.state.records[id].bars === 3))
    for (let i = 0; i < 10; i++) {
      for (const key of ['filter','ping','trace','retransmit']) assert.equal(game.powerStatus(key).available, false)
      assert.equal(game.question.id, ids[i])
      assert.equal(game.card.result, null)
      assert.equal(game.mastered, 30)
      grade(game, i < target)
    }
    assert.equal(game.state.boss.finished, true)
    assert.equal(game.state.boss.score, target)
    assert.deepEqual(new Set(game.state.boss.missed), new Set(ids.slice(target)))
    assert.equal(game.state.earned - earned, target >= 8 ? 200 : 0)
    assert.equal(game.mastered, 30 - (10 - target))
    for (const id of ids.slice(target)) assert.equal(game.state.records[id].bars, 2)
    game.closeBoss()
    until(game, () => ids.slice(target).every(id => game.state.records[id].bars === 3))
    assert.ok(game.state.pool.length <= 10)
    assert.equal(game.state.bossTickets, 0, 'Remastering a demoted server cannot farm Boss tickets.')
  }
})

test('all 421 servers can be mastered in a single continuous game without modifying question data', () => {
  const questions = bank(421)
  const bytes = JSON.stringify(questions)
  const game = play(questions)
  until(game, () => game.mastered === 420)
  assert.notEqual(game.rank, 'DevNet Master')
  assert.ok(game.state.badges.includes('Halfway Online'))
  until(game, () => game.mastered === 421)
  assert.equal(game.state.answered, 421 * 3)
  assert.equal(game.state.correct, 421 * 3)
  assert.equal(game.state.completed, true)
  assert.equal(game.rank, 'DevNet Master')
  assert.ok(game.state.badges.includes('DevNet Master'))
  assert.equal(new Set(game.state.badges).size, game.state.badges.length)
  assert.equal(JSON.stringify(questions), bytes)

  game.startBoss()
  for (let i = 0; i < 10; i++) grade(game, i > 0)
  game.closeBoss()
  assert.equal(game.mastered, 420)
  assert.ok(game.state.badges.includes('DevNet Master'), 'The earned ending emblem survives a subsequent Boss miss.')
  until(game, () => game.mastered === 421)
  assert.equal(game.rank, 'DevNet Master')
})

test('Clean Run needs ten unassisted consecutive correct answers and Redemption Arc requires ten redeemed servers', () => {
  const game = play(bank(40))
  budget(game)
  for (let i = 0; i < 6; i++) step(game)
  game.usePower('ping')
  step(game)
  for (let i = 0; i < 9; i++) step(game)
  assert.ok(!game.state.badges.includes('Clean Run'))
  step(game)
  assert.ok(game.state.badges.includes('Clean Run'))
  const missed = new Set()
  for (let turns = 0; game.state.redeemed < 10 && turns < 400; turns++) {
    const id = game.question.id
    const wrong = missed.size < 10 && !missed.has(id)
    if (wrong) missed.add(id)
    step(game, !wrong)
    if (game.state.redeemed < 10) assert.ok(!game.state.badges.includes('Redemption Arc'))
  }
  assert.equal(game.state.redeemed, 10)
  assert.ok(game.state.badges.includes('Redemption Arc'))
})

test('each answer and live power-up survives reload, and reset clears game progress and returns to question 1', () => {
  const store = memory()
  const qs = bank(30)
  const game = play(qs, store)
  assert.equal(GAME_KEY, 'devnetquest-game-v2')
  step(game)
  game.setSettings({sound:true, motion:false})
  choose(game, ['b'])
  const resume = play(qs, store)
  assert.equal(resume.question.id, game.question.id)
  assert.deepEqual(resume.card.selection, ['b'])
  resume.submit()
  const feedback = play(qs, store)
  assert.equal(feedback.card.submitted, true)
  assert.equal(feedback.card.result, false)
  assert.equal(feedback.state.answered, 2)
  feedback.next()
  budget(feedback)
  feedback.usePower('filter')
  const paid = play(qs, store)
  assert.deepEqual(paid.card.hidden, feedback.card.hidden)
  assert.equal(paid.state.bandwidth, feedback.state.bandwidth)
  assert.equal(paid.state.settings.sound, true)
  assert.equal(paid.state.settings.motion, false)
  paid.reset()
  const fresh = play(qs, store)
  assert.deepEqual(fresh.state, play(qs).state)
  assert.equal(fresh.question.id, 'q1')
})
