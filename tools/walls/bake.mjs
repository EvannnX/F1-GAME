// Bakes the walls of the tracks: node tools/walls/bake.mjs --modules=<folder with puppeteer-core> [track ...]
// Needs the game at http://127.0.0.1:8812 (node tools/perf/serve.mjs <root> 8812). Writes assets/walls/<track>-b219.json.
import { createRequire } from 'node:module'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { clearLine, encodeWalls, mergeWalls } from './merge.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = path.join(HERE, '../../pages-build212/assets')
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ANCHOR = 'Ae = createSightCheck(walls, ra),'
const EXPOSE = ' globalThis.__D = { V: ra, scale: trackCarScale(), group: x.group },'
const args = process.argv.slice(2)
const modules = args.find((a) => a.startsWith('--modules='))?.slice(10)
const tracks = args.filter((a) => !a.startsWith('--'))
if (!modules || tracks.length === 0) throw new Error('usage: bake.mjs --modules=<folder> <track> ...')

const puppeteer = createRequire(`${path.resolve(modules)}/`)('puppeteer-core')
const indexName = (await readdir(ASSETS)).find((name) => /^index-b\d+\.js$/.test(name))
const source = await readFile(path.join(ASSETS, indexName), 'utf8')
if (source.split(ANCHOR).length !== 2) throw new Error('the place where the walls are created was not found')
const body = source.replace(ANCHOR, () => ANCHOR + EXPOSE)
const trace = (await readFile(path.join(HERE, 'trace.page.js'), 'utf8')).replace(/^\/\/.*\n/gm, '')
const lineFile = (await readdir(path.join(ASSETS, 'racing-lines')))

const click = async (page, selector) => {
  await page.waitForSelector(selector, { visible: true, timeout: 30000 })
  await new Promise((resolve) => setTimeout(resolve, 250))
  await page.evaluate((s) => document.querySelector(s).click(), selector)
}

async function bake(browser, track) {
  const page = await browser.newPage()
  await page.setRequestInterception(true)
  page.on('request', (request) => request.url().includes(indexName)
    ? request.respond({ contentType: 'text/javascript', body }) : request.continue())
  await page.goto('http://127.0.0.1:8812/?weather=noon', { waitUntil: 'domcontentloaded' })
  await click(page, '.f1s-home__start')
  await click(page, '.f1s-guide__continue')
  await click(page, `.f1ti-track-card[data-track-id="${track}"]`)
  await click(page, '.f1ti-track-select__confirm')
  await page.waitForFunction(() => globalThis.__D?.group, { timeout: 60000 })
  await page.waitForFunction(() => {
    // The detail of a track arrives in parts; trace only once nothing has been added for a while.
    let parts = 0
    globalThis.__D.group.traverse((o) => { if (o.isMesh && o.visible) parts += 1 })
    const now = performance.now()
    if (parts !== globalThis.__parts) { globalThis.__parts = parts; globalThis.__partsAt = now }
    return now - globalThis.__partsAt > 5000
  }, { timeout: 60000, polling: 250 })
  const line = JSON.parse(await readFile(path.join(ASSETS, 'racing-lines', lineFile.find((n) => n.startsWith(`${track}-`))), 'utf8'))
  await page.evaluate((l) => { globalThis.__D.line = l }, line)
  const result = await page.evaluate(`(${trace.trim()})()`)
  await page.close()
  if (result.cut) throw new Error(`${track}: the trace ran out of time`)
  const merged = mergeWalls(result.big.walls)
  const walls = clearLine(merged, line.points)
  await mkdir(path.join(ASSETS, 'walls'), { recursive: true })
  await writeFile(path.join(ASSETS, 'walls', `${track}-b219.json`), JSON.stringify({ walls: encodeWalls(walls) }))
  console.log(track, `${result.walls} pieces, ${walls.length} walls, ${merged.length - walls.length} across the line, ${result.ms} ms, near the line:`, JSON.stringify(result.close))
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] })
try {
  for (const track of tracks) await bake(browser, track)
} finally {
  browser.process()?.kill('SIGKILL')
}
process.exit(0)
