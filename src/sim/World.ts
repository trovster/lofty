import { hash, lerp, mulberry32, smooth } from './Noise.ts'
import { sum } from './Locations.ts'
import type { Crop, Line, Location, SiteKind } from './Locations.ts'
import { LAYOUTS } from './Sites.ts'
import { MOMENTS } from './Moments.ts'
import type { Moment } from './Moments.ts'

const { PI, abs, atan2, cos, floor, hypot, max, sin } = Math, TAU = PI * 2
/** One landmark lives somewhere in the middle of each square of this size, one landing spot in some of these, and things come in chunks. */
export const SITE = 1400
export const SPOT = 450
export const CHUNK = 350

/** How tall and wide each kind of thing is at size 1, in metres. Anything not in here is alive or flimsy, and never in the way. */
export const SOLID: Record<string, [tall: number, wide: number]> = {
  tree: [2, 1], olive: [1.8, 1], cypress: [1, 0.13], poplar: [1, 0.14], palm: [9.6, 2.8], bush: [1, 1], bale: [1.4, 0.8],
  house: [7.6, 5], church: [24, 8], mill: [20, 8], tower: [16, 4.6], wall: [8, 4.6], barn: [8, 7],
  mas: [6.6, 7], belfry: [19, 3.6], chapel: [10, 5.5], hive: [1.3, 0.6], hut: [3.6, 2.6],
  chimney: [15, 4.6], cave: [8, 5], rock: [48, 26], mud: [6, 6], mudtower: [17, 3.4], tent: [3.4, 4],
}
export interface Thing { kind: string; x: number; y: number; z: number; turn: number; size: number; tint: string }
export interface Site { kind: SiteKind; x: number; z: number; r: number; turn: number; level: number; name: string; key: number }
export interface Spot { x: number; y: number; z: number; moment: Moment; name: string; r: number; key: string }
export interface Info {
  x: number; z: number; height: number; slope: number; zone: number
  river: number; lane: number; track: number
  /** Metres to the nearest edge of the field, and what grows in it. */
  edge: number; crop: Crop; farmed: number
  site?: Site; siteD: number
}

/** What's solid around a place. */
export interface Near { x: number; z: number; list: Thing[] }
export const nowhere = (): Near => ({ x: Infinity, z: 0, list: [] })

/** Everything in one location, worked out from the position alone. So there is nothing to load, and no edge. */
export class World {
  readonly location: Location
  private sites = new Map<string, Site | undefined>()
  private chunks = new Map<string, Thing[]>()
  private built = new Map<string, Thing[]>()
  private spots = new Map<string, Spot | undefined>()
  constructor(location: Location) { this.location = location }

  /** Metres from the middle of the nearest river, lane, track or railway. */
  lineAt(which: 'river' | 'lane' | 'track' | 'rail', x: number, z: number) {
    const line = this.location[which]
    if (!line) return 9999
    const v = across(line, x, z)
    return abs(v - Math.round(v / line.gap) * line.gap)
  }
  /** The ground before any landmark shapes it. */
  raw(x: number, z: number) { return this.location.shape(sum(this.location.hills, x, z), x, z, 0, this) }

