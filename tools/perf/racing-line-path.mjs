// Finds the smoothest closed path inside the road: wide entry, apex, wide exit.

const mod = (i, n) => ((i % n) + n) % n
const clamp = (value, low, high) => Math.max(low, Math.min(high, value))

/** Even samples [x, z] of a closed path. */
export function resampleClosed(points, spacing) {
  const lengths = points.map((p, i) => Math.hypot(points[(i + 1) % points.length][0] - p[0], points[(i + 1) % points.length][1] - p[1]))
  const total = lengths.reduce((sum, l) => sum + l, 0)
  const count = Math.max(16, Math.round(total / spacing))
  const step = total / count
  const out = []
  let segment = 0
  let passed = 0
  for (let i = 0; i < count; i += 1) {
    const at = i * step
    while (segment < points.length - 1 && passed + lengths[segment] < at) { passed += lengths[segment]; segment += 1 }
    const t = lengths[segment] ? clamp((at - passed) / lengths[segment], 0, 1) : 0
    const a = points[segment]
    const b = points[(segment + 1) % points.length]
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
  }
  return out
}

export function smoothClosed(points, passes) {
  let current = points
  for (let pass = 0; pass < passes; pass += 1) {
    const from = current
    current = from.map((p, i) => {
      const a = from[mod(i - 1, from.length)]
      const b = from[mod(i + 1, from.length)]
      return p.map((v, k) => 0.25 * a[k] + 0.5 * v + 0.25 * b[k])
    })
  }
  return current
}

/** Unit vectors to the left of the driving direction [x, z]. */
export function sideVectors(points) {
  return points.map((_, i) => {
    const a = points[mod(i - 1, points.length)]
    const b = points[mod(i + 1, points.length)]
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [(b[1] - a[1]) / length, -(b[0] - a[0]) / length]
  })
}

const relax = (points, sides, low, high, start, sweeps) => {
  const n = points.length
  const offsets = Float64Array.from(start, (v, i) => clamp(v, low[i], high[i]))
  const at = (i, k) => points[i][k] + sides[i][k] * offsets[i]
  const bend = (i, k) => at(mod(i - 1, n), k) - 2 * at(i, k) + at(mod(i + 1, n), k)
  for (let sweep = 0; sweep < sweeps; sweep += 1) {
    for (let i = 0; i < n; i += 1) {
      let slope = 0
      for (let k = 0; k < 2; k += 1) slope += sides[i][k] * (bend(mod(i - 1, n), k) - 2 * bend(i, k) + bend(mod(i + 1, n), k))
      offsets[i] = clamp(offsets[i] - slope / 6, low[i], high[i])
    }
  }
  return offsets
}

/** Offsets to the left that give the least bending with low[i] <= offset <= high[i]. Coarse levels come first. */
export function smoothestOffsets(points, sides, low, high, sweeps = 6000) {
  const n = points.length
  let offsets = low.map((v, i) => (v + high[i]) / 2)
  for (const stride of [8, 4, 2, 1]) {
    const index = Array.from({ length: Math.floor(n / stride) }, (_, i) => i * stride)
    const pick = (list) => index.map((i) => list[i])
    const coarse = relax(pick(points), pick(sides), pick(low), pick(high), pick(offsets), sweeps)
    offsets = Array.from({ length: n }, (_, i) => {
      const a = Math.min(index.length - 1, Math.floor(i / stride))
      const from = index[a]
      const to = a + 1 < index.length ? index[a + 1] : n
      const t = (i - from) / (to - from)
      return clamp(coarse[a] * (1 - t) + coarse[(a + 1) % index.length] * t, low[i], high[i])
    })
  }
  return offsets
}
