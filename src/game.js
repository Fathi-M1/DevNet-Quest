import { scoreAnswer } from './learning-scoring.ts'
import { POOL_SIZE, MAX_BARS, admit, chooseServer, newCard, newRecord, ready, sample, selectOption } from './mastery.js'
import { restoreGame } from './game-save.js'

export const GAME_KEY = 'devnetquest-game-v2'
export const POWERS = {
  filter: { name: 'Packet Filter', cost: 40, key: 'F' },
  ping: { name: 'Ping', cost: 25, key: 'P' },
  trace: { name: 'Traceroute', cost: 60, key: 'T' },
  retransmit: { name: 'Retransmit', cost: 150, key: 'R' },
}
export const BADGES = ['First Packet', 'Stable Link', 'Redundancy', 'Five Nines', 'Redemption Arc',
  'Region Restored', 'Halfway Online', 'Clean Run', 'DevNet Master']
export const RANKS = [['Packet', 0], ['Frame', 250], ['Switch', 750], ['Router', 1800],
  ['Firewall', 4500], ['Architect', 9000]]

export function multiplier(uptime) {
  if (uptime >= 20) return 3
  if (uptime >= 10) return 2
  if (uptime >= 5) return 1.5
  return 1
}

export function rankFor(earned, mastered) {
  if (mastered === 421) return 'DevNet Master'
  return RANKS.findLast(([, threshold]) => earned >= threshold)?.[0] ?? 'Packet'
}

function initialState(questions) {
  return { version: 2, region: 'all', pool: [], waiting: [], lastId: null, turn: 0, card: null,
    records: Object.fromEntries(questions.map(q => [q.id, newRecord()])),
    uptime: 0, bestUptime: 0, links: 0, bandwidth: 0, earned: 0, answered: 0, correct: 0,
    usedPowers: 0, redeemed: 0, cleanRun: 0, badges: [], restoredRegions: [], bossTickets: 0,
    boss: null, completed: false, retransmitUsed: false, settings: { sound: false, motion: true } }
}

function pingHint(question) {
  const source = [question.explanation, question.prompt].filter(Boolean).join(' ')
  const term = source.match(/\b(?:[A-Z][A-Z\d-]{1,8}|IPv[46]|[a-z]+\.[a-z]+\(\))\b/g)
    ?.find(word => !['NOT','TRUE','FALSE','THE','AND','OR','EXCEPT'].includes(word)) ??
    source.match(/\b(?:subnet\w*|switch\w*|rout(?:er|ing|e)\w*|firewall\w*|container\w*|cloud|protocol\w*|network\w*|request\w*|function\w*|variable\w*|database\w*|authentication|permission\w*|virtual\w*|automation|software|deployment|parameter\w*|token\w*|server\w*|packet\w*|address\w*)\b/i)?.[0]
  return term ? question.module + ' · ' + term : question.module
}

export class NetworkGame {
  constructor(questions, modules = [], options = {}) {
    this.questions = questions
    this.byId = new Map(questions.map(q => [q.id, q]))
    this.moduleIds = new Map(modules.map(m => [m.title, m.id ?? 'm' + m.number]))
    this.random = options.random ?? Math.random
    this.events = []
    this.effect = null
    this.storageWarning = ''
    this.saved = null
    this.state = this.fresh()
    try {
      this.storage = options.storage === undefined && typeof window !== 'undefined' ? window.localStorage : options.storage
      this.saved = this.storage?.getItem(GAME_KEY) ?? null
      if (this.saved !== null) this.state = restoreGame(this.saved, this.questions, BADGES)
      else this.save()
    } catch {
      this.storageWarning = 'Your saved game could not be read. Reset in Settings to start a new save.'
      this.readOnly = true
    }
  }

  fresh() {
    const state = initialState(this.questions)
    admit(state, this.questions, q => this.moduleId(q), true)
    if (state.pool.length) state.card = newCard(this.byId.get(state.pool[0]))
    return state
  }

