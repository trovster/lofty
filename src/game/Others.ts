import { BufferGeometry, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial } from 'three'
import type { Balloon } from '../sim/Balloon.ts'
import { lerp, mulberry32, smooth } from '../sim/Noise.ts'
import type { Wind } from '../sim/Wind.ts'
import { nowhere } from '../sim/World.ts'
import type { Near, World } from '../sim/World.ts'
import { MIDDLE, R, CLOTH, envelope } from './BalloonView.ts'
import { AIR, shared } from './Paint.ts'
import { PATTERNS, atlas, profile, rise } from './Patterns.ts'

const { cos, sin, hypot, PI, max } = Math
/** They live within this many metres of you, and come round again on the other side. */
const NEARBY = 2600, FLOCK = 1500

interface Other { x: number; y: number; z: number; vx: number; vz: number; up: number; pattern: number; size: number; next: number; burn: number; until: number; turn: number; lights: number; near: Near }

/** The other balloons: they go where the wind takes them, and settle and light up in the evening. */
export class Others {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>
  readonly list: Other[] = []
  private spot: InstancedBufferAttribute
  private look: InstancedBufferAttribute
  private world: World
  private wind: Wind
  private random: () => number
  private time = 0

  constructor(world: World, wind: Wind, you: Balloon, seed: number) {
    this.world = world; this.wind = wind
    const random = this.random = mulberry32(seed ^ 0x77a1), count = world.location.others, spread = count > 20 ? FLOCK : NEARBY
    for (let i = 0; i < count; i++) {
      const a = random() * PI * 2, d = lerp(130, spread * 0.9, Math.sqrt((i + 0.4) / count)), x = you.x + cos(a) * d, z = you.z + sin(a) * d, up = lerp(35, 330, random())
      this.list.push({ x, z, up, y: world.height(x, z) + up, vx: 0, vz: 0, pattern: Math.floor(random() * (PATTERNS.length - 1)), size: lerp(0.85, 1.15, random()), next: random() * 60, burn: 0, until: 0, turn: random() * 6.3, lights: random(), near: nowhere() })
    }
    const shape = this.shape(), g = new InstancedBufferGeometry()
    for (const [k, a] of Object.entries(shape.attributes)) g.setAttribute(k, a)
    g.setIndex(shape.index); g.instanceCount = count
    this.spot = new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage); this.look = new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage)
    g.setAttribute('spot', this.spot); g.setAttribute('look', this.look)
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: { ...shared, uPatterns: { value: atlas() } }, side: DoubleSide,
      vertexShader: `attribute vec4 spot, look; varying vec2 vUv, vLook; varying vec3 vRel, vN; varying float vH;
        void main() {
          float c = cos(look.z), s = sin(look.z);
          vec3 p = position * spot.w, n = normal; p.xz = mat2(c, s, -s, c) * p.xz; n.xz = mat2(c, s, -s, c) * n.xz;
          vUv = uv; vLook = look.xy; vN = n; vH = position.y / ${R.toFixed(1)};
          vec3 at = spot.xyz + p; vRel = at - cameraPosition; gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
        }`,
      fragmentShader: `${AIR}${CLOTH} uniform sampler2D uPatterns; varying vec2 vUv, vLook; varying vec3 vRel, vN; varying float vH;
        void main() {
          vec3 n = normalize(vN), c; float inside = gl_FrontFacing ? 0.0 : 1.0;
          if (dot(n, vRel) > 0.0) n = -n;
          if (vUv.y > 1.0) c = lit(vec3(0.54, 0.35, 0.20), n, vRel, 1.0);
          else {
            // Stay inside this pattern's part of the sheet, so its neighbours don't bleed in at the edges.
            vec2 uv = vec2(clamp(vUv.x / 24.0, 0.008, 0.992), clamp(vUv.y, 0.012, 0.988)), tile = vec2(mod(vLook.x, 4.0), floor(vLook.x / 4.0));
            c = cloth(texture2D(uPatterns, (tile + uv) / vec2(4.0, 3.0)).rgb, vUv.x, vH, n, vRel, inside, vLook.y, fwidth(vUv.x));
          }
          gl_FragColor = vec4(air(c, vRel), 1.0);
        }`,
    }))
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.visible = count > 0
    shape.dispose()
  }
  /** One simple shape: an envelope, four ropes and a basket. The basket's `uv` is below the mouth. */
  private shape() {
    const e = envelope(18, 2), p = [...e.attributes.position!.array], n = [...e.attributes.normal!.array], uv = [...e.attributes.uv!.array], index = [...e.index!.array]
    const quad = (...c: [number, number, number][]) => { const i = p.length / 3, [a, b, d] = c as number[][] as [number[], number[], number[]], u = b.map((v, k) => v - a[k]!), w = d.map((v, k) => v - a[k]!), m = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], l = hypot(...m) || 1; for (const q of c) { p.push(...q); n.push(m[0]! / l, m[1]! / l, m[2]! / l); uv.push(0, 2) } index.push(i, i + 1, i + 2, i, i + 2, i + 3) }
    const b = 1, y0 = -MIDDLE, y1 = -MIDDLE + 1.5, mouth = R * rise(1), neck = R * profile(1) * 0.8
    for (let i = 0; i < 4; i++) {
      const a = i * PI / 2 + PI / 4, c = a + PI / 2, k = b * 1.35
      quad([cos(a) * k, y0, sin(a) * k], [cos(c) * k, y0, sin(c) * k], [cos(c) * k, y1, sin(c) * k], [cos(a) * k, y1, sin(a) * k])
      quad([cos(a) * k, y1, sin(a) * k], [cos(a) * k + 0.1, y1, sin(a) * k], [cos(a) * neck + 0.1, mouth, sin(a) * neck], [cos(a) * neck, mouth, sin(a) * neck])
    }
    quad([1, y1 - 0.3, 1], [1, y1 - 0.3, -1], [-1, y1 - 0.3, -1], [-1, y1 - 0.3, 1])
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setAttribute('normal', new Float32BufferAttribute(n, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(index); e.dispose()
    return g
  }
  /** (x, z) is the camera's spot on the ground. `evening` is 0 by day to 1 after sunset. */
  update(you: Balloon, x: number, z: number, evening: number, dt: number) {
    this.time += dt
    const { world, wind, random } = this, s = this.spot.array, l = this.look.array, range = this.list.length > 20 ? FLOCK : NEARBY
    this.list.forEach((o, i) => {
      // One by one, as it gets dark, they come down and stay down.
      const down = smooth(0.25 + o.lights * 0.4, 0.5 + o.lights * 0.45, evening), resting = down > 0.5
      if (this.time > o.next && !resting) { o.next = this.time + 25 + random() * 60; o.up = lerp(30, 340, random()) }
      const ground = world.height(o.x, o.z), up = o.y - ground, [wx, wz] = wind.at(up), hold = resting && up < 6 ? 0 : 1
      o.vx += (wx * hold - o.vx) * Math.min(1, dt / 4); o.vz += (wz * hold - o.vz) * Math.min(1, dt / 4)
      o.x += o.vx * dt; o.z += o.vz * dt
      const dx = o.x - you.x, dz = o.z - you.z, d = hypot(dx, dz)
      if (d > range) { o.x -= dx * 1.94; o.z -= dz * 1.94; o.y = world.height(o.x, o.z) + (resting ? 0 : up) }
      // They keep out of your way.
      if (d < 60 && Math.abs(o.y - you.y) < 40) { o.x += dx / max(d, 1) * dt * 5; o.z += dz / max(d, 1) * dt * 5; if (!resting) o.up = max(o.up, you.up + 55) }
      const goal = resting ? max(ground, world.clear(o.x, o.z, o.near)) : max(ground + o.up, world.clear(o.x, o.z, o.near) + 6), climb = Math.max(-1.7, Math.min(2.4, (goal - o.y) * 0.12))
      o.y = max(ground, o.y + climb * dt)
      if (this.time > o.until) o.until = this.time + (climb > 0.4 ? 2.5 : 5 + random() * 9) + random() * 3
      const on = resting ? 0.55 + 0.45 * smooth(0.2, 0.9, sin(this.time * 0.5 + o.lights * 40)) : (o.until - this.time) % 7 < (climb > 0.4 ? 3 : 1.3) ? 1 : 0
      o.burn += (on * (resting ? smooth(0.5, 1, down) : 1) - o.burn) * Math.min(1, dt * 5)
      const n = i * 4
      s[n] = o.x - x; s[n + 1] = o.y + MIDDLE * o.size; s[n + 2] = o.z - z; s[n + 3] = o.size
      l[n] = o.pattern; l[n + 1] = o.burn; l[n + 2] = o.turn
    })
    this.spot.needsUpdate = this.look.needsUpdate = true
  }
  dispose() { (this.mesh.material.uniforms.uPatterns!.value as { dispose(): void }).dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose() }
}
