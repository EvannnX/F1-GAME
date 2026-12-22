// Pages before the race (how to play, race settings, loading) and the overlays during it.
// Styles: screens-b220.css.

const language = globalThis.__F1TI_LANGUAGE__
const { translate, live } = language

const asset = (name) => new URL(name, import.meta.url).href
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function element(tag, className = '', content = '') {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (Array.isArray(content)) node.append(...content)
  else node.textContent = content
  return node
}

export function button(className, label, onClick) {
  const node = element('button', className, label)
  node.type = 'button'
  if (onClick) node.addEventListener('click', onClick)
  return node
}

export function backButton(label, onClick) {
  const node = button('f1s-page-back', '')
  node.title = label
  node.setAttribute('aria-label', label)
  node.addEventListener('click', onClick, { once: true })
  return node
}

const LANGUAGES = { zh: '中文', en: 'English' }

/** Two words, the current one bright. `onChange` redraws the page they are on. */
export function languageSwitch(onChange) {
  const buttons = Object.entries(LANGUAGES).map(([id, label]) => {
    const node = button('f1s-language__option', label, () => {
      if (language.current === id) return
      language.set(id)
      mark()
      onChange()
    })
    node.dataset.language = id
    node.lang = id
    return node
  })
  const root = element('div', 'f1s-language', buttons)
  const mark = () => {
    root.setAttribute('aria-label', translate('语言'))
    for (const node of buttons) node.setAttribute('aria-pressed', String(node.dataset.language === language.current))
  }
  root.setAttribute('role', 'group')
  mark()
  return root
}

const currentTrack = () => globalThis.__F1TI_TRACK_CONFIG__ ?? {}

// Shows the small picture at once (the track page already loaded it), then the large one.
export function trackPhoto() {
  const { landmark, landmarkWide } = currentTrack()
  const image = element('img', 'f1s-screen__photo')
  image.alt = ''
  if (landmark) image.src = landmark
  if (!landmarkWide) return image
  const wide = new Image()
  wide.fetchPriority = 'low'
  wide.onload = () => { image.src = wide.src }
  wide.src = landmarkWide
  return image
}

export const shade = () => element('div', 'f1s-screen__shade')

function trackOutline(path) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('class', 'f1s-outline')
  svg.setAttribute('viewBox', '0 0 100 100')
  svg.setAttribute('aria-hidden', 'true')
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  line.setAttribute('d', path)
  svg.append(line)
  return svg
}

/* ---------- how to play ---------- */

const key = (name, action, place = '') => `<span class="f1s-guide__key ${place}"><b>${name}</b>${translate(action)}</span>`
const keyboard = () => `
  <div class="f1s-guide__keys">
    ${key('W', '油门', 'f1s-guide__key--up')}${key('A', '左转', 'f1s-guide__key--left')}${key('S', '刹车')}${key('D', '右转')}
  </div>
  <div class="f1s-guide__keys">
    ${key('↑', '油门', 'f1s-guide__key--up')}${key('←', '左转', 'f1s-guide__key--left')}${key('↓', '刹车')}${key('→', '右转')}
  </div>
  <div class="f1s-guide__keys f1s-guide__keys--single">${key('V', '切换视角')}</div>`
const phone = () => `
  <div class="f1s-guide__phone">
    <span class="f1s-guide__pad f1s-guide__pad--left">${translate('左转')}</span><span class="f1s-guide__pad f1s-guide__pad--right">${translate('右转')}</span>
    <span class="f1s-guide__pad f1s-guide__pad--brake">${translate('刹车')}</span><span class="f1s-guide__pad f1s-guide__pad--gas">${translate('油门')}</span>
  </div>`
const NOTES = [
  ['弯道', '入弯前减速，出弯时给油。'],
  ['赛道边界', '驶出赛道会损失速度和抓地力。'],
  ['赛制', '单圈决胜，冲线后揭晓你的赛车人格。'],
]

