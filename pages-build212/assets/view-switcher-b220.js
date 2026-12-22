// Camera-view control shown during the race: a small glass pill with a side view of the car.
// The dot marks where the camera sits; the name opens next to it when the view changes and then folds away.

const { translate } = globalThis.__F1TI_LANGUAGE__
const STYLE_ID = 'f1s-view-switcher-style'
const OPEN_ON_CHANGE_MS = 1900
const OPEN_ON_START_MS = 3600

// Camera positions in the icon (the car faces right): x, y and the size of the view cone.
const CAMERAS = {
  chase: { x: 10, y: 9, reach: 1 },
  chaseFar: { x: 4, y: 4.5, reach: 1.3 },
  tvPod: { x: 39.5, y: 8, reach: 1 },
  sidepod: { x: 41, y: 18.5, reach: 0.85 },
  cockpit: { x: 45.5, y: 10.5, reach: 0.9 },
}

const CSS = `
.f1s-view {
  position: fixed;
  top: max(16px, env(safe-area-inset-top));
  right: max(18px, env(safe-area-inset-right));
  z-index: 64;
  display: none;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif;
  user-select: none;
  -webkit-user-select: none;
}
.f1s-view__button {
  display: flex;
  height: 48px;
  align-items: center;
  padding: 0;
  border: 0;
  border-radius: 24px;
  background: rgba(18, 20, 24, .46);
  box-shadow: inset 0 0 0 .5px rgba(255, 255, 255, .28);
  -webkit-backdrop-filter: blur(18px) saturate(1.5);
  backdrop-filter: blur(18px) saturate(1.5);
  color: #fff;
  font: inherit;
  cursor: pointer;
  touch-action: manipulation;
  transition: background .25s ease, transform .25s cubic-bezier(.2, .8, .2, 1);
}
.f1s-view__button:hover { background: rgba(18, 20, 24, .62); }
.f1s-view__button:active { transform: scale(.96); }
.f1s-view__button:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.f1s-view__text {
  display: grid;
  grid-template-columns: 0fr;
  opacity: 0;
  transition: grid-template-columns .42s cubic-bezier(.2, .8, .2, 1), opacity .22s ease;
}
.f1s-view__text > span { min-width: 0; overflow: hidden; white-space: nowrap; }
.f1s-view__name { display: block; padding-left: 20px; font-size: 15px; font-weight: 600; line-height: 1; text-align: left; }
.f1s-view__steps { display: flex; gap: 3px; margin-top: 8px; padding-left: 20px; }
.f1s-view__steps i { flex: 1; height: 2px; border-radius: 1px; background: rgba(255, 255, 255, .28); transition: background .25s ease; }
.f1s-view__steps i.is-on { background: #fff; }
.f1s-view.is-open .f1s-view__text,
.f1s-view__button:focus-visible .f1s-view__text { grid-template-columns: 1fr; opacity: 1; }
@media (hover: hover) {
  .f1s-view__button:hover .f1s-view__text { grid-template-columns: 1fr; opacity: 1; }
}
.f1s-view__icon { flex: 0 0 auto; width: 62px; height: 24px; margin: 0 16px; overflow: visible; }
.f1s-view__camera { transition: transform .5s cubic-bezier(.2, .8, .2, 1); }
@media (max-height: 520px) {
  .f1s-view { top: max(10px, env(safe-area-inset-top)); }
  .f1s-view__button { height: 44px; border-radius: 22px; }
  .f1s-view__icon { width: 54px; height: 21px; margin: 0 13px; }
  .f1s-view__name { font-size: 14px; }
}
@media (prefers-reduced-motion: reduce) {
  .f1s-view * { transition: none; }
}
`

