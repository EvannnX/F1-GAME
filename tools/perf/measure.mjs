// Plays from the home screen to the race in real Chrome and reports load time and frame pacing.
// usage: node measure.mjs --url=http://127.0.0.1:8812/ [--kbps=300] [--cpu=1] [--track=shanghai]
//        [--think=500] [--drive=15] [--quality=quality|performance] [--mobile] [--shot=out.png]
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const opts = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...value] = arg.replace(/^--/, '').split('=')
  return [key, value.length ? value.join('=') : 'true']
}))
const require = createRequire(`${opts.modules ?? process.cwd()}/`)
const puppeteer = require('puppeteer-core')

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const THINK_MS = Number(opts.think ?? 500)
const DRIVE_S = Number(opts.drive ?? 15)
const LOAD_TIMEOUT_MS = Number(opts.timeout ?? 600) * 1000
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: opts.headed ? false : 'new',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
})
const page = await browser.newPage()
await page.setViewport(opts.mobile
  ? { width: 844, height: 390, deviceScaleFactor: 3, isMobile: true, hasTouch: true, isLandscape: true }
  : { width: Number(opts.width ?? 1600), height: Number(opts.height ?? 900), deviceScaleFactor: Number(opts.dpr ?? 2) })
const cdp = await page.createCDPSession()
await cdp.send('Network.enable')
await cdp.send('Network.setCacheDisabled', { cacheDisabled: false })
if (opts.kbps) {
  const rate = Number(opts.kbps) * 1024
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: rate, uploadThroughput: rate })
}
if (opts.cpu) await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(opts.cpu) })

const logs = []
const requests = new Map()
page.on('console', (message) => { if (message.text().includes('[F1S]')) logs.push(message.text().slice(0, 220)) })
page.on('pageerror', (error) => logs.push(`PAGEERROR ${error.message}`))
cdp.on('Network.requestWillBeSent', (event) => requests.set(event.requestId, { url: event.request.url, start: event.timestamp }))
cdp.on('Network.responseReceived', (event) => { const r = requests.get(event.requestId); if (r) r.status = event.response.status })
cdp.on('Network.loadingFinished', (event) => {
  const request = requests.get(event.requestId)
  if (request) Object.assign(request, { end: event.timestamp, bytes: event.encodedDataLength })
})

