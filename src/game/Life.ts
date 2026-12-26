import type { Balloon } from '../sim/Balloon.ts'
import type { Line } from '../sim/Locations.ts'
import type { Moment } from '../sim/Moments.ts'
import { hash, lerp, mulberry32, smooth } from '../sim/Noise.ts'
import type { Wind } from '../sim/Wind.ts'
import { across, along, nowhere } from '../sim/World.ts'
import type { Spot, World } from '../sim/World.ts'
import type { Things } from './Things.ts'

const { PI, cos, sin, floor, hypot, atan2, round } = Math
/** What travels along each kind of line: its speed in m/s, how often it comes by in metres, and its parts as [kind, metres back, colour]. */
interface Traveller { line: 'rail' | 'lane' | 'track'; speed: number; every: number; side: number; parts: [kind: string, back: number, tint: string][] }
const TRAVELLERS: Record<string, Traveller[]> = {
  england: [
    { line: 'rail', speed: 13, every: 3400, side: 0, parts: [['engine', 0, '#3f7a52'], ['wagon', 9.4, '#8c3b3a'], ['wagon', 18.8, '#8c3b3a'], ['wagon', 28.2, '#8c3b3a'], ['wagon', 37.6, '#8c3b3a']] },
    { line: 'lane', speed: 5, every: 1300, side: 0.9, parts: [['bus', 0, '#d8442e']] }, { line: 'track', speed: 2.4, every: 1100, side: 0, parts: [['tractor', 0, '#2f7f86']] },
  ],
  provence: [{ line: 'lane', speed: 5, every: 620, side: 0.8, parts: [['cyclist', 0, '#f0b545'], ['cyclist', 5, '#d8442e'], ['cyclist', 9, '#7fb0ac']] }, { line: 'track', speed: 2.2, every: 900, side: 0, parts: [['tractor', 0, '#d8442e']] }],
  cappadocia: [{ line: 'lane', speed: 6, every: 700, side: 0.6, parts: [['truck', 0, '#f6ecd2']] }],
  timimoun: [{ line: 'track', speed: 1.3, every: 900, side: 0, parts: [['person', -4, '#2f4f9a'], ['camel', 0, '#d9a878'], ['camel', 4.5, '#c08a5c'], ['camel', 9, '#ecd2ac'], ['camel', 13.5, '#d9a878'], ['person', 17, '#f4ead6']] }],
}
interface Actor { kind: string; tint: string; size: number; x: number; z: number; fromX: number; fromZ: number; wait: number; turn: number }
/** These arrive already in place. */
const SCENERY = new Set(['table', 'cloth', 'drum', 'gazebo', 'boat', 'bus', 'tractor', 'bicycle', 'truck', 'easel', 'hive', 'bale', 'kite'])
/** How much room each takes up, so nobody stands in a tractor. */
const ROOM: Record<string, number> = { bus: 14, truck: 13, tractor: 11, gazebo: 10, boat: 9, cow: 9, camel: 9, horse: 9, kite: 14, bale: 8, table: 7, cloth: 7 }

/** Everything that moves by itself: birds, what's on the roads, and whoever turns up when you land. */
export class Life {
  private actors: Actor[] = []
  private since = 0
  private leaving = 0
  private flags: { at: number; spots: Spot[] } = { at: -9, spots: [] }
  private things: Things
  private world: World
  private wind: Wind
  constructor(things: Things, world: World, wind: Wind) { this.things = things; this.world = world; this.wind = wind }

  /** Something small happens: they come over from a little way off and gather round. */
  gather(moment: Moment | undefined, x: number, z: number, key: number) {
    this.actors = []; this.since = 0; this.leaving = 0
    const random = mulberry32(key)
    let n = 0
    const near = nowhere(), total = moment?.cast.reduce((a, c) => a + c[1], 0) ?? 0, taken: [number, number, number][] = []
    for (const [kind, count, ...tints] of moment?.cast ?? []) for (let i = 0; i < count; i++) {
      let px = 0, pz = 0
      // A place in the ring around the basket, not on top of anybody, and not in the pond.
      for (let tries = 0; tries < 24; tries++) {
        const a = (n / total + random() * 0.12 + tries * 0.17) * PI * 2, r = (ROOM[kind] ?? 4.2) + random() * 3 + tries * 0.12, apart = (ROOM[kind] ?? 4) * 0.26
        px = x + cos(a) * r; pz = z + sin(a) * r
        if (!taken.some(([u, v, w]) => hypot(u - px, v - pz) < w + apart) && (kind === 'boat' || kind === 'duck' || !this.world.water(px, pz)) && this.world.clear(px, pz, near) < this.world.height(px, pz) + 3) break
      }
      taken.push([px, pz, (ROOM[kind] ?? 4) * 0.26])
      const a = atan2(pz - z, px - x) + (random() - 0.5) * 0.7, far = SCENERY.has(kind) ? 0 : 20 + random() * 26
      this.actors.push({ kind, tint: tints[i % tints.length] ?? '#ffffff', size: lerp(0.93, 1.07, random()), x: px, z: pz, fromX: px + cos(a) * far, fromZ: pz + sin(a) * far, wait: 0.6 + random() * 3, turn: SCENERY.has(kind) ? a + PI / 2 : a + PI })
      n++
    }
  }
  /** You've gone up again, so they wave for a bit and wander off. */
  leave() { this.leaving = Math.max(this.leaving, 0.001) }

