// Picture on the steering wheel display and the colours of the shift lights above it.
// No Three.js here: wrap `screenCanvas` in a CanvasTexture and `ledPixels` in a 15x1 RGBA DataTexture.

const WIDTH = 800, HEIGHT = 480
const MIN_REDRAW_MS = 62 // about 15 a second

const LED_COUNT = 15, LED_OFF = Object.freeze([9, 10, 12])
const GREEN_LED = Object.freeze([24, 255, 60]), RED_LED = Object.freeze([255, 22, 18]), BLUE_LED = Object.freeze([48, 72, 255])
/** One colour per light, from the driver's left to right. */
export const SHIFT_LIGHT_COLORS = Object.freeze([GREEN_LED, RED_LED, BLUE_LED].flatMap((color) => Array(5).fill(color)))
const FLASH_LED = Object.freeze([126, 48, 255]), FLASH_HALF_PERIOD_MS = 50
const ALL_FLASH_ON = -1, ALL_FLASH_OFF = -2

const COLOR = Object.freeze({
  back: '#000', line: '#3b4046', track: '#1b1e22', label: '#a9b1ba', white: '#fff',
  yellow: '#ffe11a', cyan: '#27d3ff', green: '#1fe05a', red: '#ff2d26', magenta: '#ff3fd0', shift: '#3527ff',
})
const FONTS = '"DIN Condensed", "Roboto Condensed", "Bahnschrift Condensed", "HelveticaNeue-CondensedBold", "Arial Narrow", sans-serif-condensed, "Avenir Next Condensed", sans-serif'
const FONT_PROBE_PX = 200, FALLBACK_CAP_SHARE = 0.71

const LEFT_EDGE = 272, RIGHT_EDGE = 528, ROW_EDGE = 172, BASE_EDGE = 360, PAD = 18
const LABEL_HEIGHT = 25, LABEL_WIDTH = 60
const PEDAL_STEPS = 24, CHARGE_CELLS = 20
const LAST_LAP_SHOWN_MS = 8000

const pad2 = (value) => String(value).padStart(2, '0')
/** 83456 -> "1:23.4". Cut, not rounded, as timing screens do. */
const formatLap = (ms) => {
  const tenths = Math.floor(Math.max(0, ms) / 100)
  return `${Math.floor(tenths / 600)}:${pad2(Math.floor(tenths / 10) % 60)}.${tenths % 10}`
}
const formatDelta = (ms) => `${ms < 0 ? '-' : '+'}${(Math.abs(ms) / 1000).toFixed(Math.abs(ms) < 9950 ? 2 : 1)}`

const toShownValues = (data, deltaMs) => ({
  gear: data.gear > 0 ? String(data.gear) : 'N',
  speed: String(Math.round(data.speedKmh)),
  lapTime: formatLap(data.isRaceRunning || data.lapTimeMs > 0 ? data.lapTimeMs : 0),
  best: Number.isFinite(data.bestLapMs) && data.bestLapMs > 0 ? formatLap(data.bestLapMs) : '',
  delta: deltaMs === null ? '' : formatDelta(deltaMs),
  lap: `${Math.max(1, data.lap)}/${data.totalLaps}`,
  position: Number.isFinite(data.position) && data.position > 0 ? String(data.position) : '',
  charge: Math.round(data.charge * 100),
  ersState: data.isHarvesting ? 'HARV' : data.isDeploying ? 'DEPL' : '',
  throttle: Math.round(data.throttle * PEDAL_STEPS),
  brake: Math.round(data.brake * PEDAL_STEPS),
  isShift: data.isShiftFlash,
})

