// Which driver a race looks like. Marks are compared with those of a typical player, so habits decide, not speed alone.

const TYPICAL = {
  pace: 85, consistency: 84, clean: 78, cornering: 80, braking: 75, racingLine: 82,
  attack: 60, defense: 75, risk: 40, comeback: 52, pressure: 70, management: 72,
}

const STYLES = {
  /** Fast and forceful: takes the corners above the advised speed and still keeps the car on the road. */
  VSTP: { pace: 1.2, cornering: 0.5, attack: 0.8, risk: 0.6, comeback: 0.3 },
  /** Complete: tidy lines, exact braking, even sectors. */
  HMLT: { consistency: 0.9, clean: 0.6, racingLine: 1, braking: 0.8, management: 0.8, pressure: 0.4, risk: -0.5 },
  /** Raw talent: big swings, late decisions, the odd trip through the gravel. */
  ANTO: { consistency: -0.9, clean: -0.6, racingLine: -0.7, management: -0.5, risk: 0.4 },
}

const CENTRE = 78
const GAIN = 0.9
const LOW = 60
const HIGH = 98

/** Match in percent, or null for a type without a style. */
export function matchStyle(marks, code) {
  const style = STYLES[code]
  if (!style) return null
  const keys = Object.keys(style)
  const weight = keys.reduce((sum, key) => sum + Math.abs(style[key]), 0)
  const lean = keys.reduce((sum, key) => sum + style[key] * ((marks[key] ?? TYPICAL[key]) - TYPICAL[key]), 0) / weight
  // Bounded without ties, so the order of two strong matches stays clear.
  const half = (HIGH - LOW) / 2
  return LOW + half + half * Math.tanh((CENTRE - LOW - half + GAIN * lean) / half)
}