  moduleId(question) {
    return this.moduleIds.get(question.module) ?? (/^m[0-8]$/i.test(question.module) ? question.module.toLowerCase() : 'm0')
  }

  get card() {
    const boss = this.state.boss
    return boss ? (boss.finished ? null : boss.cards[boss.cursor]) : this.state.card
  }
  get question() { return this.card ? this.byId.get(this.card.id) : null }
  get canSubmit() { return ready(this.card, this.question) }
  get mastered() { return Object.values(this.state.records).filter(r => r.bars === MAX_BARS).length }
  get rank() { return rankFor(this.state.earned, this.mastered) }
  get summary() {
    const s = this.state
    return { answered: s.answered, correct: s.correct, accuracy: s.answered ? Math.round(100 * s.correct / s.answered) : 0,
      earned: s.earned, bestUptime: s.bestUptime, usedPowers: s.usedPowers }
  }
  regionStats(region) {
    const rows = region === 'all' ? this.questions : this.questions.filter(q => this.moduleId(q) === region)
    return { total: rows.length, mastered: rows.filter(q => this.state.records[q.id].bars === MAX_BARS).length }
  }

  save() {
    if (!this.storage || this.readOnly) return true
    try {
      if (this.reload()) return false
      if (this.readOnly) return true
      const next = JSON.stringify(this.state)
      if (next !== this.saved) this.storage.setItem(GAME_KEY, next)
      this.saved = next
      this.storageWarning = ''
    } catch {
      this.storageWarning = 'This browser could not save progress. Keep this tab open to continue.'
    }
    return true
  }
  reload() {
    if (!this.storage || this.readOnly) return false
    try {
      const latest = this.storage.getItem(GAME_KEY)
      if (latest === this.saved) return false
      this.state = latest === null ? this.fresh() : restoreGame(latest, this.questions, BADGES)
      this.saved = latest
      this.events = []
      this.effect = null
      return true
    } catch {
      this.readOnly = true
      this.storageWarning = 'Your saved game could not be read. Reset in Settings to start a new save.'
      return false
    }
  }
  begin() {
    this.events = []
    this.effect = null
    return !this.reload()
  }
  reset() {
    this.state = this.fresh()
    this.events = []
    this.effect = null
    this.readOnly = false
    this.storageWarning = ''
    try { this.saved = this.storage?.getItem(GAME_KEY) ?? null }
    catch { this.storageWarning = 'This browser could not save your reset.' }
    this.save()
  }
  setSettings(values) {
    if (!this.begin()) return
    for (const key of ['sound', 'motion']) if (typeof values[key] === 'boolean') this.state.settings[key] = values[key]
    this.save()
  }

  award(amount) {
    this.state.earned += amount
    this.state.bandwidth += amount
  }
  badge(name) {
    if (!this.state.badges.includes(name)) {
      this.state.badges.push(name)
      this.events.push('Badge unlocked · ' + name)
    }
  }
  refill() {
    return admit(this.state, this.questions, q => this.moduleId(q))
  }
  deal() {
    const id = chooseServer(this.state, this.random)
    this.state.card = id ? newCard(this.byId.get(id)) : null
  }
  setRegion(region) {
    if (!this.begin() || !/^(all|m[0-8])$/.test(region) || region === this.state.region || this.state.boss) return
    this.state.region = region
    this.refill()
    if (!this.state.card) this.deal()
    this.save()
  }
  select(optionId, row) {
    if (!this.begin() || !selectOption(this.card, this.question, optionId, row)) return false
    return this.save()
  }
  next() {
    if (!this.begin()) return
    if (this.state.boss) {
      if (this.canSubmit) this.submitBoss()
    } else if (this.state.card?.submitted) {
      this.deal()
      this.save()
    }
  }
  submit(expectedQuestionId) {
    if (!this.begin() || !this.canSubmit || (expectedQuestionId !== undefined && this.card.id !== expectedQuestionId)) return
    if (this.state.boss) { this.submitBoss(); return }
    const s = this.state, card = s.card, q = this.question, rec = s.records[q.id]
    const result = scoreAnswer(q, card.selection)
    card.submitted = true
    card.result = result
    s.turn++
    s.lastId = q.id
    rec.retryAt = null
    if (result !== null) {
      s.answered++
      rec.attempts++
      if (result) this.correctAnswer(q, card, rec)
      else this.wrongAnswer(card, rec)
    }
    this.save()
  }