  site(ix: number, iz: number): Site | undefined {
    const key = `${ix},${iz}`
    if (this.sites.has(key)) return this.sites.get(key)
    const { sites, names } = this.location, seed = this.location.id.length * 101, pick = (n: number) => hash(ix, iz, seed + n)
    let left = pick(1) * sites.reduce((a, s) => a + s.weight, 0)
    const kind = sites.find(s => (left -= s.weight) <= 0) ?? sites[0]!
    let best = { x: 0, z: 0, score: Infinity }
    for (let i = 0; i < 9; i++) {
      const x = (ix + 0.32 + 0.36 * pick(20 + i)) * SITE, z = (iz + 0.32 + 0.36 * pick(40 + i)) * SITE
      // Off the river and the railway first, then wherever this kind of place likes to be.
      const wet = max(0, kind.r * 1.5 + 40 - this.lineAt('river', x, z)) + max(0, kind.r + 30 - this.lineAt('rail', x, z))
      const score = wet * 1000 + (kind.prefer?.(this, x, z) ?? 0)
      if (score < best.score) best = { x, z, score }
    }
    const site: Site | undefined = best.score > 5000 ? undefined : {
      kind, x: best.x, z: best.z, r: kind.r, turn: pick(3) * TAU, level: this.raw(best.x, best.z) + (kind.rise ?? 0), key: floor(pick(4) * 2 ** 31),
      name: names.site.map((part, i) => part[floor(pick(5 + i) * part.length)]).join(' '),
    }
    this.sites.set(key, site)
    return site
  }
  siteOf(x: number, z: number) { return this.site(floor(x / SITE), floor(z / SITE)) }
  nearestSite(x: number, z: number) {
    let best: Site | undefined, d = Infinity
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) {
      const s = this.site(floor(x / SITE) + i, floor(z / SITE) + j)
      if (s && hypot(s.x - x, s.z - z) < d) { best = s; d = hypot(s.x - x, s.z - z) }
    }
    return best
  }

  height(x: number, z: number) {
    const s = this.siteOf(x, z), d = s ? hypot(s.x - x, s.z - z) : 9999, h = this.location.shape(sum(this.location.hills, x, z), x, z, d, this)
    if (!s) return h
    if (s.kind.paint === 'horse') return h + 24 * (1 - smooth(0, s.r * 2.2, d))
    const flat = lerp(h, s.level, 1 - smooth(s.r * 0.9, s.r * 1.9 + 30, d))
    return s.kind.paint === 'water' ? flat - 1.2 * (1 - smooth(-6, 5, d - shore(s, x, z))) + 2.6 * (1 - smooth(13, 21, d)) : flat
  }
  slope(x: number, z: number): [number, number] {
    return [(this.height(x + 1, z) - this.height(x - 1, z)) / 2, (this.height(x, z + 1) - this.height(x, z - 1)) / 2]
  }
  water(x: number, z: number) {
    if (this.lineAt('river', x, z) < (this.location.river?.width ?? 0) + 1) return true
    const s = this.siteOf(x, z)
    if (s?.kind.paint !== 'water') return false
    const d = hypot(s.x - x, s.z - z)
    return d > 17 && d < shore(s, x, z)
  }

  /** The field at a point. The shader has the same sum, so trees stand in the hedges it paints. */
  field(x: number, z: number) {
    const { cell, warp, crops } = this.location, [wx, wz] = bend(x, z)
    const qx = (x + wx * warp) / cell, qz = (z + wz * warp) / cell, ix = floor(qx), iz = floor(qz), fx = qx - ix, fz = qz - iz
    let d1 = 9, d2 = 9, cx = 0, cz = 0
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) {
      const a = i + 0.5 + (hash(ix + i, iz + j, 11) - 0.5) * 0.55 - fx, b = j + 0.5 + (hash(ix + i, iz + j, 12) - 0.5) * 0.55 - fz
      const d = max(abs(a), abs(b) * 1.25)
      if (d < d1) { d2 = d1; d1 = d; cx = ix + i; cz = iz + j } else if (d < d2) d2 = d
    }
    return { edge: (d2 - d1) * cell * 0.5, crop: crops[floor(hash(cx, cz, 13) * 7.999)]! }
  }
  info(x: number, z: number): Info {
    const site = this.siteOf(x, z), [sx, sz] = this.slope(x, z), { edge, crop } = this.field(x, z)
    const info: Info = {
      x, z, height: this.height(x, z), slope: hypot(sx, sz), zone: sum(this.location.zones, x, z), edge, crop, farmed: 0,
      river: this.lineAt('river', x, z), lane: this.lineAt('lane', x, z), track: this.lineAt('track', x, z), site, siteD: site ? hypot(site.x - x, site.z - z) : 9999,
    }
    info.farmed = this.location.farmed(info)
    return info
  }

  /** Where something happens if you land, if there is such a place in this square. */
  private spotIn(ix: number, iz: number): Spot | undefined {
    const key = `${ix},${iz}`
    if (this.spots.has(key)) return this.spots.get(key)
    let spot: Spot | undefined
    const pick = (n: number) => hash(ix, iz, 7000 + n)
    if (pick(0) < 0.5) for (let i = 0; i < 8 && !spot; i++) {
      const x = (ix + 0.12 + 0.76 * pick(1 + i)) * SPOT, z = (iz + 0.12 + 0.76 * pick(11 + i)) * SPOT, info = this.info(x, z)
      if (info.slope > 0.17 || info.river < 24 || info.lane < 9 || info.track < 9 || this.lineAt('rail', x, z) < 16 || (info.site && info.siteD < info.site.r * 1.3 + 30)) continue
      const tags = this.location.tags(info), all = MOMENTS[this.location.id]!, special = all.filter(m => m.where !== 'field' && tags.includes(m.where))
      const pool = special.length && pick(30) < 0.8 ? special : all.filter(m => m.where === 'field')
      spot = { x, y: info.height, z, moment: pool[floor(pick(31) * pool.length)]!, name: `${this.location.names.wild} ${this.nearestSite(x, z)?.name ?? this.location.name}`, r: 34, key }
    }
    this.spots.set(key, spot)
    return spot
  }
  private siteSpot(s: Site): Spot | undefined {
    const pool = MOMENTS[this.location.id]!.filter(m => m.where === s.kind.name)
    return pool.length ? { x: s.x, y: this.height(s.x, s.z), z: s.z, moment: pool[s.key % pool.length]!, name: s.name, r: 34, key: `site ${s.key}` } : undefined
  }
  /** Every landing spot within `r` metres, nearest first. */
  spotsNear(x: number, z: number, r: number) {
    const found: Spot[] = []
    const add = (s?: Spot) => { if (s && hypot(s.x - x, s.z - z) < r) found.push(s) }
    for (const [i, j] of squares(x, z, r, SPOT)) add(this.spotIn(i, j))
    for (const [i, j] of squares(x, z, r, SITE)) { const s = this.site(i, j); if (s) add(this.siteSpot(s)) }
    return found.sort((a, b) => hypot(a.x - x, a.z - z) - hypot(b.x - x, b.z - z))
  }

  /** Everything standing or grazing in one chunk. */
  chunk(ix: number, iz: number): Thing[] {
    const key = `${ix},${iz}`, old = this.chunks.get(key)
    if (old) return old
    const things: Thing[] = [], spots = this.spotsNear((ix + 0.5) * CHUNK, (iz + 0.5) * CHUNK, CHUNK)
    this.location.scatter.forEach((rule, n) => {
      const random = mulberry32(floor(hash(ix, iz, 300 + n) * 2 ** 31)), solid = SOLID[rule.kind]
      for (let i = 0; i < rule.tries; i++) {
        const x = (ix + random()) * CHUNK, z = (iz + random()) * CHUNK, chance = random(), size = lerp(rule.size[0], rule.size[1], random()), tint = rule.tints[floor(random() * rule.tints.length)]!
        const info = this.info(x, z)
        if (chance > rule.on(info) || info.river < 11 || this.lineAt('rail', x, z) < 7 || this.water(x, z)) continue
        if (info.site && info.siteD < info.site.r * 1.05 + (solid?.[1] ?? 0) * size) continue
        if (solid && spots.some(s => hypot(s.x - x, s.z - z) < 17 + solid[1] * size)) continue
        const count = rule.herd ? floor(lerp(rule.herd[0], rule.herd[1] + 0.99, random())) : 1
        for (let k = 0; k < count; k++) {
          const a = random() * TAU, q = k ? 2 + random() * 2.6 * Math.sqrt(count) : 0, tx = x + cos(a) * q, tz = z + sin(a) * q
          things.push({ kind: rule.kind, x: tx, y: this.height(tx, tz), z: tz, turn: random() * TAU, size, tint: rule.herd ? rule.tints[floor(random() * rule.tints.length)]! : tint })
        }
      }
    })
    if (this.chunks.size > 700) for (const k of [...this.chunks.keys()].slice(0, 250)) this.chunks.delete(k)
    this.chunks.set(key, things)
    return things
  }
  /** The buildings of a landmark. */
  build(site: Site): Thing[] {
    const key = `${site.x},${site.z}`, old = this.built.get(key)
    if (old) return old
    const things: Thing[] = [], c = cos(site.turn), s = sin(site.turn)
    LAYOUTS[site.kind.layout]?.((kind, dx, dz, turn = 0, size = 1, tint = '#ffffff', up = 0) => {
      const x = site.x + dx * c - dz * s, z = site.z + dx * s + dz * c
      things.push({ kind, x, y: this.height(x, z) + up, z, turn: turn + site.turn, size, tint })
    }, mulberry32(site.key), site)
    this.built.set(key, things)
    return things
  }
  /** Every thing within `r` metres or so: whole chunks and whole landmarks. */
  around(x: number, z: number, r: number) {
    const found: Thing[] = []
    for (const [i, j] of squares(x, z, r, CHUNK)) found.push(...this.chunk(i, j))
    for (const [i, j] of squares(x, z, r + 130, SITE)) { const s = this.site(i, j); if (s) found.push(...this.build(s)) }
    return found
  }

  private near: Near = nowhere()
  /**
   * The lowest the basket can be here without it, the ropes or the envelope touching anything. The envelope is wide but starts
   * 8 m up, so it only minds tall things. `near` remembers what's nearby, so give anything that isn't your balloon one of its own.
   */
  clear(x: number, z: number, near = this.near) {
    if (hypot(near.x - x, near.z - z) > 60) { near.x = x; near.z = z; near.list = this.around(x, z, 100).filter(t => SOLID[t.kind] && hypot(t.x - x, t.z - z) < 130) }
    let low = -Infinity
    for (const t of near.list) {
      const dx = t.x - x, dz = t.z - z
      if (dx > 40 || dx < -40 || dz > 40 || dz < -40) continue
      const [tall, wide] = SOLID[t.kind]!, gap = hypot(dx, dz) - wide * t.size, top = t.y + tall * t.size
      if (gap < 2.5) low = max(low, top + 1); else if (gap < 11) low = max(low, top - 8)
    }
    return low
  }
}