const createPainter = (ctx) => {
  ctx.font = `700 ${FONT_PROBE_PX}px ${FONTS}`
  // Fonts differ by system, so text is sized by the height of its digits and squeezed to its box.
  const capShare = (ctx.measureText('8').actualBoundingBoxAscent || FONT_PROBE_PX * FALLBACK_CAP_SHARE) / FONT_PROBE_PX
  const setFont = (height, color) => {
    ctx.font = `700 ${Math.round(height / capShare)}px ${FONTS}`
    ctx.fillStyle = color
  }
  const rect = (x, y, width, height, color) => { ctx.fillStyle = color; ctx.fillRect(x, y, width, height) }
  const text = (value, x, baseline, height, color, align = 'left', maxWidth = WIDTH) => {
    setFont(height, color)
    ctx.textAlign = align
    ctx.fillText(value, x, baseline, maxWidth)
  }
  // Every digit gets the same width, so running numbers do not jitter.
  const number = (value, rightX, baseline, height, color, maxWidth) => {
    setFont(height, color)
    ctx.textAlign = 'center'
    const digit = ctx.measureText('0').width, mark = digit * 0.52
    const widthOf = (char) => (char >= '0' && char <= '9' ? digit : char === '/' || char === '+' || char === '-' ? digit * 0.8 : mark)
    const chars = [...value], total = chars.reduce((sum, char) => sum + widthOf(char), 0)
    const squeeze = Math.min(1, maxWidth / total)
    let x = rightX - total * squeeze
    for (const char of chars) {
      const width = widthOf(char) * squeeze
      ctx.fillText(char, x + width / 2, baseline, width * 1.25)
      x += width
    }
  }
  return { rect, text, number }
}

const drawFrame = ({ rect }) => {
  rect(0, 0, WIDTH, HEIGHT, COLOR.back)
  rect(LEFT_EDGE, 0, 2, BASE_EDGE, COLOR.line)
  rect(RIGHT_EDGE - 2, 0, 2, BASE_EDGE, COLOR.line)
  rect(0, ROW_EDGE, LEFT_EDGE, 2, COLOR.line)
  rect(0, BASE_EDGE, WIDTH, 2, COLOR.line)
}

const drawPedal = ({ rect }, x, steps, color) => {
  const top = 14, height = BASE_EDGE - 2 * top, filled = height * steps / PEDAL_STEPS
  rect(x, top, 16, height, COLOR.track)
  rect(x, top + height - filled, 16, filled, color)
}

const drawGear = (paint, shown) => {
  const left = LEFT_EDGE + 2, width = RIGHT_EDGE - LEFT_EDGE - 4
  if (shown.isShift) paint.rect(left, 0, width, BASE_EDGE, COLOR.shift)
  paint.text(shown.gear, WIDTH / 2, 318, 276, shown.isShift ? COLOR.white : COLOR.yellow, 'center', 168)
  drawPedal(paint, left + 10, shown.brake, COLOR.red)
  drawPedal(paint, RIGHT_EDGE - 28, shown.throttle, COLOR.green)
}

const drawLeft = (paint, shown) => {
  const right = LEFT_EDGE - PAD, width = right - PAD
  paint.text('SPD', PAD, 42, LABEL_HEIGHT, COLOR.label, 'left', LABEL_WIDTH)
  paint.number(shown.speed, right, 154, 94, COLOR.white, width)
  const hasPosition = shown.position !== ''
  paint.text('LAP', PAD, 215, LABEL_HEIGHT, COLOR.label, 'left', LABEL_WIDTH)
  if (!hasPosition) return paint.number(shown.lap, right, 330, 78, COLOR.cyan, width)
  paint.number(shown.lap, right, 248, 58, COLOR.cyan, 150)
  paint.rect(0, 268, LEFT_EDGE, BASE_EDGE - 268, COLOR.cyan)
  paint.text('POS', PAD, 327, LABEL_HEIGHT, COLOR.back, 'left', LABEL_WIDTH)
  paint.number(shown.position, right, 343, 58, COLOR.back, 120)
}

const drawRight = (paint, shown) => {
  const right = WIDTH - PAD, width = right - RIGHT_EDGE - PAD, labelX = RIGHT_EDGE + PAD
  paint.text('TIME', labelX, 42, LABEL_HEIGHT, COLOR.label, 'left', LABEL_WIDTH)
  if (shown.best === '') return paint.number(shown.lapTime, right, 232, 92, COLOR.white, width)
  paint.number(shown.lapTime, right, 148, 80, COLOR.white, width)
  paint.rect(RIGHT_EDGE, ROW_EDGE, WIDTH - RIGHT_EDGE, 2, COLOR.line)
  paint.text('BEST', labelX, 215, LABEL_HEIGHT, COLOR.label, 'left', LABEL_WIDTH)
  if (shown.delta === '') return paint.number(shown.best, right, 330, 70, COLOR.magenta, width)
  paint.number(shown.best, right, 248, 44, COLOR.magenta, 160)
  paint.rect(RIGHT_EDGE, 268, WIDTH - RIGHT_EDGE, BASE_EDGE - 268, shown.delta[0] === '-' ? COLOR.green : COLOR.red)
  paint.number(shown.delta, right, 343, 58, shown.delta[0] === '-' ? COLOR.back : COLOR.white, width)
}

