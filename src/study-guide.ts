import type { BankDocument, Question } from './engine/model'
import { REVIEWER_COMMIT } from './reviewer-decode'

export interface ReviewerIndex {
  commit:string
  mapping:Record<string,Pick<Question,'module'|'bank'|'topic'|'courseCitation'|'mappingBasis'|'mappingNote'> & {reviewNote?:string}>
}
const guides=import.meta.glob<Record<string,string[]>>('./rationales/*.json',{eager:true,import:'default'})
const notes:Record<string,string[]>=Object.assign({},...Object.values(guides))

// Attach our teaching notes to the audited edition. The source keys and option IDs
// stay untouched, including in a saved session whose displayed options are shuffled.
export function withStudyGuide(bank:BankDocument,index:ReviewerIndex):Question[] {
  if(bank.source?.commit!==REVIEWER_COMMIT || index.commit!==REVIEWER_COMMIT)return bank.questions
  return bank.questions.map(q=>{
    const classification=index.mapping[q.sourceId]
    if(!classification || classification.bank!==q.bank)return q
    const {module,topic,courseCitation,mappingBasis,mappingNote}=classification
    const reasons=notes[q.id]
    const options=q.options.map(option=>{
      if(!reasons)return option
      const position=Number(option.id.replace(/^o/,''))
      const rationale=reasons[position-1]
      return rationale?{...option,rationale,rationaleSource:'DevNet Quest study note'}:option
    })
    const warning=classification.reviewNote
    const disputeNote=warning && !q.disputeNote?.includes(warning)
      ? [q.disputeNote,warning].filter(Boolean).join(' ') : q.disputeNote
    return {...q,module,topic,courseCitation,mappingBasis,mappingNote,options,
      disputed:q.disputed || !!warning,disputeNote}
  })
}