/** Metres across a line's bends, so whole multiples of its gap are the lines themselves. */
export function across(line: Line, x: number, z: number) {
  const u = x * cos(line.angle) + z * sin(line.angle)
  return z * cos(line.angle) - x * sin(line.angle) - wander(line, u)
}
const wander = (line: Line, u: number) => line.bends.reduce((v, [amp, length], i) => v + amp * sin(u * TAU / length + i * 2.1), 0)
/** The point `u` metres along the nth line, and the way it's heading. */
export function along(line: Line, n: number, u: number) {
  const at = (u: number) => { const v = n * line.gap + wander(line, u); return [u * cos(line.angle) - v * sin(line.angle), u * sin(line.angle) + v * cos(line.angle)] as const }
  const [x, z] = at(u), [x2, z2] = at(u + 1)
  return { x, z, heading: atan2(z2 - z, x2 - x) }
}
/** The wobble in the field edges, in the range -1 to 1 or so. */
const bend = (x: number, z: number) => [0.65 * sin(x * 0.0061 + z * 0.0042 + 1.3) + 0.35 * sin(z * 0.0131 - x * 0.0057), 0.65 * sin(z * 0.0067 - x * 0.0039 + 4.1) + 0.35 * sin(x * 0.0123 + z * 0.0049 + 2)] as const
/** How far a lake's edge is from its middle, in this direction. */
function shore(s: Site, x: number, z: number) {
  const a = atan2(z - s.z, x - s.x)
  return s.r * (0.84 + 0.09 * sin(3 * a + s.turn) + 0.05 * sin(5 * a + 1 + s.turn))
}
function squares(x: number, z: number, r: number, size: number) {
  const list: [number, number][] = []
  for (let i = floor((x - r) / size); i <= floor((x + r) / size); i++) for (let j = floor((z - r) / size); j <= floor((z + r) / size); j++) list.push([i, j])
  return list
}

