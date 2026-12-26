import { clamp, lerp, smooth } from './Noise.ts'
import type { Wind } from './Wind.ts'
import type { World } from './World.ts'

export const STEP = 1 / 60
export const CEILING = 600
const CLIMB = 3, SETTLE = -1.8, VENT = -3.5
/** Seconds for lift to follow the burner, and for the basket to take on the wind. */
const LAG = 1.5, DRAG = 4
/** Hands off: seconds before it looks after itself, and below this it lets you land instead. */
const IDLE = 5, LOW = 38
/** Seconds ahead that it looks for something in the way. */
const AHEAD = [0.7, 1.5, 2.5, 4, 6, 8.5]

export interface Hands { burn: boolean; vent: boolean }
export interface Pose { x: number; y: number; z: number; swingX: number; swingZ: number }

/** One balloon. It can go up, or let itself come down. The wind does the rest. */
export class Balloon {
  x: number; y: number; z: number
  vx = 0; vy = 0; vz = 0
  /** The basket's lean, in radians, as it swings beneath the envelope. */
  swingX = 0; swingZ = 0
  private spinX = 0; private spinZ = 0
  /** How hard the burner is going, 0 to 1. It follows the hands at once; the lift comes later. */
  flame = 0
  private lift = SETTLE
  landed = true
  /** How fast it was falling when it last touched down, in m/s. */
  touch = 0
  /** Metres drifted since it last took off, and seconds since a hand touched anything. */
  drifted = 0
  idle = 0
  /** The height it keeps by itself, once hands are off. */
  private keep?: number
  private burning = false
  private obstacle = -Infinity
  private world: World
  private wind: Wind
  private before: Pose

  constructor(world: World, wind: Wind, x: number, z: number, up = 0) {
    this.world = world; this.wind = wind
    this.x = x; this.z = z; this.y = world.height(x, z) + up
    this.landed = up <= 0
    if (!this.landed) { this.lift = 0; [this.vx, this.vz] = wind.at(up); this.y = Math.max(this.y, world.clear(x, z)) }
    this.before = this.now()
  }
  private now(): Pose { return { x: this.x, y: this.y, z: this.z, swingX: this.swingX, swingZ: this.swingZ } }
  /** Height above the ground. */
  get up() { return this.y - this.world.height(this.x, this.z) }
  get speed() { return Math.hypot(this.vx, this.vz) }
  /** Whether it's flying itself. */
  get alone() { return this.keep !== undefined }

  step(hands: Hands) {
    this.before = this.now()
    const { world, wind } = this, ground = world.height(this.x, this.z), up = this.y - ground, touched = hands.burn || hands.vent
    this.idle = touched ? 0 : this.idle + STEP
    if (touched) this.keep = undefined
    const burn = hands.burn || (!hands.vent && this.look(up))
    this.flame += ((burn ? 1 : 0) - this.flame) * Math.min(1, STEP / 0.12)

    if (this.landed) {
      this.lift = burn ? this.lift + (CLIMB - this.lift) * STEP / LAG : SETTLE
      this.vx *= 1 - STEP * 2.5; this.vz *= 1 - STEP * 2.5; this.vy = 0
      this.y = ground
      if (this.lift > 0.25) { this.landed = false; this.drifted = 0 }
      return this.swing(0, 0)
    }
    // Heat changes the lift, but late. That lag is the skill.
    this.lift += ((burn ? CLIMB : hands.vent ? VENT : SETTLE) - this.lift) * STEP / LAG
    let vy = this.lift
    if (vy > 0) vy *= 1 - smooth(CEILING - 50, CEILING, this.y)

    // An unseen cushion: the closer the ground, the slower the fall.
    const floor = Math.max(ground, this.obstacle), above = this.y - floor
    if (above < 15) vy = Math.max(vy, -(0.45 + Math.max(0, above) * 0.2))
    // Rise in good time over whatever is coming, so nothing is ever hit and nothing is ever sudden.
    let need = -Infinity
    for (const t of AHEAD) need = Math.max(need, (world.clear(this.x + this.vx * t, this.z + this.vz * t) + 1.5 - this.y) / t)
    if (need > -1.5) vy = Math.max(vy, Math.min(need, 9))
    this.vy += (vy - this.vy) * Math.min(1, STEP * (need > 0 ? 6 : 3))

    const [wx, wz] = wind.at(up), fx = (wx - this.vx) / DRAG, fz = (wz - this.vz) / DRAG
    this.vx += fx * STEP; this.vz += fz * STEP
    this.x += this.vx * STEP; this.z += this.vz * STEP; this.y += this.vy * STEP
    this.drifted += this.speed * STEP
    this.obstacle = world.clear(this.x, this.z)
    if (this.y < this.obstacle) { this.y += Math.min(0.12, this.obstacle - this.y); this.vy = Math.max(this.vy, 0) }
    const under = world.height(this.x, this.z)
    if (this.y <= under + 0.02 || (world.water(this.x, this.z) && this.y < under + 2)) {
      if (world.water(this.x, this.z)) { this.y = Math.max(this.y, under + 1.6); this.vy = Math.max(this.vy, 0) }
      else if (this.lift < 0 && this.obstacle < this.y + 0.5) { this.touch = Math.max(0, -this.vy); this.y = under; this.landed = true; this.lift = SETTLE; this.vy = 0; this.keep = undefined }
      else this.y = Math.max(this.y, under + 0.02)
    }
    this.swing(fx, fz)
  }

  /** Hands off. High up it keeps its height with short burns; low down it lets you land. */
  private look(up: number) {
    if (this.landed || this.idle < IDLE) { this.burning = false; return false }
    if (this.keep === undefined) { if (up < LOW) return false; this.keep = clamp(up, 85, 260) }
    // Burn until it's on its way back up, then let it coast.
    const soon = up + this.vy * 5
    if (soon < this.keep - 5) this.burning = true; else if (soon > this.keep + 4) this.burning = false
    return this.burning
  }

  /** A pendulum under the envelope, pushed by every change in speed. */
  private swing(fx: number, fz: number) {
    const step = (angle: number, spin: number, push: number) => spin + (-angle * 2.6 - spin * 0.55 - push * 0.22) * STEP
    this.spinX = step(this.swingX, this.spinX, fx); this.spinZ = step(this.swingZ, this.spinZ, fz)
    this.swingX += this.spinX * STEP; this.swingZ += this.spinZ * STEP
  }
  /** A nudge, for a landing. */
  jolt(amount: number) { this.spinX += amount * 0.6; this.spinZ += amount }
  pose(t: number): Pose {
    const a = this.before
    return { x: lerp(a.x, this.x, t), y: lerp(a.y, this.y, t), z: lerp(a.z, this.z, t), swingX: lerp(a.swingX, this.swingX, t), swingZ: lerp(a.swingZ, this.swingZ, t) }
  }
}