export function createGuide({ onContinue, onBack, isTouch }) {
  const root = element('section', 'f1s-screen f1s-guide')
  root.setAttribute('aria-label', translate('玩法指南'))
  const photo = element('img', 'f1s-screen__photo')
  photo.alt = ''
  photo.src = asset('guide-cockpit-b215.webp')
  const controls = element('div', 'f1s-guide__controls')
  controls.innerHTML = isTouch ? phone() : keyboard()
  const notes = element('dl', 'f1s-guide__notes', NOTES.map(([title, text]) =>
    element('div', '', [element('dt', '', translate(title)), element('dd', '', translate(text))])))
  const top = element('div', '', [element('h1', '', translate('基本操作')), controls])
  let closed = false
  const destroy = () => {
    if (closed) return
    closed = true
    document.body.classList.remove('f1s-guide-active')
    root.remove()
  }
  const next = button('f1s-primary f1s-guide__continue', translate('选择赛道'))
  next.addEventListener('click', async () => {
    if (next.disabled) return
    next.disabled = true
    next.textContent = translate('加载中')
    try {
      await onContinue()
      root.classList.add('f1s-guide--leaving')
      window.setTimeout(destroy, reducedMotion() ? 0 : 260)
    } catch (error) {
      console.warn('[F1S] guide continuation failed:', error)
      next.disabled = false
      next.textContent = translate('重试')
    }
  })
  root.append(photo, shade(), element('div', 'f1s-screen__heading', translate('玩法指南')),
    element('div', 'f1s-guide__main', [top, notes]), element('div', 'f1s-screen__footer', [next]))
  if (onBack) root.append(backButton(translate('返回主菜单'), () => { destroy(); onBack() }))
  document.body.append(root)
  document.body.classList.add('f1s-guide-active')
  return { destroy }
}

/* ---------- race settings ---------- */

const SETTINGS = [
  { id: 'difficulty', label: '难度', options: { easy: ['简单', 'AI 车手圈速较慢'], medium: ['中等', 'AI 车手圈速适中'], hard: ['困难', 'AI 车手圈速最快'] } },
  { id: 'inputMode', label: '操控', options: { keyboard: ['键盘', 'WASD / 方向键'], touch: ['按键', '触屏按键转向'], joystick: ['摇杆', '触屏摇杆转向'], gyro: ['体感', '倾斜设备转向'] } },
  { id: 'commentaryMode', label: '语音', options: { off: ['关闭', '仅保留音效与音乐'], commentary: ['解说', '实时赛事解说'], coach: ['工程师', '刹车点与走线提示'] } },
  { id: 'quality', label: '画面', options: { performance: ['性能', '帧率优先'], quality: ['画质', '光影效果优先'] } },
  { id: 'cameraMode', label: '视角', options: { first: ['座舱', '车手第一视角'], tvPod: ['车顶', '转播机位'], third: ['追车', '车后跟随视角'] } },
  { id: 'guide', label: '赛车线', options: { on: ['开启', '显示推荐行车线'], off: ['关闭', '隐藏推荐行车线'] } },
]

function settingRow({ label, options }, value, onChange) {
  const hint = element('small')
  const name = element('div', 'f1s-race-menu__label', translate(label))
  name.append(hint)
  const buttons = Object.entries(options).map(([id, [text]]) => {
    const node = button('f1s-race-menu__option', translate(text), () => { select(id); onChange(id) })
    node.dataset.value = id
    return node
  })
  const select = (id) => {
    hint.textContent = translate(options[id][1])
    for (const node of buttons) {
      const isActive = node.dataset.value === id
      node.classList.toggle('is-active', isActive)
      node.setAttribute('aria-pressed', String(isActive))
    }
  }
  select(value)
  const group = element('div', 'f1s-race-menu__options', buttons)
  group.setAttribute('role', 'group')
  group.setAttribute('aria-label', translate(label))
  return element('div', 'f1s-race-menu__row', [name, group])
}