  correctAnswer(q, card, rec) {
    const s = this.state
    s.correct++
    rec.correct++
    s.uptime++
    s.bestUptime = Math.max(s.bestUptime, s.uptime)
    const assisted = card.hidden.length || card.hint || card.traced
    s.cleanRun = assisted ? 0 : s.cleanRun + 1
    this.award(10 * multiplier(s.uptime))
    this.effect = 'correct'
    this.badge('First Packet')
    if (s.uptime >= 10) this.badge('Stable Link')
    if (s.cleanRun >= 10) this.badge('Clean Run')
    if (s.uptime % 20 === 0 && s.links < 3) {
      s.links++
      this.events.push('Failover Link earned')
      this.badge('Redundancy')
    }
    if (s.uptime >= 50) this.badge('Five Nines')
    if (card.traced) return
    rec.bars = Math.min(MAX_BARS, rec.bars + 1)
    if (rec.bars !== MAX_BARS) return

    const firstMastery = !rec.everMastered
    rec.everMastered = true
    if (rec.mistake) {
      this.award(75)
      this.effect = 'redeemed'
      this.events.push('Redeemed · +75 Bandwidth')
      rec.mistake = false
      rec.everRedeemed = true
      s.redeemed++
      if (s.redeemed >= 10) this.badge('Redemption Arc')
    } else {
      this.award(50)
      this.effect = 'mastered'
      this.events.push('Server mastered · +50 Bandwidth')
    }
    if (firstMastery) {
      const ever = Object.values(s.records).filter(r => r.everMastered).length
      if (ever % 30 === 0) {
        s.bossTickets++
        this.events.push('Outage Boss unlocked')
      }
    }
    const region = this.moduleId(q)
    const stats = this.regionStats(region)
    if (stats.mastered === stats.total) {
      if (!s.restoredRegions.includes(region)) s.restoredRegions.push(region)
      this.events.push('Region restored · ' + region.toUpperCase())
      this.badge('Region Restored')
    }
    const mastered = this.mastered
    if (mastered >= 211) this.badge('Halfway Online')
    if (mastered === 421) {
      s.completed = true
      this.badge('DevNet Master')
    }
    this.refill()
  }

  wrongAnswer(card, rec) {
    const s = this.state
    card.undo = { bars: rec.bars, uptime: s.uptime, links: s.links }
    rec.bars = 0
    rec.mistake = true
    // turn N+3 is the retry itself, preceded by N+1 and N+2.
    rec.retryAt = s.turn + 3
    s.cleanRun = 0
    if (s.links > 0) {
      s.links--
      this.effect = 'failover'
      this.events.push('Failover Link · uptime protected')
    } else {
      s.uptime = 0
      this.effect = 'wrong'
      this.events.push('Packet loss')
    }
  }

  powerStatus(key) {
    const p = Object.hasOwn(POWERS, key) ? POWERS[key] : null
    const s = this.state, q = this.question, card = this.card
    let reason = ''
    if (!p) reason = 'Unknown power-up'
    else if (s.boss) reason = 'Offline during the Outage Boss'
    else if (!card || !q) reason = 'No active server'
    else if (key === 'retransmit') {
      if (s.retransmitUsed) reason = 'Used until the next pool refill'
      else if (!card.undo || card.result !== false) reason = 'Use immediately after a wrong answer'
    } else if (card.submitted) reason = 'Answer already checked'
    else if (key === 'filter') {
      if (card.hidden.length) reason = 'Already filtered'
      else if (!['single', 'true-false', 'multiple'].includes(q.type) || !q.correctOptionIds ||
        !q.options.some(o => !q.correctOptionIds.includes(o.id))) reason = 'No filterable wrong options'
    } else if (key === 'ping' && card.hint) reason = 'Hint already active'
    else if (key === 'trace' && (card.traced || !q.explanation?.trim())) reason = card.traced ? 'Already traced' : 'No source explanation available'
    if (!reason && s.bandwidth < p.cost) reason = 'Needs ' + p.cost + ' Bandwidth'
    return { available: !reason, reason }
  }

