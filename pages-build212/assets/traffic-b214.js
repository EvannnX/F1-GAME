// Cars that share the road: the computer drivers keep their distance and pass, and the player's car can touch them.

const CAR_LENGTH_M = 4.6
const CAR_WIDTH_M = 1.85
const MAX_HEIGHT_GAP_M = 1.05
const LOOK_AHEAD_M = 42
const KEEP_GAP_M = 7
const PASS_OFFSET_M = 3
const MAX_LANE_M = 4.6
const PASS_MOVE_MPS = 2.4
const CREEP_MPS = 5
const HIT_COOLDOWN_S = 0.6

const clamp = (value, low, high) => Math.max(low, Math.min(high, value))

/** Position of another car in the axes of this one: metres ahead and metres to the right-hand side axis. */
const relative = (self, other, size) => {
  const sin = Math.sin(self.heading)
  const cos = Math.cos(self.heading)
  const dx = other.pos.x - self.pos.x
  const dz = other.pos.z - self.pos.z
  return { ahead: (dx * sin + dz * cos) / size, side: (dz * sin - dx * cos) / size }
}

const isSameLevel = (a, b) => Math.abs(a.pos.y - b.pos.y) <= MAX_HEIGHT_GAP_M

/**
 * What a computer driver does about the cars around it.
 * Returns the speed it may reach and the sideways shift it wants, both for this frame.
 */
export function planTraffic(self, others, { size, laneOffset, passOffset }) {
  const near = others
    .filter((other) => other !== self && isSameLevel(self, other))
    .map((other) => ({ speed: other.speed, ...relative(self, other, size) }))
  const blocker = near
    .filter((car) => car.ahead > 0.5 && car.ahead < LOOK_AHEAD_M && Math.abs(car.side) < CAR_WIDTH_M + 0.35)
    .sort((a, b) => a.ahead - b.ahead)[0]
  if (blocker) {
    const room = blocker.ahead - KEEP_GAP_M
    const speedCap = room < -1.5 ? Math.max(0, blocker.speed - 4) : Math.max(CREEP_MPS, blocker.speed + room * 1.1)
    const isSlower = blocker.speed < self.speed + 3
    const away = blocker.side > 0 ? -1 : 1
    const direction = Math.abs(laneOffset + away * PASS_OFFSET_M) > MAX_LANE_M ? -away : away
    return { speedCap, passGoal: isSlower ? direction * PASS_OFFSET_M : passOffset }
  }
  const isAlongside = near.some((car) => Math.abs(car.ahead) < KEEP_GAP_M + 2 && Math.abs(car.side) < CAR_WIDTH_M + PASS_OFFSET_M)
  return { speedCap: Infinity, passGoal: isAlongside ? passOffset : 0 }
}

export function movePassOffset(passOffset, goal, speed, dt) {
  const step = PASS_MOVE_MPS * clamp(speed / 12, 0.25, 1) * dt
  return passOffset + clamp(goal - passOffset, -step, step)
}

/** Resolves contacts between the player and the others. Speeds are m/s, `size` is the scale of the cars. */
export function createContactSolver() {
  let cooldown = 0
  const hitAhead = (player, other, overlap, size, forward) => {
    const closing = player.speed - other.speed
    player.pos.x -= forward.x * overlap * size
    player.pos.z -= forward.z * overlap * size
    if (closing <= 0) return 0
    player.speed = Math.max(0, other.speed - closing * 0.12)
    other.speed += closing * 0.35
    return closing
  }
  const hitBehind = (player, other, overlap, size, forward) => {
    const closing = other.speed - player.speed
    player.pos.x += forward.x * overlap * size
    player.pos.z += forward.z * overlap * size
    if (closing <= 0) return 0
    other.speed = Math.max(0, player.speed - closing * 0.1)
    player.speed += closing * 0.2
    return closing
  }
  const hitSide = (player, other, overlap, size, forward, side) => {
    const away = side > 0 ? -1 : 1
    player.pos.x += -forward.z * away * overlap * size
    player.pos.z += forward.x * away * overlap * size
    return 3
  }
  return {
    reset() { cooldown = 0 },
    resolve(player, others, dt, size) {
      cooldown = Math.max(0, cooldown - dt)
      let strength = 0
      for (const other of others) {
        if (!other?.pos || !isSameLevel(player, other)) continue
        const { ahead, side } = relative(player, other, size)
        const overlapLong = CAR_LENGTH_M - Math.abs(ahead)
        const overlapSide = CAR_WIDTH_M - Math.abs(side)
        if (overlapLong <= 0 || overlapSide <= 0) continue
        const forward = { x: Math.sin(player.heading), z: Math.cos(player.heading) }
        const isSideContact = overlapSide / CAR_WIDTH_M < overlapLong / CAR_LENGTH_M
        const solve = isSideContact ? hitSide : ahead > 0 ? hitAhead : hitBehind
        strength = Math.max(strength, solve(player, other, isSideContact ? overlapSide : overlapLong, size, forward, side))
      }
      const isNewHit = strength > 1.5 && cooldown <= 0
      if (!isNewHit) return 0
      cooldown = HIT_COOLDOWN_S
      player.speed *= 0.95
      return strength
    },
  }
}
