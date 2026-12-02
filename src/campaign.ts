import { achievements, missionStars, startSession, stats } from './engine/index'
import type { Bank } from './engine/model'
import { chapters, missions } from './campaign-model'
import type { Mission, Module } from './campaign-model'
import type { PracticeContext } from './practice'
import { TREASURES } from './account'
import { button, el, icon, image, meter } from './ui'
import type { Icon } from './ui'

const crystals = new URL('../assets/crystal-cluster.svg',import.meta.url).href
const vault = new URL('../assets/vault.svg',import.meta.url).href
const badgeArt = import.meta.glob<string>('../assets/icons/*.svg',{eager:true,query:'?url',import:'default'})
const realms=['Amethyst Highlands','Moonstone Vale','The Astral Peaks','Violet Citadel','Starlight Basin','Twilight Crossing']
const roman=(value:number)=>value<10?['','I','II','III','IV','V','VI','VII','VIII','IX'][value]:String(value)
const ordinal=(n:number)=>String(n).padStart(2,'0')
type CampaignContext = PracticeContext & { journal:()=>void; modules:Module[] }
let bank:Bank='original', selected=0, page=0
export function resetMap(){bank='original'; selected=0; page=0}
function starRow(stars:number) {
  const group=el('span','star-row')
  group.setAttribute('aria-label',stars+' of 3 stars')
  for(let i=1;i<=3;i++) group.append(icon('star',i<=stars?'earned':''))
  return group
}
function statCell(symbol:Icon, value:string, label:string, color:string) {
  const cell=el('div','stat-cell')
  const glyph=el('span','stat-icon '+color)
  glyph.append(icon(symbol))
  const words=el('div')
  words.append(el('strong','',value),el('small','',label))
  cell.append(glyph,words)
  return cell
}
export function renderCampaign(host:HTMLElement,ctx:CampaignContext) {
  const {questions,progress,modules}=ctx
  if(!questions.some(q=>q.bank===bank) && questions.length) bank=questions[0].bank
  const bankQuestions=questions.filter(q=>q.bank===bank)
  const preview=!bankQuestions.length
  const nodes:Mission[]=preview?modules.map(module=>({title:module.title,module,part:1,parts:1,questions:[]})):missions(questions,modules,bank)
  const pages=chapters(nodes)
  selected=Math.min(selected,Math.max(0,nodes.length-1))
  page=Math.min(page,Math.max(0,pages.length-1))
  const visible=pages[page]??[], offset=pages.slice(0,page).flat().length
  const current=nodes[selected], currentStats=stats(progress,current?.questions??[])
  const summary=stats(progress,bankQuestions), totals=stats(progress,questions)
  const percent=summary.verifiedTotal?Math.round(100*summary.mastered/summary.verifiedTotal):0
  const draw=()=>renderCampaign(host,ctx)
  host.replaceChildren()
  const head=el('section','campaign-head')
  const titleBlock=el('div')
  const eyebrow=el('div','eyebrow section-overline')
  eyebrow.append(icon('spark'),document.createTextNode('DEVNET ASSOCIATE'))
  const introduction=preview?'Explore the course map and import your question bank to begin.':
    bankQuestions.length+(bank==='original'?' original questions':' bonus questions')+' across '+nodes.length+' missions. Select a waypoint to begin.'
  titleBlock.append(eyebrow,el('h1','','Campaign atlas'),el('p','subhead',introduction))
  const rank=el('div','rank-card')
  const seal=el('span','rank-seal');seal.append(icon('gem'))
  const rankWords=el('div','rank-words'),rankTitle=el('div','rank-title')
  rankTitle.append(el('strong','','Level '+totals.level),el('span','',progress.xp%200+' / 200 XP'))
  rankWords.append(rankTitle,meter(progress.xp%200,200))
  rank.append(seal,rankWords);head.append(titleBlock,rank);host.append(head)
  const active=progress.session
  if(active&&!active.finished) {
    const resume=el('div','resume-bar')
    resume.append(icon('flag'),el('span','','In progress · '+active.title),button('Resume round',()=>ctx.go('session'),'text-btn'))
    host.append(resume)
  }
  const layout=el('div','campaign-grid')
  const chart=el('section','map-card')
  chart.setAttribute('aria-label','Campaign map')
  const bar=el('div','map-titlebar')
  const realmTag=el('span','eyebrow')
  realmTag.append(icon('map'),document.createTextNode(preview?'COURSE MAP':'CHAPTER '+roman(page+1)))
  const realmName=el('h2','realm-name',realms[page%realms.length])
  const mapName=el('div');mapName.append(realmTag,realmName);bar.append(mapName)
  const compass=el('span','north-mark')
  compass.setAttribute('aria-hidden','true')
  compass.append(el('small','','N'),icon('compass'))
  bar.append(compass);chart.append(bar)
  const mapArea=el('div','orbital-field')
  const orbit=el('div','orbit')
  orbit.setAttribute('aria-label',preview?'Official course modules':'Missions')
  orbit.append(el('div','trail'))
  const center=el('div','mastery-dial')
  const dialIcon=el('div','dial-star');dialIcon.append(icon('spark'))
  center.append(dialIcon,el('strong','dial-value',percent+'%'),el('span','dial-label','MASTERY'),el('span','dial-divider','◆'),el('small','dial-detail',summary.mastered+' / '+summary.verifiedTotal+' verified'))
  orbit.append(center)
  visible.forEach((m,i)=>{
    const global=offset+i, focus=global===selected, stars=missionStars(progress,m.questions)
    const theta=(-90+360*i/visible.length)*Math.PI/180
    const node=el('button','waypoint'+(focus?' selected':'')+(stars===3?' mastered':''))
    node.type='button'
    node.style.left=(50+50*Math.cos(theta))+'%'
    node.style.top=(50+50*Math.sin(theta))+'%'
    node.setAttribute('aria-label',(preview?'Module ':'Mission ')+(global+1)+' · '+m.title)
    node.setAttribute('aria-pressed',String(focus))
    node.title=m.title+(m.parts>1?' · Part '+m.part:'')
    node.append(el('span','waypoint-stone',ordinal(global+1)),starRow(stars))
    node.onclick=()=>{ctx.play('click');selected=global;draw();host.querySelector<HTMLButtonElement>('.waypoint.selected')?.focus({preventScroll:true})}
    orbit.append(node)
  })
  mapArea.append(orbit);chart.append(mapArea)
  const mapFoot=el('div','map-foot')
  const legend=el('div','map-legend')
  for(const [kind,label] of [['chosen','Selected'],['available','Available'],['complete','Mastered']]) {
    const item=el('span');item.append(el('i',kind),document.createTextNode(label));legend.append(item)
  }
  mapFoot.append(legend)
  if(pages.length>1) {
    const pager=el('div','pager')
    const turn=(delta:number)=>{page+=delta;selected=pages.slice(0,page).flat().length;ctx.play('click');draw();host.querySelector<HTMLButtonElement>(delta>0?'.pager .next:not(:disabled),.pager .prev':'.pager .prev:not(:disabled),.pager .next')?.focus({preventScroll:true})}
    for(const delta of [-1,1]) {
      if(delta===1) pager.append(el('span','',String(page+1)+' / '+pages.length))
      const b=button('',()=>turn(delta),delta<0?'prev':'next','chev')
      b.setAttribute('aria-label',delta<0?'Previous chapter':'Next chapter')
      b.disabled=page+delta<0||page+delta>=pages.length;pager.append(b)
    }
    mapFoot.append(pager)
  }
  chart.append(mapFoot);layout.append(chart)
  const sidebar=el('aside','mission-side')
  const mission=el('section','mission-card')
  const cardTop=el('div','card-kicker')
  cardTop.append(icon('flag'),document.createTextNode(preview?'COURSE PREVIEW':'SELECTED MISSION'))
  mission.append(cardTop)
  const intro=el('div','mission-intro')
  const info=el('div','mission-info')
  info.append(el('span','mission-number',(preview?'Module ':'Mission ')+ordinal(selected+1)),el('h2','',current?.title??'Import your question bank'))
  intro.append(info,image(crystals,'crystal-art'));mission.append(intro)
  const desc=el('div','mission-meta')
  if(preview) {
    const topics=current?.module?.topics.filter(t=>!t.title.toLowerCase().includes('summary')).slice(0,3).map(t=>t.title)
    desc.append(icon('book'),el('span','',topics?.join(' · ')||'Official course modules'))
  } else {
    desc.append(icon('stacked'),el('span','',currentStats.total+' questions'),el('i','bullet','·'),el('span','',current&&current.parts>1?'Part '+current.part+' of '+current.parts:'Learning mode'))
  }
  mission.append(desc)
  const line=el('div','mission-mastery');line.append(el('span','','Mission mastery'),el('strong','',currentStats.mastered+' / '+currentStats.verifiedTotal))
  mission.append(line,meter(currentStats.mastered,currentStats.verifiedTotal))
  if(!preview && currentStats.total>currentStats.verifiedTotal) mission.append(el('small','dispute-count',(currentStats.total-currentStats.verifiedTotal)+' unresolved · excluded from mastery'))
  const start=()=>{
    if(preview||!current?.questions.length){ctx.go('settings');return}
    if(active&&!active.finished && !window.confirm('Start this mission and replace the active round? Your completed answers stay in your journal.')) return
    startSession(progress,questions,{mode:'campaign',bank,ids:current.questions.map(q=>q.id),title:current.title+(current.parts>1?' · Part '+current.part:''),format:'learning'})
    ctx.save();ctx.play('click');ctx.go('session')
  }
  mission.append(button(preview?'Import question bank':'Start mission',start,'mission-start',preview?'upload':'practice'))
  const treasure=el('section','treasure-card')
  treasure.append(image(vault,'vault-art'))
  const reward=el('div','treasure-copy')
  const next=TREASURES.find(t=>progress.xp<t.xp)
  reward.append(el('div','card-kicker','TREASURE VAULT'),el('h3','',next?.title??'Vault complete'),el('span','',next?'Unlock at '+next.xp+' XP':'All treasures collected'))
  treasure.append(reward);sidebar.append(mission,treasure);layout.append(sidebar);host.append(layout)
  const statsBar=el('section','stats-ribbon');statsBar.setAttribute('aria-label','Player statistics')
  statsBar.append(statCell('flame',totals.dailyStreak+(totals.dailyStreak===1?' day':' days'),'Daily streak','amber'),statCell('target',totals.correct+totals.incorrect?totals.accuracy+'%':'—','Accuracy','lilac'),statCell('gem',String(totals.mastered),'Mastered','aqua'),statCell('spark',String(progress.bestCombo),'Best combo','rose'))
  host.append(statsBar)
  const achHead=el('div','ach-heading')
  achHead.append(el('h2','','Achievements'),button('View journal',ctx.journal,'text-btn','journal'))
  const cards=el('div','achievements')
  const art=['bolt','flame','shield']
  achievements(progress,questions).slice(0,3).forEach((award,i)=>{
    const card=el('article','ach-card'+(award.unlocked?' unlocked':''))
    const medallion=el('span','medallion medal-'+i)
    medallion.append(image(badgeArt['../assets/icons/'+art[i]+'.svg']))
    const words=el('div')
    words.append(el('h3','',award.title),el('p','',award.description))
    card.append(medallion,words);if(award.unlocked)card.append(icon('check'));cards.append(card)
  })
  host.append(achHead,cards)
  if(questions.some(q=>q.bank==='original')&&questions.some(q=>q.bank==='bonus')) {
    const switcher=el('select','bank-select')
    switcher.setAttribute('aria-label','Campaign bank')
    for(const [key,name] of [['original','Original campaign'],['bonus','Bonus assessments']]){const item=el('option','',name);item.value=key;switcher.append(item)}
    switcher.value=bank;switcher.onchange=()=>{bank=switcher.value as Bank;selected=page=0;draw();host.querySelector<HTMLElement>('.bank-select')?.focus()}
    mapName.append(switcher)
  }
}
