import { BufferGeometry, CustomBlending, DoubleSide, DstColorFactor, DynamicDrawUsage, EqualStencilFunc, Group, IncrementStencilOp, InstancedBufferAttribute, InstancedBufferGeometry, KeepStencilOp, Mesh, ShaderMaterial, Vector2, Vector3, ZeroFactor } from 'three'
import type { Location } from '../sim/Locations.ts'
import { CHUNK, SITE } from '../sim/World.ts'
import type { Thing, World } from '../sim/World.ts'
import { AIR, land, shared } from './Paint.ts'
import { LIVELY, MODELS } from './Models.ts'
import type { Model } from './Models.ts'
import { rgb } from './Palette.ts'
import type { RGB } from './Palette.ts'

/** Shadows end here, and simpler models start here, in metres. */
const SHADOWS = 1100, SIMPLE = 300
const { hypot, floor, atan2, abs, PI } = Math

/** How animals and people take to a balloon: whether they turn to look, how far they run, and how much they jump about. */
const NATURE: Record<string, [look: number, flee: number, jump: number]> = {
  person: [1, 0, 0], child: [1, 0, 0.22], dog: [1, 0, 0.18], sheep: [0, 17, 0], goat: [0.5, 9, 0], cow: [0.7, 4, 0], horse: [0, 26, 0], camel: [0.7, 3, 0], donkey: [0.7, 3, 0],
  goose: [0.6, 8, 0], duck: [0, 9, 0], pigeon: [0, 12, 0], cat: [1, 0, 0],
}
/** Where a corner of a thing is, relative to the camera's spot on the ground. */
const BODY = /* glsl */`
uniform vec2 uBase; uniform float uReach, uSway, uShy; uniform vec3 uNature;
attribute vec3 paint; attribute float stuff;
attribute vec4 spot, look;
#ifdef ACT
attribute vec4 act;
#endif
vec2 spun(vec2 v, vec2 way) { return vec2(v.x * way.x - v.y * way.y, v.x * way.y + v.y * way.x); }
vec3 body(out vec3 n, out float foot) {
  vec3 p = position; n = normal;
  float seed = fract(spot.x * 0.137 + spot.z * 0.071) * 6.2832, size = look.w;
  vec2 at = spot.xz + uBase, way = vec2(cos(spot.w), sin(spot.w));
  foot = spot.y;
  float notice = 0.0;
  #ifdef ALIVE
    vec2 to = uLamp.xz - at;
    float d = length(to), high = uLamp.y - foot;
    notice = (1.0 - smoothstep(70.0, 190.0, length(vec3(to, high)))) * uNature.x;
    float scare = (1.0 - smoothstep(9.0, 46.0, d)) * (1.0 - smoothstep(12.0, 55.0, high)) * uShy * uNature.y;
    vec2 away = -to / max(d, 0.1);
    at += away * scare;
    float idle = 0.5 * sin(uTime * 0.13 + seed * 3.0);
    way = spun(way, vec2(cos(idle), sin(idle)));
    way = normalize(mix(way, -away, notice * 0.96) + away * min(1.0, scare * 0.4));
    foot = height(at + uOrigin) + uNature.z * notice * abs(sin(uTime * 5.0 + seed)) + min(1.0, scare) * 0.12 * abs(sin(uTime * 9.0 + seed));
  #endif
  #ifdef ACT
    if (act.x == 1.0) {
      float a = notice * (2.5 + 0.38 * sin(uTime * 6.5 + seed)), c = cos(a), s = sin(a);
      vec3 q = p - act.yzw; p = act.yzw + vec3(q.x, q.y * c + q.z * s, q.z * c - q.y * s);
    } else if (act.x == 2.0) {
      float a = uTime * 0.55 + seed, c = cos(a), s = sin(a);
      vec3 q = p - act.yzw; p = act.yzw + vec3(q.x, q.y * c - q.z * s, q.y * s + q.z * c); n = vec3(n.x, n.y * c - n.z * s, n.y * s + n.z * c);
    } else if (act.x == 3.0) {
      float a = 0.15 + 0.62 * sin(uTime * 8.0 + seed) * step(0.0, sin(uTime * 0.7 + seed * 2.0) + 0.5);
      p.y += abs(p.z) * a;
    } else if (act.x == 4.0) {
      p.z += (0.1 + p.x * 0.09) * sin(p.x * 2.3 - uTime * 5.0 + seed); p.x += p.y > 9.0 ? 0.6 * sin(uTime * 0.9 + seed) : 0.0;
    }
  #endif
  #ifdef WINDY
    way = uWind;
  #endif
  size *= 1.0 - smoothstep(uReach * 0.88, uReach, length(at));
  p *= size; p.xz = spun(p.xz, way); n.xz = spun(n.xz, way);
  p.xz += uWind * uSway * p.y * p.y * (0.6 + 0.4 * sin(uTime * 1.3 + seed + p.x * 0.3));
  return vec3(at.x + p.x, foot + p.y, at.y + p.z);
}`
const DARKEN = {
  transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: DstColorFactor, blendDst: ZeroFactor,
  // Each bit of ground is darkened once, however many shadows fall on it.
  stencilWrite: true, stencilRef: 0, stencilFunc: EqualStencilFunc, stencilZPass: IncrementStencilOp, stencilFail: KeepStencilOp, stencilZFail: KeepStencilOp,
} as const
/** Flattens a point along the sun's rays onto the land. `foot` is the ground beneath the thing itself. */
export const CAST = /* glsl */`
varying float vFade;
void flatten(vec3 at, float foot) {
  vec3 sun = uSunDirection;
  float low = max(sun.y, 0.10);
  at.xz -= sun.xz / low * max(at.y - foot, 0.0);
  float ground = height(at.xz + uOrigin), first = ground;
  at.y = ground + 0.06;
  vec3 rel = at - cameraPosition;
  vec2 l = lost(rel);
  vFade = (1.0 - l.x) * (1.0 - l.y) * (1.0 - smoothstep(${(SHADOWS * 0.75).toFixed(1)}, ${SHADOWS.toFixed(1)}, length(rel.xz)));
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  // The land is drawn in flat triangles, so lift the shadow off it by more the further away it is.
  gl_Position.z -= gl_Position.w * 0.00002 + 0.35 * clamp(length(rel) / 200.0, 0.1, 4.0) * 0.02;
}`
const SHADOW = 'uniform vec3 uLight, uShade; uniform float uSun; varying float vFade; void main() { gl_FragColor = vec4(mix(vec3(1.0), uShade / mix(uShade, uLight * 1.06, 0.72), vFade * uSun * 0.92), 1.0); }'
export const shadowMaterial = (vertexShader: string, extra: Record<string, { value: unknown }> = {}, defines: Record<string, string> = {}) =>
  new ShaderMaterial({ uniforms: { ...shared, ...extra }, defines, vertexShader, fragmentShader: SHADOW, ...DARKEN })

