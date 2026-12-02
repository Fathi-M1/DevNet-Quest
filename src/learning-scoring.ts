import type { Question } from './engine/model.ts'

export function matchingFeedback(q: Question, selection: string[]): {correct: boolean; expectedId: string}[] | null {
  const key = q.correctOptionIds
  if (q.type !== 'match' || !q.matchPrompts || !key) return null
  const expected = key.slice()
  const groups = new Map<string, number[]>()
  q.matchPrompts.forEach((label, index) => {
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label)!.push(index)
  })
  for (const group of groups.values()) {
    if (group.length < 2) continue
    // Preserve exact matches first, then allocate each remaining source answer
    // to at most one identically labeled row. This also handles repeated values.
    const unmatched = group.filter(i => selection[i] !== key[i])
    const available = unmatched.map(i => key[i])
    const missed: number[] = []
    for (const i of unmatched) {
      const at = available.indexOf(selection[i])
      if (at < 0) missed.push(i)
      else expected[i] = available.splice(at, 1)[0]
    }
    missed.forEach((i, j) => { expected[i] = available[j] })
  }
  return expected.map((expectedId, i) => ({correct: selection[i] === expectedId, expectedId}))
}
export function scoreAnswer(q: Question, selected: string[]): boolean | null {
  const key = q.correctOptionIds
  if (!key) return null
  if (q.type === 'match') return key.length === selected.length && !!matchingFeedback(q, selected)?.every(row => row.correct)
  if (selected.length !== key.length || new Set(selected).size !== selected.length) return false
  return q.type === 'order' ? key.every((id, i) => selected[i] === id) : key.every(id => selected.includes(id))
}
