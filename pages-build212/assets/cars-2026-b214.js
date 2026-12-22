// The 2026 grid. The models come from tools/cars-2026 with their wheels already on pivots, 5 m long, ground at 0.

export const RIGGED = 'rigged-2026-v1'
const EYE = { above: 0.165, behind: 0.345 } // the driver's eyes, seen from the middle of the steering wheel

const GRID = [
  {
    id: 'ferrari', file: 'ferrari', name: 'Scuderia Ferrari', team: 'Scuderia Ferrari', model: 'SF-26', accent: '#e3202f',
    wheel: [0, 0.623, 0.395], box: { x: 0.14, top: 0.084, bottom: 0.084, front: 0.045, back: 0.077 },
    suit: { suit: '#8d0d17', glove: '#a51019', accent: '#f2f2f2' },
  },
  {
    id: 'mclaren', file: 'mclaren', name: 'McLaren', team: 'McLaren Formula 1 Team', model: 'MCL40', accent: '#ff8000',
    wheel: [0, 0.587, 0.315], box: { x: 0.143, top: 0.083, bottom: 0.083, front: 0.045, back: 0.098 },
    suit: { suit: '#d9680c', glove: '#1b1d20', accent: '#f2f2f2' },
  },
  {
    id: 'mercedes', file: 'mercedes', name: 'Mercedes-AMG', team: 'Mercedes-AMG Petronas', model: 'W17', accent: '#00a99d',
    wheel: [0, 0.556, 0.391], box: { x: 0.141, top: 0.086, bottom: 0.086, front: 0.07, back: 0.42 }, // reaches along the steering column
    keep: /paint|mercedes_carbon|mercedes_decal/i,
    suit: { suit: '#17191c', glove: '#1b1d20', accent: '#00a99d' },
  },
  {
    id: 'redbull', file: 'redbull', name: 'Red Bull Racing', team: 'Oracle Red Bull Racing', model: 'RB22', accent: '#3158ff',
    wheel: [0, 0.565, 0.417], box: { x: 0.136, top: 0.092, bottom: 0.092, front: 0.045, back: 0.116 },
    suit: { suit: '#16213d', glove: '#c3c8cf', accent: '#b90f29' },
  },
  {
    id: 'williams', file: 'williams', name: 'Williams Racing', team: 'Williams', model: 'FW48', accent: '#1f7bff',
    wheel: [0, 0.610, 0.477], box: { x: 0.157, top: 0.074, bottom: 0.074, front: 0.045, back: 0.073 },
    suit: { suit: '#12306e', glove: '#e8ebef', accent: '#4aa8ff' },
  },
  {
    id: 'aston', file: 'aston', name: 'Aston Martin', team: 'Aston Martin Aramco', model: 'AMR26', accent: '#0f8a6c',
    wheel: [0, 0.597, 0.376], box: { x: 0.14, top: 0.084, bottom: 0.084, front: 0.045, back: 0.086 },
    suit: { suit: '#0b4a3c', glove: '#10201c', accent: '#c7dc3a' },
  },
  {
    id: 'rb', file: 'rb', name: 'Racing Bulls', team: 'Visa Cash App RB', model: 'VCARB 03', accent: '#6c8cff',
    wheel: [0, 0.575, 0.395], box: { x: 0.142, top: 0.104, bottom: 0.104, front: 0.045, back: 0.13 },
    suit: { suit: '#e6e8ec', glove: '#20305f', accent: '#d02535' },
  },
  {
    id: 'audi-r26', file: 'audi', name: 'Audi', team: 'Audi Formula 1 Team', model: 'R26', accent: '#e0483c',
    wheel: [0, 0.601, 0.337], box: { x: 0.141, top: 0.085, bottom: 0.085, front: 0.045, back: 0.091 },
    suit: { suit: '#33363a', glove: '#c9ccd0', accent: '#d63324' },
  },
  {
    id: 'cadillac', file: 'cadillac', name: 'Cadillac', team: 'Cadillac Formula 1 Team', model: 'MAC-26', accent: '#c9ced6',
    wheel: [0, 0.605, 0.337], box: { x: 0.144, top: 0.086, bottom: 0.086, front: 0.045, back: 0.103 },
    suit: { suit: '#e2e4e7', glove: '#1b1d20', accent: '#8b9098' },
  },
]

const urlOf = (file) => new URL(`car-${file}-b214.glb`, import.meta.url).href

/** Garage entries, in the order they are shown. */
export const CARS_2026 = GRID.map(({ id, file, name, team, model, accent, wheel, box, keep, suit }) => ({
  id, name, team, model, accent, suit, teamId: id, reverse: false, wheelStrategy: RIGGED,
  url: urlOf(file), raceUrl: urlOf(file), rivalUrl: urlOf(`${file}-race`),
  cockpit: { wheel, box, keep, eye: [0, wheel[1] + EYE.above, wheel[2] - EYE.behind], widenBy: 0.03, scale: 0.95 },
}))

const RIVAL_ORDER = ['mercedes', 'mclaren', 'ferrari', 'redbull', 'aston', 'williams', 'audi-r26', 'rb', 'cadillac']

/** Cars of the opponents: the first of the order that the player does not drive. */
export function rivalCars(playerId, count) {
  return RIVAL_ORDER.filter((id) => id !== playerId).slice(0, count).map((id) => CARS_2026.find((car) => car.id === id))
}

const WHEELS = [['LF', true], ['RF', true], ['LR', false], ['RR', false]]

export function findWheelRigs(T, root) {
  return WHEELS.flatMap(([name, steerable]) => {
    const steer = root.getObjectByName(`WHEEL_${name}_STEER`), spin = root.getObjectByName(`WHEEL_${name}_SPIN`)
    return steer && spin ? [{
      name, steerable, spin: 0, spinAxis: new T.Vector3(1, 0, 0),
      steerPivot: { pivot: steer, baseQuaternion: steer.quaternion.clone() },
      spinPivots: [{ pivot: spin, baseQuaternion: spin.quaternion.clone() }],
    }] : []
  })
}

const WHEEL_RADIUS_M = 0.33

/** Turns the wheels of an opponent as fast as it drives. */
export function rollWheels(rigs, metres) {
  for (const rig of rigs) {
    rig.spin = (rig.spin + metres / WHEEL_RADIUS_M) % (2 * Math.PI)
    for (const { pivot, baseQuaternion } of rig.spinPivots) {
      pivot.quaternion.setFromAxisAngle(rig.spinAxis, rig.spin).premultiply(baseQuaternion)
    }
  }
}
