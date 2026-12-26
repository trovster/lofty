import { lerp } from './Noise.ts'
import type { Site } from './World.ts'

/** Puts something `x`, `z` metres from the middle of a landmark. The middle is always left open, because that's where you land. */
type Put = (kind: string, x: number, z: number, turn?: number, size?: number, tint?: string, up?: number) => void
type Layout = (put: Put, random: () => number, site: Site) => void
const { PI, cos, sin, hypot } = Math, TAU = PI * 2

/** Buildings around an open middle, none of them touching. */
function cluster(put: Put, random: () => number, kind: string[], count: number, from: number, to: number, apart: number, tints: string[], taken: [number, number][] = []) {
  for (let i = 0, tries = 0; i < count && tries < count * 14; tries++) {
    const a = random() * TAU, r = lerp(from, to, random() ** 0.8), x = cos(a) * r, z = sin(a) * r
    if (taken.some(([u, v]) => hypot(u - x, v - z) < apart)) continue
    taken.push([x, z])
    // Square to the middle or side on, a little untidily.
    put(kind[i % kind.length]!, x, z, a + (random() < 0.5 ? 0 : PI / 2) + (random() - 0.5) * 0.3, lerp(0.85, 1.15, random()), tints[Math.floor(random() * tints.length)])
    i++
  }
  return taken
}
const walk = (put: Put, random: () => number, n: number, r: number, tints: string[], kind = 'person') => {
  for (let i = 0; i < n; i++) { const a = random() * TAU, q = r * (0.75 + random() * 0.5); put(kind, cos(a) * q, sin(a) * q, random() * TAU, lerp(0.7, 1.05, random()), tints[i % tints.length]) }
}
const CLOTHES = ['#d8442e', '#2f5f78', '#f0b545', '#7fb0ac', '#f6ecd2', '#8a4a8c'], ROOFS = ['#b4533a', '#c4694a', '#9a4f3c', '#a8604a'], TERRACOTTA = ['#c8794f', '#d08a5c', '#bd6d48']