const colours = new Map<string, RGB>()
export const tone = (hex: string) => { let c = colours.get(hex); if (!c) colours.set(hex, c = rgb(hex)); return c }

/** Many copies of one shape, with a shadow each. */
class Batch {
  readonly root = new Group()
  count = 0
  /** How many of them are near enough for a shadow. They come first. */
  shaded = 0
  private g = new InstancedBufferGeometry()
  private under?: InstancedBufferGeometry
  private spot!: InstancedBufferAttribute
  private look!: InstancedBufferAttribute
  private made: { dispose(): void }[] = []
  private mesh: Mesh
  private dark?: Mesh
  constructor(shape: BufferGeometry, shader: string, base: Vector2, o: { reach: number; alive?: boolean; windy?: boolean; sway?: number; nature?: readonly number[]; shadow: boolean; shy: { value: number } }) {
    const defines: Record<string, string> = {}
    if (o.alive) defines.ALIVE = ''
    if (o.windy) defines.WINDY = ''
    if (shape.attributes.act) defines.ACT = ''
    const extra = { uBase: { value: base }, uReach: { value: o.reach }, uSway: { value: o.sway ?? 0 }, uNature: { value: new Vector3(...(o.nature ?? [0, 0, 0])) }, uShy: o.shy }
    const material = new ShaderMaterial({
      uniforms: { ...shared, ...extra }, defines, side: DoubleSide,
      vertexShader: `${AIR}${shader}${BODY}
        varying vec3 vColour;
        void main() {
          vec3 n, c; float foot;
          vec3 at = body(n, foot), rel = at - cameraPosition;
          if (dot(n, rel) > 0.0) n = -n;
          float kind = floor(stuff), chance = fract(stuff), own = fract(spot.x * 0.317 + spot.z * 0.193);
          c = kind == 1.0 ? paint * look.rgb : kind == 3.0 ? paint * mix(vec3(0.45, 0.29, 0.21), vec3(0.93, 0.74, 0.60), own) : paint;
          c = lit(c, n, rel, 1.0);
          if (kind == 2.0) c = mix(c, vec3(1.0, 0.77, 0.42), uNight * step(chance * 0.7 + own * 0.45, 0.62));
          vColour = air(c, rel);
          gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
        }`,
      fragmentShader: 'varying vec3 vColour; void main() { gl_FragColor = vec4(vColour, 1.0); }',
    })
    for (const [k, a] of Object.entries(shape.attributes)) this.g.setAttribute(k, a)
    this.mesh = new Mesh(this.g, material); this.mesh.renderOrder = 1; this.mesh.frustumCulled = false
    this.root.add(this.mesh); this.made.push(shape, this.g, material)
    if (o.shadow) {
      this.under = new InstancedBufferGeometry()
      for (const [k, a] of Object.entries(shape.attributes)) this.under.setAttribute(k, a)
      const dark = shadowMaterial(`${AIR}${shader}${BODY}${CAST} void main() { vec3 n; float foot; vec3 at = body(n, foot); flatten(at, foot); }`, extra, defines)
      this.dark = new Mesh(this.under, dark); this.dark.renderOrder = 3; this.dark.frustumCulled = false
      this.root.add(this.dark); this.made.push(this.under, dark)
    }
    this.room(16)
  }
  private room(n: number) {
    const grow = (old?: InstancedBufferAttribute) => { const a = new Float32Array(n * 4); if (old) a.set(old.array); return new InstancedBufferAttribute(a, 4).setUsage(DynamicDrawUsage) }
    this.spot = grow(this.spot); this.look = grow(this.look)
    for (const g of [this.g, this.under]) if (g) { g.dispose(); g.setAttribute('spot', this.spot); g.setAttribute('look', this.look) }
  }
  add(x: number, y: number, z: number, turn: number, size: number, tint: string) {
    if (this.count * 4 >= this.spot.array.length) this.room(this.count * 2)
    const i = this.count++ * 4, s = this.spot.array, l = this.look.array, c = tone(tint)
    s[i] = x; s[i + 1] = y; s[i + 2] = z; s[i + 3] = turn; l[i] = c[0]; l[i + 1] = c[1]; l[i + 2] = c[2]; l[i + 3] = size
  }
  done() {
    this.g.instanceCount = this.count; this.mesh.visible = this.count > 0
    if (this.dark) { this.under!.instanceCount = this.shaded; this.dark.visible = this.shaded > 0 && shared.uSun.value > 0.02 }
    for (const a of [this.spot, this.look]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.count * 4); a.needsUpdate = true }
  }
  dispose() { for (const m of this.made) m.dispose() }
}

