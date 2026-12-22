import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { PERSONAS, raceRemarks, rankPersonas } from '../../pages-build212/assets/personas-b220.js'
import { inventedMarks, shares } from './balance.mjs'

const CHINESE = /[\u4e00-\u9fff]/
const KEYS = ['pace', 'consistency', 'clean', 'cornering', 'braking', 'racingLine', 'attack', 'defense', 'risk', 'comeback', 'pressure', 'management']
const marks = (list) => Object.fromEntries(KEYS.map((key, i) => [key, list[i]]))

test('all twenty drivers have their texts in both languages and their pictures', () => {
  assert.equal(PERSONAS.length, 20)
  assert.equal(new Set(PERSONAS.map(({ code }) => code)).size, 20)
  for (const persona of PERSONAS) {
    const { code } = persona
    for (const field of ['name', 'driver', 'line', 'story', 'tags']) assert.equal(persona[field].length, 2, `${code} ${field}`)
    for (const field of ['name', 'line', 'story']) {
      if (field !== 'line') assert.match(persona[field][0], CHINESE, `${code} ${field}`)
      assert.doesNotMatch(persona[field][1], CHINESE, `${code} ${field}`)
    }
    assert.ok(Object.keys(persona.style).every((key) => KEYS.includes(key)), code)
    for (const kind of ['', '-face']) {
      assert.ok(existsSync(new URL(`../../pages-build212/assets/persona-${code.toLowerCase()}${kind}-b220.webp`, import.meta.url)), code + kind)
    }
  }
})

test('every driver comes up, and none of them all the time', () => {
  const laps = Array.from({ length: 4000 }, inventedMarks)
  for (const [code, share] of Object.entries(shares(laps))) assert.ok(share > 0.025 && share < 0.085, `${code} ${share}`)
})

test('the match follows the way of driving', () => {
  const best = (list) => rankPersonas(marks(list))[0].persona.code
  assert.equal(best([97, 88, 87, 95, 79, 79, 76, 74, 60, 80, 74, 70]), 'VSTP')
  assert.equal(best([93, 92, 92, 90, 88, 90, 64, 70, 38, 74, 74, 84]), 'HMLT')
  assert.equal(best([70, 60, 25, 70, 70, 62, 66, 60, 80, 65, 60, 55]), 'MASI')
  assert.equal(best([78, 84, 80, 80, 88, 94, 62, 68, 44, 66, 71, 77]), 'RUSS')
  assert.equal(best([68, 82, 94, 70, 74, 76, 54, 66, 30, 60, 70, 80]), 'MILK')
})

test('the closest driver has the highest match, within reason', () => {
  for (let i = 0; i < 200; i += 1) {
    const ranked = rankPersonas(inventedMarks())
    assert.ok(ranked[0].percent >= ranked[1].percent && ranked[0].percent <= 99 && ranked.at(-1).percent >= 40)
  }
  assert.equal(rankPersonas({}).length, 20)
})

test('remarks fit what happened', () => {
  const race = { wallHits: 0, carHits: 0, finalPosition: 1, topSpeedKmh: 301 }
  assert.match(raceRemarks(race)[0][1], /First place/)
  assert.match(raceRemarks(race)[1][0], /301/)
  assert.match(raceRemarks({ ...race, wallHits: 1 })[0][1], /once/)
  assert.match(raceRemarks({ ...race, wallHits: 4 })[0][0], /4 次/)
  assert.match(raceRemarks({ ...race, carHits: 2 })[0][1], /twice/)
  assert.equal(raceRemarks({ ...race, topSpeedKmh: 0 }).length, 1)
  assert.deepEqual(raceRemarks(undefined), [])
})
