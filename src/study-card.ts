import type { Option, Question } from './engine/model'
import { matchingFeedback } from './learning-scoring'
import { el } from './ui'

export interface StudyCardView {
  question: Question
  selected: string[]
  mode: 'practice' | 'exam' | 'review'
  result?: boolean | null
  label: string
  moduleLabel?: string
  actionLabel: string
  canAdvance: boolean
}

export interface StudyCardActions {
  pick(optionId: string): void
  match(row: number, optionId: string): void
  advance(): void
}

function actionButton(label: string, className: string, run: () => void) {
  const control = el('button', className, label)
  control.type = 'button'
  control.addEventListener('click', run)
  return control
}

function diagram(path: string, label: string) {
  // The bank loader validates local paths and embedded raster images.
  const img = el('img', 'question-diagram')
  img.alt = label
  img.addEventListener('error', () => img.replaceWith(el('span', 'question-note', label + ' could not be loaded.')))
  img.src = path
  return img
}

function displayOptions(q: Question): Option[] {
  // Matching keys are stored row-by-row. A stable alphabetical answer list
  // keeps both a saved draft and its numbered keyboard choices consistent.
  return q.type === 'match' && q.shuffleSafe
    ? [...q.options].sort((a, b) => a.text.localeCompare(b.text, 'en'))
    : q.options
}

function answerOptions(view: StudyCardView, actions: StudyCardActions, revealed: boolean) {
  const { question: q, selected } = view
  const list = el('div', 'answer-options')
  list.setAttribute('role', 'group')
  list.setAttribute('aria-label', 'Answer choices')
  q.options.forEach((option, index) => {
    const chosen = selected.includes(option.id)
    const position = selected.indexOf(option.id)
    const keyPosition = q.correctOptionIds?.indexOf(option.id) ?? -1
    const keyed = keyPosition >= 0
    const isOrdered = q.type === 'order'
    const correct = revealed && keyed && (!isOrdered || position === keyPosition)
    const wrong = revealed && chosen && !!q.correctOptionIds && !correct
    const choice = el('button', 'answer-option')
    choice.type = 'button'
    choice.dataset.optionIndex = String(index)
    choice.setAttribute('aria-pressed', String(chosen))
    choice.classList.toggle('is-selected', chosen)
    choice.classList.toggle('is-correct', correct)
    choice.classList.toggle('is-wrong', wrong)
    choice.disabled = revealed
    choice.addEventListener('click', () => actions.pick(option.id))
    const number = el('span', 'option-number', String(index + 1))
    const body = el('span', 'option-text', option.text)
    if (option.asset) body.append(diagram(option.asset, 'Choice ' + (index + 1) + ' diagram'))
    const mark = el('span', 'option-mark')
    if (correct || wrong) {
      mark.textContent = correct ? '✓' : '×'
      mark.setAttribute('aria-hidden', 'true')
      const status = correct ? (chosen ? 'Your answer, correct' : 'Correct option') : 'Your answer, incorrect'
      choice.append(el('span', 'sr-only', status))
    } else if (isOrdered && chosen) {
      mark.textContent = 'Step ' + (position + 1)
    } else if (chosen) {
      mark.textContent = '●'
      mark.setAttribute('aria-hidden', 'true')
    }
    choice.append(number, body, mark)
    list.append(choice)
  })
  return list
}

function matchingOptions(view: StudyCardView, actions: StudyCardActions, revealed: boolean) {
  const { question: q, selected } = view
  const options = displayOptions(q)
  const block = el('div', 'matching-options')
  const choices = el('ol', 'match-catalog')
  options.forEach((option, i) => {
    const item = el('li', 'match-catalog-option', option.text)
    if (option.asset) item.append(diagram(option.asset, 'Choice ' + (i + 1) + ' diagram'))
    choices.append(item)
  })
  block.append(choices)
  const feedback = revealed ? matchingFeedback(q, selected) : null
  q.matchPrompts?.forEach((prompt, rowIndex) => {
    const row = el('div', 'match-row')
    const label = el('label', 'match-label', prompt)
    const select = el('select', 'match-select')
    label.htmlFor = select.id = 'match-row-' + rowIndex
    select.dataset.matchIndex = String(rowIndex)
    const placeholder = el('option', '', 'Choose a match')
    placeholder.value = ''
    placeholder.disabled = true
    select.append(placeholder)
    options.forEach((option, i) => {
      const item = el('option', '', String(i + 1) + '. ' + (option.text || 'Image choice'))
      item.value = option.id
      select.append(item)
    })
    select.value = selected[rowIndex] ?? ''
    select.disabled = revealed
    select.addEventListener('change', () => actions.match(rowIndex, select.value))
    row.append(label, select)
    if (feedback) {
      const { correct, expectedId } = feedback[rowIndex]
      row.classList.add(correct ? 'is-correct' : 'is-wrong')
      const index = options.findIndex(option => option.id === expectedId)
      const message = correct ? 'Correct match' : 'Correct match · ' + (index + 1) + '. ' + (options[index]?.text || 'Image choice')
      row.append(el('span', 'match-result', message))
    }
    block.append(row)
  })
  return block
}