const ICON = `
<svg class="f1s-view__icon" viewBox="0 0 72 28" fill="none" aria-hidden="true">
  <defs>
    <linearGradient id="f1s-view-cone" x1="0" x2="20" y1="0" y2="0" gradientUnits="userSpaceOnUse">
      <stop stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <mask id="f1s-view-arches" maskUnits="userSpaceOnUse" x="0" y="0" width="72" height="28">
      <path fill="#fff" d="M0 0h72v28H0z"/><g fill="#000"><circle cx="27.5" cy="20" r="6.1"/><circle cx="59" cy="20" r="6.1"/></g>
    </mask>
  </defs>
  <g fill="#fff">
    <g mask="url(#f1s-view-arches)">
      <path d="M27.5 15.5 31 14.300c3.2-1.2 4.8-3.7 7.3-4.500h2.300l1.5 3.6 1.3 1h5.800c6.6 1 13 3.2 19 6.5.7.4.5 1.4-.3 1.400H27.5z"/>
    </g>
    <path d="M18 9.300h7.600v1.700h-1.300l-1.2 7h-2.200l.8-7H18zM62.8 22.700H71c.6 0 .8.8.3 1.100l-.6.400H62z"/>
    <path fill-rule="evenodd" d="M27.5 15.200a4.8 4.8 0 1 0 0 9.6 4.8 4.8 0 0 0 0-9.600zm0 2.700a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.200zM59 15.200a4.8 4.8 0 1 0 0 9.6 4.8 4.8 0 0 0 0-9.600zm0 2.700a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.200z"/>
  </g>
  <path d="M42.3 11.600c3-.3 5.6.3 7.8 2.9" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/>
  <g class="f1s-view__camera">
    <path d="M0 0 20-4.500v12z" fill="url(#f1s-view-cone)"/>
    <circle r="3.5" fill="#14161a"/><circle r="2.4" fill="#ff3b30"/>
  </g>
</svg>`

const isTyping = (target) => Boolean(target) && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)

function addStyle() {
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  document.head.appendChild(style)
}

export function createViewSwitcher({ views, initialView = 'chase', onChange }) {
  addStyle()
  const root = document.createElement('div')
  root.className = 'f1s-view'
  root.innerHTML = `<button class="f1s-view__button" type="button"><span class="f1s-view__text"><span><b class="f1s-view__name"></b><span class="f1s-view__steps">${'<i></i>'.repeat(views.length)}</span></span></span>${ICON}</button>`
  document.body.appendChild(root)
  const button = root.querySelector('button')
  const name = root.querySelector('.f1s-view__name')
  const camera = root.querySelector('.f1s-view__camera')
  const steps = [...root.querySelectorAll('.f1s-view__steps i')]
  let isVisible = false
  let current = initialView
  let foldTimer = 0

  const indexOf = (id) => Math.max(0, views.findIndex((view) => view.id === id))

  const draw = () => {
    const index = indexOf(current)
    const view = views[index]
    const { x, y, reach } = CAMERAS[view.id]
    name.textContent = translate(view.label)
    steps.forEach((step, i) => step.classList.toggle('is-on', i === index))
    camera.style.transform = `translate(${x}px, ${y}px) scale(${reach})`
    button.title = translate('切换视角（V / 1–{count}）', { count: views.length })
    button.setAttribute('aria-label', translate('切换视角，当前{view}', { view: translate(view.label) }))
  }

  window.addEventListener('f1ti:language', () => draw())

  const open = (duration) => {
    root.classList.add('is-open')
    window.clearTimeout(foldTimer)
    foldTimer = window.setTimeout(() => root.classList.remove('is-open'), duration)
  }

  const select = (id) => {
    current = id
    draw()
    open(OPEN_ON_CHANGE_MS)
    onChange(id)
  }
  const next = () => select(views[(indexOf(current) + 1) % views.length].id)

  const onKey = (event) => {
    if (!isVisible || event.repeat || isTyping(event.target)) return
    if (/^[vc]$/i.test(event.key)) {
      event.preventDefault()
      next()
      return
    }
    const view = views.find(({ key }) => key === event.key)
    if (!view) return
    event.preventDefault()
    select(view.id)
  }

  // Keeps touches on the control away from the steering areas underneath.
  for (const type of ['pointerdown', 'touchstart', 'touchmove', 'touchend']) {
    root.addEventListener(type, (event) => event.stopPropagation(), { passive: true })
  }
  button.addEventListener('click', () => {
    button.blur() // otherwise the space bar would press it again while driving
    next()
  })
  window.addEventListener('keydown', onKey)
  draw()

  return {
    show() {
      if (isVisible) return
      isVisible = true
      root.style.display = 'block'
      open(OPEN_ON_START_MS)
    },
    hide() {
      isVisible = false
      root.style.display = 'none'
    },
    setView(id) {
      current = id
      draw()
    },
    getView: () => current,
    dispose() {
      window.clearTimeout(foldTimer)
      window.removeEventListener('keydown', onKey)
      root.remove()
    },
  }
}
