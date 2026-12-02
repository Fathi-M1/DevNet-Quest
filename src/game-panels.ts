import { BADGES, POWERS, type NetworkGame, type PowerId } from './game.js'
import { el, button } from './ui'
import { renderStudyCard } from './study-card'

const tools = {
  filter: {color:'#aacdb8', path:'M1 2h14v3h-2v2h-2v2H9v5H6V9H4V7H2V5H1z', detail:'Remove 2 wrong choices, or 1 in multi-select.'},
  ping: {color:'#e7c886', path:'M7 1h2v2h3v2h2v2h1v2h-2V7h-2V5H9V3H7z M6 6h2v2h2v2H8V8H6z M3 9h3v3H3z M1 13h3v2H1z', detail:'Show the module and a source keyword when available.'},
  trace: {color:'#c1bae3', path:'M1 2h5v4H4v4h5V7h2V4h4v5h-4v3H4v2H1v-4h1V6H1z', detail:'Read the explanation. This answer earns no signal bar.'},
  retransmit: {color:'#e8ad9d', path:'M6 1v2h6v1h2v2h1v5h-2v2h-3v-2h2V9h1V7h-1V6H6v2H4V6H2V5H1V4h2V3h1V1z M2 10h2v2h3v2H4v-1H2z', detail:'Restore lost bars and uptime after a miss. Once per refill.'}
}
function powerIcon(key: PowerId) {
  const ns='http://www.w3.org/2000/svg'
  const svg=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path')
  svg.setAttribute('viewBox','0 0 16 16')
  svg.setAttribute('shape-rendering','crispEdges')
  svg.setAttribute('aria-hidden','true')
  path.setAttribute('fill',tools[key].color)
  path.setAttribute('d',tools[key].path)
  svg.append(path)
  return svg
}
export function powerDock(game: NetworkGame, fire: (power:PowerId) => void) {
  const panel=el('section','power-dock'); panel.setAttribute('aria-label','Power-ups')
  const top=el('div','dock-heading')
  top.append(el('h2','pixel-label','Power-ups'),el('span','wallet',game.state.bandwidth.toLocaleString()+' BW available'))
  const grid=el('div','power-grid')
  for (const key of Object.keys(POWERS) as PowerId[]) {
    const power=POWERS[key], status=game.powerStatus(key)
    const control=button('','power',()=>fire(key))
    control.dataset.power=key; control.disabled=!status.available
    const art=el('span','power-art'); art.append(powerIcon(key))
    const name=el('strong','power-name',power.name)
    const cost=el('span','power-cost',power.cost+' BW')
    const meta=el('div','power-meta')
    meta.append(cost,el('kbd','power-key',power.key))
    control.append(art,name,meta)
    control.title=tools[key].detail+(status.reason?' '+status.reason+'.':'')
    control.setAttribute('aria-label',power.name+', '+power.cost+' Bandwidth. '+control.title)
    grid.append(control)
  }
  panel.append(top,grid)
  if(game.state.boss) panel.append(el('p','dock-note','Power-ups are offline during an Outage Boss.'))
  return panel
}

const conditions: Record<string,string> = {
  'First Packet':'Answer your first question correctly.', 'Stable Link':'Reach 10 uptime.',
  Redundancy:'Earn your first Failover Link.', 'Five Nines':'Reach 50 uptime.',
  'Redemption Arc':'Redeem 10 distinct servers after mistakes.', 'Region Restored':'Master every server in a populated region.',
  'Halfway Online':'Master 211 servers.', 'Clean Run':'Answer 10 in a row correctly without power-ups.',
  'DevNet Master':'Master all 421 servers.'
}
export function badgeShelf() {
  const details=el('details','shelf')
  details.id='badges'
  const summary=el('summary','shelf-title')
  const count=el('span','shelf-count')
  summary.append(el('span','pixel-label','Badges'),count)
  const grid=el('ul','badge-grid')
  const badges=BADGES.map((name,i)=>{
    const item=el('li','game-badge')
    const symbol=el('span','badge-emblem')
    const marks=['◆','Ⅱ','∞','Ⅴ','↺','✦','◐','✧','★']
    symbol.textContent=marks[i];symbol.setAttribute('aria-hidden','true')
    const label=el('div')
    label.append(el('strong','',name),el('small','',conditions[name]))
    item.append(symbol,label);grid.append(item)
    return item
  })
  details.append(summary,grid)
  return {element:details, update(game:NetworkGame) {
    count.textContent=game.state.badges.length+' / '+BADGES.length
    badges.forEach((node,i)=>{
      const unlocked=game.state.badges.includes(BADGES[i])
      node.classList.toggle('unlocked',unlocked)
      node.setAttribute('aria-label',BADGES[i]+(unlocked?', unlocked. ':', locked. ')+conditions[BADGES[i]])
    })
  }}
}

