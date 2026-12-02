import test from 'node:test'
import assert from 'node:assert/strict'
import {
  achievements, advance, getPool, loadProgress, localDate, matchingFeedback, missionStars, newProgress, parseBank, parseBankDocument,
  parseProgress, saveProgress, scoreAnswer, selectAnswer, selectMatch, startSession, stats,
  submitAnswer, submitExam, toggleBookmark
} from '../src/engine/index.ts'

// Minimal test-only records; no assessment content is bundled with this suite.
function row(id, overrides = {}) {
  return {
    id, sourceId: id, sourcePath: 'test', bank: 'original', type: 'single', module: 'M', topic: 'T',
    prompt: 'Fixture ' + id, options: [{id:'a', text:'A'}, {id:'b', text:'B'}, {id:'c', text:'C'}],
    correctOptionIds: ['a'], ...overrides
  }
}
const bank = (n, overrides = {}) => parseBank(Array.from({length:n}, (_, i) => row('q' + i, overrides)))
function round(p, questions, answer = 'a') {
  const session = startSession(p, questions, {mode:'campaign', count:1, ids:[questions[0].id]})
  selectAnswer(p, questions, 0, answer)
  submitAnswer(p, questions, 0)
  return session
}
const memory = () => {
  const map = new Map()
  return {getItem:key => map.get(key) ?? null, setItem:(key, value) => map.set(key, value)}
}

test('bank input preserves whitespace, duplicate occurrences and provenance; malformed IDs, keys and remote assets fail', () => {
  const original = row('fixed', {prompt:'  <b>\n\tx</b>  ', exhibit:'x\n    y', correctOptionIds:null, duplicateGroup:'g'})
  const [a, b] = parseBank({questions:[original, {...original, id:'other'}]})
  assert.equal(a.prompt, original.prompt)
  assert.equal(a.exhibit, original.exhibit)
  assert.equal(a.duplicateGroup, b.duplicateGroup)
  assert.throws(() => parseBank([original, original]), /Duplicate/)
  assert.throws(() => parseBank([row('__proto__')]), /ID/)
  assert.throws(() => parseBank([row('x', {correctOptionIds:['z']})]), /keys/)
  for (const unsafe of ['https://example.org/a.png', '//example.org/b.png', 'foo/../other.png', 'data:text/html;base64,AAA=', 'javascript:alert(1)']) {
    assert.throws(() => parseBank([row('x', {assets:[unsafe]})]), /local relative/)
  }
  assert.equal(parseBank([row('x', {assets:['data:image/png;base64,QQ==']})])[0].assets.length, 1)
})

test('multiple selection uses exact sets, order preserves sequence, shuffle keeps option identities', () => {
  const questions = bank(1, {type:'multiple', correctOptionIds:['a','c'], shuffleSafe:true})
  const q = questions[0], p = newProgress()
  assert.equal(scoreAnswer(q, ['c','a']), true)
  for (const selection of [['a'], ['a','b','c'], ['a','a']]) assert.equal(scoreAnswer(q, selection), false)
  assert.equal(scoreAnswer({...q,type:'order'}, ['c','a']), false)
  for (let i = 0; i < 10; i++) {
    const s = startSession(p, questions, {mode:'set'})
    assert.deepEqual([...s.items[0].optionOrder].sort(), ['a','b','c'])
    selectAnswer(p, questions, 0, 'c')
    selectAnswer(p, questions, 0, 'a')
    assert.equal(submitAnswer(p, questions, 0), true)
  }
  assert.deepEqual(startSession(p, bank(1), {mode:'set'}).items[0].optionOrder, ['a','b','c'])
  for (const label of ['Both A and B', 'All of the above', 'The previous option']) {
    const positional = row('positional',{shuffleSafe:true})
    positional.options[2].text = label
    assert.equal(parseBank([positional])[0].shuffleSafe,false)
  }
})

