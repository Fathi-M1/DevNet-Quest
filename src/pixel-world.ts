import './pixel-world.css'
import packet from '../assets/network-packet.svg'

export interface WorldServer { id: string; label: string; bars: number; mistake: boolean }
export interface WorldRegion { id: string; title: string; mastered: number; total: number }
export interface WorldView {
  mastered: number; total: number; rank: string; bandwidth: number; earned: number
  uptime: number; best: number; multiplier: number; links: number; filter: string
  regions: WorldRegion[]; servers: WorldServer[]; currentId: string | null
  regionLocked?: boolean; motion?: boolean; masterBadge?: boolean
  feedback?: 'correct'|'wrong'|'failover'|'mastered'|'ending'|null
  feedbackId?: string; eventKey?: string|number
  masteredServers?: {id:string; label:string}[]
}

const NS = 'http://www.w3.org/2000/svg'
function tag<K extends keyof HTMLElementTagNameMap>(name: K, cls = '', label = '') {
  const node = document.createElement(name)
  if (cls) node.className = cls
  if (label) node.textContent = label
  return node
}
function svg(width: number, height: number, cls = '') {
  const node = document.createElementNS(NS, 'svg')
  node.setAttribute('viewBox', '0 0 ' + width + ' ' + height)
  node.setAttribute('shape-rendering', 'crispEdges')
  node.setAttribute('aria-hidden', 'true')
  if (cls) node.setAttribute('class', cls)
  return node
}
function path(parent: SVGElement, shape: string, color: string) {
  const part = document.createElementNS(NS,'path')
  part.setAttribute('d', shape)
  part.setAttribute('fill', color)
  parent.append(part)
  return part
}
function rect(parent: SVGElement, x: number, y: number, w: number, h: number, color: string) {
  return path(parent, 'M' + x + ' ' + y + 'h' + w + 'v' + h + 'h-' + w + 'z', color)
}
const icons = {
  chip: 'M5 0h6v2h2v2h2v8h-2v2h-2v2H5v-2H3v-2H1V4h2V2h2z M5 4v8h6V4z',
  bolt: 'M8 0h6l-4 6h4L4 16l2-7H2z',
  wave: 'M0 9h3V6h3V2h3v7h2V7h5v2h-4v3H8V7H7v2H5v2H0z',
  flag: 'M2 1h2v1h8V1h2v8h-2v2H4v4H2z',
  link: 'M1 3h2V1h5v2h2v3H8V4H4v1H3v3h2v2H2V8H0V4h1z M6 10h2v2h4v-1h1V8h-2V6h3v2h2v4h-2v2h-5v-2H6z M5 9l5-5 2 2-5 5z',
  gear: 'M6 0h4v3h2V2h2v2h-1v2h3v4h-3v2h1v2h-2v-1h-2v3H6v-3H4v1H2v-2h1v-2H0V6h3V4H2V2h2v1h2z M6 6v4h4V6z',
  map: 'M0 4h3V2h4v1h3V2h3V0h3v12h-3v2h-3v1H7v-1H4v2H0z M2 5v8h1v-1h2V4H4v1z M7 5v7h2V6z M11 5v7h1v-1h2V3h-1v2z',
}
function glyph(key: keyof typeof icons) {
  const node = svg(16,16,'pw-glyph')
  path(node,icons[key],'currentColor').setAttribute('fill-rule','evenodd')
  return node
}
function serverSprite() {
  const node = svg(21,29,'pw-server-sprite')
  path(node,'M4 2h12v1h2v2h2v19h-2v3h-3v1h-2v-2H7v2H4v-2H2v-2H1V5h2V3h1z','#15283a')
  path(node,'M4 4h11v1h2v2H3V5h1z','var(--rack-cap,#a4c5b9)')
  path(node,'M3 7h13v17H3z','var(--rack-body,#608f89)')
  path(node,'M16 6h2v1h1v15h-1v2h-2z','var(--rack-side,#466a70)')
  rect(node,3,7,1,16,'var(--rack-cap,#a4c5b9)')
  rect(node,5,8,10,7,'#24394a')
  rect(node,6,9,8,1,'#365466')
  rect(node,7,11,2,2,'var(--rack-eye,#abd4bc)')
  rect(node,11,11,2,2,'var(--rack-eye,#abd4bc)')
  rect(node,5,17,9,2,'#314e5b')
  rect(node,5,20,6,1,'#314e5b')
  rect(node,12,20,2,1,'var(--rack-eye,#abd4bc)')
  rect(node,4,23,12,1,'#476b70')
  return node
}

