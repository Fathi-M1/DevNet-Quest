import { verified } from './bank.ts'
import { localDate } from './model.ts'
import type { Progress, Question } from './model.ts'

function dailyStreak(dates: string[], now: Date): number {
  const days = new Set(dates)
  const date = new Date(now)
  date.setHours(12, 0, 0, 0)
  if (!days.has(localDate(date))) date.setDate(date.getDate() - 1)
  let count = 0
  while (days.has(localDate(date))) {
    count++
    date.setDate(date.getDate() - 1)
  }
  return count
}
export function stats(progress: Progress, questions: Question[], now = new Date()) {
  let attempted = 0, mastered = 0, verifiedTotal = 0, attempts = 0, correct = 0, incorrect = 0, recovered = 0
  const modules = new Map<string, {correct: number; scored: number}>()
  for (const q of questions) {
    if (verified(q)) verifiedTotal++
    const record = progress.records[q.id]
    if (!record?.attempts) continue
    attempted++
    if (verified(q) && record.mastered) mastered++
    attempts += record.attempts
    correct += record.correct
    incorrect += record.incorrect
    if (record.recovered) recovered++
    const module = modules.get(q.module) ?? {correct: 0, scored: 0}
    module.correct += record.correct
    module.scored += record.correct + record.incorrect
    modules.set(q.module, module)
  }
  const weakModules = [...modules].filter(([, m]) => m.scored > 0 && m.correct / m.scored < 0.8)
    .map(([module, m]) => ({module, accuracy: Math.round(m.correct / m.scored * 100), attempts: m.scored}))
    .sort((a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts || a.module.localeCompare(b.module))
  return {
    total: questions.length, attempted, mastered, verifiedTotal, unanswered: questions.length - attempted,
    attempts, correct, incorrect, accuracy: correct + incorrect ? Math.round(correct / (correct + incorrect) * 100) : 0,
    level: 1 + Math.floor(progress.xp / 200), dailyStreak: dailyStreak(progress.dailyDates, now), recovered, weakModules
  }
}
export function missionStars(progress: Progress, questions: Question[]): number {
  const s = stats(progress, questions)
  if (!s.total || s.attempted < s.total) return 0
  if (!s.verifiedTotal || s.mastered / s.verifiedTotal < 0.8) return 1
  return s.mastered === s.verifiedTotal ? 3 : 2
}
export function achievements(progress: Progress, questions: Question[]) {
  const s = stats(progress, questions)
  const original = questions.filter(q => q.bank === 'original' && verified(q))
  const everMastered = questions.filter(q => verified(q) && progress.records[q.id]?.everMastered).length
  return [
    {id:'first-correct', title:'First spark', description:'Answer your first question correctly.', unlocked:s.correct > 0},
    {id:'combo-10', title:'On fire', description:'Reach a combo of 10 correct answers.', unlocked:progress.bestCombo >= 10},
    {id:'mastered-100', title:'Centurion', description:'Earn mastery on 100 questions.', unlocked:everMastered >= 100},
    {id:'recovered-25', title:'Comeback', description:'Correct 25 questions you previously missed.', unlocked:s.recovered >= 25},
    {id:'perfect-mock', title:'Boss slayer', description:'Score 100 out of 100 on a boss exam.', unlocked:progress.mockScores.some(m => m.correct === 100 && m.total === 100)},
    {id:'all-original', title:'Realm master', description:'Earn mastery on every verified original question.', unlocked:original.length > 0 && original.every(q => progress.records[q.id]?.everMastered)}
  ]
}
