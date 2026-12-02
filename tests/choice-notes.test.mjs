import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync,existsSync} from 'node:fs'

const path=new URL('../src/rationales/',import.meta.url)
const read=url=>JSON.parse(readFileSync(url,'utf8'))
const entries=readdirSync(path).filter(f=>f.endsWith('.json')).flatMap(f=>Object.entries(read(new URL(f,path))))
const byId=new Map(entries)

test('each original question has authored choice notes in source order',()=>{
  assert.equal(entries.length,421)
  for(let i=1;i<=421;i++){
    const notes=byId.get('original-'+i)
    assert.ok(Array.isArray(notes)&&notes.length>=2,'original-'+i)
    assert.ok(notes.every(note=>typeof note==='string'&&note.trim().length>12),'original-'+i)
  }
})

const bankFile=new URL('../local-data/questions.json',import.meta.url)
test('authored notes cover every actual original option and matching distractor',{skip:!existsSync(bankFile)},()=>{
  const originals=read(bankFile).questions.filter(q=>q.bank==='original')
  assert.equal(originals.length,421)
  for(const q of originals){
    const notes=byId.get(q.id)
    assert.equal(notes.length,q.options.length,q.id)
    assert.deepEqual(q.options.map(o=>o.id),notes.map((_,i)=>'o'+(i+1)),q.id)
  }
})