export const LAYOUTS: Record<string, Layout> = {
  none() {},
  village(put, random) {
    put('church', 36, 0, PI / 2, 1, '#8a94a4'); put('flag', 36, -8.6, 0, 1, '#d8442e', 15.4)
    cluster(put, random, ['house'], 24, 26, 96, 14, ROOFS, [[36, 0], [36, -9]])
    for (let i = 0; i < 9; i++) { const a = i * 0.7 + random() * 0.4; put('tree', cos(a) * 104, sin(a) * 104, 0, 2.6 + random() * 1.4, '#6f8a48') }
    walk(put, random, 7, 19, CLOTHES)
  },
  windmill(put, random) {
    put('mill', 27, 0, PI, 1, '#f6ecd2'); put('house', 24, 24, 0.4, 0.9, ROOFS[0]); walk(put, random, 2, 15, CLOTHES)
  },
  castle(put, random) {
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      put('tower', x * 30, z * 30, 0, 1, '#c9bfae'); put('flag', x * 30, z * 30, 0, 1.2, x === z ? '#f0b545' : '#d8442e', 16)
    }
    for (let i = -2; i <= 2; i++) { put('wall', i * 10, -30, 0, 1, '#c0b6a4'); put('wall', i * 10, 30, 0, 1, '#c0b6a4'); put('wall', -30, i * 10, PI / 2, 1, '#c0b6a4'); if (i) put('wall', 30, i * 10, PI / 2, 1, '#c0b6a4') }
    walk(put, random, 5, 17, CLOTHES)
  },
  lake(put, random, site) {
    for (let i = 0; i < 26; i++) { const a = random() * TAU, r = site.r * (1.02 + random() * 0.3); put('tree', cos(a) * r, sin(a) * r, 0, 2.4 + random() * 2, '#5f7f46') }
    for (let i = 0; i < 9; i++) put('duck', 34 + random() * 14, -8 + random() * 16, random() * TAU, 1, i % 3 ? '#8a6a4c' : '#f4efe2')
  },
  hilltown(put, random) {
    put('belfry', 25, 6, 0, 1, '#e4d2ac'); cluster(put, random, ['mas', 'house'], 24, 24, 74, 11.5, TERRACOTTA, [[25, 6]])
    for (let i = 0; i < 7; i++) { const a = random() * TAU; put('cypress', cos(a) * 80, sin(a) * 80, 0, 7 + random() * 3, '#44603f') }
    walk(put, random, 5, 17, CLOTHES)
  },
  mas(put, random) {
    put('mas', 24, 0, PI / 2, 1.15, TERRACOTTA[1]); put('barn', 22, 24, 0.2, 0.8, TERRACOTTA[0])
    for (let i = 0; i < 6; i++) put('cypress', -34 + i * 7, -29, 0, 7 + random() * 2, '#44603f')
    put('tractor', -20, 12, 1, 1, '#d8442e'); walk(put, random, 3, 14, CLOTHES)
  },
  chapel(put) { put('chapel', 21, 0, PI / 2, 1, TERRACOTTA[2]); put('cypress', 17, 14, 0, 9, '#44603f'); put('cypress', 17, -14, 0, 8, '#4f6c45') },
  hives(put, random) {
    put('hut', 23, 4, 0, 1, '#d5c5a0')
    for (let i = 0; i < 14; i++) put('hive', -18 + (i % 7) * 2.2, 15 + Math.floor(i / 7) * 3.4, 0, 1, ['#7fb0ac', '#f0b545', '#f6ecd2', '#d8442e'][i % 4])
    walk(put, random, 2, 14, ['#f6ecd2'])
  },
  cavetown(put, random) {
    const taken = cluster(put, random, ['chimney', 'cave', 'cave'], 26, 25, 82, 12, ['#ecd9bb', '#e6c9a8', '#f0e2c8']); put('flag', taken[0]![0], taken[0]![1], 0, 1, '#d8442e', 15)
    for (let i = 0; i < 8; i++) { const a = random() * TAU; put('poplar', cos(a) * 88, sin(a) * 88, 0, 7 + random() * 3, '#9db06a') }
    walk(put, random, 7, 18, CLOTHES)
  },
  rockcastle(put, random) {
    put('rock', 54, 0, random() * TAU, 1, '#e8cfae'); put('flag', 54, 0, 0, 1.6, '#d8442e', 47)
    cluster(put, random, ['cave', 'chimney'], 11, 26, 66, 14, ['#ecd9bb', '#e2c3a0'], [[54, 0], [44, 18], [44, -18], [38, 0]]); walk(put, random, 5, 17, CLOTHES)
  },
  pigeons(put, random) {
    cluster(put, random, ['cave', 'chimney'], 8, 22, 38, 12, ['#ecd9bb', '#e6c3a4'])
    for (let i = 0; i < 22; i++) put('pigeon', (random() - 0.5) * 26, (random() - 0.5) * 26, random() * TAU, 1, i % 3 ? '#f4efe6' : '#a9acb8')
  },
  ksar(put, random) {
    const taken: [number, number][] = [[30, 0], [-32, 24], [14, -44]]
    for (const [x, z] of taken) { put('mudtower', x, z, random() * 3, lerp(0.9, 1.15, random()), '#c8623a') }
    put('flag', 30, 0, 0, 1, '#f6ecd2', 17); cluster(put, random, ['mud'], 25, 25, 80, 13.5, ['#c8623a', '#d0703f', '#bb5833', '#d87c4a'], taken); walk(put, random, 9, 18, ['#f4ead6', '#2f4f9a', '#7fb0ac', '#f0b545'])
  },
  camp(put, random) {
    for (let i = 0; i < 5; i++) { const a = i * 1.1 + 0.4; put('tent', cos(a) * 21, sin(a) * 21, a, 1, ['#3a2c28', '#f0e2c8', '#8c3b2a'][i % 3]) }
    walk(put, random, 5, 12, ['#2f4f9a', '#f4ead6']); walk(put, random, 6, 28, ['#d9a878', '#c08a5c'], 'camel')
  },
  fort(put, random) {
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) put('mudtower', x * 25, z * 25, 0, 0.8, '#b9603c')
    for (let i = -1; i <= 1; i++) { put('mud', i * 15, -26, 0, 0.8, '#c06a42'); if (i) put('mud', -26, i * 13, PI / 2, 0.8, '#b9603c') }
    walk(put, random, 2, 13, ['#f4ead6'])
  },
}