function explanation(q: Question) {
  const options = displayOptions(q)
  const rationales = options.filter(option => option.rationale?.trim())
  if (!q.explanation?.trim() && !rationales.length) return null
  const detail = el('details', 'explanation')
  detail.open = true
  detail.append(el('summary', '', 'Explanation'))
  if (q.explanation?.trim()) {
    detail.append(el('p', 'explanation-text', q.explanation))
    if (q.explanationSource) detail.append(el('small', 'source-label', q.explanationSource))
  }
  if (rationales.length) {
    const reasons = el('details', 'choice-reasons')
    reasons.open = !q.explanation?.trim()
    reasons.append(el('summary', '', 'Why each option is right or wrong'))
    const list = el('dl', 'rationale-list')
    const sources = new Set(rationales.map(option => option.rationaleSource))
    for (const option of rationales) {
      const number = options.indexOf(option) + 1
      const label = el('dt', '', number + '. ' + (option.text || 'Image choice'))
      const content = el('dd', '', option.rationale)
      if (sources.size > 1 && option.rationaleSource) content.append(el('small', 'source-label', option.rationaleSource))
      list.append(label, content)
    }
    reasons.append(list)
    if (sources.size === 1 && rationales[0].rationaleSource) reasons.append(el('small', 'source-label', rationales[0].rationaleSource))
    detail.append(reasons)
  }
  return detail
}

function answerDetails(q: Question) {
  const block = document.createDocumentFragment()
  if (q.type === 'order' && q.correctOptionIds) {
    const correct = el('ol', 'correct-order')
    for (const id of q.correctOptionIds) {
      const index = q.options.findIndex(option => option.id === id)
      correct.append(el('li', '', q.options[index].text || 'Image choice ' + (index + 1)))
    }
    block.append(el('h3', 'answer-detail-heading', 'Correct order'), correct)
  }
  for (const [i, path] of (q.answerAssets ?? []).entries()) block.append(diagram(path, 'Source answer diagram ' + (i + 1)))
  if (q.answerAssetNote) block.append(el('p', 'question-note', q.answerAssetNote))
  if (q.disputed) block.append(el('p', 'question-note', q.disputeNote || 'The supplied source flags a disputed answer key.'))
  for (const note of q.sourceKeyNotes ?? []) {
    if (!q.disputeNote?.includes(note)) block.append(el('p', 'question-note', note))
  }
  const reasons = explanation(q)
  if (reasons) block.append(reasons)
  if (q.sourcePath || q.courseCitation || q.sources?.length) {
    const sources = el('details', 'source-details')
    sources.append(el('summary', '', 'Sources'))
    if (q.sourcePath) sources.append(el('p', '', q.sourcePath))
    if (q.courseCitation) sources.append(el('p', '', q.courseCitation))
    for (const ref of q.sources ?? []) sources.append(el('p', '', ref.assessment + ' · ' + ref.source + ' #' + ref.number))
    block.append(sources)
  }
  return block
}

export function renderStudyCard(view: StudyCardView, actions: StudyCardActions): HTMLElement {
  const q = view.question
  const revealed = view.mode !== 'exam' && view.result !== undefined
  const card = el('article', 'study-card')
  const meta = el('div', 'card-meta')
  meta.append(el('span', 'card-label', view.label), el('span', 'card-module', view.moduleLabel ?? q.module))
  const title = el('h2', 'question-title', q.prompt)
  title.id = 'study-question'
  title.tabIndex = -1
  card.setAttribute('aria-labelledby', title.id)
  card.append(meta, title)
  if (q.exhibit) {
    const code = el('pre', 'question-code')
    code.append(el('code', '', q.exhibit))
    card.append(code)
  }
  q.assets.forEach((path, i) => card.append(diagram(path, 'Question diagram ' + (i + 1))))
  if (q.assetNote) card.append(el('p', 'question-note', q.assetNote))
  const instruction = q.type === 'multiple' ? 'Select all that apply.'
    : q.type === 'order' ? 'Select each option in order.'
    : q.type === 'match' ? 'Choose a numbered match for each entry.'
    : 'Select one answer.'
  card.append(el('p', 'choice-instruction', instruction))
  card.append(q.type === 'match' ? matchingOptions(view, actions, revealed) : answerOptions(view, actions, revealed))
  const footer = el('div', 'card-footer')
  if (revealed) {
    const feedback = el('div', 'answer-feedback')
    feedback.id = 'study-verdict'
    feedback.setAttribute('role', 'status')
    feedback.classList.add(view.result === null ? 'is-unscored' : view.result ? 'is-correct' : 'is-wrong')
    const outcome = view.result === null ? 'Unscored · no answer key' : view.result ? 'Correct' : 'Incorrect'
    feedback.append(el('strong', 'feedback-title', outcome))
    footer.append(feedback)
  }
  const next = actionButton(view.actionLabel, 'card-next', actions.advance)
  if (revealed) next.setAttribute('aria-describedby', 'study-verdict')
  next.disabled = !view.canAdvance
  footer.append(next)
  card.append(footer)
  if (revealed) card.append(answerDetails(q))
  return card
}

export interface ExamScoreView {
  total: number
  correct: number
  scored: number
  missed: number
}

export function renderExamSummary(score: ExamScoreView, actions: { reviewMissed(): void; restart(): void }): HTMLElement {
  const panel = el('section', 'exam-summary')
  const heading = el('h2', '', 'Exam results')
  heading.id = 'exam-results'
  heading.tabIndex = -1
  panel.setAttribute('aria-labelledby', heading.id)
  const percent = score.scored ? Math.round(score.correct * 100 / score.scored) + '%' : 'Unscored'
  panel.append(heading, el('strong', 'score-value', percent))
  const parts = [score.correct + ' of ' + score.scored + ' correct']
  if (score.missed) parts.push(score.missed + ' missed')
  if (score.total > score.scored) parts.push((score.total - score.scored) + ' unscored')
  panel.append(el('p', 'score-detail', parts.join(' · ')))
  const controls = el('div', 'summary-actions')
  if (score.missed) controls.append(actionButton('Review missed', 'review-missed', actions.reviewMissed))
  controls.append(actionButton('New exam', 'exam-restart', actions.restart))
  panel.append(controls)
  return panel
}
