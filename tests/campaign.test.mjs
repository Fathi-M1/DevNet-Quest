import test from 'node:test'
import assert from 'node:assert/strict'
import { missions, chapters } from '../src/campaign-model.ts'

test('campaign covers every occurrence in balanced accessible missions and chapters',()=>{
  const modules = ['A','B','C','D','E'].map(title=>({title,id:title,topics:[]}))
  const sizes=[9,41,55,7,3]
  const rows=sizes.flatMap((size,index)=>Array.from({length:size},(_,n)=>({
    id:index+'-'+n,module:modules[index].title,bank:'original'
  })))
  rows.push({id:'bonus',module:'A',bank:'bonus'})
  const original=missions(rows,modules,'original')
  assert(original.every(m=>m.questions.length>=10&&m.questions.length<=20))
  const ids=original.flatMap(m=>m.questions.map(q=>q.id))
  assert.deepEqual(ids.sort(),rows.filter(q=>q.bank==='original').map(q=>q.id).sort())
  assert.deepEqual(chapters(original).flat(),original)
  assert(chapters(original).every(ch=>ch.length<=8))
  assert.deepEqual(missions(rows,modules,'bonus').flatMap(m=>m.questions.map(q=>q.id)),['bonus'])
  assert.deepEqual(chapters([]),[])
})