test('portable bank round-trips archived occurrences, sources, disputed notes and separate answer exhibits', () => {
  const record = row('q', {
    courseCitation:'Course p. 8', assetNote:'Prompt diagram unavailable.', answerAssetNote:'Answer diagram unavailable.',
    answerAssets:['answer.png'], sourceModule:'Source module', mappingBasis:'Slide heading',
    sources:[{source:'assessment.html', number:'F5-24', assessment:'Final'}],
    sourceKeyNotes:['An earlier key differed.'], disputed:true, disputeNote:'A retained key is under review.'
  })
  const source = {repository:'source', commit:'verified'}, occurrences = [{status:'needs-review',questionId:null}]
  const imported = parseBankDocument({source, occurrences, questions:[record], assessmentBanks:[{label:'Final'}]})
  const reloaded = parseBankDocument(JSON.stringify(imported))
  assert.deepEqual(reloaded, imported)
  assert.deepEqual(reloaded.occurrences,occurrences)
  assert.deepEqual(reloaded.source,source)
  for(const key of Object.keys(record)) {
    if(key !== 'options') assert.deepEqual(reloaded.questions[0][key], record[key])
  }
  const former = parseBank([row('old',{assetNote:'The source answer image is unavailable in this copy.'})])[0]
  assert.equal(former.assetNote,undefined)
  assert.match(former.answerAssetNote,/answer image/)
  assert.throws(()=>parseBank({version:2,questions:[record]}),/version/)
})

test('matching scores left and right associations in order and permits repeated right choices', () => {
  const questions = bank(1, {type:'match', matchPrompts:['L1','L2','L3'], correctOptionIds:['b','a','b']})
  const p = newProgress()
  startSession(p, questions, {mode:'campaign'})
  selectMatch(p, questions, 0, 2, 'b')
  selectMatch(p, questions, 0, 0, 'b')
  assert.throws(() => submitAnswer(p, questions, 0), /each matching prompt/)
  assert.deepEqual(parseProgress(JSON.stringify(p), questions).session.items[0].selection, ['b','','b'])
  selectMatch(p, questions, 0, 1, 'a')
  assert.equal(submitAnswer(p, questions, 0), true)
})

test('mastery needs three distinct unassisted rounds, wrong resets mastery and combo, XP awarded once', () => {
  const q = bank(1), p = newProgress()
  const first = round(p,q)
  submitAnswer(p,q,0)
  assert.equal(p.xp,10)
  assert.equal(p.records.q0.attempts,1)
  assert.equal(p.records.q0.distinctCorrect,1)
  assert.equal(first.items.length,1)
  round(p,q)
  assert.equal(p.records.q0.mastered,false)
  round(p,q)
  assert.equal(p.xp,40)
  assert.equal(p.records.q0.mastered,true)
  assert.equal(p.combo,3)
  assert.equal(missionStars(p,q),3)
  const retry = round(p,q,'b')
  assert.equal(retry.items.length,2)
  assert.equal(p.combo,0)
  assert.equal(p.records.q0.mastered,false)
  selectAnswer(p,q,1,'a')
  submitAnswer(p,q,1)
  assert.equal(p.records.q0.distinctCorrect,0)
  assert.equal(p.records.q0.recovered,true)
  for (let i=0;i<3;i++) round(p,q)
  assert.equal(p.xp,40)
  assert.equal(p.records.q0.mastered,true)
})

test('identical matching prompts accept distinct equivalent permutations but enforce source answer multiplicities', () => {
  const q = bank(1, {type:'match', matchPrompts:['Category A','Category A','Category B'], correctOptionIds:['a','b','c']})[0]
  assert.equal(scoreAnswer(q,['b','a','c']),true)
  assert.equal(scoreAnswer(q,['a','a','c']),false)
  assert.equal(scoreAnswer(q,['c','a','b']),false)
  assert.deepEqual(matchingFeedback(q,['a','a','c']),[
    {correct:true,expectedId:'a'},{correct:false,expectedId:'b'},{correct:true,expectedId:'c'}
  ])
  const repeated = {...q, matchPrompts:['Group','Group','Group'], correctOptionIds:['a','b','b']}
  assert.equal(scoreAnswer(repeated,['b','b','a']),true)
  assert.equal(scoreAnswer(repeated,['b','a','a']),false)
})

