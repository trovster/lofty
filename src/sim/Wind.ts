import { lerp, mulberry32, smooth } from './Noise.ts'

/** Where each layer begins, in metres above the ground, and how far it takes to blend into the one below. */
export const LAYERS = [0, 70, 170, 320] as const
const BLEND = 40
const TAU = Math.PI * 2

export interface Layer { angle: number; speed: number }

/** Four layers a quarter turn apart, give or take, so there is always one within about 50° of anywhere you want to go. */
export class Wind {
  readonly layers: Layer[]
  constructor(seed: number) {
    const random = mulberry32(seed ^ 0x51ed), first = random() * TAU, way = random() < 0.5 ? 1 : -1
    // Neighbours are a quarter turn apart and never opposite, so the wind swings round as you climb instead of dying.
    this.layers = LAYERS.map((_, i) => ({ angle: first + way * i * TAU / 4 + (random() - 0.5) * 0.14, speed: [3, 4.5, 6, 7.5][i]! + random() * 1.5 }))
  }
  /** Which layer a height is in, counting from 0, with the fraction of the way through a blend. */
  layerAt(up: number) {
    let at = 0
    for (let i = 1; i < LAYERS.length; i++) at += smooth(LAYERS[i]! - BLEND / 2, LAYERS[i]! + BLEND / 2, up)
    return at
  }
  /** The wind at a height above the ground, as [x, z] in m/s. Close to the ground it drops, so landings are slow. */
  at(up: number): [number, number] {
    const at = this.layerAt(up), i = Math.min(LAYERS.length - 2, Math.floor(at)), t = at - i, a = this.layers[i]!, b = this.layers[i + 1]!
    const angle = lerp(a.angle, b.angle, t), speed = lerp(a.speed, b.speed, t) * (0.3 + 0.7 * smooth(2, 45, up))
    return [Math.cos(angle) * speed, Math.sin(angle) * speed]
  }
}