await page.evaluateOnNewDocument(() => {
  const frames = []
  window.__frames = frames
  const tick = (time) => { frames.push(time); requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
  window.__longTasks = []
  new PerformanceObserver((list) => list.getEntries().forEach((e) => window.__longTasks.push([Math.round(e.startTime), Math.round(e.duration)])))
    .observe({ type: 'longtask', buffered: true })
})
const start = Date.now()
const marks = {}
const mark = (name) => { marks[name] = ((Date.now() - start) / 1000).toFixed(1) }
const click = async (selector) => {
  await page.waitForSelector(selector, { visible: true, timeout: LOAD_TIMEOUT_MS })
  await page.evaluate((s) => document.querySelector(s).click(), selector)
}
try {
  await page.goto(`${opts.url}?gpuProbe=1${opts.query ? `&${opts.query}` : ''}`, { waitUntil: 'domcontentloaded', timeout: LOAD_TIMEOUT_MS })
  await page.waitForSelector('.f1s-home__start', { visible: true, timeout: LOAD_TIMEOUT_MS }); mark('home')
  await sleep(THINK_MS); await click('.f1s-home__start')
  await sleep(THINK_MS); await click('.f1s-guide__continue')
  await page.waitForSelector('.f1ti-track-card', { visible: true })
  await sleep(THINK_MS)
  await page.evaluate((id) => document.querySelector(`.f1ti-track-card[data-track-id="${id}"]`).click(), opts.track ?? 'shanghai')
  if (opts.profile) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); await cdp.send('Profiler.start') }
  await click('.f1ti-track-select__confirm'); mark('trackConfirmed')
  await sleep(THINK_MS); await click('.f1s-garage__continue'); mark('garageDone')
  await sleep(THINK_MS)
  if (opts.quality) await page.evaluate((q) => {
    const label = q === 'quality' ? '高' : '性能'
    const option = document.querySelector(`.f1s-race-menu__option[data-value="${q}"]`)
    if (option) { option.click(); return label }
    const options = [...document.querySelectorAll('.f1s-race-menu__setting')].find((n) => n.textContent.includes('画'))?.querySelectorAll('button')
    if (options) options[q === 'quality' ? 1 : 0].click(); return label
  }, opts.quality)
  await click('.f1s-race-menu__start'); mark('raceMenuStart')
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /跳过|skip/i.test(b.textContent) && b.offsetParent), { timeout: LOAD_TIMEOUT_MS, polling: 100 }).then(async () => {
    mark('introVisible')
    await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /跳过|skip/i.test(b.textContent) && b.offsetParent)?.click())
  }).catch(() => {})
  await page.waitForFunction(() => document.querySelector('.f1s-lights.is-shown') || [...document.querySelectorAll('div')].some((d) => d.childElementCount === 0 && /^(READY|GO!|[1-5])$/.test(d.textContent) && d.style.opacity === '1'), { timeout: LOAD_TIMEOUT_MS, polling: 50 }); mark('countdown')
  await page.waitForFunction(() => document.querySelector('.f1s-go.is-shown') || [...document.querySelectorAll('div')].some((d) => d.childElementCount === 0 && d.textContent === 'GO!'), { timeout: LOAD_TIMEOUT_MS, polling: 50 }); mark('go')
  const before = await page.evaluate(() => ({ i: window.__frames.length, t: performance.now(), probe: window.__F1TI_GPU_PROBE__?.() }))
  await page.keyboard.down('ArrowUp')
  for (let s = 0; s < DRIVE_S; s++) {
    await sleep(1000)
    if (opts.steer) { const key = s % 2 ? 'ArrowLeft' : 'ArrowRight'; await page.keyboard.down(key); await sleep(120); await page.keyboard.up(key) }
  }
  if (opts.profile) writeFileSync(opts.profile, JSON.stringify((await cdp.send('Profiler.stop')).profile))
  const result = await page.evaluate(({ i, t }) => {
    const frames = window.__frames.slice(i)
    const gaps = frames.slice(1).map((f, k) => f - frames[k]).sort((a, b) => a - b)
    const pick = (q) => Number(gaps[Math.floor((gaps.length - 1) * q)].toFixed(1))
    const probe = window.__F1TI_GPU_PROBE__?.()
    return {
      rafFps: Number((1000 * gaps.length / (frames.at(-1) - frames[0])).toFixed(1)),
      p50: pick(.5), p95: pick(.95), p99: pick(.99), max: pick(1),
      over34ms: gaps.filter((g) => g > 34).length, over100ms: gaps.filter((g) => g > 100).length,
      longTasks: window.__longTasks.filter(([at]) => at > t),
      probe: probe && Object.fromEntries(['frame', 'calls', 'triangles', 'textures', 'geometries', 'programs', 'pixelRatio', 'resolutionScale', 'drawingBufferWidth', 'drawingBufferHeight', 'gpuRenderer', 'performanceMode', 'recommendedMaxFps', 'visibleVisualChunks', 'postProcessingPasses'].map((k) => [k, probe[k]])),
      now: performance.now(),
    }
  }, before)
  if (result.probe && before.probe) result.renderFps = Number(((result.probe.frame - before.probe.frame) / ((result.probe.now ?? result.now) - before.t) * 1000).toFixed(1))
  result.heapMB = Math.round((await page.metrics()).JSHeapUsedSize / 1e6)
  console.log(JSON.stringify(result))
} catch (error) {
  console.log('FAILED', error.message)
}
if (opts.shot) await page.screenshot({ path: opts.shot })
console.log('marks', JSON.stringify(marks))
const done = [...requests.values()].filter((r) => r.bytes)
console.log('total MB', (done.reduce((sum, r) => sum + r.bytes, 0) / 1e6).toFixed(1))
const t0 = Math.min(...[...requests.values()].map((r) => r.start))
for (const r of [...requests.values()].filter((r) => r.url.startsWith('http')).sort((a, b) => a.start - b.start)) {
  if ((r.bytes ?? 0) > 40000 || !r.bytes || r.status >= 400) console.log(`  ${(r.start - t0).toFixed(1)}s → ${r.end ? (r.end - t0).toFixed(1) : '…'}s ${((r.bytes ?? 0) / 1e6).toFixed(2)}MB ${r.status ?? ''} ${decodeURIComponent(r.url).split('/').pop().slice(0, 70)}`)
}
console.log(logs.join('\n'))
await Promise.race([browser.close(), sleep(3000)])
process.exit(0)
