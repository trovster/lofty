import type { BufferGeometry } from 'three'
import { hash, lerp, mulberry32, noise } from '../sim/Noise.ts'
import { ARM, Build, DYED, FLAG, PLAIN, SAIL, SKIN, WINDOW, WING } from './Build.ts'
import type { Paint, V3 } from './Build.ts'
import { IcosahedronGeometry, LatheGeometry, Vector2 } from 'three'

const { PI, cos, sin, max, min } = Math, TAU = PI * 2
/** Metres, y up, and facing +x. Parts that take the thing's own colour are painted in greys. */
const grey = (v: number) => { const h = Math.round(min(1, max(0, v)) * 255).toString(16).padStart(2, '0'); return `#${h}${h}${h}` }
/** Darker towards the ground, or towards the bottom of a crown. */
const fade = (from: number, to: number, a: number, b: number): Paint => (_x, y) => grey(lerp(from, to, min(1, max(0, (y - a) / (b - a)))))

function clump(detail: number, seed: number, rough = 0.18) {
  const g = new IcosahedronGeometry(1, detail), p = g.attributes.position!
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + rough * (noise(x * 1.9 + seed * 7.1, y * 1.9 + z * 1.3 + seed, seed) + 0.5 * noise(z * 3.7 + seed, x * 3.7 - y * 2.9, seed + 4))
    p.setXYZ(i, x * k, y * k, z * k)
  }
  return g
}
const BARK = '#6b4c38', DARK = '#4a3428', STONE = '#e6dac2', CREAM = '#f3e8d2', GLASS = '#4a5668'
const window = (b: Build, at: V3, size: V3) => { const was = b.stuff; b.as(WINDOW).box(GLASS, at, size).as(was) }

