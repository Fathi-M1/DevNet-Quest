export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  if (cls) element.className = cls
  if (text !== undefined) element.textContent = text
  return element
}
const paths = {
  map: 'm3 5 6-2 6 3 6-2v15l-6 2-6-3-6 2z M9 3v15 M15 6v15',
  practice: 'm4 3 4 1 11 12-3 3L5 7z M14 19l5-5 M18 19l3 3 M20 3l-3 1-4 5 M4 21l4-4 M5 14l5 5 M9 15l2-2',
  journal: 'M4 4c4-1 6 0 8 2 3-2 5-3 8-2v15c-3-1-6-1-8 1-2-2-5-2-8-1z M12 6v14',
  settings: 'm10 3 4 0 .7 2.3 2 .9 2.2-.9 2 3.4-1.7 1.7v2.9l1.7 1.7-2 3.4-2.2-.9-2 .9L14 21h-4l-.7-2.6-2-.9-2.2.9-2-3.4 1.7-1.7v-2.9L3.1 8.7l2-3.4 2.2.9 2-.9Z M15.4 12a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 1 1 6.8 0',
  sound: 'M3 9h4l5-4v14l-5-4H3z M15 8a6 6 0 0 1 0 8 M18 5a10 10 0 0 1 0 14',
  mute: 'M3 9h4l5-4v14l-5-4H3z M16 9l5 6m0-6-5 6',
  gem: 'm2 8 4-5h12l4 5-10 13z M2 8h20 M8 8l4 13 4-13-4-5z',
  flame: 'M12 2c2 6 8 9 8 14a8 8 0 0 1-16 0c0-4 3-7 5-9 0 4 2 5 2 5s3-3 1-10z',
  spark: 'm12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z',
  flag: 'M5 21V4c5-4 8 3 14-1v10c-5 3-9-4-14 0',
  chev: 'm8.5 4.5 7 7.5-7 7.5',
  book: 'M5 3h14v17H7a2 2 0 0 1-2-2z M5 16h14 M9 7h6 M9 10h4',
  target: 'M21 12a9 9 0 1 1-9-9 M17 12a5 5 0 1 1-5-5 M12 12l8-8 M17 4h3v3',
  star: 'm12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1-4.4-4.3 6.1-.9Z',
  stacked: 'm3 8 9-5 9 5-9 5Z M3 12l9 5 9-5 M3 16l9 5 9-5',
  compass: 'm12 2 2 8 8 2-8 2-2 8-2-8-8-2 8-2Z',
  upload: 'M12 16V3m-5 5 5-5 5 5 M4 16v4h16v-4',
  shield: 'm12 2 8 3v7c0 5-4 8-8 10-4-2-8-5-8-10V5z',
  trophy: 'M7 3h10v6a5 5 0 0 1-10 0z M7 5H3v2c0 3 2 5 5 5m9-7h4v2c0 3-2 5-5 5 M12 14v5m-5 2h10',
  check: 'm4 12 5 5L20 5'
}
export type Icon = keyof typeof paths
export function icon(name: Icon, cls = ''): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  for (const [key,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',class:'line-icon '+cls})) svg.setAttribute(key,value)
  const path = document.createElementNS(ns,'path')
  path.setAttribute('d',paths[name])
  svg.append(path)
  return svg
}
export function button(label: string, run: () => void, cls = '', glyph?: Icon) {
  const b = el('button', cls)
  b.type = 'button'
  if(glyph) b.append(icon(glyph))
  b.append(el('span','',label))
  b.onclick = run
  return b
}
export function image(src: string, cls = '') {
  const img = el('img',cls)
  img.src=src
  img.alt=''
  return img
}
export function meter(value: number, total: number) {
  const bar=el('div','meter')
  bar.setAttribute('aria-hidden','true')
  const fill=el('i')
  fill.style.width= (total ? Math.min(100,value / total * 100) : 0) + '%'
  bar.append(fill)
  return bar
}
