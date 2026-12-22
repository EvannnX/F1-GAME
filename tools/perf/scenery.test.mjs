import test from 'node:test'
import assert from 'node:assert/strict'
import { removeStrays } from '../../pages-build212/assets/scenery-b219.js'

// Just enough of three.js for a mesh that stands at its own coordinates.
class Vector3 {
  fromBufferAttribute(a, i) { [this.x, this.y, this.z] = [a.getX(i), a.getY(i), a.getZ(i)]; return this }
  applyMatrix4() { return this }
}
class BufferAttribute {
  constructor(array, itemSize) { Object.assign(this, { array, itemSize, count: array.length / itemSize }) }
  getX(i) { return this.array[i * this.itemSize] }
  getY(i) { return this.array[i * this.itemSize + 1] }
  getZ(i) { return this.array[i * this.itemSize + 2] }
}
const T = { Vector3, BufferAttribute }
const post = (x) => [x, 0, 0, x + 0.1, 0, 0, x, 1, 0, x + 0.1, 0, 0, x, 1, 0, x + 0.1, 1, 0]
const meshWith = (name, xs) => {
  const geometry = {
    index: null,
    attributes: { position: new BufferAttribute(new Float32Array(xs.flatMap(post)), 3) },
    clone() { return { ...this, setIndex(index) { this.index = index } } },
  }
  return { isMesh: true, name, visible: true, geometry }
}
const rootWith = (...meshes) => ({ updateMatrixWorld() {}, traverse: (visit) => meshes.forEach(visit) })
const line = { points: [[0, 0, 0], [0, 5, 0]], size: 1 }

test('whole pieces near the racing line go, those further away stay', () => {
  const mesh = meshWith('Object_32', [1, 30])
  assert.equal(removeStrays(T, rootWith(mesh), 'bahrain', line), 1)
  assert.deepEqual([...mesh.geometry.index.array], [6, 7, 8, 9, 10, 11])
  assert.equal(mesh.visible, true)
})

test('a mesh without anything left is hidden, other meshes and tracks are not touched', () => {
  const [gone, other] = [meshWith('Object_32', [1]), meshWith('Object_5', [1])]
  assert.equal(removeStrays(T, rootWith(gone, other), 'bahrain', line), 1)
  assert.equal(gone.visible, false)
  assert.equal(other.geometry.index, null)
  assert.equal(removeStrays(T, rootWith(meshWith('Object_32', [1])), 'suzuka', line), 0)
})
