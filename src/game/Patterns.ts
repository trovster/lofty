import { CanvasTexture, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping } from 'three'
import { mulberry32 } from '../sim/Noise.ts'

const GORES = 24, { PI, cos, sin, floor } = Math
const RED = '#d8442e', CREAM = '#f6ecd2', TEAL = '#7fb0ac', GOLD = '#f0b545', ORANGE = '#e8893a', DEEP = '#2f7f86', NAVY = '#2f3f7a'
const BANDS = [RED, '#f3e3c4', TEAL, GOLD, ORANGE, RED, CREAM, '#8fb9a2', '#f3c14f', ORANGE, RED, '#f6dfc0', '#86b39a', '#f0c04a', ORANGE, RED]
export const OWN = [CREAM, '#ffffff', CREAM, '#ffffff', CREAM, '#ffffff']

/** A drawing on the envelope laid out flat: one unit across for each of the 24 panels, and 0 at the crown to 16 at the mouth. */
type Draw = (c: CanvasRenderingContext2D, own: string[]) => void
const cells = (rows: number, paint: (row: number, gore: number) => string): Draw => c => {
  for (let r = 0; r < rows; r++) for (let g = 0; g < GORES; g++) { c.fillStyle = paint(r, g); c.fillRect(g - 0.01, r * 16 / rows - 0.01, 1.02, 16 / rows + 0.02) }
}
const all = (c: CanvasRenderingContext2D, colour: string) => { c.fillStyle = colour; c.fillRect(0, 0, GORES, 16) }
const shape = (c: CanvasRenderingContext2D, colour: string, points: [number, number][]) => { c.fillStyle = colour; c.beginPath(); points.forEach(([x, y]) => c.lineTo(x, y)); c.fill() }
/** A panel is about 2.1 m wide at the middle and a row about 1.5 m tall, so round things need stretching. */
const TALL = 1.4
const dot = (c: CanvasRenderingContext2D, colour: string, x: number, y: number, r: number, wide = 1) => { c.fillStyle = colour; for (const at of [x - GORES, x, x + GORES]) { c.beginPath(); c.ellipse(at, y, r * wide, r * TALL, 0, 0, PI * 2); c.fill() } }
const star = (c: CanvasRenderingContext2D, colour: string, x: number, y: number, r: number) => shape(c, colour, Array.from({ length: 10 }, (_, i) => { const a = i * PI / 5 - PI / 2, q = i % 2 ? r * 0.42 : r; return [x + cos(a) * q, y + sin(a) * q * TALL] }))

