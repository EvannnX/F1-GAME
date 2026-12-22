import assert from 'node:assert/strict'
import test from 'node:test'

const { mendFaces } = await import('../../pages-build212/assets/scene-look-b216.js')

const attribute = (values, size) => ({
  count: values.length / size,
  getX: (i) => values[i * size],
  getY: (i) => values[i * size + 1],
  getZ: (i) => values[i * size + 2],
  setX: (i, x) => { values[i * size] = x },
  setXYZ: (i, ...xyz) => xyz.forEach((v, k) => { values[i * size + k] = v }),
})
// Two faces of a flat strip, both wound to look up.
const strip = (heights, index = [0, 1, 2, 2, 1, 3], side = 2) => ({
  isMesh: true,
  material: { side },
  geometry: {
    index: attribute([...index], 1),
    attributes: { position: attribute([0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 1], 3), normal: attribute(heights.flatMap((y) => [0, y, 0]), 3) },
  },
})
const faceHeights = ({ geometry: { index, attributes: { position } } }) => [0, 3].map((i) => {
  const [a, b, c] = [0, 1, 2].map((k) => index.getX(i + k))
  const [ux, uz, vx, vz] = [position.getX(b) - position.getX(a), position.getZ(b) - position.getZ(a), position.getX(c) - position.getX(a), position.getZ(c) - position.getZ(a)]
  return Math.sign(uz * vx - ux * vz)
})
const normals = ({ geometry: { attributes: { normal } } }) => [0, 1, 2, 3].map((i) => normal.getY(i))
const isLit = (mesh) => {
  const [first, second] = faceHeights(mesh), n = normals(mesh)
  return n.slice(0, 3).every((y) => y * first > 0) && n.slice(1).every((y) => y * second > 0)
}

test('leaves a sound strip alone', () => {
  const mesh = strip([1, 1, 1, 1])
  mendFaces([mesh])
  assert.deepEqual(faceHeights(mesh), [1, 1])
  assert.deepEqual(normals(mesh), [1, 1, 1, 1])
})
test('turns a face that is wound against its normals', () => {
  const mesh = strip([1, 1, 1, 1], [0, 2, 1, 2, 1, 3])
  mendFaces([mesh])
  assert.ok(isLit(mesh))
})
for (const heights of [[1, 1, 1, -1], [-1, 1, 1, 1], [1, -1, 1, -1], [1, -1, -1, 1]]) {
  test(`lines up corners that point to opposite sides: ${heights}`, () => {
    const mesh = strip(heights)
    mendFaces([mesh])
    assert.ok(isLit(mesh))
  })
}
test('does not touch surfaces that are seen from one side only', () => {
  const mesh = strip([1, -1, 1, 1], [0, 2, 1, 2, 1, 3], 0)
  mendFaces([mesh])
  assert.deepEqual(normals(mesh), [1, -1, 1, 1])
  assert.deepEqual(faceHeights(mesh), [-1, 1])
})
