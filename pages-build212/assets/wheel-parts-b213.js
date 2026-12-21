// Makes everything that belongs to a wheel move with it.
// The wheel rigs of the game only hold the tyre and the parts it could find by material name.
// Rim edges, wheel nuts, brake ducts and winglets stayed on the body and poked through the tyre
// in corners. This module finds those loose parts by shape and position:
//   - round parts on the axle line, on the outside of the wheel, roll and steer with it
//   - brake ducts and winglets around a front wheel steer with it
//   - suspension arms, front wing and bodywork stay where they are
// All lengths are in tyre radii unless the name ends in `M` (metres on a 5 m car).
// `T` carries the Three.js classes of the main bundle, `islands(geometry)` returns the start
// indices of the triangles of every connected piece.

const MAX_ROUND_OFFSET = 0.05
const MAX_ROUND_SIZE = 1.6
const MIN_ROUNDNESS = 0.8
const MIN_FACES_PER_PIECE = 4
const ROD_REACH = 0.9
const PLATE_M = { width: 0.28, length: 0.4, height: 0.1 }
const MOUNT_DEPTH_M = 0.145

const isPlate = ({ size }) => size.x > PLATE_M.width && size.z > PLATE_M.length && size.y < PLATE_M.height
const longest = ({ size }) => Math.max(size.x, size.y, size.z)

function boxDistance(a, b) {
  const gap = (axis) => Math.max(0, a.min[axis] - b.max[axis], b.min[axis] - a.max[axis])
  return Math.hypot(gap('x'), gap('y'), gap('z'))
}

function measure(T, mesh, triangles) {
  const position = mesh.geometry.getAttribute('position')
  const index = mesh.geometry.index
  const box = new T.Box3()
  const point = new T.Vector3()
  for (const start of triangles) {
    for (let i = start; i < start + 3; i++) {
      box.expandByPoint(point.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld))
    }
  }
  return { mesh, triangles, box, center: box.getCenter(new T.Vector3()), size: box.getSize(new T.Vector3()) }
}

// Some meshes store every face on its own. Join those by position, or each part is just loose faces.
export function splitPieces(geometry, islands) {
  const pieces = islands(geometry)
  const faces = pieces.reduce((sum, piece) => sum + piece.length, 0)
  if (!geometry.index || faces / pieces.length >= MIN_FACES_PER_PIECE) return pieces
  const loose = geometry.toNonIndexed() // keeps the order of the faces, so the start indices still match
  const joined = islands(loose)
  loose.dispose()
  return joined
}

function looseMeshes(root, rigs) {
  const pivots = new Set(rigs.flatMap((rig) => [rig.steerPivot.pivot, ...rig.spinPivots.map((spin) => spin.pivot)]))
  const meshes = []
  const visit = (object) => {
    if (pivots.has(object)) return
    if (object.isMesh && object.geometry?.getAttribute('position') && object.parent) meshes.push(object)
    object.children.forEach(visit)
  }
  visit(root)
  return meshes
}

function describeWheel(T, rig, middleX) {
  const box = new T.Box3()
  for (const { pivot } of rig.spinPivots) box.expandByObject(pivot, true)
  const size = box.getSize(new T.Vector3())
  const center = rig.spinPivots[0].pivot.getWorldPosition(new T.Vector3())
  center.x = (box.min.x + box.max.x) / 2 // some models have their pivot on the outer face of the wheel
  return {
    rig,
    box,
    center,
    radius: Math.max(size.y, size.z) / 2,
    halfWidth: Math.max(size.x, 0.08) / 2,
    side: Math.sign(center.x - middleX),
    reach: Math.abs(center.x - middleX)
  }
}

function isRollingPart(part, wheel) {
  const { radius: r, center, side, halfWidth } = wheel
  if (Math.hypot(part.center.y - center.y, part.center.z - center.z) > MAX_ROUND_OFFSET * r) return false
  const height = Math.max(part.size.y, part.size.z)
  if (height > MAX_ROUND_SIZE * r || Math.min(part.size.y, part.size.z) < MIN_ROUNDNESS * height) return false
  const outward = (part.center.x - center.x) * side
  return outward > 0 && outward < halfWidth + 0.5 * r && part.size.x < 2 * halfWidth
}

// The bracket that joins the suspension to the wheel. It stays still and marks the steering axis.
function isMount(part, wheel, isDuctMesh) {
  const r = wheel.radius
  return !isDuctMesh && part.center.y - wheel.center.y >= 0.3 * r
    && Math.abs(part.center.z - wheel.center.z) <= 0.35 * r
    && longest(part) <= 1.2 * r && part.size.z <= MOUNT_DEPTH_M
}