export const PATTERNS: { name: string; draw: Draw }[] = [
  { name: 'Old Faithful', draw: cells(16, r => BANDS[r]!) },
  { name: 'Harlequin', draw: c => {
    const colours = ['#c4343c', NAVY, '#f2c63a', '#3f9a55']
    all(c, '#f3ead6')
    for (let r = -1; r < 9; r++) for (let g = 0; g < 12; g++) { const x = g * 2 + (r % 2 ? 1 : 0) + 1, y = r * 2 + 2; for (const at of [x, x - GORES]) shape(c, colours[(g + r + 9) % 4]!, [[at - 1, y], [at, y - 2], [at + 1, y], [at, y + 2]]) }
  } },
  { name: 'Sunrise', draw: c => {
    const fade = c.createLinearGradient(0, 0, 0, 16)
    ;[NAVY, '#7a5a9a', '#e0607a', '#f0893a', '#f3c14f', '#fbeec4'].forEach((colour, i) => fade.addColorStop(i / 5, colour)); c.fillStyle = fade; c.fillRect(0, 0, GORES, 16)
  } },
  { name: 'Candy stripe', draw: cells(1, (_, g) => (g % 2 ? CREAM : '#e0525a')) },
  { name: 'Chessboard', draw: cells(16, (r, g) => (r < 2 || r > 13 ? DEEP : (floor(g / 2) + floor(r / 2)) % 2 ? DEEP : CREAM)) },
  { name: 'Big star', draw: c => { all(c, '#2f5f9a'); c.fillStyle = GOLD; c.fillRect(0, 0, GORES, 1.6); c.fillRect(0, 13.4, GORES, 2.6); for (const x of [4, 12, 20]) star(c, CREAM, x, 7.3, 3.3) } },
  { name: 'Clouds', draw: c => {
    const random = mulberry32(4)
    all(c, '#6fb0d8')
    for (let i = 0; i < 15; i++) { const x = (i * 1.62 + random()) % 24, y = 2.4 + (i * 5 % 11) + random(), s = 0.6 + random() * 0.45; for (const [dx, dy, r] of [[-1.1, 0.25, 0.62], [0, -0.1, 0.95], [1.1, 0.25, 0.68], [0.5, 0.4, 0.7], [-0.5, 0.42, 0.66]] as const) dot(c, '#fdf8ec', x + dx * s, y + dy * s * TALL, r * s, 1.1) }
  } },
  { name: 'Patchwork', draw: c => {
    const cloth = [RED, CREAM, TEAL, GOLD, ORANGE, '#8a6cc0', '#b3c46a', '#e9a0a8', DEEP], random = mulberry32(11)
    for (let r = 0; r < 8; r++) for (let g = 0; g < 12; g++) {
      const base = floor(random() * 9), ink = cloth[(base + 1 + floor(random() * 7)) % 9]!, kind = floor(random() * 4), x = g * 2, y = r * 2
      c.fillStyle = cloth[base]!; c.fillRect(x, y, 2.02, 2.02)
      if (kind === 0) for (const [u, v] of [[0.5, 0.5], [1.5, 0.5], [1, 1], [0.5, 1.5], [1.5, 1.5]] as const) dot(c, ink, x + u, y + v, 0.14)
      if (kind === 1) { c.fillStyle = ink; for (let k = 0; k < 3; k++) c.fillRect(x, y + 0.3 + k * 0.6, 2, 0.24) }
      if (kind === 2) shape(c, ink, [[x, y], [x + 2, y], [x, y + 2]])
    }
  } },
  { name: 'Night sky', draw: c => {
    const fade = c.createLinearGradient(0, 0, 0, 16), random = mulberry32(3)
    fade.addColorStop(0, '#1d2550'); fade.addColorStop(0.6, '#3a4a8c'); fade.addColorStop(1, '#7a5a9a'); c.fillStyle = fade; c.fillRect(0, 0, GORES, 16)
    for (let i = 0; i < 90; i++) dot(c, '#fff3cf', random() * GORES, 0.8 + random() * 14, 0.05 + random() ** 3 * 0.12)
    for (let i = 0; i < 9; i++) star(c, '#fbe39a', (i * 2.7 + 1) % 24, 2.5 + (i * 7 % 10), 0.42)
    for (const x of [6, 18]) { dot(c, '#fbeec4', x, 6.4, 1.7); dot(c, '#33427f', x + 0.85, 5.9, 1.45) }
  } },
  { name: 'Strawberry', draw: c => {
    all(c, '#d9303c')
    for (let r = 0; r < 8; r++) for (let g = 0; g < 12; g++) dot(c, '#fbdc8a', g * 2 + (r % 2 ? 1.5 : 0.5), 4.6 + r * 1.35, 0.15, 0.8)
    c.fillStyle = '#5f9a48'; c.fillRect(0, 0, GORES, 1.8); for (let g = 0; g < 8; g++) shape(c, '#5f9a48', [[g * 3, 1.7], [g * 3 + 3, 1.7], [g * 3 + 1.5, 4.7]])
  } },
  { name: 'Goldfish', draw: c => {
    all(c, '#f08a2c'); c.fillStyle = '#fbe6c0'; c.fillRect(0, 12.4, GORES, 4)
    c.lineWidth = 0.13; c.strokeStyle = '#d86a1c'
    for (let r = 0; r < 9; r++) for (let g = -1; g < 13; g++) { c.beginPath(); c.ellipse(g * 2 + (r % 2), 3 + r * 1.2, 1, 1.3, 0, 0, PI); c.stroke() }
    for (const x of [5, 13]) { dot(c, '#ffffff', x, 5.4, 1.35); dot(c, '#2a2430', x + 0.15, 5.6, 0.75); dot(c, '#ffffff', x + 0.45, 5, 0.22) }
    c.lineWidth = 0.3; c.strokeStyle = '#a84a1c'; c.beginPath(); c.ellipse(9, 8.4, 1.5, 1.2, 0, 0.2, PI - 0.2); c.stroke()
  } },
  { name: 'Your own', draw: (c, own) => cells(12, (r, g) => own[(floor(r / 2) + floor(g / 4)) % 6] ?? '#ffffff')(c, own) },
]