function dataCenter() {
  const node = svg(96,51,'pw-depot-sprite')
  const dark='#192c3b', stone='#63767c', shade='#445969'
  path(node,'M4 46h4V28h4v-4h12v-6h10v-4h15v-2h13v3h8v6h8v5h9v4h4v16h3v3H4z',dark)
  path(node,'M10 30h15v15H10zm17-10h9v25h-9zm11-4h17v29H38zm18 0h10v29H56zm14 8h7v21h-7zm9 5h7v16h-7z',stone)
  path(node,'M51 15h6v30h-6z M64 18h5v27h-5z M21 29h5v16h-5zm62 2h5v14h-5z',shade)
  path(node,'M9 28h15v2H9z M26 19h11v2H26z M36 15h20v2H36z M54 13h10v2H54z M69 21h9v3H69z M78 27h9v2H78z','#bed0bd')
  path(node,'M9 44h80v2H9z M5 46h86v2H5z','#819a90')
  rect(node,34,5,1,13,stone); rect(node,32,6,6,1,stone); rect(node,33,3,3,2,'#ddba7c')
  rect(node,60,3,2,11,shade); rect(node,60,2,2,2,'#dcb785')
  for (const [x,y,w,h] of [[12,32,8,8],[28,24,6,10],[41,21,9,18],[58,18,5,20],[71,27,5,13],[79,32,4,9]]) {
    rect(node,x-1,y-1,w+2,h+2,dark)
    rect(node,x,y,w,h,'#334951')
    for(let k=0;k<h;k+=4) {
      const light=rect(node,x,y+k,w,2,'#57675e')
      light.classList.add('pw-gold-window')
    }
  }
  for (let i=0;i<5;i++) rect(node,12+i*3,25,2,2,'#8fa5a0')
  path(node,'M39 42h24v2H39zm3-3h19v2H42z',shade)
  return node
}
function pipSprite() {
  const image = tag('img','pw-pip-sprite')
  image.alt = ''
  image.src = packet
  return image
}
function regionIcon(index:number) {
  const node=svg(30,16,'pw-region-icon')
  path(node,'M1 13h3v-1h20v1h5v2h-3v1H5v-1H1z','var(--island-shadow)')
  path(node,'M2 12h3v-1h18v1h5v2H2z','var(--island-green)')
  const type=index%4
  if (type===0 || type===3) {
    path(node,'M5 11V9h2V7h1V4h2v3h1v2h2v2z','var(--island-green)')
    rect(node,8,10,2,2,'var(--island-shadow)')
  }
  if(type===1 || type===3) {
    path(node,'M10 11V6h2V4h2V2h2v2h2v2h2v5z','var(--island-shadow)')
    path(node,'M13 4h1V2h2v2h1v2h-4z','var(--island-light)')
  }
  const x=type===2?9:18
  rect(node,x,5,5,7,'var(--island-green)')
  rect(node,x+1,2,1,3,'var(--island-green)')
  rect(node,x+1,6,3,1,'var(--island-shadow)')
  rect(node,x+1,8,2,1,'var(--island-light)')
  if(type===2){rect(node,16,7,6,5,'var(--island-green)');rect(node,17,8,4,1,'var(--island-shadow)')}
  return node
}
function stat(key:string, label:string, icon:keyof typeof icons) {
  const block=tag('div','pw-stat')
  block.dataset.stat = key
  const heading=tag('span','pw-stat-label',label)
  const value=tag('strong','pw-stat-value','0')
  const body=tag('span','pw-stat-body')
  body.append(heading,value)
  block.append(glyph(icon),body)
  return {block,value}
}