const f = (v: number) => { const s = v.toFixed(8); return s.includes('.') ? s : `${s}.0` }
const waves = (name: string, list: Location['hills']) => `float ${name}(vec2 p) { return ${list.map(w => `${f(w.amp)} * sin(dot(p, vec2(${f(w.kx)}, ${f(w.kz)})) + ${f(w.phase)})`).join(' + ')}; }`
const line = (name: string, l?: Line) => (l
  ? `float ${name}(vec2 p) { float u = dot(p, vec2(${f(cos(l.angle))}, ${f(sin(l.angle))})), v = dot(p, vec2(${f(-sin(l.angle))}, ${f(cos(l.angle))}));
    v -= ${l.bends.map(([amp, length], i) => `${f(amp)} * sin(u * ${f(TAU / length)} + ${f(i * 2.1)})`).join(' + ')}; return abs(v - round(v / ${f(l.gap)}) * ${f(l.gap)}); }`
  : `float ${name}(vec2 p) { return 9999.0; }`)
/** How many landmarks the shaders know about: a square this many across, with the camera in the middle one. */
export const KNOWN = 9
/** All of the above in GLSL, for one location. `p` is a place in the world. */
export const terrain = (l: Location) => /* glsl */`
uniform vec4 uSites[${KNOWN * KNOWN}], uLevels[${KNOWN * KNOWN}];
uniform ivec2 uFirst;
float hash(ivec2 i, uint seed) {
  uint h = uint(i.x) * 374761393u ^ uint(i.y) * 668265263u ^ seed;
  h = (h ^ (h >> 13)) * 1274126177u;
  return float(h ^ (h >> 16)) / 4294967295.0;
}
${waves('hills', l.hills)}
${waves('zones', l.zones)}
${line('river', l.river)}
${line('lane', l.lane)}
${line('track', l.track)}
${line('rail', l.rail)}
${l.relief}
/** The nearest landmark: x and z from here to it, its size and what it does to the ground. */
int siteAt(vec2 p) { ivec2 i = ivec2(floor(p / ${f(SITE)})) - uFirst; return i.x < 0 || i.y < 0 || i.x >= ${KNOWN} || i.y >= ${KNOWN} ? -1 : i.y * ${KNOWN} + i.x; }
float shore(vec2 d, float r, float turn) { float a = atan(d.y, d.x); return r * (0.84 + 0.09 * sin(3.0 * a + turn) + 0.05 * sin(5.0 * a + 1.0 + turn)); }
float height(vec2 p) {
  int i = siteAt(p);
  vec4 s = i < 0 ? vec4(1e5, 1e5, 1.0, 0.0) : uSites[i], l = i < 0 ? vec4(0.0) : uLevels[i];
  vec2 away = p - s.xy;
  float d = min(length(away), 9999.0), h = relief(hills(p), p, d), r = s.z;
  if (d > r * 2.2 + 30.0) return h;
  if (s.w == 2.0) return h + 24.0 * (1.0 - smoothstep(0.0, r * 2.2, d));
  h = mix(h, l.x, 1.0 - smoothstep(r * 0.9, r * 1.9 + 30.0, d));
  if (s.w == 1.0) h += -1.2 * (1.0 - smoothstep(-6.0, 5.0, d - shore(away, r, l.y))) + 2.6 * (1.0 - smoothstep(13.0, 21.0, d));
  return h;
}
vec2 slopeAt(vec2 p, float e) { return vec2(height(p + vec2(e, 0.0)) - height(p - vec2(e, 0.0)), height(p + vec2(0.0, e)) - height(p - vec2(0.0, e))) / (2.0 * e); }
/** The field at a point: metres to its edge, and its number, whose hashes choose the crop and the way its rows run. */
float fieldAt(vec2 p, out ivec2 id) {
  vec2 w = vec2(0.65 * sin(p.x * 0.0061 + p.y * 0.0042 + 1.3) + 0.35 * sin(p.y * 0.0131 - p.x * 0.0057), 0.65 * sin(p.y * 0.0067 - p.x * 0.0039 + 4.1) + 0.35 * sin(p.x * 0.0123 + p.y * 0.0049 + 2.0));
  vec2 q = (p + w * ${f(l.warp)}) / ${f(l.cell)}, f = fract(q);
  ivec2 i = ivec2(floor(q));
  float d1 = 9.0, d2 = 9.0;
  for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) {
    ivec2 n = i + ivec2(x, y);
    vec2 c = vec2(float(x), float(y)) + 0.5 + (vec2(hash(n, 11u), hash(n, 12u)) - 0.5) * 0.55 - f;
    float d = max(abs(c.x), abs(c.y) * 1.25);
    if (d < d1) { d2 = d1; d1 = d; id = n; } else d2 = min(d2, d);
  }
  return (d2 - d1) * ${f(l.cell * 0.5)};
}`
