// Practice turns count submitted cards; Boss turns have their own clock.
export const POOL_SIZE = 10
export const MAX_BARS = 3

export function newRecord() {
  return { bars: 0, mistake: false, everMastered: false, everRedeemed: false,
    admitted: false, attempts: 0, correct: 0, retryAt: null }
}

export function newCard(question) {
  return { id: question.id, selection: question.type === 'match' ? question.matchPrompts.map(() => '') : [],
    submitted: false, result: null, hidden: [], hint: null, traced: false, undo: null }
}

export function admit(state, questions, moduleId, initial = false) {
  state.pool = state.pool.filter(id => state.records[id].bars < MAX_BARS)
  if (!initial && state.pool.length > POOL_SIZE - 3) return 0
  const places = Math.min(initial ? POOL_SIZE : 3, POOL_SIZE - state.pool.length)
  const seated = new Set(state.pool)
  const waiting = state.waiting.filter(id => !seated.has(id) && state.records[id].bars < MAX_BARS)
  const candidates = questions.filter(q => !state.records[q.id].admitted &&
    (state.region === 'all' || moduleId(q) === state.region)).map(q => q.id)
  const additions = [...waiting, ...candidates].slice(0, places)
  for (const id of additions) {
    state.pool.push(id)
    state.records[id].admitted = true
  }
  state.waiting = waiting.filter(id => !additions.includes(id))
  if (additions.length) state.retransmitUsed = false
  return additions.length
}

export function chooseServer(state, random) {
  const pool = state.pool
  if (pool.length <= 1) return pool[0] ?? null
  const choices = pool.filter(id => id !== state.lastId)
  const retries = choices.filter(id => state.records[id].retryAt !== null)
    .sort((a, b) => state.records[a].retryAt - state.records[b].retryAt)
  if (retries.length && state.records[retries[0]].retryAt <= state.turn + 1) return retries[0]
  const free = choices.filter(id => state.records[id].retryAt === null)
  // A nearly exhausted pool may have no legal intervening card available.
  if (!free.length) return retries[0]
  const weight = id => MAX_BARS - state.records[id].bars
  let cursor = random() * free.reduce((sum, id) => sum + weight(id), 0)
  for (const id of free) {
    cursor -= weight(id)
    if (cursor < 0) return id
  }
  return free[free.length - 1]
}

export function sample(items, count, random) {
  const result = [...items]
  for (let i = 0; i < count; i++) {
    const j = Math.min(result.length - 1, i + Math.floor(random() * (result.length - i)))
    const hold = result[i]
    result[i] = result[j]
    result[j] = hold
  }
  return result.slice(0, count)
}

export function selectOption(card, question, optionId, row) {
  if (!card || card.submitted || card.hidden.includes(optionId)) return false
  if (!question.options.some(option => option.id === optionId)) return false
  if (question.type === 'match') {
    if (!Number.isInteger(row) || row < 0 || row >= card.selection.length) return false
    card.selection[row] = optionId
  } else if (question.type === 'multiple' || question.type === 'order') {
    const index = card.selection.indexOf(optionId)
    if (index === -1) card.selection.push(optionId)
    else card.selection.splice(index, 1)
  } else card.selection = [optionId]
  return true
}

export function ready(card, question) {
  if (!card || !question || card.submitted || !card.selection.length) return false
  if (question.type === 'match') return card.selection.every(Boolean)
  if (question.type === 'order') return card.selection.length === question.options.length
  return true
}
