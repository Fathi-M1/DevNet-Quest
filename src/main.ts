import './style.css'
import { GAME_KEY, NetworkGame, multiplier, type PowerId } from './game.js'
import { loadStudyBank, type StudyModule } from './study-bank'
import { renderStudyCard } from './study-card'
import { createPixelWorld, type WorldView } from './pixel-world'
import { badgeShelf, bossReport, gameGuide, masterEnding, powerDock, settingsPanel } from './game-panels'
import { el, button } from './ui'
import hitSound from '../assets/sounds/correct.wav'
import missSound from '../assets/sounds/incorrect.wav'
import rewardSound from '../assets/sounds/reward.wav'
import toolSound from '../assets/sounds/click.wav'

const app=document.querySelector<HTMLElement>('#app')!
let game:NetworkGame|undefined
let modules:StudyModule[]=[]
let cacheNotice=''
let effectNumber=0
let lastSound:HTMLAudioElement|undefined
const quiet=window.matchMedia('(prefers-reduced-motion: reduce)')
const world=createPixelWorld({onSettings:()=>settings.open(),onRegion:id=>{
  game?.setRegion(id)
  render()
}})
const main=el('main','game-layout')
const board=el('div','game-board')
const station=el('div','question-station')
const round=el('div','round-slot')
const invitation=el('div')
const routing=el('p','routing-note')
const cardSlot=el('div','card-slot')
const powerSlot=el('div','power-slot')
const endingSlot=el('div')
const notice=el('p','notice'); notice.setAttribute('role','status'); notice.hidden=true
const keys=el('p','key-guide')
keys.append(el('kbd','','1–9'),document.createTextNode('Pick'),el('i'),el('kbd','','Enter'),el('kbd','','Space'),document.createTextNode('Submit / next'))
const badges=badgeShelf()
const guide=gameGuide()
const settings=settingsPanel({get:()=>game,refresh:()=>{if(!game?.state.settings.sound)lastSound?.pause();render()},reset:()=>{
  game!.reset();effectNumber++;clearToasts();world.closeDataCenter();badges.element.open=guide.open=false;render()
}})
const notifications=el('div','notifications')
notifications.setAttribute('role','status');notifications.setAttribute('aria-live','polite')
const toastTimers=new Set<number>()
function clearToasts() {
  for(const timer of toastTimers) clearTimeout(timer)
  toastTimers.clear();notifications.replaceChildren()
}
function toast(text:string) {
  const item=el('div','toast',text)
  notifications.append(item)
  const timer=window.setTimeout(()=>{item.remove();toastTimers.delete(timer)},2800)
  toastTimers.add(timer)
}
station.append(notice,routing,round,cardSlot,powerSlot,keys,endingSlot,invitation,badges.element,guide)
board.append(world.element,station)
main.append(board)
app.append(main,settings.element,notifications)
document.querySelector('#skip-question')?.addEventListener('click',()=>focusQuestion(true))
quiet.addEventListener('change',()=>render())
function focusQuestion(scroll:boolean) {
  const target=cardSlot.querySelector<HTMLElement>('.question-title,h2') ?? endingSlot.querySelector<HTMLElement>('h2')
  if(target) {
    target.tabIndex=-1
    target.focus({preventScroll:true})
    const where=target.getBoundingClientRect()
    if(scroll && (where.top<0 || where.top>innerHeight*.85)) target.scrollIntoView({block:'start',behavior:'instant'})
  }
}
function play(url:string) {
  if(!game?.state.settings.sound) return
  lastSound?.pause()
  lastSound=new Audio(url)
  lastSound.volume=.22
  void lastSound.play().catch(()=>{})
}
function dispatchFeedback() {
  if(!game)return
  const e=game.effect
  if(e || game.events.length) effectNumber++
  if(e || game.events.length) {
    if(e==='wrong'||e==='failover')play(missSound)
    else if(e==='correct')play(hitSound)
    else if(e)play(rewardSound)
    // Show simultaneous awards together so the status region announces them once.
    if(game.events.length) toast(game.events.join('  ·  '))
  }
}
function doPower(id:PowerId) {
  if(!game)return
  if(!game.usePower(id)) return
  if(!game.effect) play(toolSound)
  dispatchFeedback();render()
  cardSlot.querySelector<HTMLElement>('.question-title')?.focus({preventScroll:true})
}
function worldState(g:NetworkGame):WorldView {
  const s=g.state
  const ended=g.mastered===421
  const signals:Record<string,WorldView['feedback']>={correct:'correct',wrong:'wrong',failover:'failover',mastered:'mastered',redeemed:'mastered',retransmit:'failover','boss-win':'correct'}
  const regions=[{id:'m0',title:'No assigned questions'},...modules].map(m=>({id:m.id,title:m.title,...g.regionStats(m.id)}))
  return {
    mastered:g.mastered,total:g.questions.length,rank:g.rank,bandwidth:s.bandwidth,earned:s.earned,
    uptime:s.uptime,best:s.bestUptime,multiplier:multiplier(s.uptime),links:s.links,filter:s.region,
    regions,servers:s.pool.map(id=>({id,label:g.byId.get(id)!.sourceId,bars:s.records[id].bars,mistake:s.records[id].mistake})),
    masteredServers:g.questions.filter(q=>s.records[q.id].bars===3).map(q=>({id:q.id,label:'Server '+q.sourceId+' · '+q.module})),
    currentId:g.card?.id??null,regionLocked:!!s.boss,motion:s.settings.motion&&!quiet.matches,
    feedback:ended&&g.effect?'ending':g.effect?signals[g.effect]:null,
    eventKey:effectNumber,feedbackId:s.card?.id,masterBadge:s.completed
  }
}
function bossControls(g:NetworkGame) {
  const {boss,bossTickets}=g.state
  round.replaceChildren();invitation.replaceChildren()
  if(boss && !boss.finished) {
    const bar=el('div','boss-bar')
    const label=el('div');label.append(el('strong','pixel-label','Outage Boss'),el('small','','Feedback unlocks after question 10.'))
    const health=el('progress','health');health.max=100;health.value=100
    health.setAttribute('aria-label','Network health, revealed at the end')
    bar.append(label,health);round.append(bar)
  } else if(!boss && bossTickets>0) {
    const bar=el('div','boss-offer')
    const label=el('div')
    label.append(el('strong','pixel-label','Outage Boss'),el('small','','10 mastered servers · 8/10 earns 200 BW'))
    const go=button('Start Boss','boss-button',()=>{
      if(g.startBoss()){render();focusQuestion(true)}
    })
    go.id='start-boss'
    if(g.mastered<10) {go.disabled=true;go.title='Restore at least ten servers first.'}
    bar.append(label,go);invitation.append(bar)
  }
}
function emptyCard(title:string,copy:string,action?:HTMLButtonElement) {
  const panel=el('section','result-panel')
  panel.append(el('h2','',title),el('p','',copy))
  if(action)panel.append(action)
  return panel
}
function render() {
  const g=game
  if(!g)return
  const s=g.state, boss=s.boss, current=g.card, q=g.question
  const end=g.mastered===421
  document.documentElement.dataset.motion=s.settings.motion&&!quiet.matches?'on':'off'
  world.update(worldState(g))
  badges.update(g)
  const issue=[cacheNotice,g.storageWarning].filter(Boolean).join(' ')
  notice.hidden=!issue;notice.textContent=issue
  routing.hidden=s.region==='all'||!!boss
  if(!routing.hidden) {
    const region=modules.find(m=>m.id===s.region)
    routing.textContent=region ? 'Next arrivals from '+s.region.toUpperCase()+' · '+region.title
      : 'M0 has no assigned servers. Your current network stays online.'
  }
  bossControls(g)
  powerSlot.replaceChildren();keys.hidden=!current
  endingSlot.replaceChildren()
  if(end) endingSlot.append(masterEnding(g))
  if(boss?.finished) {
    cardSlot.replaceChildren(bossReport(g,()=>{g.closeBoss();render();focusQuestion(true)}))
    return
  }
  if(!current || !q) {
    if(end) cardSlot.replaceChildren()
    else cardSlot.replaceChildren(emptyCard(s.region==='m0'?'No servers in M0':'Region complete',s.region==='m0'?'The supplied bank assigns its servers to M1–M8.':'All available servers in this region are restored.',
      button('Connect all regions','primary',()=>{g.setRegion('all');render();focusQuestion(true)})))
    return
  }
  const record=s.records[q.id]
  const checked=current.submitted && !boss
  const single=q.type==='single'||q.type==='true-false'
  const label=boss?'Boss '+(boss.cursor+1)+' / 10':'Server '+q.sourceId.padStart(3,'0')
  const canAdvance=checked || g.canSubmit
  const actionLabel=boss?(boss.cursor===9?'Finish Boss':'Next question'):checked?(end?'Finish session':'Next server'):single?'Select an answer':'Submit answer'
  const say=checked ? current.result===false ? (current.undo===null?'Retransmitted · retry scheduled':'Retry scheduled · '+record.bars+'/3 bars')
    : current.traced?'Traceroute · no bar added':record.bars===3?'Mastered · sent to the Data Center':record.bars+'/3 signal bars' : undefined
  const node=renderStudyCard({question:q,selected:current.selection,mode:boss?'boss':'network',
    result:checked?current.result:undefined,hiddenOptions:current.hidden,hint:current.hint,traced:current.traced,
    verdict:say,label,moduleLabel:g.moduleId(q).toUpperCase()+' · '+q.module,actionLabel,canAdvance},
    {pick(id){
      const accepted=g.select(id)
      if(accepted && !boss && single) g.submit(q.id)
      dispatchFeedback();render()
      if(g.card?.submitted) cardSlot.querySelector<HTMLButtonElement>('.card-next')?.focus({preventScroll:true})
      else {
        const index=q.options.findIndex(o=>o.id===id)
        cardSlot.querySelector<HTMLElement>('[data-option-index="'+index+'"]')?.focus({preventScroll:true})
      }
    },match(row,id){
      g.select(id,row);render()
      cardSlot.querySelector<HTMLElement>('[data-match-index="'+row+'"]')?.focus({preventScroll:true})
    },advance(){
      const submitPractice=!boss&&!checked
      if(submitPractice)g.submit(q.id)
      else g.next()
      dispatchFeedback();render()
      if(submitPractice)cardSlot.querySelector<HTMLElement>('.card-next')?.focus({preventScroll:true})
      else focusQuestion(true)
    }})
  node.dataset.server=q.id
  const meta=node.querySelector('.card-meta')!
  const bars=el('span','card-signal')
  if(!boss) {
    bars.setAttribute('aria-label',record.bars+' of 3 signal bars')
    bars.title=record.bars+' / 3 signal bars'
    for(let i=1;i<=3;i++)bars.append(el('i',record.bars>=i?'filled':''))
    meta.firstElementChild!.append(bars)
  }
  cardSlot.replaceChildren(node)
  powerSlot.append(powerDock(g,doPower))
}