/** A set of batches filled together: one for what stays put, and another for what moves. */
class Troupe {
  readonly root = new Group()
  readonly base = new Vector2()
  /** How shy the animals are: 0 once you've landed. */
  readonly shy: { value: number }
  private batches = new Map<string, Batch>()
  private from = new Vector2()
  private shader: string
  private own: boolean
  /** `own` is for things that already know their height and heading. */
  constructor(location: Location, shy: { value: number }, own = false) { this.shader = land(location); this.shy = shy; this.own = own }
  start(x: number, z: number) { this.from.set(x, z); for (const b of this.batches.values()) b.count = b.shaded = 0 }
  add(kind: string, far: boolean, x: number, y: number, z: number, turn: number, size: number, tint: string, shaded: boolean) {
    const model: Model | undefined = MODELS[kind] ?? LIVELY[kind]
    if (!model) return
    const simple = far && !!model.far, key = simple ? `${kind} far` : kind
    let b = this.batches.get(key)
    if (!b) {
      const nature = this.own ? undefined : NATURE[kind]
      b = new Batch(simple ? model.far!() : model.near(), this.shader, this.base, {
        reach: reach(kind), alive: !!nature, nature, windy: kind === 'flag' || kind === 'kite', sway: kind === 'palm' ? 0.006 : kind === 'poplar' || kind === 'cypress' ? 0.0025 : kind === 'tree' ? 0.002 : 0, shadow: model.shadow !== false, shy: this.shy,
      })
      this.batches.set(key, b); this.root.add(b.root)
    }
    b.add(x - this.from.x, y, z - this.from.y, turn, size, tint)
    if (shaded) b.shaded = b.count
  }
  done() { for (const b of this.batches.values()) b.done() }
  /** Everything is drawn from the camera's spot on the ground. */
  place(x: number, z: number) { this.base.set(this.from.x - x, this.from.y - z) }
  dispose() { for (const b of this.batches.values()) b.dispose() }
}
const reach = (kind: string) => (LIVELY[kind] && !MODELS[kind] ? 650 : ['bush', 'bale', 'hive'].includes(kind) ? 700 : ['tree', 'olive', 'palm', 'poplar', 'cypress', 'chimney'].includes(kind) ? 2300 : 3600)

