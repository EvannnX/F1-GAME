// Builds assets/racing-lines/<track>-b214.json from the road surface the game itself drives on.
// usage: node build-racing-lines.mjs --modules=<dir with puppeteer-core> --url=http://127.0.0.1:8812/ [track ...]
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resampleClosed, sideVectors, smoothClosed, smoothestOffsets } from './racing-line-path.mjs'

const args = process.argv.slice(2)
const opts = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')))
const ids = args.filter((a) => !a.startsWith('--'))
const root = new URL('../../pages-build212/assets/', import.meta.url)
const puppeteer = createRequire(`${opts.modules}/`)('puppeteer-core')
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const BUNDLE = 'index-b214.js'
const ANCHOR = 'B = Qw(_, v, Ae), '
const SPACING_M = 4
const MAX_HALF_WIDTH_M = 7
const CAR_MARGIN_M = 1.7

const source = readFileSync(new URL(opts.bundle ?? BUNDLE, root), 'utf8')
if (source.split(ANCHOR).length !== 2) throw new Error('hook for the ground sampler not found')
const hooked = source.replace(ANCHOR, `${ANCHOR}globalThis.__LINE__ = { PM, ground: _, scale: txYasDriveScale() }, `)

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--use-angle=metal', '--mute-audio'] })
try {
  for (const id of ids) await build(id)
} finally {
  await browser.close()
}

async function build(id) {
  const page = await browser.newPage()
  await page.setRequestInterception(true)
  page.on('request', (r) => (/assets\/index-b\d+\.js/.test(r.url()) ? r.respond({ contentType: 'text/javascript', body: hooked }) : r.continue()))
  await page.goto(`${opts.url}?trackTuner=1&track=${id}`, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => globalThis.__LINE__, { timeout: 40000 })
  const { route, scale } = await page.evaluate(() => ({
    route: Array.from({ length: __LINE__.PM.length }, (_, i) => __LINE__.PM[i].slice(0, 3)), scale: __LINE__.scale,
  }))
  const spacing = SPACING_M * scale
  const base = smoothClosed(resampleClosed(route.map((p) => [p[0], p[2]]), spacing), 3)
  const sides = sideVectors(base)
  const heights = nearestHeights(base, route)
  const reach = MAX_HALF_WIDTH_M * scale
  const widths = await page.evaluate(({ base, sides, heights, reach, step }) => base.map(([x, z], i) => {
    const isRoad = (d) => {
      const hit = __LINE__.ground.sampleGroundAt(x + sides[i][0] * d, z + sides[i][1] * d, heights[i])
      return !!hit?.isRoad && Math.abs(hit.point.y - heights[i]) < 1.5
    }
    // The authored path can touch grass or a narrow seam: start from the nearest road.
    let start = 0
    if (!isRoad(0)) for (let d = step; d <= reach; d += step) { if (isRoad(d)) { start = d; break } if (isRoad(-d)) { start = -d; break } }
    const walk = (dir) => { let d = 0; let end = 0; let gap = 0; while (Math.abs(start + dir * d) <= reach) { if (isRoad(start + dir * d)) { end = d; gap = 0 } else if ((gap += 1) > 2) break; d += step } return start + dir * end }
    return [walk(-1), walk(1)]
  }), { base, sides, heights, reach, step: 0.4 * scale })
  const margin = CAR_MARGIN_M * scale
  const missing = fillGaps(widths, 3 * scale)
  const narrow = (k, pick) => widths.map((_, i) => pick(...[-1, 0, 1].map((o) => widths[(i + o + widths.length) % widths.length][k])))
  const rightEdge = narrow(0, Math.max)
  const leftEdge = narrow(1, Math.min)
  const low = rightEdge.map((v, i) => (leftEdge[i] - v > 2 * margin ? v + margin : (v + leftEdge[i]) / 2))
  const high = leftEdge.map((v, i) => (v - rightEdge[i] > 2 * margin ? v - margin : (v + rightEdge[i]) / 2))
  const offsets = smoothestOffsets(base, sides, low, high)
  const path = resampleClosed(smoothClosed(base.map((p, i) => [p[0] + sides[i][0] * offsets[i], p[1] + sides[i][1] * offsets[i]]), 2), spacing)
  const hints = nearestHeights(path, route)
  const half = 0.45 * scale
  const lineSides = sideVectors(path)
  const surface = await page.evaluate(({ path, sides, hints, half }) => path.map(([x, z], i) => [-half, 0, half].map((d) => {
    const hit = __LINE__.ground.sampleGroundAt(x + sides[i][0] * d, z + sides[i][1] * d, hints[i])
    return hit && Math.abs(hit.point.y - hints[i]) < 2 ? hit.point.y : null
  })), { path, sides: lineSides, hints, half })
  await page.close()
  const cm = (v) => Math.round(v * 100) / 100
  const points = path.map(([x, z], i) => {
    const middle = surface[i][1] ?? hints[i]
    return [cm(x), cm(z), cm(surface[i][0] ?? middle), cm(middle), cm(surface[i][2] ?? middle)]
  })
  writeFileSync(new URL(`racing-lines/${id}-b214.json`, root), JSON.stringify({ track: id, scale, points }))
  const roadWidth = widths.map(([a, b]) => b - a).sort((a, b) => a - b)
  const used = offsets.map((v, i) => Math.abs(v - (low[i] + high[i]) / 2))
  console.log(id, 'points', points.length, 'road width p5/p50', roadWidth[Math.floor(roadWidth.length * 0.05)].toFixed(1), roadWidth[Math.floor(roadWidth.length / 2)].toFixed(1),
    'mean shift', (used.reduce((a, b) => a + b, 0) / used.length).toFixed(1), 'filled', missing, 'missing heights', surface.filter((s) => s[1] === null).length)
}

function nearestHeights(points, route) {
  return points.map(([x, z]) => {
    let best = Infinity
    let height = 0
    for (let i = 0; i < route.length; i += 1) {
      const a = route[i]
      const b = route[(i + 1) % route.length]
      const dx = b[0] - a[0]
      const dz = b[2] - a[2]
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / Math.max(1e-6, dx * dx + dz * dz)))
      const d = (x - a[0] - dx * t) ** 2 + (z - a[2] - dz * t) ** 2
      if (d < best) { best = d; height = a[1] + (b[1] - a[1]) * t }
    }
    return height
  })
}

/** Some asphalt has no road material. The road goes on there, so its edges come from both ends of the gap. */
function fillGaps(widths, minWidth) {
  const n = widths.length
  const known = widths.map(([a, b]) => b - a >= minWidth)
  if (!known.some(Boolean)) throw new Error('no road under the route')
  const seek = (i, dir) => { let d = 1; while (!known[(((i + d * dir) % n) + n) % n]) d += 1; return d }
  const before = widths.map((w) => [...w])
  let filled = 0
  known.forEach((ok, i) => {
    if (ok) return
    const back = seek(i, -1)
    const ahead = seek(i, 1)
    const a = before[(i - back + n) % n]
    const b = before[(i + ahead) % n]
    widths[i] = a.map((v, k) => v + (b[k] - v) * back / (back + ahead))
    filled += 1
  })
  return filled
}
