import { persistBank, readImportedBank } from './bank-storage'
import { parseBankDocument } from './engine/bank'
import type { BankDocument, Question } from './engine/model'
import { fetchReviewer } from './reviewer-source'
import { withStudyGuide, type ReviewerIndex } from './study-guide'

export interface StudyModule {
  id: string
  number: number
  title: string
}

export interface StudyBank {
  questions: Question[]
  modules: StudyModule[]
  cacheNotice?: string
}

async function readCatalog<T>(name: string): Promise<T> {
  const response = await fetch(`./data/${name}.json`)
  if (!response.ok) throw Error(`Could not load ${name} (HTTP ${response.status}).`)
  return response.json()
}

export async function loadStudyBank(): Promise<StudyBank> {
  const [catalog, index] = await Promise.all([
    readCatalog<{ id: string; title: string }[]>('modules'),
    readCatalog<ReviewerIndex>('reviewer-index'),
  ])
  const modules = catalog.map(({ id, title }) => ({ id, title, number: Number(id.slice(1)) }))
  const originalIds = Object.keys(index.mapping).filter(id => index.mapping[id].bank === 'original')

  function studyBank(document: BankDocument): StudyBank {
    const questions = withStudyGuide(document, index).filter(q => q.bank === 'original')
    const received = new Set(questions.map(q => q.sourceId))
    if (!questions.length || questions.length !== originalIds.length || !originalIds.every(id => received.has(id))) {
      throw Error('The question bank does not contain the full set of original reviewer questions.')
    }
    return { questions, modules }
  }

  try {
    const cached = await readImportedBank()
    if (cached) return studyBank(parseBankDocument(cached))
  } catch { /* An incomplete legacy cache can be recovered from the existing bank. */ }

  if (import.meta.env.DEV) {
    try {
      const response = await fetch('./local-data/questions.json', { cache: 'no-store' })
      if (response.ok && response.headers.get('content-type')?.includes('application/json')) {
        return studyBank(parseBankDocument(await response.json()))
      }
    } catch { /* Fresh checkouts may have no private copy. */ }
  }

  const document = await fetchReviewer(index)
  const bank = studyBank(document)
  try {
    await persistBank(document)
  } catch {
    bank.cacheNotice = 'Your questions are ready. This browser needs a connection to load them again next time.'
  }
  return bank
}