/** Everything on the land, a chunk at a time, nearest first. */
export class Things {
  readonly root = new Group()
  readonly shy = { value: 1 }
  /** Things that move: filled again on every frame. */
  readonly movers: Troupe
  /** Houses with smoke coming out of them. */
  smoking: Thing[] = []
  private still: Troupe
  private chunks = new Map<string, { x: number; z: number; list: Thing[] }>()
  private last = { x: Infinity, z: 0, yaw: 0, half: 0 }
  private world: World
  private stale = true
  constructor(world: World) {
    this.world = world
    this.still = new Troupe(world.location, this.shy); this.movers = new Troupe(world.location, this.shy, true)
    this.root.add(this.still.root, this.movers.root)
  }
  /** Works out what's near (x, z), for up to `budget` milliseconds. Returns false while there's more to do. */
  private gather(x: number, z: number, budget: number) {
    const start = performance.now(), wanted: [d: number, key: string, i: number, j: number, size: number][] = []
    for (const [size, far] of [[SITE, 3700], [CHUNK, 2350]] as const) {
      const n = Math.ceil(far / size), ix = floor(x / size), iz = floor(z / size)
      for (let i = ix - n; i <= ix + n; i++) for (let j = iz - n; j <= iz + n; j++) {
        const d = hypot((i + 0.5) * size - x, (j + 0.5) * size - z) - size * 0.5
        if (d < far && !this.chunks.has(`${size} ${i},${j}`)) wanted.push([d, `${size} ${i},${j}`, i, j, size])
      }
    }
    if (!wanted.length) return true
    wanted.sort((a, b) => a[0] - b[0])
    for (const [, key, i, j, size] of wanted) {
      const site = size === SITE ? this.world.site(i, j) : undefined
      this.chunks.set(key, { x: site?.x ?? (i + 0.5) * size, z: site?.z ?? (j + 0.5) * size, list: size === SITE ? (site ? this.world.build(site) : []) : this.world.chunk(i, j) })
      this.stale = true
      if (performance.now() - start > budget) return false
    }
    return true
  }
  /** `half` is half the width of the view, as an angle. */
  update(x: number, z: number, yaw: number, half: number, budget: number) {
    const done = this.gather(x, z, budget), l = this.last
    if (this.stale || hypot(x - l.x, z - l.z) > 25 || abs(atan2(Math.sin(yaw - l.yaw), Math.cos(yaw - l.yaw))) > 0.12 || abs(half - l.half) > 0.05) this.fill(x, z, yaw, half)
    this.still.place(x, z)
    return done
  }
  private fill(x: number, z: number, yaw: number, half: number) {
    this.last = { x, z, yaw, half }; this.stale = false; this.smoking = []
    this.still.start(x, z)
    const near: { d: number; list: Thing[] }[] = [], edge = Math.cos(Math.min(PI, half + 0.32)), wx = Math.cos(yaw), wz = Math.sin(yaw)
    for (const [key, c] of this.chunks) {
      const d = hypot(c.x - x, c.z - z)
      if (d > 5200) { this.chunks.delete(key); continue }
      near.push({ d, list: c.list })
    }
    near.sort((a, b) => a.d - b.d)
    for (const { d: middle, list } of near) for (const t of list) {
      const dx = t.x - x, dz = t.z - z, d = hypot(dx, dz)
      if (d > reach(t.kind)) continue
      if (t.kind === 'house' && d < 900 && this.smoking.length < 26 && t.size > 1.02) this.smoking.push(t)
      // Leave out what's behind the camera, but not if its shadow might reach into view.
      if (d > 170 && (dx * wx + dz * wz) / d < edge) continue
      this.still.add(t.kind, d > SIMPLE, t.x, t.y, t.z, t.turn, t.size, t.tint, middle < SHADOWS)
    }
    this.still.done()
  }
  dispose() { this.still.dispose(); this.movers.dispose() }
}

/** For the few solid things that aren't on the land: your basket, and what's in it. */
export const solidMaterial = () => new ShaderMaterial({
  uniforms: shared, side: DoubleSide,
  vertexShader: `${AIR} attribute vec3 paint; attribute float stuff; varying vec3 vColour;
    void main() {
      vec3 at = (modelMatrix * vec4(position, 1.0)).xyz, rel = at - cameraPosition, n = normalize(mat3(modelMatrix) * normal);
      if (dot(n, rel) > 0.0) n = -n;
      vec3 c = lit(paint, n, rel, 1.0) + paint * vec3(1.0, 0.6, 0.25) * uLamp.w * 0.4 * max(n.y, 0.0);
      vColour = air(c, rel); gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
    }`,
  fragmentShader: 'varying vec3 vColour; void main() { gl_FragColor = vec4(vColour, 1.0); }',
})
