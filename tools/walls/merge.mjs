// Joins the traced pieces into long walls. A piece is [x1, z1, x2, z2, height, isTall].
const STRAIGHT = 0.9998
const OFF_LINE = 0.03
const SAME_LEVEL = 0.6
const DOUBLE = 0.06
const CELL = 2

const cm = (value) => Math.round(value * 100)
const pointKey = (x, z) => `${cm(x)},${cm(z)}`

const distanceToLine = ([x, z], [x1, z1], [x2, z2]) => {
  const dx = x2 - x1, dz = z2 - z1
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(x1 + dx * t - x, z1 + dz * t - z)
}

const joinPieces = (pieces) => {
  const ends = new Map()
  pieces.forEach((p, i) => {
    for (const k of [pointKey(p[0], p[1]), pointKey(p[2], p[3])]) ends.set(k, [...(ends.get(k) ?? []), i])
  })
  const used = new Set()
  const grow = (first, points, y, tall) => {
    for (;;) {
      const tip = points.at(-1), back = points.at(-2)
      const length = Math.hypot(tip[0] - back[0], tip[1] - back[1]) || 1
      const next = (ends.get(pointKey(...tip)) ?? []).map((i) => {
        const p = pieces[i]
        if (used.has(i) || p[5] !== tall || Math.abs(p[4] - y) > SAME_LEVEL) return null
        const isStart = pointKey(p[0], p[1]) === pointKey(...tip)
        const to = isStart ? [p[2], p[3]] : [p[0], p[1]]
        const l = Math.hypot(to[0] - tip[0], to[1] - tip[1]) || 1
        const cos = ((to[0] - tip[0]) * (tip[0] - back[0]) + (to[1] - tip[1]) * (tip[1] - back[1])) / (l * length)
        const isShort = l < 0.15 || length < 0.15
        return cos > (isShort ? 0.95 : STRAIGHT - 0.002) ? { i, to } : null
      }).find(Boolean)
      if (!next || !points.every((p) => distanceToLine(p, points[0], next.to) < OFF_LINE)) return points
      used.add(next.i)
      points.push(next.to)
    }
  }
  return pieces.flatMap((p, i) => {
    if (used.has(i)) return []
    used.add(i)
    const forward = grow(i, [[p[0], p[1]], [p[2], p[3]]], p[4], p[5])
    const both = grow(i, forward.reverse(), p[4], p[5])
    return [[...both[0], ...both.at(-1), p[4], p[5]]]
  })
}

/** Leaves out a wall that lies on another one, such as the second cut of the same face. */
const dropDoubles = (walls) => {
  const length = (w) => Math.hypot(w[2] - w[0], w[3] - w[1])
  const grid = new Map()
  const cells = (w) => {
    const n = Math.max(1, Math.ceil(length(w) / (CELL / 2)))
    return new Set(Array.from({ length: n + 1 }, (_, i) =>
      `${Math.floor((w[0] + (w[2] - w[0]) * i / n) / CELL)},${Math.floor((w[1] + (w[3] - w[1]) * i / n) / CELL)}`))
  }
  return [...walls].sort((a, b) => length(b) - length(a)).filter((w) => {
    const near = grid.get(`${Math.floor(w[0] / CELL)},${Math.floor(w[1] / CELL)}`) ?? []
    const isDouble = near.some((o) => Math.abs(o[4] - w[4]) < SAME_LEVEL && o[5] >= w[5]
      && distanceToLine([w[0], w[1]], [o[0], o[1]], [o[2], o[3]]) < DOUBLE
      && distanceToLine([w[2], w[3]], [o[0], o[1]], [o[2], o[3]]) < DOUBLE)
    if (isDouble) return false
    for (const k of cells(w)) {
      if (grid.has(k)) grid.get(k).push(w)
      else grid.set(k, [w])
    }
    return true
  })
}

export function mergeWalls(pieces) {
  const joined = joinPieces(dropDoubles(pieces.map((p) => p.slice(0, 6))))
  return dropDoubles(joined).map(([x1, z1, x2, z2, y, tall]) => [cm(x1), cm(z1), cm(x2), cm(z2), cm(y), tall])
}

/** Orders the walls by place and stores differences, which halves the download. The game reads them with parseWalls. */
export function encodeWalls(walls) {
  const place = ([x, z]) => {
    const row = Math.floor(z / 2000)
    return row * 1e6 + (row % 2 === 0 ? x : -x)
  }
  const sorted = [...walls].sort((a, b) => place(a) - place(b))
  return sorted.flatMap(([x1, z1, x2, z2, y, tall], i) => {
    const [px, pz, , , py] = sorted[i - 1] ?? [0, 0, 0, 0, 0]
    return [x1 - px, z1 - pz, x2 - x1, z2 - z1, y - py, tall]
  })
}

const LEVEL = 130
const turn = (ax, az, bx, bz, cx, cz) => Math.sign((bx - ax) * (cz - az) - (bz - az) * (cx - ax))

/** Leaves out what stands across the racing line, such as the rim of a small hole in the road: everybody drives there. */
export function clearLine(walls, points) {
  const line = points.map(([x, z, y]) => [x * 100, z * 100, y * 100])
  const crosses = ([x1, z1, x2, z2, y]) => line.some(([ax, az, ay], i) => {
    const [bx, bz] = line[(i + 1) % line.length]
    return Math.abs(ay - y) < LEVEL
      && turn(ax, az, bx, bz, x1, z1) !== turn(ax, az, bx, bz, x2, z2)
      && turn(x1, z1, x2, z2, ax, az) !== turn(x1, z1, x2, z2, bx, bz)
  })
  return walls.filter((wall) => !crosses(wall))
}