// iOS only grants motion sensors from inside a tap.
function askForMotionSensors() {
  for (const name of ['DeviceOrientationEvent', 'DeviceMotionEvent']) {
    const request = window[name]?.requestPermission
    if (typeof request !== 'function') continue
    request.call(window[name]).catch((error) => console.warn(`[F1S][menu] ${name} permission failed:`, error))
  }
}

export function createRaceMenu({ isTouch, isLowPower, setPerformanceMode, bestLap }) {
  let root = null
  const hide = () => {
    root?.remove()
    root = null
    document.body.classList.remove('f1s-race-menu-active')
  }
  const defaults = () => ({ difficulty: 'medium', inputMode: isTouch() ? 'touch' : 'keyboard', commentaryMode: 'commentary', quality: isLowPower() ? 'performance' : 'quality', cameraMode: 'third', guide: 'on' })
  const show = (onStart, onBack, startValues = defaults()) => {
    hide()
    let values = startValues
    const rows = SETTINGS.map((setting) => settingRow(setting, values[setting.id], (value) => {
      values = { ...values, [setting.id]: value }
      if (setting.id === 'quality') setPerformanceMode(value === 'performance')
    }))
    const start = button('f1s-primary f1s-race-menu__start', translate('开始比赛'))
    start.addEventListener('click', () => {
      askForMotionSensors()
      onStart({
        difficulty: values.difficulty,
        inputMode: values.inputMode,
        commentaryMode: values.commentaryMode,
        cameraMode: values.cameraMode,
        performanceMode: values.quality === 'performance',
        racingGuideEnabled: values.guide === 'on',
      })
    }, { once: true })
    const { name = '上海国际赛车场', outline } = currentTrack()
    const best = bestLap()
    const track = element('div', 'f1s-race-menu__track', [
      ...(outline ? [trackOutline(outline)] : []), element('h1', '', translate(name)), element('p', '', best ? translate('个人最快圈 {time}', { time: best }) : translate('暂无圈速记录'))])
    root = element('section', 'f1s-screen f1s-race-menu', [trackPhoto(), shade(), element('div', 'f1s-screen__heading', translate('比赛设置')),
      languageSwitch(() => show(onStart, onBack, values)), track, element('div', 'f1s-race-menu__settings', rows), element('div', 'f1s-screen__footer', [start])])
    root.setAttribute('aria-label', translate('比赛设置'))
    if (onBack) root.append(backButton(translate('返回选择赛车'), () => { hide(); onBack() }))
    document.body.append(root)
    document.body.classList.add('f1s-race-menu-active')
  }
  return { show, hide }
}

/* ---------- loading ---------- */

const DOWNLOAD_END = 76 // percent at which the download is over and the scene is being built

function loadingText(message, percent) {
  if (/失败/.test(message)) return message.split('\n').slice(1).map((line) => translate(line)).join('\n')
  return translate(percent < DOWNLOAD_END ? '正在加载赛道' : '正在准备比赛')
}

const EASE_RATE = 5 // how quickly the picture follows the real progress, per second
const CREEP_PERCENT = 7 // keeps moving this far past the last report, so a busy moment does not look like a stop
const CREEP_RATE = 0.35

