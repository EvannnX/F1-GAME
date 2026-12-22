// Pages after the finish line: replay titles, driver match and race summary. Styles: screens-b220.css.
import { raceRemarks } from './personas-b220.js'
import { button, element, shade, trackPhoto } from './screens-b220.js'

const { translate, live } = globalThis.__F1TI_LANGUAGE__
const ALSO_COUNT = 2

const stat = (label, value, unit = '') => {
  const number = element('dd', '', String(value))
  if (unit) number.append(element('small', '', translate(unit)))
  return element('div', '', [element('dt', '', translate(label)), number])
}
const trackName = () => globalThis.__F1TI_TRACK_CONFIG__?.name ?? '上海国际赛车场'

/* ---------- finish replay ---------- */

// This page is built once at the start, so its words follow a later change of language.
const written = (node, text) => {
  live(node, text)
  return node
}
const liveText = (text) => written(document.createTextNode(''), text)
const liveNode = (tag, className, text) => written(element(tag, className), text)

export function createFinishOverlay() {
  const flash = element('div', 'f1s-finish-cinematic__flash')
  const shot = element('span', 'f1s-finish-cinematic__shot')
  const root = element('div', 'f1s-finish-cinematic', [
    element('div', 'f1s-finish-cinematic__shade'),
    element('div', 'f1s-finish-cinematic__word', 'FINISH'),
    element('div', 'f1s-finish-cinematic__bar f1s-finish-cinematic__bar--top'),
    element('div', 'f1s-finish-cinematic__bar f1s-finish-cinematic__bar--bottom'),
    element('div', 'f1s-finish-cinematic__live', [liveText('终点回放'), shot]),
    element('div', 'f1s-finish-cinematic__title', [liveNode('p', '', trackName()), liveNode('strong', '', '完赛')]),
    liveNode('div', 'f1s-finish-cinematic__continue', '点击继续'),
    flash,
  ])
  root.setAttribute('aria-hidden', 'true')
  document.body.append(root)
  return { root, flash, shot }
}

/* ---------- driver match ---------- */

const picture = (code, kind = '') => new URL(`persona-${code.toLowerCase()}${kind}-b220.webp`, import.meta.url).href
const pick = ([chinese, english]) => (globalThis.__F1TI_LANGUAGE__.current === 'en' ? english : chinese)

function image(className, src) {
  const node = element('img', className)
  node.alt = ''
  node.decoding = 'async'
  node.addEventListener('error', () => node.remove())
  node.src = src
  return node
}

function driverText(persona, percent, race, formatTime) {
  const stats = element('dl', 'f1s-stats', [
    stat('匹配度', percent, '%'),
    ...(race?.finalPosition ? [stat('名次', race.finalPosition, `/ ${race.fieldSize}`)] : []),
    ...(race ? [stat('圈速', formatTime(race.bestLapMs)), stat('最高时速', Math.round(race.topSpeedKmh), 'km/h')] : []),
  ])
  return element('div', 'f1ti-pc__body', [
    element('p', 'f1ti-pc__lead', translate('你的赛车人格')),
    element('h1', '', pick(persona.name)),
    element('p', 'f1ti-pc__driver', pick(persona.driver)),
    element('p', 'f1ti-pc__line', pick(persona.line)),
    element('p', 'f1ti-pc__story', pick(persona.story)),
    element('p', 'f1ti-pc__tags', pick(persona.tags).map((tag) => element('span', '', tag))),
    stats,
    element('div', 'f1ti-pc__race', raceRemarks(race).map((remark) => element('p', '', pick(remark)))),
  ])
}

const alsoLike = (others) => element('div', 'f1ti-pc__also', [
  element('p', '', translate('也有点像')),
  ...others.map(({ persona, percent }) => element('div', 'f1ti-pc__other', [
    image('', picture(persona.code, '-face')),
    element('b', '', pick(persona.name)), element('span', '', `${percent}%`)])),
])

export function createDriverCard({ rank, formatTime }) {
  let root = null
  let resolveShown = null
  const close = (answer = 'continue') => {
    root?.remove()
    root = null
    const resolve = resolveShown
    resolveShown = null
    resolve?.(answer)
  }
  const show = (marks, race) => {
    close()
    const [{ persona, percent }, ...others] = rank(marks)
    root = element('section', `f1s-screen f1ti-pc${persona.pose ? ` f1ti-pc--${persona.pose}` : ''}`)
    root.dataset.persona = persona.code
    root.setAttribute('aria-label', `${translate('你的赛车人格')}: ${pick(persona.name)}`)
    root.style.setProperty('--accent', persona.accent)
    root.style.setProperty('--accent-bright', persona.bright)
    const code = element('span', 'f1ti-pc__code', persona.code)
    code.setAttribute('aria-hidden', 'true')
    root.append(
      element('div', 'f1ti-pc__field', [code]),
      image('f1ti-pc__figure', picture(persona.code)),
      driverText(persona, percent, race, formatTime),
      alsoLike(others.slice(0, ALSO_COUNT)),
      element('div', 'f1s-screen__footer', [
        button('f1s-ghost', translate('返回比赛设置'), () => close('menu')),
        button('f1s-primary f1ti-pc__continue', translate('继续'), () => close('continue')),
      ]))
    document.body.append(root)
    return new Promise((resolve) => { resolveShown = resolve })
  }
  return { show, hide: () => close() }
}

/* ---------- race summary ---------- */

export function createRaceSummary({ formatTime, bestLap }) {
  let root = null
  const hide = () => {
    root?.remove()
    root = null
  }
  const show = (race) => {
    hide()
    const best = bestLap()
    const main = element('div', 'f1s-summary__main', [
      element('p', '', translate(trackName())),
      element('p', 'f1s-summary__time', formatTime(race.lapMs)),
      element('dl', 'f1s-stats', [
        stat('名次', race.position, `/ ${race.fieldSize}`),
        stat('最高时速', Math.round(race.topSpeedKmh), 'km/h'),
        stat('撞墙', race.crashes, '次'),
        stat('接触对手', race.opponentHits, '次'),
        ...(best ? [stat(race.isPB ? '刷新个人最快圈' : '个人最快圈', formatTime(best))] : []),
      ]),
    ])
    const once = (className, label, action) => {
      const node = button(className, translate(label))
      node.addEventListener('click', action, { once: true })
      return node
    }
    root = element('section', 'f1s-screen f1s-summary', [trackPhoto(), shade(), element('div', 'f1s-screen__heading', translate('比赛结果')), main,
      element('div', 'f1s-screen__footer', [once('f1s-ghost', '返回比赛设置', () => race.onMenu()), once('f1s-primary', '重新比赛', () => race.onRestart())])])
    root.setAttribute('aria-label', translate('比赛结果'))
    document.body.append(root)
  }
  return { show, hide }
}