const tree = () => {
  const b = new Build(0.07).bar(BARK, [0, -0.2, 0], [0, 0.5, 0], 0.13, 0.09).as(DYED), leaf = fade(0.68, 1.08, 0.3, 1.9)
  b.add(clump(1, 3), leaf, [0, 1.15, 0], [0, 0, 0], [0.78, 0.74, 0.78]); b.add(clump(1, 5), leaf, [0.42, 0.86, 0.12], [0, 1, 0], [0.52, 0.46, 0.52])
  return b.add(clump(1, 9), leaf, [-0.3, 0.92, 0.3], [0, 2, 0], [0.56, 0.48, 0.56]).add(clump(1, 11), leaf, [-0.12, 0.84, -0.44], [0, 3, 0], [0.5, 0.44, 0.5]).done()
}
/** From far enough away, a tree is one lump. */
const lump = (seed: number, tall: number) => () => new Build(0.08).as(DYED).add(clump(0, seed, 0.3), fade(0.72, 1.06, 0.2, tall), [0, tall * 0.52, 0], [0, 0, 0], [0.94, tall * 0.52, 0.94]).done()
const olive = () => {
  const b = new Build(0.08).bar('#7d6a55', [0, -0.1, 0], [0.12, 0.45, 0.05], 0.16, 0.1).bar('#7d6a55', [0.1, 0.35, 0], [-0.25, 0.8, 0.1], 0.08).as(DYED), leaf = fade(0.76, 1.08, 0.4, 1.7)
  return b.add(clump(1, 21, 0.3), leaf, [0.25, 1.05, 0], [0, 0, 0], [0.62, 0.5, 0.6]).add(clump(1, 23, 0.3), leaf, [-0.32, 1.15, 0.15], [0, 0, 0], [0.55, 0.48, 0.55]).done()
}
const spire = (wide: number, seed: number) => (far = false) => {
  const b = new Build(0.08).as(DYED), n = far ? 5 : 7, rows: [number, number][] = [[0.04, 0.35], [0.22, 1], [0.5, 0.86], [0.8, 0.46], [1, 0.02]]
  return b.add(new LatheGeometry(rows.map(([y, r]) => new Vector2(r * wide * (1 + 0.1 * hash(y * 100, 1, seed)), y)), n), fade(0.72, 1.08, 0, 1)).as(PLAIN).bar(BARK, [0, -0.03, 0], [0, 0.08, 0], wide * 0.18).done()
}
const palm = (far = false) => () => {
  const b = new Build(0.08), bend = [[0, -0.3, 0], [0.12, 2.6, 0.05], [0.34, 5.2, 0.1], [0.7, 7.7, 0.12]] as const, random = mulberry32(5)
  for (let i = 0; i < 3; i++) b.bar(i % 2 ? '#8a6444' : '#7d5a3e', bend[i]!, bend[i + 1]!, 0.3 - i * 0.05, 0.27 - i * 0.05, far ? 3 : 6)
  const [x, y, z] = bend[3], n = far ? 7 : 13
  b.as(DYED)
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + random() * 0.3, lift = i % 3 === 0 ? 1.5 : i % 3 === 1 ? 0.75 : 0.1, c = cos(a), s = sin(a), w = far ? 0.55 : 0.42, reach = 2.9 + random() * 0.6
    const mid: V3 = [x + c * reach * 0.52, y + lift + 0.35, z + s * reach * 0.52], tip: V3 = [x + c * reach, y + lift - 1.35 - random() * 0.5, z + s * reach], shade = grey(0.8 + 0.28 * (lift / 1.5))
    for (const side of [-1, 1]) b.tri(shade, [x, y, z], [mid[0] - s * w * side, mid[1] - 0.28, mid[2] + c * w * side], mid).tri(shade, mid, [mid[0] - s * w * side, mid[1] - 0.28, mid[2] + c * w * side], tip)
  }
  if (!far) { b.as(PLAIN); for (let i = 0; i < 3; i++) b.ball('#b8702c', [x + cos(i * 2.1) * 0.42, y - 0.35, z + sin(i * 2.1) * 0.42], [0.2, 0.38, 0.2], 0) }
  return b.done()
}
const house = () => {
  const b = new Build().box(CREAM, [0, 1.9, 0], [9, 4.2, 5.8]).as(DYED).roof(grey(0.96), [0, 3.9, 0], 9.8, 7, 3.1, CREAM).as(PLAIN).box('#b0705a', [2.9, 6.6, 0.6], [0.9, 2.2, 0.9]).box('#6b4a38', [0, 1.05, 2.92], [1.1, 2.1, 0.1])
  for (const x of [-3, -1.6, 1.7, 3.1]) { window(b, [x, 1.7, 2.92], [0.9, 1.1, 0.08]); window(b, [x, 1.7, -2.92], [0.9, 1.1, 0.08]) }
  return b.done()
}
const church = () => {
  const b = new Build().box(STONE, [2, 2.6, 0], [13, 5.8, 6.6]).as(DYED).roof(grey(0.98), [2, 5.4, 0], 13.6, 7.8, 4.2, STONE).as(PLAIN).box(STONE, [-6.6, 6.4, 0], [5, 13.6, 5])
  for (const [x, z] of [[-8.7, -2.1], [-4.5, -2.1], [-4.5, 2.1], [-8.7, 2.1]] as const) b.box(STONE, [x, 13.7, z], [0.8, 1.2, 0.8])
  b.as(DYED).cone(grey(0.92), [-6.6, 18.4, 0], 3, 11, 4, [0, PI / 4, 0]).as(PLAIN)
  for (let i = 0; i < 4; i++) for (const z of [-3.33, 3.33]) window(b, [-2 + i * 3, 2.9, z], [0.9, 2.6, 0.08])
  for (const z of [-2.53, 2.53]) window(b, [-6.6, 10.4, z], [1.1, 2.2, 0.08])
  return b.box('#6b4a38', [-9.12, 1.3, 0], [0.1, 2.6, 1.5]).done()
}
const mill = () => {
  const b = new Build().tube(CREAM, [0, 5.8, 0], 3.7, 2.5, 12, 12).tube('#c9b89a', [0, 0.4, 0], 4, 3.8, 1.2, 12).add(new IcosahedronGeometry(1, 1), '#6b5242', [0, 12, 0], [0, 0, 0], [2.7, 1.9, 2.7]).box('#6b4a38', [3.5, 1.2, 0], [0.2, 2.2, 1.2])
  for (const y of [4.4, 7.6]) window(b, [3.62 - y * 0.115, y, 0], [0.1, 1, 0.8])
  b.bar(DARK, [1.6, 12, 0], [3.8, 12, 0], 0.22); b.action = [SAIL, 3.7, 12, 0]
  for (let i = 0; i < 4; i++) {
    const a = i * PI / 2, c = cos(a), s = sin(a), at = (r: number, w: number): V3 => [3.75, 12 + c * r - s * w, s * r + c * w]
    b.bar(DARK, at(0, 0), at(7.6, 0), 0.12, 0.07, 4).tri('#f8f1de', at(1.5, 0), at(1.5, 1.5), at(7.5, 1.3), at(7.5, 0)).tri('#f8f1de', at(7.5, 0), at(7.5, 1.3), at(1.5, 1.5), at(1.5, 0))
  }
  return b.done()
}
const merlons = (b: Build, paint: Paint, y: number, r: number, n: number, size: V3) => { for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU; b.box(paint, [cos(a) * r, y, sin(a) * r], size, [0, -a, 0]) } }
const tower = () => {
  const b = new Build().as(DYED).tube(fade(0.84, 1, 0, 12), [0, 6.8, 0], 4.3, 3.9, 14.6, 14).tube(grey(1.02), [0, 14.2, 0], 4.4, 4.5, 1.2, 14)
  merlons(b, grey(1), 15.4, 3.95, 9, [0.9, 1.3, 1.4])
  for (let i = 0; i < 4; i++) window(b, [cos(i * 1.6) * 4.02, 8.4, sin(i * 1.6) * 4.02], [0.35, 1.7, 0.35])
  return b.done()
}
const wall = () => { const b = new Build().as(DYED).box(fade(0.84, 1, 0, 6), [0, 3, 0], [10.2, 7, 2.2]); for (let i = 0; i < 4; i++) b.box(grey(1), [-3.8 + i * 2.55, 7, 0.75], [1.3, 1.2, 0.6]); return b.done() }
const barn = () => new Build().box('#d8c3a0', [0, 2.2, 0], [12, 4.8, 8]).as(DYED).roof(grey(0.92), [0, 4.5, 0], 12.8, 9.4, 3.2, '#d8c3a0').as(PLAIN).box('#6b4a38', [0, 1.8, 4.05], [3.4, 3.6, 0.1]).done()
const mas = () => {
  const b = new Build().box('#e9d9b6', [0, 2.4, 0], [11, 5.2, 7]).as(DYED).roof(grey(1), [0, 5, 0], 11.8, 8.4, 1.6, '#e9d9b6').as(PLAIN).box('#e2d0aa', [-7.6, 1.5, 0.6], [5, 3.4, 5.4]).as(DYED).roof(grey(0.96), [-7.6, 3.2, 0.6], 5.4, 6.6, 1.2, '#e2d0aa').as(PLAIN)
  for (const x of [-3.6, -1.2, 1.2, 3.6]) for (const z of [-3.54, 3.54]) { b.box('#8fa8b4', [x, 3.6, z], [1.7, 1.2, 0.05]); window(b, [x, 3.6, z * 1.004], [0.8, 1.2, 0.08]) }
  return b.box('#d8c8a4', [3.4, 6.6, 0], [0.9, 1.4, 0.9]).box('#8fa8b4', [0, 1.1, 3.55], [1.2, 2.2, 0.1]).done()
}
const belfry = () => {
  const b = new Build().as(DYED).box(fade(0.88, 1, 0, 12), [0, 6.4, 0], [5, 13.6, 5]).box(grey(1.04), [0, 13.3, 0], [5.6, 0.6, 5.6]).as(PLAIN)
  for (const s of [-1, 1]) { window(b, [0, 10.6, s * 2.54], [1.3, 2.4, 0.08]); window(b, [s * 2.54, 10.6, 0], [0.08, 2.4, 1.3]) }
  // The open iron cage that lets the mistral through.
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; b.bar(DARK, [cos(a) * 1.5, 13.4, sin(a) * 1.5], [cos(a) * 1.2, 16, sin(a) * 1.2], 0.07, 0.07, 3).bar(DARK, [cos(a) * 1.2, 16, sin(a) * 1.2], [0, 18.2, 0], 0.07, 0.07, 3) }
  return b.ball('#8a7a4c', [0, 15, 0], [0.6, 0.7, 0.6], 0).done()
}
const chapel = () => {
  const b = new Build().box(STONE, [0, 2.2, 0], [9, 4.8, 5.4]).as(DYED).roof(grey(1), [0, 4.5, 0], 9.6, 6.4, 2.4, STONE).as(PLAIN).box(STONE, [-4.2, 7.4, 0], [0.8, 2.6, 2.4]).tri(STONE, [-4.2, 8.7, -1.4], [-4.2, 8.7, 1.4], [-4.2, 9.9, 0]).tri(STONE, [-4.2, 8.7, 1.4], [-4.2, 8.7, -1.4], [-4.2, 9.9, 0]).ball('#8a7a4c', [-4.2, 7.6, 0], 0.5, 0)
  window(b, [-4.54, 3.6, 0], [0.08, 1, 1]); return b.box('#6b4a38', [-4.54, 1.2, 0], [0.1, 2.4, 1.4]).done()
}
const hive = () => new Build().box('#8a6a4c', [0, 0.12, 0], [0.7, 0.24, 0.7]).as(DYED).box(grey(1), [0, 0.6, 0], [0.8, 0.75, 0.8]).as(PLAIN).box('#d9d2c2', [0, 1.02, 0], [0.95, 0.12, 0.95]).done()
const hut = () => { const b = new Build(0.12).as(DYED); for (let i = 0; i < 6; i++) b.tube(grey(0.84 + 0.03 * i), [0, 0.3 + i * 0.6, 0], 2.5 - i * i * 0.075, 2.45 - (i + 1) ** 2 * 0.068, 0.62, 10); return b.as(PLAIN).box(DARK, [2.4, 0.8, 0], [0.4, 1.6, 0.9]).done() }