/** Track photo with the circuit being drawn, a dot at its end, while the race loads. */
export function createLoadingScreen() {
  const text = element('p')
  const percentText = element('div', 'f1ti-track-loading__percent', '0%')
  const fill = element('i')
  const { name = '上海国际赛车场', outline } = currentTrack()
  const heading = element('h1')
  live(heading, name)
  const map = outline ? trackOutline(outline) : null
  const line = map?.querySelector('path')
  const dot = line ? document.createElementNS('http://www.w3.org/2000/svg', 'circle') : null
  if (dot) {
    const ghost = line.cloneNode()
    ghost.setAttribute('class', 'is-ghost')
    dot.setAttribute('r', '2.4')
    line.setAttribute('pathLength', '1')
    map.prepend(ghost)
    map.append(dot)
  }
  const root = element('div', 'f1s-screen f1ti-track-loading', [trackPhoto(), shade(), ...(map ? [map] : []),
    element('div', 'f1ti-track-loading__text', [heading, text]), percentText,
    element('div', 'f1ti-track-loading__bar', [fill])])
  let message = ''
  let real = 0
  let reach = 0
  let shown = 0
  let isShown = false
  let frame = 0
  let last = 0
  let length = 0

  const draw = () => {
    percentText.textContent = `${Math.round(shown)}%`
    fill.style.transform = `scaleX(${shown / 100})`
    if (!line) return
    length ||= line.getTotalLength()
    const part = shown / 100
    line.style.strokeDashoffset = String(1 - part)
    const { x, y } = line.getPointAtLength(length * part)
    dot.setAttribute('cx', x.toFixed(2))
    dot.setAttribute('cy', y.toFixed(2))
  }
  const step = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    reach += (Math.min(99, real + CREEP_PERCENT) - reach) * (1 - Math.exp(-CREEP_RATE * dt))
    const goal = Math.max(shown, real, reach)
    shown += (goal - shown) * (1 - Math.exp(-EASE_RATE * dt))
    draw()
    frame = isShown ? requestAnimationFrame(step) : 0
  }
  const writeText = () => { text.textContent = loadingText(message, real) }
  window.addEventListener('f1ti:language', writeText)
  root.setLoadingState = (next, percent) => {
    message = next
    if (Number.isFinite(percent)) real = Math.max(0, Math.min(100, percent))
    reach = Math.max(reach, real)
    writeText()
  }
  root.setShown = (value) => {
    if (value === isShown) return
    isShown = value
    root.classList.toggle('is-shown', value)
    if (!value) return
    shown = 0
    reach = real
    last = performance.now()
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(step)
  }
  document.body.append(root)
  return root
}

/* ---------- start lights ---------- */

const LIGHT_COUNT = 5
const GO_TIME = 820

export function createStartLights() {
  const lamps = Array.from({ length: LIGHT_COUNT }, () => element('i'))
  const board = element('div', 'f1s-lights', lamps)
  const word = element('div', 'f1s-go', 'GO')
  document.body.append(board, word)
  let timer = 0
  const light = (count) => {
    window.clearTimeout(timer)
    word.classList.remove('is-shown')
    board.classList.add('is-shown')
    lamps.forEach((lamp, i) => lamp.classList.toggle('is-lit', i < count))
  }
  const hide = () => {
    window.clearTimeout(timer)
    board.classList.remove('is-shown')
    word.classList.remove('is-shown')
  }
  // As in a real start: all five go out, and the race is on.
  const go = () => {
    light(0)
    board.classList.remove('is-shown')
    word.classList.add('is-shown')
    timer = window.setTimeout(hide, GO_TIME)
  }
  return { light, go, hide }
}

/* ---------- speed and lap time ---------- */

export function createRaceHud({ formatTime }) {
  let root = null
  let speed = null
  let lap = null
  let place = null
  const hide = () => {
    root?.remove()
    root = null
  }
  const show = () => {
    hide()
    speed = element('b', '', '0')
    lap = element('span', '', formatTime(0))
    place = element('span', '', '')
    root = element('div', 'f1s-hud', [
      element('div', 'f1s-hud__lap', [element('small', '', translate('当前圈')), lap]),
      element('div', 'f1s-hud__place', [place]),
      element('div', 'f1s-hud__speed', [speed, element('span', '', 'km/h')])])
    document.body.append(root)
  }
  const write = (node, value) => { if (node.textContent !== value) node.textContent = value }
  const update = ({ speedKmh, lapMs, place: current, fieldSize }) => {
    if (!root) return
    write(speed, String(Math.round(speedKmh)))
    write(lap, formatTime(lapMs))
    write(place, current ? translate('第 {place} / {total}', { place: current, total: fieldSize }) : '')
  }
  return { show, hide, update }
}