export function createPixelWorld(actions:{onSettings:()=>void; onRegion:(id:string)=>void}) {
  const element=tag('div','pw-world')
  const header=tag('header','pw-hud')
  const identity=tag('div','pw-brand')
  const logo=pipSprite()
  logo.className='pw-brand-logo'
  const brandTitle=tag('h1','pw-title','DevNet Quest')
  const rank=tag('span','pw-rank')
  const rankLine=tag('div','pw-rank-line')
  const masterEmblem=tag('span','pw-master-emblem')
  masterEmblem.hidden=true
  masterEmblem.setAttribute('role','img')
  masterEmblem.setAttribute('aria-label','DevNet Master badge earned')
  masterEmblem.title='DevNet Master badge · All 421 servers restored'
  const emblem=svg(16,14,'pw-master-icon')
  path(emblem,'M6 1h4v2h2v1h2v5h-2v1h-2v1H6v-1H4V9H2V4h2V3h2z','#c6a568')
  path(emblem,'M7 2h2v2h2v1h2v3h-2v1H9v1H7V9H5V8H3V5h2V4h2z','#edce93')
  path(emblem,'M7 4h2v1h2v2H9v1H7V7H5V5h2z','#8d6e48')
  path(emblem,'M4 10h3v3H5v-1H3v-1h1zm5 0h3v1h1v1h-2v1H9z','#d1ad72')
  masterEmblem.append(emblem)
  rankLine.append(rank,masterEmblem)
  identity.append(logo)
  const brandText=tag('div','pw-brand-text')
  brandText.append(brandTitle,rankLine)
  identity.append(brandText)
  const meterBox=tag('div','pw-master-meter')
  const meterTitle=tag('span','pw-meter-title')
  const track=tag('div','pw-progress')
  const fill=tag('span')
  track.append(fill)
  track.setAttribute('role','progressbar')
  track.setAttribute('aria-valuemin','0')
  track.setAttribute('aria-label','Servers mastered')
  meterBox.append(meterTitle,track)
  const bw=stat('bandwidth','Bandwidth','bolt'), up=stat('uptime','Uptime','wave')
  const best=stat('best','Best','flag'), links=stat('links','Failovers','link')
  const multiplier=tag('span','pw-multiplier')
  up.value.after(multiplier)
  const stats=tag('div','pw-stats')
  stats.append(bw.block,up.block,best.block,links.block)
  const gear=tag('button','pw-settings')
  gear.type='button';gear.id='game-settings';gear.title='Settings'; gear.setAttribute('aria-label','Settings')
  gear.append(glyph('gear'));gear.onclick=actions.onSettings
  header.append(identity,meterBox,stats,gear)

  const scene=tag('section','pw-scene')
  scene.setAttribute('aria-label','Your Network')
  const sky=tag('div','pw-night')
  sky.setAttribute('aria-hidden','true')
  const heading=tag('div','pw-scene-heading')
  const name=tag('h2','','Your Network'), poolCount=tag('span','pw-online')
  heading.append(name,poolCount)
  const cable=tag('div','pw-cable')
  cable.setAttribute('aria-hidden','true')
  const dots=Array.from({length:10},(_,i)=>{
    const dot=tag('i','pw-cable-node')
    dot.style.left=(i*100/9)+'%'; cable.append(dot);return dot
  })
  const mascot=tag('div','pw-pip')
  const pipMotion=tag('div','pw-pip-body')
  const pip=pipSprite()
  pipMotion.append(pip);mascot.append(pipMotion)
  mascot.title='Pip, your uptime packet'
  cable.append(mascot)
  const antenna=tag('i','pw-post');const endPost=tag('i','pw-post pw-post-end')
  cable.append(antenna,endPost)
  const island=tag('div','pw-island pw-island-main'), depotIsland=tag('div','pw-island pw-island-depot')
  const groundLight=tag('div','pw-ground-lights')
  const lamps=Array.from({length:12},()=>{const lamp=tag('i');groundLight.append(lamp);return lamp})
  island.append(groundLight)
  const rack=tag('div','pw-rack'); rack.setAttribute('role','list');rack.setAttribute('aria-label','Active servers')
  const slots=Array.from({length:10},()=>{
    const slot=tag('div','pw-server');slot.setAttribute('role','listitem')
    const signals=tag('div','pw-bars')
    signals.setAttribute('aria-hidden','true')
    signals.append(tag('i'),tag('i'),tag('i'))
    const sprite=serverSprite()
    slot.append(signals,sprite);rack.append(slot)
    return slot
  })
  const transfer=tag('div','pw-transfer')
  transfer.setAttribute('aria-hidden','true');transfer.append(serverSprite())
  const depot=tag('button','pw-depot')
  depot.type='button'
  const depotName=tag('span','pw-depot-name','Data Center')
  const depotCount=tag('strong','pw-center-count')
  const citadel=dataCenter()
  depot.append(citadel,depotName,depotCount)
  const collection=tag('div','pw-collection')
  collection.id='pw-data-center'
  collection.hidden=true
  depot.setAttribute('aria-controls',collection.id)
  depot.setAttribute('aria-expanded','false')
  let current: WorldView|undefined
  function populateCollection() {
    if (!current || collection.hidden) return
    const summary=tag('strong','','Data Center')
    const text=tag('span','pw-collection-count',current.mastered+' / '+current.total+' servers mastered')
    collection.replaceChildren(summary,text)
    const list=tag('div','pw-collection-list')
    if (current.masteredServers?.length) {
      list.setAttribute('role','list')
      for(const row of current.masteredServers){
        const entry=tag('span','pw-collection-item',row.label)
        entry.setAttribute('role','listitem')
        list.append(entry)
      }
    } else if (current.mastered) {
      for(const r of current.regions.filter(r=>r.mastered>0)) list.append(tag('span','pw-collection-item',r.id.toUpperCase()+' · '+r.mastered))
    } else list.append(tag('p','','Earn three signal bars on a server to move it here.'))
    collection.append(list)
  }
  depot.onclick=()=>{
    collection.hidden=!collection.hidden;depot.setAttribute('aria-expanded',String(!collection.hidden));populateCollection()
  }
  function closeDataCenter() {
    collection.hidden=true
    collection.replaceChildren()
    depot.setAttribute('aria-expanded','false')
  }
  scene.append(sky,heading,cable,island,depotIsland,rack,depot,transfer)

  const regionBar=tag('section','pw-map')
  regionBar.setAttribute('aria-label','Region map')
  const regionCaption=tag('div','pw-map-caption')
  regionCaption.append(glyph('map'),tag('span','','Regions'))
  const regionTrack=tag('div','pw-map-track')
  regionTrack.setAttribute('role','group');regionTrack.setAttribute('aria-label','Region filter')
  const regions=['all',...Array.from({length:9},(_,i)=>'m'+i)].map((id,index)=>{
    const button=tag('button','pw-region')
    button.type='button';button.dataset.region=id
    const art=id==='all'?glyph('map'):regionIcon(index-1)
    const label=tag('span','pw-region-id',id==='all'?'All':id.toUpperCase())
    const meter=tag('span','pw-region-fill')
    meter.setAttribute('aria-hidden','true')
    button.append(art,label,meter);button.onclick=()=>actions.onRegion(id)
    regionTrack.append(button)
    return {id,button,meter}
  })
  regionBar.append(regionCaption,regionTrack)
  element.append(header,scene,collection,regionBar)

  let eventKey:string|number|undefined
  let lastPool:string[]=[]
  function update(view:WorldView) {
    if (current && current.mastered>0 && view.mastered===0 && view.earned===0) closeDataCenter()
    current=view
    const complete=view.mastered===view.total && view.total>0
    const masterBadge=view.masterBadge || complete
    const clamp=(n:number)=>Math.max(0,Math.min(100,n))
    element.dataset.motion=String(view.motion!==false)
    element.classList.toggle('pw-restored',complete)
    rank.textContent=view.rank
    rank.title='Current rank · '+view.rank
    rank.classList.toggle('pw-rank-master',complete)
    masterEmblem.hidden=!masterBadge
    meterTitle.textContent=view.mastered+' / '+view.total+' servers mastered'
    track.setAttribute('aria-valuemax',String(view.total));track.setAttribute('aria-valuenow',String(view.mastered))
    fill.style.width=clamp(view.total?100*view.mastered/view.total:0)+'%'
    bw.value.textContent=view.bandwidth.toLocaleString('en-US')
    bw.block.title='Spendable Bandwidth · '+view.earned.toLocaleString('en-US')+' earned in total'
    up.value.textContent=String(view.uptime);multiplier.textContent='×'+view.multiplier
    best.value.textContent=String(view.best);links.value.textContent=view.links+'/3'
    links.block.title='Failover Links · '+view.links+' of 3'
    poolCount.textContent=view.servers.length+' online'
    const node=view.uptime%10
    dots.forEach((dot,i)=>dot.classList.toggle('pw-lit',view.uptime>=10 || i<=node && view.uptime>0))
    lamps.forEach((lamp,i)=>lamp.classList.toggle('pw-lit',view.uptime>=1+i*2 || complete))
    mascot.style.left=node*100/9+'%'
    for(const [i,slot] of slots.entries()) {
      const server=view.servers[i]
      const active=!!server && server.id===view.currentId
      slot.classList.toggle('pw-vacant',!server);slot.classList.toggle('pw-current',active)
      slot.classList.toggle('pw-mistake',!!server?.mistake)
      if(server) slot.dataset.id=server.id
      else delete slot.dataset.id
      slot.dataset.bars=String(server?.bars??0)
      const title=server ? server.label+' · '+server.bars+'/3 signal bars'+(active?' · Current server':'')+(server.mistake?' · Previous packet loss':'') : 'Available server slot'
      slot.title=title;slot.setAttribute('aria-label',title)
    }
    depotCount.textContent=String(view.mastered)
    depot.title='Open Data Center · '+view.mastered+' mastered servers'
    depot.setAttribute('aria-label',depot.title)
    const windows=citadel.querySelectorAll('.pw-gold-window')
    const windowCount=view.mastered?Math.ceil(Math.sqrt(view.mastered/Math.max(1,view.total))*windows.length):0
    windows.forEach((block,i)=>block.classList.toggle('pw-window-on',i<windowCount))
    for(const {id,button,meter} of regions) {
      const region=view.regions.find(r=>r.id===id)
      const total=id==='all'?view.total:region?.total??0
      const count=id==='all'?view.mastered:region?.mastered??0
      const progress=clamp(total?count/total*100:0)
      const title=(id==='all'?'All regions':id.toUpperCase()+(region?.title?' · '+region.title:''))+' · '+count+' of '+total+' mastered'
      button.title=title;button.setAttribute('aria-label',title)
      button.setAttribute('aria-pressed',String(view.filter===id))
      button.disabled=!!view.regionLocked
      button.classList.toggle('pw-region-done',complete || total>0 && count===total)
      button.classList.toggle('pw-region-started',count>0)
      button.style.setProperty('--region-progress',progress+'%')
      meter.style.width=progress+'%'
    }
    if(view.eventKey!==eventKey) {
      eventKey=view.eventKey
      const lastSlot=lastPool.indexOf(view.feedbackId??'')
      scene.removeAttribute('data-event')
      slots.forEach(slot=>slot.classList.remove('pw-loss'))
      void scene.offsetWidth
      if(view.feedback) {
        scene.dataset.event=view.feedback
        if(view.feedback==='wrong' || view.feedback==='failover') slots.find(slot=>slot.dataset.id===view.feedbackId)?.classList.add('pw-loss')
        if(view.feedback==='mastered' || view.feedback==='ending') transfer.style.setProperty('--transfer-x',(4+(Math.max(0,lastSlot)+0.5)*7.25)+'%')
      }
    }
    lastPool=view.servers.map(s=>s.id)
    populateCollection()
  }
  return {element,update,closeDataCenter}
}