function draw(c: CanvasRenderingContext2D, pattern: number, x: number, y: number, w: number, h: number, own: string[]) {
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); c.scale(w / GORES, h / 16); PATTERNS[pattern]!.draw(c, own); c.restore()
}
const canvas = (w: number, h: number) => { const e = document.createElement('canvas'); e.width = w; e.height = h; return e.getContext('2d')! }
function texture(c: CanvasRenderingContext2D) {
  const t = new CanvasTexture(c.canvas); t.colorSpace = NoColorSpace; t.flipY = false; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 4
  return t
}
export function pattern(n: number, own: string[]) {
  const c = canvas(1536, 1024)
  draw(c, n, 0, 0, 1536, 1024, own)
  const t = texture(c); t.wrapS = RepeatWrapping
  return t
}
/** Every pattern on one sheet, four across and three down, for the other balloons. */
export function atlas() {
  const c = canvas(1536, 768)
  for (let i = 0; i < 12; i++) draw(c, i, (i % 4) * 384, floor(i / 4) * 256, 384, 256, OWN)
  return texture(c)
}
/** A small picture of a balloon for the chooser: the flat drawing, squeezed towards the edges as if it were round. */
export function portrait(n: number, own: string[], size = 160) {
  const flat = canvas(384, 256), c = canvas(size, size * 1.25), R = size * 0.42, mid = size / 2, top = size * 0.06, tall = size * 0.98
  draw(flat, n, 0, 0, 384, 256, own)
  for (let y = 0; y < tall; y++) {
    const t = heightToT(y / tall), r = R * profile(t)
    // Which slice of the sheet is seen at each place across: half of it, bunched up at the sides.
    for (let x = -Math.floor(r); x < r; x++) { const a = Math.asin(Math.max(-1, Math.min(1, x / r))) / PI; c.drawImage(flat.canvas, 144 + a * 192, t * 255, 1, 1, mid + x, top + y, 1.5, 1.5) }
  }
  const shade = c.createLinearGradient(mid - R, 0, mid + R, 0)
  shade.addColorStop(0, '#fff2'); shade.addColorStop(0.5, '#0000'); shade.addColorStop(1, '#3a204055'); c.globalCompositeOperation = 'source-atop'; c.fillStyle = shade; c.fillRect(0, 0, size, size * 1.25)
  c.globalCompositeOperation = 'source-over'; c.strokeStyle = '#4a3224'; c.lineWidth = size * 0.012; c.beginPath()
  for (const s of [-1, 1]) { c.moveTo(mid + s * R * 0.14, top + tall); c.lineTo(mid + s * R * 0.12, size * 1.14) }
  c.stroke(); c.fillStyle = '#8a5a34'; c.beginPath(); c.roundRect(mid - R * 0.15, size * 1.12, R * 0.3, size * 0.1, size * 0.02); c.fill()
  return c.canvas
}
/** The outline of a balloon: how wide it is, 0 at the crown to 1 at the mouth, for a radius of 1. */
export function profile(t: number) { if (t < 0.5) return sin(t * PI); const u = (t - 0.5) * 2; return 1 - 0.87 * u ** 1.75 * (1 - 0.12 * sin(u * PI)) }
/** And how high, from 0.98 at the crown to -1.3 at the mouth. */
export const rise = (t: number) => (t < 0.5 ? 0.98 * cos(t * PI) : -1.3 * ((t - 0.5) * 2) ** 1.08)
const heightToT = (down: number) => { const y = 0.98 - down * 2.28; return y > 0 ? Math.acos(Math.min(1, y / 0.98)) / PI : 0.5 + 0.5 * (-y / 1.3) ** (1 / 1.08) }