function isSteeringPart(part, wheel, middleX, isDuctMesh) {
  const { radius: r, center, halfWidth, reach } = wheel
  const size = longest(part)
  if (size > 4 * r || isPlate(part) || isMount(part, wheel, isDuctMesh)) return false
  const ahead = part.center.z - center.z
  const height = Math.abs(part.center.y - center.y)
  const inset = Math.abs(part.center.x - middleX)
  if (ahead < -2 * r || height > 1.15 * r + part.size.y / 2) return false
  if (Math.abs(part.center.x - center.x) > halfWidth + part.size.x / 2 + 0.18 * r) return false
  if (boxDistance(part.box, wheel.box) > 0.28 * r) return false

  const second = [part.size.x, part.size.y, part.size.z].sort((a, b) => a - b)[1]
  const isFlat = part.size.y < 0.07 * r && Math.max(part.size.x, part.size.z) > 0.55 * r
  const isRod = size > 4 * Math.max(second, 0.02 * r)
  const isCover = (!isFlat && !isRod && ahead <= 0.25 * r) || (isDuctMesh && size <= 3 * r && ahead <= 0.9 * r)
  if (isCover && inset >= reach - halfWidth - 0.15 * r) return true
  const isWinglet = size <= 0.95 * r && ahead >= 0.25 * r && ahead <= 1.4 * r && height >= 0.45 * r && height <= 1.4 * r
  return isWinglet && inset >= reach - halfWidth - 0.5 * r
}

function mayJoinDuct(part, wheel, middleX, isDuctMesh) {
  const { radius: r, center, halfWidth, reach } = wheel
  const ahead = part.center.z - center.z
  return longest(part) <= 3 * r && part.size.x <= 1.1 * r && !isPlate(part) && !isMount(part, wheel, isDuctMesh)
    && ahead >= -2 * r && ahead <= 1.5 * r && Math.abs(part.center.y - center.y) <= 2 * r
    && Math.abs(part.center.x - middleX) >= reach - halfWidth - 0.6 * r
    && boxDistance(part.box, wheel.box) <= 0.4 * r
}

// Large round shells around the axle: the brake duct drum. Its mesh also holds the winglets.
function findDuctMeshes(parts, wheel) {
  const r = wheel.radius
  return new Set(parts.filter(({ size, center }) => {
    const low = Math.min(size.y, size.z)
    return low >= 0.9 * r && low >= 0.72 * Math.max(size.y, size.z) && size.x <= 1.35 * r
      && Math.abs(center.z - wheel.center.z) <= 0.5 * r
  }).map((part) => part.mesh))
}

function findSteeringParts(parts, wheel, middleX) {
  const ducts = findDuctMeshes(parts, wheel)
  const found = new Set(parts.filter((part) => isSteeringPart(part, wheel, middleX, ducts.has(part.mesh))))
  const candidates = parts.filter((part) => mayJoinDuct(part, wheel, middleX, ducts.has(part.mesh)))
  const queue = [...found]
  while (queue.length) {
    const known = queue.pop()
    for (const part of candidates) {
      if (found.has(part) || part.mesh !== known.mesh || boxDistance(part.box, known.box) > 0.08 * wheel.radius) continue
      found.add(part)
      queue.push(part)
    }
  }
  const mounts = parts.filter((part) => isMount(part, wheel, ducts.has(part.mesh))
    && part.size.y <= 1.2 * wheel.radius && boxDistance(part.box, wheel.box) <= 0.4 * wheel.radius)
  return { found, mounts }
}

// Copies the chosen triangles, keeping the material groups of meshes with several materials.
function pick(T, source, triangles) {
  const index = source.index
  const corners = new Uint32Array(triangles.length * 3)
  triangles.forEach((start, t) => {
    for (let i = 0; i < 3; i++) corners[t * 3 + i] = index ? index.getX(start + i) : start + i
  })
  const used = new Map()
  const compact = corners.map((vertex) => {
    if (!used.has(vertex)) used.set(vertex, used.size)
    return used.get(vertex)
  })
  const geometry = new T.BufferGeometry()
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const values = new Float32Array(used.size * attribute.itemSize)
    for (const [from, to] of used) {
      for (let c = 0; c < attribute.itemSize; c++) values[to * attribute.itemSize + c] = attribute.getComponent(from, c)
    }
    geometry.setAttribute(name, new T.BufferAttribute(values, attribute.itemSize))
  }
  geometry.setIndex(new T.BufferAttribute(compact, 1))
  addGroups(geometry, source.groups, triangles)
  return geometry
}

