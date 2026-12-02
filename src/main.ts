import '../assets/tokens.css'
import './style.css'
import { el, icon, type Icon } from './ui'
import { renderCampaign, resetMap } from './campaign'
import { renderSettings, renderJournal } from './account'
import { renderPractice, renderSession } from './practice'
import { parseBankDocument, parseProgress, newProgress, loadProgress, saveProgress, PROGRESS_KEY } from './engine/index'
import type { Progress, Question } from './engine/model'
import type { Module } from './campaign-model'
import { readImportedBank, persistBank, BANK_KEY } from './bank-storage'
import { fetchReviewer } from './reviewer-source'
import { withStudyGuide, type ReviewerIndex } from './study-guide'

const app=document.querySelector<HTMLElement>('#app')!
const host=el('main','main-wrap')
host.id='main'
host.tabIndex=-1
document.querySelector<HTMLAnchorElement>('.skip')?.addEventListener('click',event=>{
  event.preventDefault()
  host.focus()
  host.scrollIntoView({block:'start'})
})
const status=el('div','app-notice');status.setAttribute('role','status');status.hidden=true
const top=el('header','topbar'), shell=el('div','topbar-inner')
const brand=el('a','brand');brand.href='#campaign';brand.setAttribute('aria-label','DevNet Quest campaign')
const mark=el('span','brand-mark');mark.append(icon('gem'))
const wordmark=el('span','brand-word');wordmark.append(el('strong','','DevNet Quest'),el('small','','ROAD TO 421'))
brand.append(mark,wordmark);shell.append(brand)
type View='campaign'|'practice'|'session'|'journal'|'settings'
type Cue='correct'|'incorrect'|'streak'|'reward'|'level-up'|'click'
const entries:[View,string,Icon][]=[['campaign','Campaign','map'],['practice','Practice','practice'],['journal','Journal','journal']]
function navigation(cls:string, mobile=false) {
  const nav=el('nav',cls);nav.setAttribute('aria-label',mobile?'Mobile navigation':'Main navigation')
  const links:[View,string,Icon][]=mobile?[...entries,['settings','Settings','settings']]:entries
  links.forEach(([view,label,glyph])=>{
    const a=el('a','nav-item');a.href='#'+view;a.dataset.view=view;a.append(icon(glyph),el('span','',label));nav.append(a)
  })
  return nav
}
shell.append(navigation('desktop-nav'))
const tools=el('div','nav-tools')
const mute=el('button','icon-button');mute.type='button';mute.id='quick-mute';mute.disabled=true
const preferences=el('a','icon-button');preferences.href='#settings';preferences.dataset.view='settings'
preferences.setAttribute('aria-label','Settings');preferences.title='Settings';preferences.append(icon('settings'))
tools.append(mute,preferences);shell.append(tools);top.append(shell)
const bottom=navigation('bottom-nav',true)
app.append(top,status,host,bottom)
const audioFiles=import.meta.glob<string>('../assets/sounds/*.wav',{eager:true,import:'default',query:'?url'})
const sounds=new Map<Cue,HTMLAudioElement>()
let interacted=false
for(const event of ['pointerdown','keydown','click']) document.addEventListener(event,()=>interacted=true,{once:true,capture:true})
let questions:Question[]=[],modules:Module[]=[],progress:Progress=newProgress(),ready=false,blockedSave=false,lastSaved:string|null=null
function notice(text:string){status.textContent=text;status.hidden=!text}
function play(cue:Cue) {
  if(!interacted||progress.settings.muted||!progress.settings.volume) return
  const player=sounds.get(cue)??new Audio(audioFiles['../assets/sounds/'+cue+'.wav'])
  sounds.set(cue,player);player.volume=progress.settings.volume;player.currentTime=0
  void player.play().catch(()=>{})
}
function updatePreferences() {
  document.documentElement.classList.toggle('reduce-motion',progress.settings.reducedMotion)
  mute.replaceChildren(icon(progress.settings.muted?'mute':'sound'))
  mute.setAttribute('aria-label',progress.settings.muted?'Unmute sound':'Mute sound')
  mute.title=progress.settings.muted?'Unmute sound':'Mute sound'
  mute.setAttribute('aria-pressed',String(progress.settings.muted))
  for(const p of sounds.values()){p.muted=progress.settings.muted;p.volume=progress.settings.volume}
}
function save() {
  updatePreferences()
  if(blockedSave) return
  try {
    if(localStorage.getItem(PROGRESS_KEY)!==lastSaved) {
      progress=loadProgress(questions);lastSaved=localStorage.getItem(PROGRESS_KEY)
      render();notice('Another tab updated this save. Its latest progress is now loaded.')
      return
    }
    saveProgress(progress);lastSaved=localStorage.getItem(PROGRESS_KEY)
  } catch(error){notice('Progress could not be saved on this device. Export a backup in Settings. '+reason(error))}
}
mute.onclick=()=>{progress.settings.muted=!progress.settings.muted;save();play('click');if(view()==='settings')render()}
function view():View {
  const route=location.hash.slice(1)
  return ['practice','session','journal','settings'].includes(route)?route as View:'campaign'
}
function go(route:View) {
  if(location.hash!=='#'+route) history.pushState(null,'','#'+route)
  navigate()
}
function reason(error:unknown){return error instanceof Error?error.message:String(error)}
function importProgress(raw:unknown) {
  const next=parseProgress(raw,questions)
  saveProgress(next);progress=next;lastSaved=localStorage.getItem(PROGRESS_KEY);blockedSave=false;notice('');render()
}
function reset(){importProgress(newProgress());resetMap()}
function render() {
  if(!ready) return
  const route=view()
  updatePreferences()
  document.querySelectorAll<HTMLElement>('[data-view]').forEach(n=>{
    const active=n.dataset.view===(route==='session'?'practice':route)
    n.classList.toggle('active',active);if(active)n.setAttribute('aria-current','page');else n.removeAttribute('aria-current')
  })
  const ctx={questions,modules,progress,go,play,save,importProgress,reset,journal:()=>go('journal')}
  host.dataset.route=route
  if(route==='settings')renderSettings(host,ctx)
  else if(route==='journal')renderJournal(host,ctx)
  else if(route==='practice')renderPractice(host,ctx)
  else if(route==='session'&&progress.session)renderSession(host,ctx)
  else if(route==='session'){go('practice');return}
  else renderCampaign(host,ctx)
  document.title=(route==='campaign'?'Campaign atlas':route==='session'?'Active round':route[0].toUpperCase()+route.slice(1))+' · DevNet Quest'
}
function navigate(){render();window.scrollTo(0,0);host.focus({preventScroll:true})}
window.addEventListener('hashchange',navigate)
window.addEventListener('storage',event=>{
  if(!ready||![PROGRESS_KEY,BANK_KEY,null].includes(event.key))return
  if(event.key===BANK_KEY||event.key===null){location.reload();return}
  try {progress=loadProgress(questions);lastSaved=localStorage.getItem(PROGRESS_KEY);render()}
  catch(error){blockedSave=true;notice(reason(error))}
})
function opening(title:string, message:string) {
  const section=el('section','source-status')
  section.setAttribute('role','status')
  const symbol=el('span','rank-seal')
  symbol.append(icon('gem'))
  section.append(symbol,el('h1','',title),el('p','subhead',message))
  host.replaceChildren(section)
  return section
}
async function campaignQuestions(index:ReviewerIndex):Promise<Question[]> {
  // Honor saved banks from earlier releases so existing sessions keep their IDs.
  try {
    const saved=await readImportedBank()
    if(saved) {
      const cached=parseBankDocument(saved)
      if(cached.questions.length) return withStudyGuide(cached,index)
    }
  } catch { /* A missing or damaged cache is replaced after a successful fetch. */ }
  if(import.meta.env.DEV) {
    try {
      const local=await fetch('./local-data/questions.json',{cache:'no-store'})
      if(local.ok&&local.headers.get('content-type')?.includes('application/json')) {
        const bank=parseBankDocument(await local.json())
        if(bank.questions.length)return withStudyGuide(bank,index)
      }
    } catch { /* A fresh checkout can always use the official source. */ }
  }
  opening('Preparing your campaign','Loading the original missions and bonus assessments from the DevNet reviewer…')
  const bank=await fetchReviewer(index)
  try {await persistBank(bank)}
  catch {notice('Your campaign is ready. This browser could not cache the questions and will download them again next time.')}
  return withStudyGuide(bank,index)
}
async function init() {
  notice('')
  opening('Opening campaign atlas','Checking this device for your saved campaign…')
  try {
    const [catalog,index]=await Promise.all(['modules','reviewer-index'].map(async name=>{
      const response=await fetch('./data/'+name+'.json')
      if(!response.ok)throw Error('The course map could not be loaded ('+response.status+').')
      return response.json()
    }))
    modules=catalog
    questions=await campaignQuestions(index)
  } catch(error) {
    const panel=opening('Campaign unavailable',reason(error)+' Check your connection and retry.')
    const retry=el('button','mission-start','Retry connection')
    retry.type='button'
    retry.onclick=()=>{retry.disabled=true;void init()}
    panel.append(retry)
    return
  }
  try {
    progress=loadProgress(questions);lastSaved=localStorage.getItem(PROGRESS_KEY)
  } catch(error){blockedSave=true;notice(reason(error)+' You can restore a progress backup or reset progress in Settings.')}
  ready=true;mute.disabled=false;render()
}
void init()