test('old row-position matching grades survive reload without re-awarding XP or rewriting answer history', () => {
  const questions = bank(1, {type:'match', matchPrompts:['Group','Group','Other'], correctOptionIds:['a','b','c']})
  const p = newProgress()
  startSession(p,questions,{mode:'set',format:'exam'})
  for (const [i, choice] of ['b','b','c'].entries()) selectMatch(p,questions,0,i,choice)
  submitExam(p,questions)
  // Reproduce the old recorded result of a correct within-group swap.
  p.session.items[0].selection = ['b','a','c']
  assert.equal(scoreAnswer(questions[0], p.session.items[0].selection), true)
  const loaded = parseProgress(JSON.stringify(p),questions)
  assert.deepEqual(loaded,p)
  assert.equal(loaded.session.items[0].correct,false)
  assert.equal(loaded.records.q0.incorrect,1)
  assert.equal(loaded.xp,0)
})

test('newly disputed mastered questions leave verified totals while historical attempts and XP remain', () => {
  const original = bank(1), p = newProgress()
  for (let i=0;i<3;i++) round(p,original)
  assert.equal(p.records.q0.mastered,true)
  const revised = [{...original[0],disputed:true,disputeNote:'New course evidence'}]
  const imported = parseProgress(JSON.stringify(p),revised)
  assert.equal(imported.records.q0.mastered,false)
  assert.equal(imported.records.q0.distinctCorrect,0)
  assert.equal(imported.records.q0.everMastered,true)
  assert.equal(imported.records.q0.attempts,3)
  assert.equal(imported.records.q0.correct,3)
  assert.equal(imported.xp,p.xp)
  assert.equal(imported.session.items[0].correct,true)
  assert.equal(stats(imported,revised).verifiedTotal,0)
})

test('endless repeats stay in one round; streak bonuses trigger once at 5, 10 and 20 then reset', () => {
  const questions = bank(1), p = newProgress()
  const session = startSession(p,questions,{mode:'endless'})
  for (let i=0;i<21;i++) {
    selectAnswer(p,questions,session.cursor,'a')
    submitAnswer(p,questions,session.cursor)
    advance(p,questions)
  }
  assert.equal(p.xp,10+5+10+20)
  assert.equal(p.records.q0.distinctCorrect,1)
  assert.equal(p.records.q0.mastered,false)
  assert.equal(p.bestCombo,21)
  round(p,questions,'b')
  for(let i=0;i<5;i++) round(p,questions)
  assert.equal(p.xp,45+30+5)
  assert.equal(achievements(p,questions).find(a=>a.id==='combo-10').unlocked,true)
})

test('late misses in learning wait for three other questions where the pool permits', () => {
  const questions = bank(5), p = newProgress()
  const s = startSession(p,questions,{mode:'set',count:5})
  for(let i=0;i<5;i++) {
    selectAnswer(p,questions,i,i===4 ? 'b' : 'a')
    submitAnswer(p,questions,i)
  }
  assert.equal(s.items[8].questionId,s.items[4].questionId)
  const intervening = new Set(s.items.slice(5,8).map(x=>x.questionId))
  assert.equal(intervening.size,3)
  assert.equal(intervening.has(s.items[4].questionId),false)
})

test('exam selections stay editable and unscored through reload, final grading is atomic and idempotent', () => {
  const questions = bank(3), p = newProgress(), storage = memory()
  const s = startSession(p, questions, {mode:'set', format:'exam', count:3,list:true})
  selectAnswer(p,questions,0,'b')
  selectAnswer(p,questions,0,'a')
  submitAnswer(p,questions,0)
  advance(p,questions)
  saveProgress(p,storage)
  const loaded = loadProgress(questions,storage)
  assert.deepEqual(loaded,p)
  assert.equal(s.items[0].correct,null)
  assert.equal(s.items[0].submitted,false)
  assert.equal(Object.keys(p.records).length,0)
  submitExam(p,questions)
  assert.equal(s.items.every(item=>item.submitted),true)
  assert.deepEqual(s.items.map(x=>x.correct),[true,false,false])
  assert.equal(stats(p,questions).attempts,3)
  submitExam(p,questions)
  assert.equal(stats(p,questions).attempts,3)
  assert.deepEqual(parseProgress(JSON.stringify(p),questions),p)
})