function addGroups(geometry, groups, triangles) {
  if (!groups.length) return
  let first = 0
  const materialOf = (start) => groups.find((g) => start >= g.start && start < g.start + g.count)?.materialIndex ?? 0
  for (let t = 1; t <= triangles.length; t++) {
    const material = materialOf(triangles[first])
    if (t < triangles.length && materialOf(triangles[t]) === material) continue
    geometry.addGroup(first * 3, (t - first) * 3, material)
    first = t
  }
}

function cutOut(T, mesh, triangles, name) {
  const part = new T.Mesh(pick(T, mesh.geometry, triangles), mesh.material)
  part.name = name
  part.position.copy(mesh.position)
  part.quaternion.copy(mesh.quaternion)
  part.scale.copy(mesh.scale)
  part.castShadow = mesh.castShadow
  part.receiveShadow = mesh.receiveShadow
  part.frustumCulled = mesh.frustumCulled
  mesh.parent.add(part)
  part.updateMatrixWorld(true)
  return part
}

function removeTriangles(T, mesh, taken) {
  const total = mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count
  const rest = []
  for (let start = 0; start + 2 < total; start += 3) if (!taken.has(start)) rest.push(start)
  const old = mesh.geometry
  if (rest.length) mesh.geometry = pick(T, old, rest)
  else mesh.parent.remove(mesh)
  old.dispose()
}

// Moves the steering axis to the suspension mount without moving any part.
function moveSteeringAxis(T, root, wheel, mounts) {
  if (!mounts.length || wheel.rig.steerComposition === 'premultiply') return
  const box = mounts.reduce((sum, part) => sum.union(part.box), new T.Box3())
  const { pivot } = wheel.rig.steerPivot
  const children = [...pivot.children]
  children.forEach((child) => pivot.parent.attach(child))
  pivot.position.copy(pivot.parent.worldToLocal(wheel.center.clone().clamp(box.min, box.max)))
  root.updateMatrixWorld(true)
  children.forEach((child) => pivot.attach(child))
}

// A suspension rod that the model hangs on the hub would swing out of the nose, so it goes back to the body.
function releaseSuspensionRods(T, root, wheel, middleX) {
  const { steerPivot, spinPivots } = wheel.rig
  const rolling = new Set(spinPivots.map((spin) => spin.pivot))
  const limit = wheel.reach - wheel.halfWidth - ROD_REACH * wheel.radius
  const rods = []
  const visit = (object) => {
    if (rolling.has(object)) return
    if (object.isMesh) {
      const box = new T.Box3().setFromObject(object, true)
      const inset = wheel.side > 0 ? box.min.x - middleX : middleX - box.max.x
      if (inset < limit) rods.push(object)
    }
    object.children.forEach(visit)
  }
  visit(steerPivot.pivot)
  rods.forEach((rod) => root.attach(rod))
}

export function attachWheelParts(T, root, rigs, islands) {
  root.updateMatrixWorld(true)
  const middleX = new T.Box3().setFromObject(root).getCenter(new T.Vector3()).x
  const wheels = rigs.map((rig) => describeWheel(T, rig, middleX))
  const parts = looseMeshes(root, rigs).flatMap((mesh) => splitPieces(mesh.geometry, islands).map((triangles) => measure(T, mesh, triangles)))
  const jobs = new Map() // mesh → [{ pivot, name, triangles }]
  const give = (part, pivot, name) => {
    const list = jobs.get(part.mesh) ?? []
    const job = list.find((entry) => entry.pivot === pivot)
    if (job) job.triangles.push(...part.triangles)
    else list.push({ pivot, name, triangles: [...part.triangles] })
    jobs.set(part.mesh, list)
  }

  for (const wheel of wheels) {
    const near = parts.filter((part) => Math.sign(part.center.x - middleX) === wheel.side
      && boxDistance(part.box, wheel.box) <= wheel.radius && longest(part) <= 4 * wheel.radius)
    const rolling = new Set(near.filter((part) => isRollingPart(part, wheel)))
    for (const part of rolling) give(part, wheel.rig.spinPivots[0].pivot, `${wheel.rig.name}-rolling-part`)
    if (!wheel.rig.steerable) continue
    releaseSuspensionRods(T, root, wheel, middleX)
    const { found, mounts } = findSteeringParts(near.filter((part) => !rolling.has(part)), wheel, middleX)
    for (const part of found) give(part, wheel.rig.steerPivot.pivot, `${wheel.rig.name}-steering-part`)
    moveSteeringAxis(T, root, wheel, mounts)
  }

  for (const [mesh, list] of jobs) {
    for (const { pivot, name, triangles } of list) pivot.attach(cutOut(T, mesh, triangles, name))
    removeTriangles(T, mesh, new Set(list.flatMap((job) => job.triangles)))
  }
  root.updateMatrixWorld(true)
}
