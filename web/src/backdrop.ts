// Native dialog backdrops retarget pointer events to the dialog itself.
export function installBackdropDismissal() {
  const opened = new WeakMap<HTMLDialogElement, number>()
  const edited = new WeakSet<HTMLDialogElement>()
  let pressed: HTMLDialogElement | undefined
  let released: HTMLDialogElement | undefined

  document.addEventListener('beforetoggle', event => {
    const dialog = event.target
    if (!(dialog instanceof HTMLDialogElement) || dialog.open) return
    opened.set(dialog, performance.now())
    edited.delete(dialog)
  }, true)
  function markEdited(event: Event) {
    const dialog = event.target instanceof Element && event.target.closest('dialog')
    if (dialog) edited.add(dialog)
  }
  document.addEventListener('input', markEdited, true)
  document.addEventListener('change', markEdited, true)

  function backdrop(event: MouseEvent) {
    const el = event.target
    if (!(el instanceof HTMLDialogElement) || !el.open || event.button !== 0) return
    const { left, right, top, bottom } = el.getBoundingClientRect()
    if (event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom) return el
  }
  document.addEventListener('pointerdown', event => {
    pressed = backdrop(event)
    released = undefined
  }, true)
  document.addEventListener('pointerup', event => { released = backdrop(event) }, true)
  document.addEventListener('click', event => {
    const dialog = backdrop(event)
    const matched = dialog && pressed === dialog && released === dialog
    pressed = released = undefined
    if (!dialog || !matched || edited.has(dialog) || dialog.hasAttribute('data-restored')) return
    if (performance.now() - (opened.get(dialog) ?? 0) < 250) return
    // Reuse Escape handling, including busy guards and draft cleanup.
    if (typeof dialog.requestClose === 'function') dialog.requestClose()
    else if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close()
  }, true)
}
