import { DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial } from 'three'
import type { Balloon } from '../sim/Balloon.ts'
import { hash, smooth } from '../sim/Noise.ts'
import type { Wind } from '../sim/Wind.ts'
import { AIR, shared } from './Paint.ts'
import type { Things } from './Things.ts'

const PUFFS = 7, SEEDS = 60, CLOUDS = 26, MOST = 26 * PUFFS + SEEDS + CLOUDS
const { cos, sin } = Math

/** Soft things that show the wind: smoke in the first layer, seeds in the second, and wisps of cloud in the top one. */
export class Wisps {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>
  private spot = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage)
  /** How wide for its height, how solid, and what it is: 0 smoke, 1 a seed, 2 cloud. */
  private look = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage)
  constructor() {
    const g = new InstancedBufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('spot', this.spot); g.setAttribute('look', this.look)
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: shared, transparent: true, depthWrite: false,
      vertexShader: `${AIR} attribute vec4 spot, look; varying vec2 vAt, vLook; varying vec3 vColour; varying float vSeed; uniform vec3 uCloud, uUnder;
        void main() {
          vAt = position.xy; vLook = look.yz; vSeed = look.w;
          vec4 c = viewMatrix * vec4(spot.xyz, 1.0);
          vec3 rel = spot.xyz - cameraPosition;
          vColour = air(look.z == 2.0 ? mix(uUnder, uCloud, 0.75) : look.z == 1.0 ? uLight * 1.05 : mix(uShade, uLight, 0.65) * vec3(0.93, 0.93, 0.95), rel);
          c.xy += position.xy * vec2(look.x, 1.0) * spot.w;
          gl_Position = projectionMatrix * c;
        }`,
      fragmentShader: `varying vec2 vAt, vLook; varying vec3 vColour; varying float vSeed;
        float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
        void main() {
          float d = length(vAt), a = max(0.0, 1.0 - d);
          if (vLook.y == 2.0) { vec2 q = vAt * vec2(3.4, 2.2) + vSeed * 50.0; a = smoothstep(0.30, 0.95, noise(q) * 0.6 + noise(q * 2.3) * 0.4 + 0.45 - d * 0.9) * (1.0 - smoothstep(0.7, 1.0, d)); }
          else if (vLook.y == 0.0) a = smoothstep(0.0, 0.7, a) * (0.7 + 0.3 * noise(vAt * 2.0 + vSeed * 20.0));
          else a = smoothstep(0.0, 0.5, a);
          gl_FragColor = vec4(vColour, a * vLook.x);
        }`,
    }))
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 11
  }
  update(things: Things, wind: Wind, you: Balloon, x: number, z: number, eye: number, time: number) {
    const s = this.spot.array, l = this.look.array
    let n = 0
    const put = (px: number, y: number, pz: number, size: number, wide: number, solid: number, kind: number, seed: number) => {
      if (solid < 0.01 || n >= MOST) return
      const i = n++ * 4
      s[i] = px - x; s[i + 1] = y; s[i + 2] = pz - z; s[i + 3] = size; l[i] = wide; l[i + 1] = solid; l[i + 2] = kind; l[i + 3] = seed
    }
    const [sx, sz] = wind.at(26)
    for (const t of things.smoking) {
      // The chimney is near one end of the ridge.
      const cx = t.x + (cos(t.turn) * 2.9 - sin(t.turn) * 0.6) * t.size, cz = t.z + (sin(t.turn) * 2.9 + cos(t.turn) * 0.6) * t.size, seed = hash(Math.round(t.x), Math.round(t.z), 3)
      for (let i = 0; i < PUFFS; i++) { const age = (time / 9 + i / PUFFS + seed) % 1; put(cx + sx * age * 9, t.y + 7.6 * t.size + age * 11, cz + sz * age * 9, 0.5 + age * 2.6, 1, 0.5 * smooth(0, 0.1, age) * (1 - age) ** 1.3, 0, seed + i) }
    }
    const [bx, bz] = wind.at(120), near = smooth(34, 70, you.up) * (1 - smooth(165, 200, you.up)), wrap = (v: number, by: number) => ((v % by) + by) % by - by / 2
    if (near > 0) for (let i = 0; i < SEEDS; i++) {
      const w = 90, px = wrap(hash(i, 1, 4) * w + time * bx - you.x, w), pz = wrap(hash(i, 2, 4) * w + time * bz - you.z, w), y = wrap(hash(i, 3, 4) * 60 - time * 0.25 - you.y, 60)
      put(you.x + px, you.y + y + Math.sin(time + i) * 0.4, you.z + pz, 0.075, 1, near * 0.85 * (1 - smooth(34, 45, Math.max(Math.abs(px), Math.abs(pz)))), 1, i)
    }
    const [cx, cz] = wind.at(420)
    for (let i = 0; i < CLOUDS; i++) {
      const w = 3600, px = wrap(hash(i, 5, 4) * w + time * cx - you.x, w), pz = wrap(hash(i, 6, 4) * w + time * cz - you.z, w), d = Math.hypot(px, pz), y = 385 + hash(i, 7, 4) * 130
      // Nothing thick right in front of your face.
      put(you.x + px, y, you.z + pz, 26 + hash(i, 8, 4) * 34, 3.4, 0.62 * smooth(70, 260, Math.hypot(d, y - eye)) * (1 - smooth(1350, 1750, d)), 2, i * 0.37)
    }
    const g = this.mesh.geometry
    g.instanceCount = n; this.spot.needsUpdate = this.look.needsUpdate = true
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose() }
}