test('fixed sets and bosses reject insufficient pools and keep the active session; a perfect boss unlocks once', () => {
  const q = bank(100), p = newProgress()
  const s = startSession(p,q,{mode:'set',count:10})
  assert.throws(()=>startSession(p,q.slice(0,9),{mode:'set',count:10}),/Only 9/)
  assert.throws(()=>startSession(p,q.slice(0,99),{mode:'boss',count:1}),/100.*99/)
  assert.equal(p.session,s)
  const boss = startSession(p,q,{mode:'boss',format:'learning'})
  assert.equal(boss.format,'exam')
  for(let i=0;i<100;i++) selectAnswer(p,q,i,'a')
  submitExam(p,q)
  submitExam(p,q)
  assert.equal(p.mockScores.length,1)
  assert.equal(p.mockScores[0].correct,100)
  assert.equal(achievements(p,q).find(a=>a.id==='perfect-mock').unlocked,true)
})

test('unknown keys stay unscored, disputed keys may score, both excluded from verified mastery', () => {
  const questions = parseBank([row('valid'), row('unknown',{correctOptionIds:null}), row('disputed',{disputed:true,disputeNote:'Review requested'})])
  const p = newProgress()
  for(const q of questions) for(let i=0;i<3;i++) round(p,[q])
  const s = stats(p,questions)
  assert.equal(s.total,3)
  assert.equal(s.verifiedTotal,1)
  assert.equal(s.mastered,1)
  assert.equal(s.attempted,3)
  assert.equal(s.attempts,9)
  assert.equal(s.correct,6)
  assert.equal(s.incorrect,0)
  assert.equal(s.accuracy,100)
})

test('bookmarked, unanswered, weak, topic and bank pools use question IDs independently', () => {
  const q = parseBank([row('one'),row('two',{topic:'Other'}),row('three',{bank:'bonus'})]), p = newProgress()
  toggleBookmark(p,'two')
  round(p,q,'b')
  assert.deepEqual(getPool(q,p,{mode:'redemption'}).map(x=>x.id),['one'])
  assert.deepEqual(getPool(q,p,{mode:'unanswered',bank:'original'}).map(x=>x.id),['two'])
  assert.deepEqual(getPool(q,p,{mode:'topic',topic:'Other'}).map(x=>x.id),['two'])
  assert.deepEqual(getPool(q,p,{mode:'bookmarked'}).map(x=>x.id),['two'])
  assert.deepEqual(stats(p,q).weakModules,[{module:'M',attempts:1,accuracy:0}])
})

test('daily streak counts consecutive local calendar days and expires following a missed day', () => {
  const p = newProgress()
  p.dailyDates = ['2026-12-30','2026-12-31','2027-01-01']
  assert.equal(localDate(new Date(2027,0,2,0,2)),'2027-01-02')
  assert.equal(stats(p,[],new Date(2027,0,1)).dailyStreak,3)
  assert.equal(stats(p,[],new Date(2027,0,2)).dailyStreak,3)
  assert.equal(stats(p,[],new Date(2027,0,3)).dailyStreak,0)
})

test('progress import checks versions, dates, settings, counts, bank IDs, order and exam feedback', () => {
  const q = bank(2), p = newProgress()
  startSession(p,q,{mode:'set',format:'exam'})
  toggleBookmark(p,'q0')
  for(const mutate of [
    x=>x.version=8, x=>x.xp=-1, x=>x.settings.volume=4, x=>x.dailyDates=['2026-02-30'],
    x=>x.records.q0.mastered=true, x=>x.records.unknown=x.records.q0,
    x=>x.session.cursor=8, x=>x.session.items[0].optionOrder.reverse(), x=>x.session.items[0].selection=['unknown'],
    x=>x.session.items[0].correct=true, x=>x.session.items[0].submitted=true
  ]) {
    const copy=structuredClone(p)
    mutate(copy)
    assert.throws(()=>parseProgress(copy,q))
  }
  assert.deepEqual(loadProgress([],memory()),newProgress())
  assert.deepEqual(parseProgress(p,q),p)
})
