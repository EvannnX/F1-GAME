// The name of the game, drawn as thick lines: wide letters with round corners, like the lettering on a circuit's boards.

const HEIGHT = 72
const STROKE = 20
const GAP = 13
const SLANT = -9
const T = STROKE / 2 // middle of a line along the top or the left
const B = HEIGHT - T
const MID = 39
const R = 13 // corner radius of the middle line

// [width, path]
const LETTERS = {
  F: [80, `M${T} ${HEIGHT}V${T + R}Q${T} ${T} ${T + R} ${T}H80M${T} ${MID}H70`],
  O: [92, `M${T + R} ${T}H${92 - T - R}Q${92 - T} ${T} ${92 - T} ${T + R}V${B - R}Q${92 - T} ${B} ${92 - T - R} ${B}H${T + R}Q${T} ${B} ${T} ${B - R}V${T + R}Q${T} ${T} ${T + R} ${T}Z`],
  R: [92, `M${T} ${HEIGHT}V${T}H${92 - T - R}Q${92 - T} ${T} ${92 - T} ${T + R}V${46 - R}Q${92 - T} 46 ${92 - T - R} 46H${T}M48 40L88 84`],
  M: [112, `M${T} ${HEIGHT}V${T + R}Q${T} ${T} ${T + R} ${T}H${112 - T - R}Q${112 - T} ${T} ${112 - T} ${T + R}V${HEIGHT}M56 ${T}V${HEIGHT}`],
  U: [92, `M${T} 0V${B - R}Q${T} ${B} ${T + R} ${B}H${92 - T - R}Q${92 - T} ${B} ${92 - T} ${B - R}V0`],
  L: [78, `M${T} 0V${B - R}Q${T} ${B} ${T + R} ${B}H78`],
  A: [92, `M${T} ${HEIGHT}V${T + R}Q${T} ${T} ${T + R} ${T}H${92 - T - R}Q${92 - T} ${T} ${92 - T} ${T + R}V${HEIGHT}M${T} 46H${92 - T}`],
  T: [84, `M0 ${T}H84M42 ${T}V${HEIGHT}`],
  I: [STROKE, `M${T} 0V${HEIGHT}`],
  ' ': [18, ''],
}

export function createWordmark(text = 'FORMULA TI') {
  let x = 0
  const letters = [...text].map((letter) => {
    const [width, path] = LETTERS[letter]
    const drawn = `<svg x="${x}" width="${width}" height="${HEIGHT}"><path d="${path}"/></svg>`
    x += width + GAP
    return drawn
  })
  const lean = Math.tan((-SLANT * Math.PI) / 180) * HEIGHT
  const holder = document.createElement('div')
  holder.innerHTML = `<svg class="f1s-wordmark" viewBox="0 0 ${(x - GAP + lean).toFixed(1)} ${HEIGHT}" role="img" aria-label="${text}">`
    + `<g transform="translate(${lean.toFixed(1)} 0) skewX(${SLANT})" fill="none" stroke="currentColor" stroke-width="${STROKE}">${letters.join('')}</g></svg>`
  return holder.firstElementChild
}