document.addEventListener('keydown',event=>{
  const g=game, target=event.target
  if(!g || !g.card || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
    || !(target instanceof HTMLElement) || target.isContentEditable || settings.element.open || target.closest('input,textarea'))return
  const power=({f:'filter',p:'ping',t:'trace',r:'retransmit'} as Record<string,PowerId>)[event.key.toLowerCase()]
  if(power && !target.closest('select')) {event.preventDefault();doPower(power);return}
  if(/^[1-9]$/.test(event.key)) {
    const n=Number(event.key)
    const row=target.closest<HTMLSelectElement>('.match-select')??cardSlot.querySelector<HTMLSelectElement>('.match-select:enabled:has(option:checked[value=""])')
    if(row && !row.disabled && row.options[n]) {
      event.preventDefault();row.value=row.options[n].value;row.dispatchEvent(new Event('change',{bubbles:true}))
      const next=cardSlot.querySelector<HTMLElement>('.match-select:enabled:has(option:checked[value=""])')??cardSlot.querySelector<HTMLElement>('.card-next:enabled')
      next?.focus({preventScroll:true})
    } else {
      const choice=cardSlot.querySelector<HTMLButtonElement>('.answer-option[data-option-index="'+(n-1)+'"]:enabled')
      if(choice){event.preventDefault();choice.click();if(!g.card?.submitted)focusQuestion(false)}
    }
  } else if(event.key==='Enter'||event.key===' ') {
    if(target.closest('select,summary,a') || (target.closest('button')&&!target.closest('.card-next')))return
    const go=cardSlot.querySelector<HTMLButtonElement>('.card-next:enabled')
    if(go){event.preventDefault();go.click()}
  }
})
window.addEventListener('storage',event=>{
  if((event.key===GAME_KEY||event.key===null)&&game?.reload()) {clearToasts();render()}
})
async function open() {
  keys.hidden=true;badges.element.hidden=guide.hidden=true
  cardSlot.replaceChildren(emptyCard('Connecting servers…','Loading your saved question bank.'))
  try {
    const bank=await loadStudyBank()
    modules=bank.modules;cacheNotice=bank.cacheNotice??''
    game=new NetworkGame(bank.questions,modules)
    badges.element.hidden=guide.hidden=false
    render()
  } catch(error) {
    const retry=button('Try again','primary',()=>void open())
    cardSlot.replaceChildren(emptyCard('Servers unavailable',error instanceof Error?error.message:'Check your connection and try again.',retry))
  }
}
void open()
