export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  if (cls) element.className = cls
  if (text !== undefined) element.textContent = text
  return element
}

const paths = {
  book: 'M3 4.5c3-.8 6.5-.1 9 2.2 2.5-2.3 6-3 9-2.2v14c-3-.8-6.5 0-9 2.1-2.5-2.1-6-2.9-9-2.1z M12 7v13 M6 9l3 1 M15 10l3-1',
  flame: 'M13 2c1 5 6.5 7.7 6.5 13a7.5 7.5 0 0 1-15 0c0-2.3 1.1-4.2 3.1-6.1.1 2.4 1 3.9 2.4 4.7 2-2.9 3.8-6.7 3-11.6z',
  sun: 'M12 1.5v2 M12 20.5v2 M1.5 12h2 M20.5 12h2 M4.5 4.5 6 6 M18 18l1.5 1.5 M4.5 19.5 6 18 M18 6l1.5-1.5 M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0z',
  moon: 'M20 15.3A8.5 8.5 0 0 1 8.7 4 8.7 8.7 0 1 0 20 15.3z',
  grid: 'M3.5 3.5h6v6h-6z M14.5 3.5h6v6h-6z M3.5 14.5h6v6h-6z M14.5 14.5h6v6h-6z',
  repeat: 'M4 11a8 8 0 1 1 2 6 M4 5v6h6',
  check: 'm4 12 5 5L20 6',
  award: 'm12 2 2.3 3.3 4 .3.9 3.9 2.8 2.7-2.1 3.4.1 4-4 .7-3 2.5-3-2.5-4-.7.1-4L2 12.2l2.8-2.7.9-3.9 4-.3z M8 12l2.5 2.5L16 9',
}
export function icon(name: keyof typeof paths) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  for (const [key, value] of Object.entries({ viewBox:'0 0 24 24', fill:'none', stroke:'currentColor',
    'stroke-width':'1.7', 'stroke-linecap':'round', 'stroke-linejoin':'round', 'aria-hidden':'true' })) {
    svg.setAttribute(key, value)
  }
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', paths[name])
  svg.append(path)
  return svg
}

export function button(label: string, cls: string, action: () => void) {
  const control = el('button', cls, label)
  control.type = 'button'
  control.onclick = action
  return control
}
