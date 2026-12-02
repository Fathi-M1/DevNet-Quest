export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  if (cls) element.className = cls
  if (text !== undefined) element.textContent = text
  return element
}

export function button(label: string, cls: string, action: () => void) {
  const control = el('button', cls, label)
  control.type = 'button'
  control.onclick = action
  return control
}
