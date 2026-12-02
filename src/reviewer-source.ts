import { decodeReviewer, REVIEWER_COMMIT, REVIEWER_EXHIBIT_URL } from './reviewer-decode'
import type { BankDocument } from './engine/model'

const sourceRepo = 'itsriffchan/devnet-finals-reviewer'
const sourceFiles = ['index.html', 'question-banks/assessments.json', 'question-banks/import-report.json'] as const

async function fetchSourceFile(path: string): Promise<string> {
  const urls = [
    'https://raw.githubusercontent.com/' + sourceRepo + '/' + REVIEWER_COMMIT + '/' + path,
    'https://api.github.com/repos/' + sourceRepo + '/contents/' + path + '?ref=' + REVIEWER_COMMIT,
  ]
  let lastFailure = ''
  for (const [index, url] of urls.entries()) {
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 45000)
    try {
      const response = await fetch(url, {
        credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal,
        headers: index === 1 ? { Accept: 'application/vnd.github.raw+json' } : undefined,
      })
      if (!response.ok) throw Error('HTTP ' + response.status)
      return await response.text()
    } catch (error) {
      lastFailure = error instanceof Error ? error.message : String(error)
    } finally {
      window.clearTimeout(timer)
    }
  }
  throw Error('GitHub could not supply ' + path + ' (' + lastFailure + ').')
}

// The pinned reviewer links one JPEG separately. Keep it in the bank when the
// source permits cross-origin access. The decoder flags its absence otherwise.
async function readLinkedExhibit(): Promise<Record<string, string>> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 3500)
  try {
    const response = await fetch(REVIEWER_EXHIBIT_URL, {
      credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal,
    })
    if (!response.ok) return {}
    const bytes = await response.arrayBuffer()
    const signature = new Uint8Array(bytes, 0, Math.min(3,bytes.byteLength))
    if (signature[0] !== 255 || signature[1] !== 216 || signature[2] !== 255) return {}
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(new Blob([bytes], {type:'image/jpeg'}))
    })
    return { [REVIEWER_EXHIBIT_URL]: data }
  } catch {
    return {}
  } finally {
    window.clearTimeout(timer)
  }
}

export async function fetchReviewer(index:unknown): Promise<BankDocument> {
  const [[html, assessments, report], images] = await Promise.all([
    Promise.all(sourceFiles.map(fetchSourceFile)), readLinkedExhibit(),
  ])
  return decodeReviewer(html, JSON.parse(assessments), JSON.parse(report), index, images)
}
