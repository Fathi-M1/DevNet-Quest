import { scoreAnswer } from './learning-scoring.ts'
import { MAX_BARS, POOL_SIZE } from './mastery.js'

function requireValue(ok) {
  if (!ok) throw new Error('Invalid saved network game.')
}
function count(value, max = Number.MAX_SAFE_INTEGER) {
  requireValue(Number.isSafeInteger(value) && value >= 0 && value <= max)
}
function list(values, valid) {
  requireValue(Array.isArray(values) && new Set(values).size === values.length && values.every(valid))
}
function bool(value) { requireValue(typeof value === 'boolean') }

// Validate IDs and option keys against this exact question bank. Corrupt input
// never replaces the last save; the UI offers an explicit confirmed reset.
export function restoreGame(raw, questions, badges) {
  const s = JSON.parse(raw)
  const byId = new Map(questions.map(q => [q.id, q]))
  const validId = id => byId.has(id)
  requireValue(s && s.version === 2 && /^(all|m[0-8])$/.test(s.region))
  requireValue(s.records && typeof s.records === 'object' && !Array.isArray(s.records))
  requireValue(Object.keys(s.records).length === byId.size && Object.keys(s.records).every(validId))
  for (const record of Object.values(s.records)) {
    requireValue(record && typeof record === 'object')
    count(record.bars, MAX_BARS)
    count(record.attempts)
    count(record.correct, record.attempts)
    for (const key of ['admitted','everMastered','everRedeemed','mistake']) bool(record[key])
    if (record.retryAt !== null) count(record.retryAt)
  }
  list(s.pool, id => validId(id) && s.records[id].bars < MAX_BARS)
  requireValue(s.pool.length <= POOL_SIZE)
  list(s.waiting, id => validId(id) && !s.pool.includes(id) && s.records[id].bars < MAX_BARS)
  requireValue(s.lastId === null || validId(s.lastId))
  for (const key of ['turn','uptime','bestUptime','bandwidth','earned','answered','correct','usedPowers',
    'redeemed','cleanRun','bossTickets']) count(s[key])
  requireValue(s.uptime <= s.bestUptime && s.bandwidth <= s.earned && s.correct <= s.answered)
  count(s.links, 3)
  list(s.badges, badge => badges.includes(badge))
  list(s.restoredRegions, value => /^m[0-8]$/.test(value))
  bool(s.settings.sound)
  bool(s.settings.motion)
  bool(s.completed)
  bool(s.retransmitUsed)

  function checkCard(c) {
    requireValue(c && validId(c.id) && Array.isArray(c.selection))
    const q = byId.get(c.id), options = new Set(q.options.map(o => o.id))
    requireValue(c.selection.every(id => options.has(id) || (q.type === 'match' && id === '')))
    if (q.type === 'match') requireValue(c.selection.length === q.matchPrompts.length)
    else {
      requireValue(new Set(c.selection).size === c.selection.length)
      if (q.type === 'single' || q.type === 'true-false') requireValue(c.selection.length <= 1)
    }
    bool(c.submitted)
    bool(c.traced)
    requireValue(c.hint === null || typeof c.hint === 'string')
    list(c.hidden, id => options.has(id) && !q.correctOptionIds?.includes(id) && !c.selection.includes(id))
    requireValue(c.result === (c.submitted ? scoreAnswer(q, c.selection) : null))
    if (c.undo !== null) {
      requireValue(c.result === false && c.submitted)
      count(c.undo.bars, 2)
      count(c.undo.uptime)
      count(c.undo.links, 3)
    }
  }
  if (s.card !== null) {
    checkCard(s.card)
    requireValue(s.card.submitted || s.pool.includes(s.card.id))
  }
  if (s.boss !== null) {
    const b = s.boss
    list(b.ids, validId)
    requireValue(b.ids.length === 10 && Array.isArray(b.cards) && b.cards.length === 10)
    count(b.cursor, 9)
    bool(b.finished)
    requireValue(Array.isArray(b.answers) && b.answers.length === (b.finished ? 10 : b.cursor))
    b.cards.forEach((c, i) => {
      checkCard(c)
      requireValue(c.id === b.ids[i] && c.submitted === b.finished)
      if (i < b.answers.length) requireValue(JSON.stringify(b.answers[i]) === JSON.stringify(c.selection))
    })
    list(b.missed, id => b.ids.includes(id))
    if (b.finished) {
      count(b.score, 10)
      requireValue(b.cursor === 9 && b.score === b.cards.filter(c => c.result).length &&
        b.health === b.score * 10 && b.missed.length === 10 - b.score &&
        b.missed.every(id => b.cards.find(c => c.id === id).result === false))
    } else requireValue(b.score === null && b.health === 100 && !b.missed.length)
  }
  return s
}
