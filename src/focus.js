// Keyboard focus returns to what opened a dialog or menu. When that control
// has gone, for example a menu item whose menu closed, focus moves to the
// stable control that opens it again.
let last = null
let keyboard = false
// Whether the latest interaction came from the keyboard rather than a
// pointer. A text field always matches :focus-visible, so that alone says
// nothing about how a place was opened.
export const fromKeyboard = () => keyboard
if (typeof document !== 'undefined') {
  document.addEventListener(
    'keydown',
    (e) => {
      if (!e.metaKey && !e.ctrlKey && !e.altKey) keyboard = true
    },
    true,
  )
  document.addEventListener('pointerdown', () => (keyboard = false), true)
}
if (typeof document !== 'undefined')
  document.addEventListener(
    'focusin',
    (e) => {
      if (!e.target.closest?.('dialog')) last = e.target
    },
    true,
  )
const owners = [
  ['.atlas-menu', '.atlas-menu-toggle'],
  ['.atlas-options', '.atlas-list-head button'],
]
const usable = (el) =>
  !!el?.isConnected &&
  el.getClientRects().length > 0 &&
  !el.disabled &&
  !el.closest('[inert]')
export function opener() {
  const active = document.activeElement
  return active && active !== document.body ? active : last
}
export function returnFocus(from, fallback = '.atlas-menu-toggle') {
  requestAnimationFrame(() => {
    // Something else, such as an opened place, already took focus.
    const active = document.activeElement
    if (active && active !== document.body && active.isConnected) return
    let target = usable(from) ? from : null
    if (!target && from)
      for (const [inside, trigger] of owners)
        if (from.closest?.(inside)) {
          target = document.querySelector(trigger)
          break
        }
    if (!usable(target)) target = document.querySelector(fallback)
    if (!usable(target)) target = document.querySelector('.composer textarea')
    if (usable(target)) target.focus({ preventScroll: true })
  })
}