  usePower(key) {
    if (!this.begin() || !this.powerStatus(key).available) return false
    const s = this.state, card = this.card, q = this.question
    s.bandwidth -= POWERS[key].cost
    s.usedPowers++
    s.cleanRun = 0
    if (key === 'filter') {
      const wrong = q.options.filter(o => !q.correctOptionIds.includes(o.id)).map(o => o.id)
      card.hidden = sample(wrong, Math.min(wrong.length, q.type === 'multiple' ? 1 : 2), this.random)
      card.selection = card.selection.filter(id => !card.hidden.includes(id))
    } else if (key === 'ping') card.hint = pingHint(q)
    else if (key === 'trace') card.traced = true
    else {
      s.records[q.id].bars = card.undo.bars
      s.uptime = card.undo.uptime
      s.links = card.undo.links
      card.undo = null
      s.retransmitUsed = true
      this.effect = 'retransmit'
      this.events.push('Retransmitted · signal and uptime restored')
    }
    this.save()
    return true
  }

  startBoss() {
    if (!this.begin()) return false
    const s = this.state
    const candidates = this.questions.filter(q => s.records[q.id].bars === MAX_BARS && q.correctOptionIds)
    if (s.boss || !s.bossTickets || candidates.length < 10) return false
    const questions = sample(candidates, 10, this.random)
    s.bossTickets--
    s.boss = { ids: questions.map(q => q.id), cards: questions.map(newCard), cursor: 0,
      answers: [], finished: false, score: null, health: 100, missed: [] }
    this.save()
    return true
  }
  submitBoss() {
    const s = this.state, boss = s.boss
    if (!boss || boss.finished || !this.canSubmit) return
    const card = boss.cards[boss.cursor]
    boss.answers.push([...card.selection])
    if (boss.cursor < boss.cards.length - 1) {
      boss.cursor++
      this.save()
      return
    }
    boss.finished = true
    for (const answered of boss.cards) {
      const q = this.byId.get(answered.id), rec = s.records[q.id]
      answered.result = scoreAnswer(q, answered.selection)
      answered.submitted = true
      rec.attempts++
      s.answered++
      if (answered.result) { rec.correct++; s.correct++ }
      else {
        rec.bars = 2
        rec.mistake = true
        boss.missed.push(q.id)
      }
    }
    boss.score = boss.cards.length - boss.missed.length
    boss.health = boss.score * 10
    if (boss.score >= 8) {
      this.award(200)
      this.events.push('Outage contained · +200 Bandwidth')
      this.effect = 'boss-win'
    } else this.events.push('Outage report · ' + boss.score + '/10')
    this.rejoinMisses(boss.missed)
    this.save()
  }

  rejoinMisses(ids) {
    if (!ids.length) return
    const s = this.state
    // Keep the interrupted card and its exact retry deadlines. All other
    // displaced servers keep their progress and return before fresh data.
    const protectedIds = s.pool.filter(id => id === s.card?.id || s.records[id].retryAt !== null)
    const others = s.pool.filter(id => !protectedIds.includes(id))
    const roster = [...new Set([...protectedIds, ...ids, ...others, ...s.waiting])]
    s.pool = roster.slice(0, POOL_SIZE)
    s.waiting = roster.slice(POOL_SIZE)
  }
  closeBoss() {
    if (!this.begin() || !this.state.boss?.finished) return
    const s = this.state
    const missed = s.boss.missed
    s.boss = null
    if (!s.card || missed.includes(s.card.id) || (s.card.submitted && !s.pool.includes(s.card.id))) this.deal()
    this.save()
  }
}