export function gameGuide() {
  const guide=el('details','shelf')
  const title=el('summary','shelf-title')
  title.append(el('span','pixel-label','How to play'))
  const body=el('div','guide-body')
  const lines=[
    ['Restore a server','Three correct answers in a row fill its signal bars. A mistake resets its bars and brings it back after two other questions when enough servers remain.'],
    ['Route new servers','Mastered servers move to the Data Center. With seven or fewer left in your network, up to three more join in bank order. Pick a region to filter new arrivals.'],
    ['Build uptime','Correct answers earn 10 BW. Uptime of 5, 10 and 20 raises that to 15, 20 and 30 BW. Each 20 uptime earns one Failover Link, up to three. It automatically protects uptime on a miss.'],
    ['Earn Bandwidth','Mastery pays 50 extra BW, or 75 for redeeming a mistaken server. Rank follows lifetime earnings. Spending only affects your wallet.'],
    ['Use a power-up',Object.entries(POWERS).map(([key,p])=>p.name+' ('+p.cost+' BW) — '+tools[key as PowerId].detail).join('\n')],
    ['Face an outage','Every 30 first-time masteries unlock one optional Boss. Score 8/10 for 200 BW. Missed servers return with two filled bars.']
  ]
  for(const [heading,copy] of lines) body.append(el('h3','',heading),el('p','',copy))
  guide.append(title,body);return guide
}

export function bossReport(game:NetworkGame, close:()=>void) {
  const boss=game.state.boss!
  const card=el('section','result-panel boss-report')
  card.id='boss-result'; card.setAttribute('aria-label','Outage Boss results')
  const pass=boss.score!>=8
  card.append(el('span','panel-kicker','Outage Boss'),el('h2','',pass?'Outage contained':'Recovery needed'))
  const score=el('div','score-row')
  score.append(el('strong','score-value',boss.score+' / 10'),el('span','',pass?'+200 Bandwidth':'8 correct answers needed for the bonus'))
  const health=el('progress','health')
  health.max=100; health.value=boss.health; health.setAttribute('aria-label','Network health')
  card.append(score,el('p','',boss.health+'% network health'),health)
  if(boss.missed.length) {
    card.append(el('p','',boss.missed.length+' missed '+(boss.missed.length===1?'server returns':'servers return')+' with 2/3 signal bars.'))
    for(const id of boss.missed) {
      const q=game.byId.get(id)!, saved=boss.cards.find(c=>c.id===id)!
      const row=el('details','boss-miss')
      row.name='boss-review'
      row.append(el('summary','','Review server '+q.sourceId+' · '+q.module))
      row.ontoggle=()=>{
        if(!row.open || row.querySelector('article')) return
        row.append(renderStudyCard({question:q,selected:saved.selection,mode:'review',result:false,
          label:'Server '+q.sourceId,actionLabel:'',canAdvance:false}, {pick(){},match(){},advance(){}}))
      }
      card.append(row)
    }
  }
  const resume=button('Return to network','primary',close)
  resume.id='end-boss';card.append(resume)
  return card
}

export function masterEnding(game:NetworkGame) {
  const section=el('section','result-panel ending')
  section.id='master-ending';section.setAttribute('aria-label','DevNet Master')
  section.append(el('span','panel-kicker','421 / 421 online'),el('h2','','DevNet Master'),el('p','','Every server is gold. Your network is fully restored.'))
  const metrics=el('dl','ending-metrics')
  const s=game.summary
  for (const [label,value] of Object.entries({'Answered':s.answered.toLocaleString(),'Accuracy':s.accuracy+'%',
    'Bandwidth earned':s.earned.toLocaleString(),'Best uptime':s.bestUptime,'Power-ups used':s.usedPowers})) {
    const item=el('div')
    item.append(el('dt','',label),el('dd','',String(value)));metrics.append(item)
  }
  section.append(metrics)
  return section
}

export function settingsPanel(actions:{get:()=>NetworkGame|undefined; refresh:()=>void; reset:()=>void}) {
  const dialog=el('dialog','settings-box')
  dialog.id='settings-dialog'
  dialog.setAttribute('aria-labelledby','settings-title')
  const prefs=el('div')
  const title=el('h2','','Settings')
  title.id='settings-title'
  const done=button('Done','primary',()=>dialog.close())
  const option=(id:'sound'|'motion',label:string,detail:string)=>{
    const row=el('label','setting')
    const text=el('span')
    text.append(el('strong','',label),el('small','',detail))
    const input=el('input');input.type='checkbox';input.id=id
    input.onchange=()=>{actions.get()?.setSettings({[id]:input.checked});actions.refresh()}
    row.append(text,input);prefs.append(row)
    return input
  }
  const sound=option('sound','Sound effects','Short sounds for answers and rewards.')
  const motion=option('motion','World motion','Pip and server animations follow your device’s reduced-motion preference.')
  const resetPrompt=el('div','reset-confirm')
  resetPrompt.setAttribute('aria-label','Confirm reset')
  const warning=el('p','','Reset every server, badge and Bandwidth reward on this device? This starts again at question 1.')
  const reset=button('Reset game','danger',()=>{
    prefs.hidden=true; controls.hidden=true; resetPrompt.hidden=false; cancel.focus()
  })
  reset.id='reset-game'
  const cancel=button('Keep playing','primary',()=>{showPrefs();reset.focus()})
  const confirm=button('Confirm reset','danger',()=>{actions.reset();dialog.close()})
  confirm.id='confirm-reset'
  resetPrompt.append(warning,cancel,confirm)
  const controls=el('div','settings-actions')
  controls.append(reset,done);dialog.append(title,prefs,controls,resetPrompt)
  function showPrefs(){prefs.hidden=false;controls.hidden=false;resetPrompt.hidden=true}
  return {element:dialog,open() {
    const game=actions.get()
    if(!game)return
    sound.checked=game.state.settings.sound
    motion.checked=game.state.settings.motion
    showPrefs();dialog.showModal();done.focus()
  }}
}