const drawErs = (paint, shown) => {
  const color = shown.ersState === 'HARV' ? COLOR.green : shown.ersState === 'DEPL' ? COLOR.yellow : COLOR.white
  const barLeft = 112, barRight = 532, top = 388, height = 66, cell = (barRight - barLeft) / CHARGE_CELLS
  paint.text('ERS', PAD, 438, 34, COLOR.label, 'left', 84)
  const filled = Math.ceil(shown.charge / 100 * CHARGE_CELLS)
  for (let i = 0; i < CHARGE_CELLS; i++) paint.rect(barLeft + i * cell, top, cell - 4, height, i < filled ? color : COLOR.track)
  paint.number(String(shown.charge), 646, 446, 50, COLOR.white, 100)
  if (shown.ersState === '') return
  paint.rect(664, 376, WIDTH - 664, 90, color)
  paint.text(shown.ersState, 732, 440, 40, COLOR.back, 'center', 120)
}

// A difference is shown only when it is certain: the last finished lap against the best before it,
// or the running lap once it is already slower than the best.
const createDeltaTracker = () => {
  let lap = null, lapTimeMs = 0, bestLapMs = null, lastLapDeltaMs = null
  return (data) => {
    if (lap !== null && data.lap === lap + 1 && bestLapMs > 0) lastLapDeltaMs = lapTimeMs - bestLapMs
    else if (data.lap !== lap) lastLapDeltaMs = null
    lap = data.lap
    lapTimeMs = data.lapTimeMs
    bestLapMs = data.bestLapMs
    if (lastLapDeltaMs !== null && lapTimeMs < LAST_LAP_SHOWN_MS) return lastLapDeltaMs
    return bestLapMs > 0 && lapTimeMs > bestLapMs ? lapTimeMs - bestLapMs : null
  }
}

/** `update` returns the same object every time. Keep calling it every frame: the lights need it. */
export function createWheelDisplay({ createCanvas = () => document.createElement('canvas') } = {}) {
  const screenCanvas = createCanvas()
  screenCanvas.width = WIDTH
  screenCanvas.height = HEIGHT
  const ctx = screenCanvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('The wheel display needs a 2D canvas')
  const paint = createPainter(ctx), trackDelta = createDeltaTracker()
  const ledPixels = new Uint8Array(LED_COUNT * 4).fill(255)
  const changes = { screenChanged: false, ledsChanged: false }
  let lastKey = '', lastCheckMs = -Infinity, lastPattern = null, flashStartMs = null

  const updateLeds = (nowMs, data) => {
    flashStartMs = data.isShiftFlash ? flashStartMs ?? nowMs : null
    const isFlashOn = flashStartMs !== null && Math.floor((nowMs - flashStartMs) / FLASH_HALF_PERIOD_MS) % 2 === 0
    const pattern = flashStartMs === null ? data.shiftLights : isFlashOn ? ALL_FLASH_ON : ALL_FLASH_OFF
    if (pattern === lastPattern) return false
    lastPattern = pattern
    for (let i = 0; i < LED_COUNT; i++) {
      const color = pattern === ALL_FLASH_ON ? FLASH_LED : i < pattern ? SHIFT_LIGHT_COLORS[i] : LED_OFF
      ledPixels.set(color, i * 4)
    }
    return true
  }

  const updateScreen = (nowMs, data) => {
    const deltaMs = trackDelta(data)
    if (nowMs >= lastCheckMs && nowMs - lastCheckMs < MIN_REDRAW_MS) return false
    const shown = toShownValues(data, deltaMs), key = Object.values(shown).join('|')
    if (key === lastKey) return false
    lastKey = key
    lastCheckMs = nowMs
    drawFrame(paint)
    drawGear(paint, shown)
    drawLeft(paint, shown)
    drawRight(paint, shown)
    drawErs(paint, shown)
    return true
  }

  const update = (nowMs, data) => {
    changes.ledsChanged = updateLeds(nowMs, data)
    changes.screenChanged = updateScreen(nowMs, data)
    return changes
  }

  return { screenCanvas, ledPixels, update }
}
