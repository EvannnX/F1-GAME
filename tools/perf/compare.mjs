// Compares a slimmed build with the original: road height along the racing line, wall contacts and screenshots.
// usage: node compare.mjs --modules=<dir> --before=http://127.0.0.1:8811/ --after=http://127.0.0.1:8812/ --out=<dir> [--tracks=a,b]
import { createRequire } from 'node:module'

const opts = Object.fromEntries(process.argv.slice(2).map((arg) => arg.replace(/^--/, '').split(/=(.*)/s)))
const puppeteer = createRequire(`${opts.modules}/`)('puppeteer-core')
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const TRACKS = (opts.tracks ?? 'shanghai,spa,suzuka,bahrain,yas-marina,barcelona,marina-bay,red-bull-ring').split(',')
const SAMPLES = 240
const SHOT_POSITIONS = [0, 0.3, 0.65]
const LOAD_TIMEOUT_MS = 120000
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function inspect(url, track, label) {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
  const errors = []
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 })
    page.on('pageerror', (error) => errors.push(error.message))
    let isDetailReady = label === 'before'
    page.on('console', (message) => { if (/track detail/.test(message.text())) { isDetailReady = true; errors.push(message.text()) }; if (/obstacle collider/.test(message.text())) errors.push(message.text()) })
    const click = async (selector) => { await page.waitForSelector(selector, { visible: true, timeout: LOAD_TIMEOUT_MS }); await sleep(250); await page.evaluate((s) => document.querySelector(s).click(), selector) }
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: LOAD_TIMEOUT_MS })
    await click('.f1s-home__start'); await click('.f1s-guide__continue'); await click(`.f1ti-track-card[data-track-id="${track}"]`)
    await click('.f1ti-track-select__confirm'); await click('.f1s-garage__continue'); await click('.f1s-race-menu__start')
    const skip = setInterval(() => page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === '跳过' && b.offsetParent)?.click()).catch(() => {}), 300)
    await page.waitForFunction(() => document.querySelector('.f1s-go.is-shown') || [...document.querySelectorAll('div')].some((d) => d.childElementCount === 0 && d.textContent === 'GO!'), { timeout: LOAD_TIMEOUT_MS, polling: 50 })
    clearInterval(skip)
    for (let i = 0; i < 60 && !isDetailReady; i++) await sleep(250)
    await sleep(2500)
    const heights = await page.evaluate((count) => {
      const api = window.__F1TI_TRACK_TUNER_API__, route = window.__F1TI_TRACK_CONFIG__.route
      // Shanghai keeps its racing line inside the bundle: sample a lattice over the circuit instead.
      const LATTICE = 30, STEP_M = 40
      if (!route) return Array.from({ length: LATTICE * LATTICE }, (_, i) => api.setCarPose('player', {
        x: (i % LATTICE - LATTICE / 2) * STEP_M, z: (Math.floor(i / LATTICE) - LATTICE / 2) * STEP_M, headingDeg: 0,
      }) ? api.getState().player.y : null)
      return Array.from({ length: count }, (_, i) => {
        const p = route[Math.floor(i * route.length / count)]
        return api.setCarPose('player', { x: p[0], z: p[2], headingDeg: Math.atan2(p[6], p[8]) * 180 / Math.PI }) ? api.getState().player.y : null
      })
    }, SAMPLES)
    // Needs a build whose bundle puts the collider and Vector3 on window (see README); skipped otherwise.
    const walls = await page.evaluate((count) => {
      const api = window.__F1TI_TRACK_TUNER_API__, route = window.__F1TI_TRACK_CONFIG__.route, collider = window.__COLLIDER__
      if (!collider) return []
      const OFFSETS_M = [-22, -18, -14, -11, -8, -5, 0, 5, 8, 11, 14, 18, 22], LATTICE = 60, STEP_M = 20
      const spots = route
        ? Array.from({ length: count }, (_, i) => route[Math.floor(i * route.length / count)]).flatMap((p) => OFFSETS_M.map((o) => [p[0] + p[8] * o, p[1], p[2] - p[6] * o]))
        : Array.from({ length: LATTICE * LATTICE }, (_, i) => [(i % LATTICE - LATTICE / 2) * STEP_M, null, (Math.floor(i / LATTICE) - LATTICE / 2) * STEP_M])
      const level = api.getState().player.y
      return spots.map(([x, y, z]) => collider.sampleObstacleNear(new window.__V3__(x, y ?? level, z), { radius: 4 })?.distance ?? null)
    }, SAMPLES)
    for (const [k, at] of SHOT_POSITIONS.slice(0, Number(opts.shots ?? 9)).entries()) {
      await page.evaluate((f) => {
        const api = window.__F1TI_TRACK_TUNER_API__, route = window.__F1TI_TRACK_CONFIG__.route
        if (!route) { const { x, z, headingDeg } = api.getState().cars[Math.round(f * 4)]; api.setCarPose('player', { x, z, headingDeg }); return }
        const p = route[Math.floor(f * route.length)]
        api.setCarPose('player', { x: p[0], z: p[2], headingDeg: Math.atan2(p[6], p[8]) * 180 / Math.PI })
      }, at)
      await sleep(900)
      await page.screenshot({ path: `${opts.out}/${track}-${k}-${label}.png` })
    }
    return { heights, walls, errors }
  } finally {
    await Promise.race([browser.close(), sleep(3000)])
  }
}

for (const track of TRACKS) {
  try {
    const [before, after] = [await inspect(opts.before, track, 'before'), await inspect(opts.after, track, 'after')]
    const pairs = (before.heights ?? []).map((y, i) => [y, after.heights[i]])
    const gaps = pairs.filter(([a, b]) => a !== null && b !== null).map(([a, b]) => Math.abs(a - b)).sort((a, b) => a - b)
    const contacts = before.walls.map((d, i) => [d, after.walls[i]])
    const shifts = contacts.filter(([a, b]) => a !== null && b !== null).map(([a, b]) => Math.abs(a - b)).sort((a, b) => a - b)
    if (contacts.length) console.log(track, 'wall probes', contacts.length, 'hit in both', shifts.length, 'lost', contacts.filter(([a, b]) => a !== null && b === null).length,
      'new', contacts.filter(([a, b]) => a === null && b !== null).length, 'shift median', shifts[shifts.length >> 1]?.toFixed(3), 'p95', shifts[Math.floor(shifts.length * 0.95)]?.toFixed(3), 'over 0.5 m', shifts.filter((s) => s > 0.5).length)
    console.log(track, 'samples', gaps.length, 'missing', pairs.filter(([a, b]) => (a === null) !== (b === null)).length,
      'height gap median', gaps[gaps.length >> 1]?.toFixed(4), 'p95', gaps[Math.floor(gaps.length * 0.95)]?.toFixed(4), 'max', gaps.at(-1)?.toFixed(4), JSON.stringify([before.errors, after.errors]).slice(0, 300))
  } catch (error) { console.log(track, 'FAILED', error.message) }
}
process.exit(0)