/** Doors and windows cut into rock. */
function holes(b: Build, seed: number, n: number, radius: (y: number) => number, low: number, high: number) {
  const random = mulberry32(seed)
  for (let i = 0; i < n; i++) { const y = lerp(low, high, random()), a = random() * TAU, r = radius(y) * 0.985, w = 0.5 + random() * 0.5; b.add(new IcosahedronGeometry(1, 0), GLASS, [cos(a) * r, y, sin(a) * r], [0, -a, 0], [0.28, w * 1.25, w * 0.8]) }
}
const rockPaint = (_x: number, y: number) => grey(0.86 + 0.1 * sin(y * 1.5) + 0.012 * y)
const chimney = () => {
  const rows: [number, number][] = [[-1, 4.8], [1.5, 4.2], [4.5, 3.2], [8, 2.3], [10.6, 1.55], [11.3, 1.5]], b = new Build(0.07).as(DYED).add(new LatheGeometry(rows.map(([y, r]) => new Vector2(r, y)), 9), rockPaint)
  b.as(PLAIN).add(clump(1, 31, 0.2), '#b89c86', [0.1, 12.3, 0], [0, 0, 0], [2.3, 1.2, 2.2]).cone('#a58a76', [0.1, 13.8, 0], 1.7, 2.2, 7)
  b.as(WINDOW); holes(b, 4, 5, y => 4.4 - y * 0.27, 1.6, 8); return b.as(PLAIN).box(DARK, [4.1, 1.1, 0], [0.5, 2, 1]).done()
}
const cave = () => {
  const b = new Build(0.07).as(DYED).add(clump(1, 41, 0.22), rockPaint, [-0.6, 2.6, 0], [0, 0, 0], [4.7, 4.6, 4.6]).cone(rockPaint, [-1.4, 5.8, -0.6], 2.2, 5, 7).as(PLAIN).box('#efe0c4', [3.9, 2, 0], [1.6, 4.4, 5]).box('#e2cfae', [3.9, 4.3, 0], [1.9, 0.3, 5.5]).box('#7a5a40', [4.74, 1.1, 0], [0.1, 2.2, 1.1])
  for (const z of [-1.7, 1.7]) for (const y of [1.5, 3.3]) window(b, [4.74, y, z], [0.08, 0.95, 0.75])
  return b.done()
}
const rock = () => {
  const b = new Build(0.07).as(DYED).add(clump(2, 51, 0.2), rockPaint, [0, 6, 0], [0, 0, 0], [25, 13, 23]), peaks: [number, number, number, number][] = [[0, 0, 11, 44], [9, 6, 8, 30], [-9, 5, 8, 33], [4, -10, 7, 27], [-6, -9, 7, 24], [14, -5, 6, 20]]
  for (const [x, z, r, tall] of peaks) b.add(new LatheGeometry([[-0.12, 1.25], [0.3, 0.95], [0.62, 0.62], [0.9, 0.34], [1, 0.05]].map(([y, w]) => new Vector2(w! * r, y! * tall)), 9), rockPaint, [x, 2, z])
  const random = mulberry32(8)
  b.as(WINDOW)
  for (let i = 0; i < 64; i++) { const [px, pz, r, tall] = peaks[i % peaks.length]!, t = 0.18 + random() * 0.6, a = random() * TAU, w = r * lerp(1.02, 0.4, t); b.add(new IcosahedronGeometry(1, 0), GLASS, [px + cos(a) * w, 2 + t * tall, pz + sin(a) * w], [0, -a, 0], [0.5, 1 + random() * 0.6, 0.7]) }
  return b.done()
}
const WHITE = '#fbeedd'
/** Little stepped points along the top of a wall, edged in white. */
function battlements(b: Build, x: number, y: number, z: number, long: number, wide: number, n: number) {
  const put = (px: number, pz: number, big: boolean) => { b.as(PLAIN).cone(WHITE, [px, y + (big ? 0.55 : 0.3), pz], big ? 0.42 : 0.3, big ? 1.2 : 0.75, 4, [0, PI / 4, 0]).as(DYED) }
  for (let i = 0; i <= n; i++) { const u = x - long / 2 + i / n * long; for (const s of [-1, 1]) put(u, z + s * wide / 2, i === 0 || i === n) }
  for (let i = 1; i < n - 1; i++) { const v = z - wide / 2 + i / (n - 1) * wide; for (const s of [-1, 1]) put(x + s * long / 2, v, false) }
}
const mud = () => {
  const b = new Build(0.05).as(DYED), shade = fade(0.78, 1.04, 0, 5)
  b.box(shade, [0, 1.7, 0], [10, 4.4, 8]).box(shade, [-2.4, 4.6, -1.2], [4.6, 2.6, 4.8]); battlements(b, 0, 3.9, 0, 9.6, 7.6, 6); battlements(b, -2.4, 5.9, -1.2, 4.2, 4.4, 3)
  b.as(PLAIN).box('#5a3a2c', [5.02, 1.1, 0.6], [0.1, 2.2, 1.2]).box(WHITE, [5.0, 2.35, 0.6], [0.12, 0.25, 1.6])
  for (const z of [-2.6, 2.8]) window(b, [5.04, 2.3, z], [0.08, 0.7, 0.45]); for (const x of [-3, 0, 3]) window(b, [x, 2.4, 4.04], [0.45, 0.7, 0.08])
  return b.done()
}
const mudtower = () => {
  const b = new Build(0.05).as(DYED).tube(fade(0.76, 1.05, 0, 14), [0, 7, 0], 4.1, 2.7, 15, 4, [0, PI / 4, 0]).box(grey(1.04), [0, 14.6, 0], [4.3, 0.7, 4.3]); battlements(b, 0, 14.9, 0, 3.9, 3.9, 3)
  for (const [y, k] of [[4.4, 2.72], [8, 2.42], [11.6, 2.12]] as const) for (const s of [-1, 1]) for (const o of [-0.55, 0.55]) { b.as(PLAIN).box(WHITE, [s * k, y, o], [0.1, 1.15, 0.72]).box(WHITE, [o, y, s * k], [0.72, 1.15, 0.1]); window(b, [s * (k + 0.03), y, o], [0.1, 0.9, 0.42]); window(b, [o, y, s * (k + 0.03)], [0.42, 0.9, 0.1]) }
  return b.done()
}
const tent = () => { const b = new Build().as(DYED); b.roof(grey(1), [0, 0.1, 0], 6, 6.6, 2.9).tri(grey(0.8), [-3, 1.2, 3.8], [3, 1.2, 3.8], [3, 2.2, 1.4], [-3, 2.2, 1.4]); return b.as(PLAIN).bar(DARK, [-3, 0, 0], [-3, 3.4, 0], 0.07).bar(DARK, [3, 0, 0], [3, 3.4, 0], 0.07).done() }
const flag = () => { const b = new Build(0).bar('#e8e0d0', [0, 0, 0], [0, 4, 0], 0.07).as(DYED); b.action = [FLAG, 0, 0, 0]; for (let i = 0; i < 5; i++) { const x = i * 0.6, w = 0.8 - i * 0.13; b.tri(grey(1), [x, 3.1 - w, 0], [x + 0.6, 3.1 - w + 0.13, 0], [x + 0.6, 3.1 + w - 0.13, 0], [x, 3.1 + w, 0]) } return b.done() }
const bale = () => new Build(0.1).as(DYED).tube(grey(1), [0, 0.7, 0], 0.72, 0.72, 1.3, 12, [PI / 2, 0, 0]).done()
const bush = () => new Build(0.1).as(DYED).add(clump(0, 61, 0.35), fade(0.75, 1.05, 0, 0.9), [0, 0.4, 0], [0, 0, 0], [0.9, 0.6, 0.9]).done()

