import { clamp, lerp, smooth } from '../sim/Noise.ts'
import type { Location } from '../sim/Locations.ts'

/** Colours are mixed as they appear on screen (sRGB), like paint, so the shaders write them straight out. */
interface Look {
  /** Overhead, and where the land fades out. */
  sky: string; horizon: string
  /** Multiplies everything in sunlight and in shade. */
  light: string; shade: string
  /** Around the sun, and through the fabric of a balloon. */
  glow: string
  cloud: string; under: string
  /** Sun height and compass angle in degrees, the angle measured from the opening view. */
  up: number; around: number
  /** Strength of direct sunlight, of the stars, and of the mist. */
  sun: number; stars: number; mist: number
}
export const TIMES = ['first', 'morning', 'late', 'dusk', 'night'] as const
export type Time = typeof TIMES[number]

/** Night is short: long enough for the stars, while the hidden sun travels round to rise again. */
const LOOKS: Record<Time, Look> = {
  first: { sky: '#7fadca', horizon: '#fbe0c0', light: '#fff1da', shade: '#a0a7ba', glow: '#ffe6b4', cloud: '#fff1e2', under: '#cdc3d2', up: 9, around: 38, sun: 0.9, stars: 0, mist: 1 },
  morning: { sky: '#5fb0d6', horizon: '#eef1e2', light: '#fffbf0', shade: '#8fa9b6', glow: '#fff6d8', cloud: '#ffffff', under: '#cbdbe4', up: 42, around: -62, sun: 1, stars: 0, mist: 0.1 },
  late: { sky: '#6c9fc4', horizon: '#ffd298', light: '#fff0d2', shade: '#a596a8', glow: '#ffe0a0', cloud: '#fff0d8', under: '#dcb0a4', up: 15, around: -58, sun: 1, stars: 0, mist: 0.08 },
  dusk: { sky: '#33406e', horizon: '#ea9a80', light: '#d9c4d6', shade: '#7f86ad', glow: '#ffb48c', cloud: '#c98fa0', under: '#5d5a88', up: -3, around: -26, sun: 0, stars: 0.7, mist: 0.2 },
  night: { sky: '#222e58', horizon: '#8b7f9f', light: '#a9b0d0', shade: '#66709c', glow: '#d8a8a0', cloud: '#5f6490', under: '#3c4270', up: -6, around: -180, sun: 0, stars: 1, mist: 0.6 },
}
/** A whole day, in seconds. */
export const DAY = 22 * 60

export type RGB = [number, number, number]
export const rgb = (hex: string): RGB => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB
const mixed = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const COLOURS = ['sky', 'horizon', 'light', 'shade', 'glow', 'cloud', 'under'] as const
export type Light = Record<typeof COLOURS[number], RGB> & { sunDirection: RGB; sun: number; stars: number; mist: number; night: number }

/** The colours at a point in the day: 0 is first light, 1 morning and so on. Each time holds a while, then blends into the next. */
export function lightAt(day: number, bearing: number, tint: Location['tint']): Light {
  const n = TIMES.length, i = ((Math.floor(day) % n) + n) % n, t = smooth(0.4, 1, day - Math.floor(day)), a = LOOKS[TIMES[i]!], b = LOOKS[TIMES[(i + 1) % n]!]
  const paint = Object.fromEntries(COLOURS.map(c => [c, mixed(rgb(a[c]), rgb(b[c]), t)])) as Record<typeof COLOURS[number], RGB>
  const number = (k: 'up' | 'sun' | 'stars' | 'mist') => lerp(a[k], b[k], t), dark = 1 - 0.75 * number('stars')
  paint.sky = mixed(paint.sky, rgb(tint.sky[0]), tint.sky[1] * dark); paint.horizon = mixed(paint.horizon, rgb(tint.horizon[0]), tint.horizon[1] * dark)
  // The sun always travels the same way round, out of sight at night.
  const to = b.around > a.around ? b.around - 360 : b.around, turn = bearing + lerp(a.around, i === 2 || i === 3 ? to : b.around, t) * Math.PI / 180, height = number('up') * Math.PI / 180
  return {
    ...paint, sun: clamp(number('sun'), 0, 1), stars: number('stars'), mist: number('mist'), night: smooth(0.35, 0.7, number('stars')),
    sunDirection: [Math.cos(turn) * Math.cos(height), Math.sin(height), Math.sin(turn) * Math.cos(height)],
  }
}
