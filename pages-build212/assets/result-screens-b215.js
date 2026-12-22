// Pages after the finish line: replay titles, driver match and race summary. Styles: screens-b215.css.
import { button, element, shade, trackPhoto } from './screens-b215.js'

const REASON_COUNT = 3
const TAG_COUNT = 4

const stat = (label, value, unit = '') => {
  const number = element('dd', '', String(value))
  if (unit) number.append(element('small', '', unit))
  return element('div', '', [element('dt', '', label), number])
}
// Source texts use half-width commas between Chinese characters.
const tidy = (text) => text.replace(/,(?=[\u4e00-\u9fff])/g, '，')
const trackName = () => globalThis.__F1TI_TRACK_CONFIG__?.name ?? '上海国际赛车场'

/* ---------- finish replay ---------- */

export function createFinishOverlay() {
  const flash = element('div', 'f1s-finish-cinematic__flash')
  const shot = element('span', 'f1s-finish-cinematic__shot')
  const root = element('div', 'f1s-finish-cinematic', [
    element('div', 'f1s-finish-cinematic__shade'),
    element('div', 'f1s-finish-cinematic__word', 'FINISH'),
    element('div', 'f1s-finish-cinematic__bar f1s-finish-cinematic__bar--top'),
    element('div', 'f1s-finish-cinematic__bar f1s-finish-cinematic__bar--bottom'),
    element('div', 'f1s-finish-cinematic__live', [document.createTextNode('终点回放'), shot]),
    element('div', 'f1s-finish-cinematic__title', [element('p', '', trackName()), element('strong', '', '完赛')]),
    element('div', 'f1s-finish-cinematic__continue', '点击继续'),
    flash,
  ])
  root.setAttribute('aria-hidden', 'true')
  document.body.append(root)
  return { root, flash, shot }
}

/* ---------- driver match ---------- */

function driverBody(result, race, { describe, formatTime }) {
  const persona = result['你的赛车人格']
  const reasons = result['为何你是这个类型']
  const summary = element('p', 'f1ti-pc__summary', [element('b', '', persona['类型名称']), document.createTextNode(`　${tidy(persona['一句话总结'])}`)])
  const stats = element('dl', 'f1s-stats', [
    stat('匹配度', persona['匹配度'], '%'),
    ...(race?.finalPosition ? [stat('名次', race.finalPosition, `/ ${race.fieldSize}`)] : []),
    ...(race ? [stat('圈速', formatTime(race.bestLapMs)), stat('最高时速', Math.round(race.topSpeedKmh), 'km/h')] : []),
  ])
  const lines = (race ? describe(race, reasons.at(-1)) : reasons).slice(0, REASON_COUNT)
  return element('div', 'f1ti-pc__body', [
    element('p', 'f1ti-pc__lead', '匹配车手'),
    element('h1', '', persona['匹配车手']), summary, stats,
    element('ul', 'f1ti-pc__reasons', lines.map((line) => element('li', '', tidy(line)))),
    element('p', 'f1ti-pc__tags', result['核心标签'].slice(0, TAG_COUNT).join(' ')),
  ])
}

export function createDriverCard({ evaluate, describe, formatTime, portraits, palettes, defaultPalette }) {
  let root = null
  let resolveShown = null
  const close = (answer = 'continue') => {
    root?.remove()
    root = null
    const resolve = resolveShown
    resolveShown = null
    resolve?.(answer)
  }
  const showResult = (result, race) => {
    close()
    const persona = result['你的赛车人格']
    const code = persona['类型代码']
    const { accent, accentBright } = palettes[code] ?? defaultPalette
    const actions = element('div', 'f1s-screen__footer', [
      button('f1s-ghost', '返回比赛设置', () => close('menu')),
      button('f1s-primary f1ti-pc__continue', '继续', () => close('continue')),
    ])
    root = element('section', 'f1s-screen f1ti-pc')
    root.setAttribute('aria-label', `匹配车手：${persona['匹配车手']}`)
    root.style.setProperty('--accent', accent)
    root.style.setProperty('--accent-bright', accentBright)
    const hidePortrait = () => root?.classList.add('f1ti-pc--plain')
    if (portraits[code]) {
      const portrait = element('img')
      portrait.alt = ''
      portrait.addEventListener('error', hidePortrait)
      portrait.src = portraits[code]
      root.append(element('div', 'f1ti-pc__side', [portrait]))
    } else hidePortrait()
    root.append(driverBody(result, race, { describe, formatTime }), actions)
    document.body.append(root)
    return new Promise((resolve) => { resolveShown = resolve })
  }
  return { show: (player, race) => showResult(evaluate(player), race), showResult, hide: () => close() }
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
      element('p', '', trackName()),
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
      const node = button(className, label)
      node.addEventListener('click', action, { once: true })
      return node
    }
    root = element('section', 'f1s-screen f1s-summary', [trackPhoto(), shade(), element('div', 'f1s-screen__heading', '比赛结果'), main,
      element('div', 'f1s-screen__footer', [once('f1s-ghost', '返回比赛设置', () => race.onMenu()), once('f1s-primary', '重新比赛', () => race.onRestart())])])
    root.setAttribute('aria-label', '比赛结果')
    document.body.append(root)
  }
  return { show, hide }
}