/** People and animals. */
const person = (small = 1) => () => {
  const b = new Build(0.03), s = small
  b.bar('#3f4a5c', [0, 0, 0.1 * s], [0, 0.82 * s, 0.09 * s], 0.075, 0.09).bar('#3f4a5c', [0, 0, -0.1 * s], [0, 0.82 * s, -0.09 * s], 0.075, 0.09).as(DYED).tube(grey(1), [0, 1.13 * s, 0], 0.21, 0.17, 0.66 * s, 7)
  b.as(SKIN).ball(grey(1), [0.01, 1.62 * s, 0], [0.13, 0.155, 0.13], 1).as(PLAIN).ball(small < 1 ? '#8a5a3c' : '#4a3428', [-0.03, 1.68 * s, 0], [0.145, 0.13, 0.145], 1)
  for (const side of [-1, 1]) { b.action = side > 0 ? [ARM, 0, 1.38 * s, 0.2] : [0, 0, 0, 0]; b.as(DYED).bar(grey(0.94), [0, 1.38 * s, side * 0.2], [0.04, 1.06 * s, side * 0.27], 0.055).as(SKIN).bar(grey(1), [0.04, 1.06 * s, side * 0.27], [0.1, 0.8 * s, side * 0.27], 0.045) }
  return b.done()
}
interface Beast { long: number; tall: number; thick: number; leg: number; neck: number; head: V3; rise?: number; fluffy?: boolean; legs?: string; muzzle?: string; hump?: boolean; mane?: string; horns?: boolean; tail?: number }
const beast = (o: Beast) => () => {
  const b = new Build(0.05), y = o.tall - o.thick, up = o.rise ?? 0.8
  b.as(o.legs ? PLAIN : DYED)
  for (const x of [-0.36, 0.36]) for (const z of [-1, 1]) b.bar(o.legs ?? grey(0.86), [x * o.long, 0, z * o.thick * 0.5], [x * o.long, y, z * o.thick * 0.55], o.leg, o.leg * 1.4)
  b.as(DYED); if (o.fluffy) b.add(clump(1, 71, 0.2), grey(1), [0, y, 0], [0, 0, 0], [o.long * 0.6, o.thick, o.thick * 0.95]); else for (const x of [-0.24, 0.22]) b.ball(fade(0.86, 1.02, y - o.thick, o.tall), [x * o.long, y, 0], [o.long * 0.36, o.thick * (x < 0 ? 1.02 : 1.08), o.thick * 0.84], 1)
  if (o.hump) b.ball(grey(0.98), [-0.05 * o.long, o.tall + 0.02, 0], [0.52, 0.56, 0.34], 1)
  const nx = o.long * 0.46, hx = nx + o.neck * (1 - up * 0.55), hy = y + o.thick * 0.3 + o.neck * up
  b.bar(grey(0.98), [nx * 0.9, y + o.thick * 0.2, 0], [hx, hy, 0], o.thick * 0.42, o.head[1] * 0.8, 6).as(o.muzzle ? PLAIN : DYED).ball(o.muzzle ?? grey(1), [hx + o.head[0] * 0.55, hy + 0.02, 0], o.head, 1).as(o.muzzle ? PLAIN : DYED)
  for (const z of [-1, 1]) b.cone(o.muzzle ?? grey(0.9), [hx, hy + o.head[1] * 1.1, z * o.head[2] * 0.7], o.head[2] * 0.36, o.head[1] * 1.1, 4)
  if (o.horns) for (const z of [-1, 1]) b.as(PLAIN).bar('#cfc2a8', [hx, hy + o.head[1], z * 0.06], [hx - 0.2, hy + o.head[1] + 0.26, z * 0.13], 0.03, 0.01, 4)
  if (o.mane) b.as(PLAIN).bar(o.mane, [nx * 0.8, y + o.thick * 0.9, 0], [hx - 0.06, hy + o.head[1] * 0.9, 0], 0.09, 0.05, 4)
  if (o.tail) b.as(o.mane ? PLAIN : DYED).bar(o.mane ?? grey(0.9), [-o.long * 0.56, y + o.thick * 0.4, 0], [-o.long * 0.56 - o.tail * 0.35, y + o.thick * 0.4 - o.tail * 0.9, 0], 0.05, 0.03, 4)
  return b.done()
}
const fowl = (long: number, neck: number, beak = '#e8893a') => () => new Build(0.03).as(DYED).ball(grey(1), [0, long * 0.42, 0], [long * 0.55, long * 0.34, long * 0.32], 1).cone(grey(0.94), [-long * 0.6, long * 0.5, 0], long * 0.16, long * 0.4, 4, [0, 0, PI / 2]).bar(grey(1), [long * 0.36, long * 0.5, 0], [long * 0.46, long * 0.5 + neck, 0], long * 0.12, long * 0.08).ball(grey(1), [long * 0.5, long * 0.55 + neck, 0], [long * 0.16, long * 0.12, long * 0.11], 0).as(PLAIN).cone(beak, [long * 0.72, long * 0.53 + neck, 0], long * 0.05, long * 0.2, 4, [0, 0, -PI / 2]).bar(beak, [0, 0, 0.05], [0, long * 0.2, 0.05], 0.015, 0.015, 3).bar(beak, [0, 0, -0.05], [0, long * 0.2, -0.05], 0.015, 0.015, 3).done()
/** A bird in the air. */
const bird = () => { const b = new Build(0).as(DYED).ball(grey(0.9), [0, 0, 0], [0.5, 0.12, 0.13], 0); for (const s of [-1, 1]) { b.action = [WING, 0, 0, s]; b.tri(grey(1), [0.25, 0, s * 0.06], [-0.2, 0, s * 0.06], [-0.22, 0.05, s * 1.15], [0.05, 0.05, s * 1.0]) } return b.done() }