  update(you: Balloon, x: number, z: number, time: number, dt: number) {
    const { world, things: { movers } } = this, id = world.location.id
    movers.start(x, z)
    this.since += dt; if (this.leaving) this.leaving += dt
    if (this.leaving > 45) this.actors = []
    for (const a of this.actors) {
      const scenery = SCENERY.has(a.kind), speed = 4.2, long = hypot(a.fromX - a.x, a.fromZ - a.z), t = scenery ? 1 : smooth(0, 1, (this.since - a.wait) * speed / Math.max(long, 1)), back = scenery ? 0 : smooth(14, 40, this.leaving)
      const k = (1 - t) + back, px = lerp(a.x, a.fromX, k), pz = lerp(a.z, a.fromZ, k), walking = k > 0.01 && k < 0.99, size = a.size * (scenery ? smooth(0.2, 1.2, this.since) * (1 - smooth(30, 44, this.leaving)) : 1 - smooth(34, 44, this.leaving))
      if (size < 0.02) continue
      const face = back > 0 ? a.turn + PI : a.turn, still = time * 0.4 + a.wait * 5
      movers.add(a.kind, false, px, world.height(px, pz) + (walking ? Math.abs(sin(this.since * 8 + a.wait * 9)) * 0.1 : a.kind === 'child' || a.kind === 'dog' ? Math.max(0, sin(this.since * 6 + a.wait * 9)) * 0.18 : 0), pz, face + (walking || scenery ? 0 : sin(still) * 0.2), size, a.tint, true)
    }
    // A small white flag, out in the open, means that somebody would be glad to see you. It shows the wind down there, too.
    if (time - this.flags.at > 1.5) this.flags = { at: time, spots: world.spotsNear(you.x, you.z, 1000).filter(s => s.key.includes(',')) }
    for (const s of this.flags.spots) movers.add('flag', false, s.x + 9, world.height(s.x + 9, s.z), s.z, 0, 1.15, '#fffdf4', false)
    for (const t of TRAVELLERS[id] ?? []) {
      const line: Line | undefined = world.location[t.line]
      if (!line) continue
      const v = across(line, x, z), n0 = round(v / line.gap), u = x * cos(line.angle) + z * sin(line.angle)
      for (const n of [n0 - 1, n0, n0 + 1]) {
        // Even lines go one way and odd ones the other.
        const way = n % 2 ? -1 : 1, start = hash(n, 5, 61) * t.every + time * t.speed * way
        for (let k = Math.ceil((u - 900 - start) / t.every); start + k * t.every < u + 900; k++) for (const [kind, gap, tint] of t.parts) {
          const at = along(line, n, start + k * t.every - gap * way), side = t.side * way, px = at.x - sin(at.heading) * side, pz = at.z + cos(at.heading) * side
          const site = world.siteOf(px, pz)
          if (site && t.line !== 'rail' && hypot(site.x - px, site.z - pz) < site.r) continue
          movers.add(kind, false, px, world.height(px, pz) + (kind === 'person' || kind === 'camel' ? Math.abs(sin(time * 3 + gap)) * 0.05 : 0.05), pz, at.heading + (way < 0 ? PI : 0), 1, tint, hypot(px - x, pz - z) < 500)
        }
      }
    }
    // Birds ride the second layer of wind, so you can see which way it goes before you're in it.
    const [wx, wz] = this.wind.at(120), heading = atan2(wz, wx)
    for (let f = 0; f < 3; f++) {
      const w = 1500, fx = (hash(f, 1, 9) * w + time * wx * 1.35 - you.x) % w, fz = (hash(f, 2, 9) * w + time * wz * 1.35 - you.z) % w
      const cx = you.x + ((fx + w * 1.5) % w) - w / 2, cz = you.z + ((fz + w * 1.5) % w) - w / 2, y = world.height(cx, cz) + 105 + f * 14
      for (let i = 0; i < 7; i++) {
        const back = floor((i + 1) / 2) * 3.2, side = (i % 2 ? 1 : -1) * floor((i + 1) / 2) * 2.7
        movers.add('bird', false, cx - cos(heading) * back - sin(heading) * side, y + sin(time * 0.7 + i) * 0.6, cz - sin(heading) * back + cos(heading) * side, heading, 1.15, id === 'timimoun' ? '#5a4a48' : '#f4efe6', false)
      }
    }
    movers.done(); movers.place(x, z)
  }
}
