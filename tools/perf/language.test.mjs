import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const ROOT = new URL('../../pages-build212/', import.meta.url)
const read = (name) => readFile(new URL(name, ROOT), 'utf8')
const CHINESE = /[\u4e00-\u9fff]/

// The few browser parts the language script uses.
const page = new EventTarget()
globalThis.addEventListener = page.addEventListener.bind(page)
globalThis.dispatchEvent = page.dispatchEvent.bind(page)
const choices = new Map()
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (key) => choices.get(key) ?? null, setItem: (key, value) => choices.set(key, value) } })

await import(new URL('assets/language-b220.js', ROOT))
const language = globalThis.__F1TI_LANGUAGE__

const strings = (source) => [...source.replace(/^\s*(\/\/|\/?\*).*$/gm, '').matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)]
  .map((match) => match[1] ?? match[2]).filter((text) => CHINESE.test(text))
const missing = (texts) => [...new Set(texts)].filter((text) => !Object.hasOwn(language.english, text))

test('every Chinese text on the menu, race and result pages has English', async () => {
  const own = new Set(['中文'])
  const files = await Promise.all(['assets/screens-b220.js', 'assets/result-screens-b220.js', 'assets/view-switcher-b220.js', 'assets/intro-film-b220.js', 'track-selector.js'].map(read))
  assert.deepEqual(missing(files.flatMap(strings).filter((text) => !own.has(text))), [])
})

test('every Chinese text the race script translates or shows as a message has English', async () => {
  const source = await read('assets/index-b220.js')
  const calls = [...source.matchAll(/(?:translateText|ig|writeHome)\((?:[a-z] \? )?"([^"]+)"/g)].map((match) => match[1])
  const labels = [...source.matchAll(/\b(?:label|name|model): "([^"]+)"/g)].map((match) => match[1])
  const errors = [...source.matchAll(/new Error\("([^"]+)"\)/g)].map((match) => match[1])
  // The tuning tools stay in Chinese; of the messages, players only see these.
  const playerMessage = /出错|模型加载|油门|体感/
  const messages = [...source.matchAll(/qf\("([^"]+)"/g)].map((match) => match[1]).filter((text) => playerMessage.test(text))
  assert.ok(messages.length >= 6)
  const developerOnly = /调试|当前面|右侧$|背面|左侧$/
  const found = missing([...calls, ...messages, ...labels, ...errors].filter((text) => CHINESE.test(text) && !developerOnly.test(text)))
  assert.deepEqual(found, [])
})

test('switching changes the text and fills in values', () => {
  globalThis.document = { documentElement: {} }
  language.set('zh')
  assert.equal(language.translate('第 {place} / {total}', { place: 3, total: 8 }), '第 3 / 8')
  const node = {}
  language.live(node, '开始游戏')
  language.set('en')
  assert.equal(node.textContent, 'Play')
  assert.equal(document.documentElement.lang, 'en')
  assert.equal(localStorage.getItem('f1ti-language'), 'en')
  assert.equal(language.translate('第 {place} / {total}', { place: 3, total: 8 }), 'P3 / 8')
  assert.equal(language.translate('次'), '')
  assert.equal(language.translate('没有翻译'), '没有翻译')
})