const wheel = (b: Build, x: number, y: number, z: number, r: number, w: number) => b.as(PLAIN).tube('#3a3434', [x, y, z], r, r, w, 10, [PI / 2, 0, 0]).tube('#d9cfb8', [x, y, z], r * 0.5, r * 0.5, w * 1.1, 8, [PI / 2, 0, 0])
const tractor = () => { const b = new Build().as(DYED).box(grey(1), [0.8, 1.15, 0], [1.9, 0.8, 0.9]).box(grey(0.95), [-0.6, 1.1, 0], [1.1, 0.6, 1.3]).as(PLAIN).bar('#4a4444', [1.2, 1.5, 0.2], [1.2, 2.3, 0.2], 0.06); for (const z of [-0.5, 0.5]) for (const x of [-1, 0.05]) b.bar('#4a4444', [x, 1.3, z], [x, 2.4, z], 0.05, 0.05, 4); b.box('#f3e8d2', [-0.48, 2.45, 0], [1.4, 0.1, 1.3]); for (const z of [-0.8, 0.8]) { wheel(b, -0.75, 0.8, z, 0.8, 0.35); wheel(b, 1.35, 0.45, z * 0.85, 0.45, 0.25) } return b.done() }
const truck = () => { const b = new Build().as(DYED).box(grey(1), [1.9, 1.15, 0], [1.9, 1.3, 1.8]).box(grey(0.92), [0, 0.85, 0], [2.2, 0.7, 1.8]).as(PLAIN); window(b, [2.2, 1.55, 0], [1.4, 0.45, 1.84]); b.box('#8a7a68', [-3.1, 0.75, 0], [3.2, 0.16, 2]).bar('#5a5048', [-1.5, 0.7, 0], [-1, 0.7, 0], 0.06); for (const z of [-0.9, 0.9]) for (const x of [2.1, -0.4, -3.2]) wheel(b, x, 0.4, z, 0.4, 0.25); return b.done() }
const bus = () => { const b = new Build().as(DYED).box(grey(1), [0, 1.75, 0], [8.4, 2.7, 2.4]).as(PLAIN).box('#f6ecd2', [0, 3.15, 0], [8.2, 0.2, 2.2]); for (let i = 0; i < 6; i++) window(b, [-3.3 + i * 1.3, 2.2, 0], [1, 0.9, 2.46]); window(b, [4.22, 2.2, 0], [0.06, 1.1, 2]); for (const z of [-1.1, 1.1]) for (const x of [-2.7, 2.7]) wheel(b, x, 0.5, z, 0.5, 0.3); return b.done() }
const bicycle = (b = new Build(0)) => { for (const x of [-0.52, 0.52]) for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, c = (i + 1) / 10 * TAU; b.as(PLAIN).bar('#3a3434', [x + cos(a) * 0.34, 0.34 + sin(a) * 0.34, 0], [x + cos(c) * 0.34, 0.34 + sin(c) * 0.34, 0], 0.025, 0.025, 3) } return b.as(DYED).bar(grey(1), [-0.52, 0.34, 0], [-0.1, 0.9, 0], 0.03).bar(grey(1), [-0.1, 0.85, 0], [0.42, 0.88, 0], 0.03).bar(grey(1), [0.42, 1.0, 0], [0.52, 0.34, 0], 0.03).bar(grey(1), [-0.05, 0.35, 0], [0.42, 0.85, 0], 0.03).as(PLAIN).box(DARK, [-0.12, 0.95, 0], [0.26, 0.07, 0.12]).bar(DARK, [0.4, 1.02, -0.22], [0.4, 1.02, 0.22], 0.025) }
const cyclist = () => bicycle().as(DYED).bar(grey(0.95), [-0.12, 1, 0], [0.18, 1.5, 0], 0.17, 0.15, 6).bar(grey(0.9), [0.16, 1.42, 0.14], [0.4, 1.05, 0.2], 0.05).bar(grey(0.9), [0.16, 1.42, -0.14], [0.4, 1.05, -0.2], 0.05).as(SKIN).ball(grey(1), [0.28, 1.72, 0], [0.13, 0.15, 0.13], 1).as(PLAIN).ball('#f0b545', [0.26, 1.79, 0], [0.16, 0.11, 0.15], 1).bar('#3f4a5c', [-0.12, 0.98, 0.09], [0.1, 0.42, 0.1], 0.08, 0.06).bar('#3f4a5c', [-0.12, 0.98, -0.09], [-0.02, 0.5, -0.1], 0.08, 0.06).done()
const engine = () => { const b = new Build().as(DYED).tube(grey(1), [1.2, 2.1, 0], 0.95, 0.95, 5.4, 12, [0, 0, PI / 2]).box(grey(0.95), [-2.6, 2.4, 0], [2.4, 2.8, 2.4]).box('#5a3a34', [0, 0.95, 0], [8, 0.4, 2.2]).as(PLAIN).tube('#3a3434', [3.1, 3.4, 0], 0.28, 0.36, 1.3, 8).ball('#c9973f', [1.2, 3.1, 0], [0.4, 0.4, 0.4], 1).box('#3a3434', [-2.6, 3.9, 0], [2.7, 0.16, 2.7]); window(b, [-2.4, 2.9, 0], [1, 0.8, 2.44]); for (const z of [-0.95, 0.95]) for (const x of [-2.8, -0.9, 1, 2.9]) wheel(b, x, 0.62, z, 0.62, 0.16); return b.done() }
const wagon = () => { const b = new Build().as(DYED).box(grey(1), [0, 2.05, 0], [8.8, 2.1, 2.4]).as(PLAIN).box('#e9dcc0', [0, 3.2, 0], [9, 0.25, 2.6]).box('#4a4040', [0, 0.85, 0], [8.4, 0.3, 2]); for (let i = 0; i < 6; i++) window(b, [-3.5 + i * 1.4, 2.4, 0], [0.9, 0.9, 2.46]); for (const z of [-0.95, 0.95]) for (const x of [-3, -2, 2, 3]) wheel(b, x, 0.45, z, 0.45, 0.16); return b.done() }

