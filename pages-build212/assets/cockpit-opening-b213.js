// The cockpits of the models are 2-3 cm narrower at the rim than the arms of a driver need.
// This moves the rim outwards around the steering wheel. Sideways positions keep their order
// (nothing folds over or meets the outer skin) and the change fades out on every side.
// Metres in car space: +X driver's left, +Y up, +Z forward.

const RIM_X = 0.15 // half width at the rim, where the shift is largest
const INNER_X = 0.1
const OUTER_X = 0.27
const HEIGHT = { from: 0.5, full: 0.55, end: 0.7, to: 0.75 }
const LENGTH = { from: 0.02, full: 0.1, end: 0.34, to: 0.41 }

const smooth = (from, to, value) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}
const plateau = ({ from, full, end, to }, value) => smooth(from, full, value) * (1 - smooth(end, to, value))

export function openingShift(x, y, z, widenBy) {
  const side = Math.abs(x)
  if (side <= INNER_X || side >= OUTER_X) return 0
  const across = side < RIM_X ? (side - INNER_X) / (RIM_X - INNER_X) : (OUTER_X - side) / (OUTER_X - RIM_X)
  return Math.sign(x) * widenBy * across * plateau(HEIGHT, y) * plateau(LENGTH, z)
}

// A copy, because other cars share the original. The packed whole numbers of the model files cannot
// hold a point outside the old bounds of the mesh: it would jump to the opposite side.
function toFloats(T, source) {
  const values = new Float32Array(source.count * 3)
  for (let i = 0; i < source.count; i++) values.set([source.getX(i), source.getY(i), source.getZ(i)], i * 3)
  return new T.BufferAttribute(values, 3)
}

export function widenCockpit(T, root, widenBy) {
  const point = new T.Vector3()
  const toMesh = new T.Matrix4()
  root.updateMatrixWorld(true)
  root.traverse((mesh) => {
    const source = mesh.isMesh && mesh.geometry?.getAttribute('position')
    if (!source) return
    const changes = []
    for (let i = 0; i < source.count; i++) {
      point.fromBufferAttribute(source, i).applyMatrix4(mesh.matrixWorld)
      const shift = openingShift(point.x, point.y, point.z, widenBy)
      if (shift) changes.push([i, point.x + shift, point.y, point.z])
    }
    if (!changes.length) return
    toMesh.copy(mesh.matrixWorld).invert()
    const position = toFloats(T, source)
    for (const [i, x, y, z] of changes) {
      point.set(x, y, z).applyMatrix4(toMesh)
      position.setXYZ(i, point.x, point.y, point.z)
    }
    mesh.geometry = mesh.geometry.clone()
    mesh.geometry.setAttribute('position', position)
  })
}