/** Bits and pieces for when you land. */
const table = () => { const b = new Build().as(DYED).box(grey(1), [0, 0.76, 0], [1.9, 0.08, 0.95]).as(PLAIN); for (const x of [-0.8, 0.8]) for (const z of [-0.36, 0.36]) b.bar('#7a5a40', [x, 0, z], [x, 0.74, z], 0.04, 0.04, 4); return b.tube('#f8f4ea', [0.2, 0.92, 0.1], 0.13, 0.1, 0.24, 8).tube('#d8442e', [-0.45, 0.87, -0.1], 0.06, 0.06, 0.13, 6).tube('#7fb0ac', [0.6, 0.87, -0.2], 0.06, 0.06, 0.13, 6).ball('#d9a45c', [-0.1, 0.86, -0.15], [0.2, 0.09, 0.13], 1).box('#8a5f3f', [0, 0.42, 1], [1.7, 0.07, 0.34]).box('#8a5f3f', [0, 0.2, 1], [1.4, 0.4, 0.06]).done() }
const cloth = () => { const b = new Build(0); for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) b.as((i + j) % 2 ? DYED : PLAIN).box((i + j) % 2 ? grey(1) : '#f8f1de', [-1.25 + i * 0.5, 0.05, -1.25 + j * 0.5], [0.5, 0.04, 0.5]); return b.as(PLAIN).box('#a9713f', [0.4, 0.24, 0.5], [0.6, 0.34, 0.4]).ball('#d9a45c', [-0.4, 0.14, 0], [0.22, 0.1, 0.13], 1).tube('#5f7f46', [-0.1, 0.24, -0.6], 0.06, 0.03, 0.36, 6).ball('#e8893a', [0.6, 0.13, -0.3], 0.08, 0).ball('#e8893a', [0.74, 0.13, -0.38], 0.08, 0).done() }
const drum = () => new Build().as(DYED).tube(grey(1), [0, 0.42, 0], 0.36, 0.42, 0.62, 10).as(PLAIN).tube('#f8f1de', [0, 0.75, 0], 0.43, 0.43, 0.06, 10).tube('#c9973f', [0, 0.14, 0], 0.39, 0.39, 0.08, 10).done()
const gazebo = () => { const b = new Build().as(DYED).cone(grey(1), [0, 3.1, 0], 2.6, 1.4, 8).as(PLAIN); for (let i = 0; i < 4; i++) { const a = i * PI / 2 + PI / 4; b.bar('#f8f4ea', [cos(a) * 1.9, 0, sin(a) * 1.9], [cos(a) * 1.9, 2.5, sin(a) * 1.9], 0.05) } return b.box('#a9713f', [0, 0.7, 0], [1.6, 0.1, 0.8]).box('#f8f4ea', [0, 0.35, 0], [1.5, 0.7, 0.7]).done() }
const boat = () => { const b = new Build().as(DYED).add(clump(1, 81, 0), grey(1), [0, 0.35, 0], [0, 0, 0], [1.9, 0.42, 0.75]).as(PLAIN).box('#a9713f', [0, 0.62, 0], [2.7, 0.1, 1]); for (const z of [-1, 1]) b.bar('#c9a57c', [0, 0.72, z * 0.5], [-0.7, 0.2, z * 1.9], 0.03); return b.done() }
const kite = () => { const b = new Build(0).as(DYED); b.action = [FLAG, 0, 0, 0]; for (const s of [-1, 1]) b.tri(grey(s > 0 ? 1 : 0.86), [0, 13, 0], [0, 14.1, s * 0.8], [0, 15, 0]).tri(grey(s > 0 ? 1 : 0.86), [0, 15, 0], [0, 14.1, s * 0.8], [0, 13, 0]); return b.as(PLAIN).bar('#f8f4ea', [-5, 0.9, 0], [0, 13, 0], 0.012, 0.012, 3).done() }
const easel = () => new Build().bar(DARK, [0.3, 0, -0.35], [0, 1.7, 0], 0.03).bar(DARK, [0.3, 0, 0.35], [0, 1.7, 0], 0.03).bar(DARK, [-0.5, 0, 0], [0, 1.7, 0], 0.03).box('#f8f4ea', [0.2, 1.15, 0], [0.05, 0.7, 0.95], [0, 0, 0.18]).box('#8a6cc0', [0.23, 1.04, 0], [0.05, 0.3, 0.85], [0, 0, 0.18]).box('#f0b545', [0.21, 1.3, 0.2], [0.05, 0.18, 0.18], [0, 0, 0.18]).done()

/** `far` is a simpler one for when it's small. `shadow` is false for things too thin or too flat to need one. */
export interface Model { near: () => BufferGeometry; far?: () => BufferGeometry; shadow?: false }
const cypress = spire(0.13, 3), poplar = spire(0.14, 9)
export const MODELS: Record<string, Model> = {
  tree: { near: tree, far: lump(3, 1.9) }, olive: { near: olive, far: lump(21, 1.7) }, cypress: { near: () => cypress(), far: () => cypress(true) }, poplar: { near: () => poplar(), far: () => poplar(true) },
  palm: { near: palm(), far: palm(true) }, bush: { near: bush }, bale: { near: bale }, house: { near: house }, church: { near: church }, mill: { near: mill }, tower: { near: tower }, wall: { near: wall }, barn: { near: barn },
  mas: { near: mas }, belfry: { near: belfry }, chapel: { near: chapel }, hive: { near: hive }, hut: { near: hut }, chimney: { near: chimney }, cave: { near: cave }, rock: { near: rock },
  mud: { near: mud }, mudtower: { near: mudtower }, tent: { near: tent }, flag: { near: flag, shadow: false },
}
export const LIVELY: Record<string, Model> = {
  person: { near: person() }, child: { near: person(0.68) },
  sheep: { near: beast({ long: 1.1, tall: 0.95, thick: 0.4, leg: 0.045, neck: 0.22, head: [0.2, 0.13, 0.11], rise: 0.5, fluffy: true, legs: '#4a4038', muzzle: '#4a4038' }) },
  goat: { near: beast({ long: 0.95, tall: 0.85, thick: 0.25, leg: 0.04, neck: 0.36, head: [0.18, 0.11, 0.09], horns: true, tail: 0.1 }) },
  cow: { near: beast({ long: 2.1, tall: 1.5, thick: 0.52, leg: 0.08, neck: 0.4, head: [0.32, 0.2, 0.18], rise: 0.35, horns: true, tail: 0.7 }) },
  horse: { near: beast({ long: 1.8, tall: 1.6, thick: 0.45, leg: 0.065, neck: 0.85, head: [0.36, 0.16, 0.13], rise: 0.82, mane: '#3a2a24', tail: 0.8 }) },
  donkey: { near: beast({ long: 1.4, tall: 1.15, thick: 0.33, leg: 0.055, neck: 0.5, head: [0.28, 0.14, 0.12], rise: 0.75, mane: '#4a4038', tail: 0.5 }) },
  camel: { near: beast({ long: 1.9, tall: 1.9, thick: 0.5, leg: 0.075, neck: 1.25, head: [0.34, 0.15, 0.13], rise: 0.72, hump: true, tail: 0.5 }) },
  dog: { near: beast({ long: 0.72, tall: 0.55, thick: 0.17, leg: 0.03, neck: 0.2, head: [0.17, 0.1, 0.09], rise: 0.9, tail: -0.25 }) }, cat: { near: beast({ long: 0.42, tall: 0.3, thick: 0.1, leg: 0.018, neck: 0.1, head: [0.08, 0.075, 0.075], rise: 0.9, tail: -0.3 }) },
  goose: { near: fowl(0.75, 0.42) }, duck: { near: fowl(0.42, 0.1, '#d9a33c') }, pigeon: { near: fowl(0.3, 0.07, '#7a6a5c') }, bird: { near: bird, shadow: false },
  tractor: { near: tractor }, truck: { near: truck }, bus: { near: bus }, bicycle: { near: () => bicycle().done(), shadow: false }, cyclist: { near: cyclist }, engine: { near: engine }, wagon: { near: wagon },
  table: { near: table }, cloth: { near: cloth, shadow: false }, drum: { near: drum }, gazebo: { near: gazebo }, boat: { near: boat }, kite: { near: kite, shadow: false }, easel: { near: easel }, hive: { near: hive }, bale: { near: bale },
}
