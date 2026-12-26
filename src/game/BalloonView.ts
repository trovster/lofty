import { AdditiveBlending, BufferGeometry, CatmullRomCurve3, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, PlaneGeometry, ShaderMaterial, TubeGeometry, Vector3 } from 'three'
import type { Texture } from 'three'
import type { Balloon, Pose } from '../sim/Balloon.ts'
import type { Location } from '../sim/Locations.ts'
import { Build } from './Build.ts'
import type { V3 } from './Build.ts'
import { AIR, land, shared } from './Paint.ts'
import { pattern, profile, rise } from './Patterns.ts'
import { CAST, shadowMaterial, solidMaterial } from './Things.ts'

const { PI, cos, sin, floor, min } = Math, GORES = 24
/** The envelope's radius, and how high its middle is above the ground when the basket is down. */
export const R = 8, MIDDLE = 16.6
const MOUTH = R * rise(1), NECK = R * profile(1), B = R * 0.13, DOWN = -MIDDLE

/** The envelope: 24 puffed panels. `uv` is the panel, counted round, and how far down it is. */
export function envelope(rows: number, sub: number, r = R) {
  const p: number[] = [], uv: number[] = [], index: number[] = [], across = GORES * sub
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= across; j++) {
    const t = i / rows, f = (j % sub) / sub, puff = 1 + 0.05 * sin(PI * f) * sin(PI * min(1, t * 1.05 + 0.02)), a = j / across * PI * 2, q = r * profile(t) * puff
    p.push(cos(a) * q, r * rise(t), sin(a) * q); uv.push(j / sub, t)
    if (i < rows && j < across) { const n = i * (across + 1) + j; index.push(n, n + 1, n + across + 1, n + 1, n + across + 2, n + across + 1) }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals()
  // Join the normals where the last panel meets the first.
  const n = g.attributes.normal!
  for (let i = 0; i <= rows; i++) { const a = i * (across + 1), b = a + across, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; for (const k of [a, b]) n.setXYZ(k, x / l, y / l, z / l) }
  return g
}
/**
 * Coloured cloth with light coming through it: from the sun on the far side, and from the burner inside. `h` is the height above the
 * middle of the envelope in radii, `inside` is whether you're looking at the inside, and `burn` how hard the burner is going.
 */
export const CLOTH = /* glsl */`
vec3 cloth(vec3 c, float gore, float h, vec3 n, vec3 rel, float inside, float burn, float px) {
  float f = abs(fract(gore) - 0.5) * 2.0, seam = smoothstep(1.0 - 0.055 - px, 1.0, f) * (1.0 - smoothstep(0.2, 0.8, px));
  vec3 l = lit(vec3(1.0), n, rel, 1.0);
  // Sun through the cloth from behind, brightest near the edge that faces it.
  float through = max(dot(-n, uSunDirection), 0.0) * uSun;
  vec3 day = c * (l + uGlow * through * 0.55) * (0.90 + 0.10 * (1.0 - f * f));
  float d = 1.0 - smoothstep(-1.35, 1.1, h);
  vec3 warm = c * vec3(1.25, 0.86, 0.52) * burn * (0.16 + 1.25 * d * d);
  day *= 1.0 - 0.42 * inside;
  vec3 v = day * (1.0 - 0.30 * burn * uNight) + warm * mix(0.42, 0.95, uNight);
  return v * (1.0 - seam * mix(0.26, 0.55, burn * uNight));
}`

/** Your balloon. Its place is the middle of the envelope, so the basket swings beneath it. */
export class BalloonView {
  readonly root = new Group()
  /** What's in the way when you look out from the basket. */
  private crew: Mesh
  private basket: Mesh
  private flame: Mesh<ConeGeometry, ShaderMaterial>
  private halo: Mesh<PlaneGeometry, ShaderMaterial>
  private skin = { uPattern: { value: null as Texture | null }, uBurn: { value: 0 } }
  private made: { dispose(): void }[] = []

  constructor(location: Location) {
    const cloth = envelope(48, 7), shader = land(location)
    const front = new Mesh(cloth, new ShaderMaterial({
      uniforms: { ...shared, ...this.skin }, side: DoubleSide,
      vertexShader: `varying vec2 vUv; varying vec3 vRel, vN; varying float vH;
        void main() { vUv = uv; vH = position.y / ${R.toFixed(1)}; vec4 at = modelMatrix * vec4(position, 1.0); vRel = at.xyz - cameraPosition; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * at; }`,
      fragmentShader: `${AIR}${CLOTH} uniform sampler2D uPattern; uniform float uBurn; varying vec2 vUv; varying vec3 vRel, vN; varying float vH;
        void main() {
          vec3 n = normalize(vN); float inside = gl_FrontFacing ? 0.0 : 1.0;
          if (dot(n, vRel) > 0.0) n = -n;
          vec3 c = texture2D(uPattern, vec2(vUv.x / ${GORES}.0, vUv.y)).rgb;
          gl_FragColor = vec4(air(cloth(c, vUv.x, vH, n, vRel, inside, uBurn, fwidth(vUv.x)), vRel), 1.0);
        }`,
    }))
    const skirt = new Mesh(new CylinderGeometry(NECK, NECK * 0.8, R * 0.12, GORES, 1, true).translate(0, MOUTH - R * 0.05, 0), new ShaderMaterial({
      uniforms: { ...shared, ...this.skin }, side: DoubleSide,
      vertexShader: 'varying vec3 vRel, vN; void main() { vec4 at = modelMatrix * vec4(position, 1.0); vRel = at.xyz - cameraPosition; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * at; }',
      fragmentShader: `${AIR} uniform float uBurn; varying vec3 vRel, vN; void main() { vec3 n = normalize(vN); if (dot(n, vRel) > 0.0) n = -n; vec3 c = vec3(0.95, 0.89, 0.77); gl_FragColor = vec4(air(lit(c, n, vRel, 1.0) + c * vec3(1.0, 0.6, 0.25) * uBurn * mix(0.35, 0.8, uNight), vRel), 1.0); }`,
    }))
    const body = this.basket = new Mesh(basket(), solidMaterial()), crew = this.crew = new Mesh(passengers(), solidMaterial())
    this.flame = new Mesh(new ConeGeometry(0.42, 3, 9, 8, true).translate(0, 1.5, 0), new ShaderMaterial({
      uniforms: { ...shared, ...this.skin }, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
      vertexShader: 'uniform float uTime, uBurn; varying float vT; void main() { vT = position.y / 3.0; vec3 p = position; p.y *= 0.25 + 0.75 * uBurn; p.xz *= (0.55 + 0.45 * sin(vT * 3.0 + 0.4)) * uBurn; p.x += sin(uTime * 31.0 + vT * 5.0) * 0.11 * vT; p.z += sin(uTime * 37.0 + vT * 6.0) * 0.11 * vT; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
      fragmentShader: 'uniform float uBurn; varying float vT; void main() { vec3 c = mix(vec3(0.55, 0.75, 1.0), vec3(1.0, 0.74, 0.3), smoothstep(0.0, 0.22, vT)); gl_FragColor = vec4(c * (1.0 - smoothstep(0.35, 1.0, vT)) * smoothstep(0.02, 0.3, uBurn) * 0.85, 1.0); }',
    }))
    this.flame.position.y = MOUTH - 1.7
    this.halo = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
      uniforms: { ...shared, ...this.skin }, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy * 9.0; c.z += 1.4; gl_Position = projectionMatrix * c; }',
      fragmentShader: 'uniform float uBurn, uNight; varying vec2 vUv; void main() { float d = max(0.0, 1.0 - length(vUv)); gl_FragColor = vec4(vec3(1.0, 0.62, 0.26) * d * d * uBurn * (0.28 + 0.4 * uNight), 1.0); }',
    }))
    this.halo.position.y = MOUTH - 0.6
    this.flame.renderOrder = this.halo.renderOrder = 12
    const dark = new Group()
    for (const [shape, order] of [[envelope(14, 1), 3], [body.geometry, 3]] as const) {
      const m = new Mesh(shape, shadowMaterial(`${AIR}${shader}${CAST} uniform float uFoot; void main() { flatten((modelMatrix * vec4(position, 1.0)).xyz, uFoot); }`, { uFoot: this.foot }))
      m.renderOrder = order; dark.add(m); this.made.push(shape, m.material)
    }
    for (const m of [front, skirt, body, crew, this.flame, this.halo]) { this.root.add(m); this.made.push(m.geometry, m.material) }
    this.root.add(dark)
    this.root.traverse(o => { o.frustumCulled = false })
    this.dark = dark
  }
  private dark: Group
  private foot = { value: 0 }
  /** Turns a side of the basket to face this way, so there isn't a corner in the middle of the view. */
  face(yaw: number) { this.basket.rotation.y = this.crew.rotation.y = -yaw }
  wear(n: number, own: string[]) { this.skin.uPattern.value?.dispose(); this.skin.uPattern.value = pattern(n, own) }

  /** (x, z) is the camera's spot on the ground, and `ground` the land's height beneath the balloon. */
  update(balloon: Balloon, pose: Pose, x: number, z: number, ground: number, aboard: boolean) {
    this.root.position.set(pose.x - x, pose.y + MIDDLE, pose.z - z)
    // The basket hangs back when it speeds up.
    this.root.rotation.set(-pose.swingZ, 0, pose.swingX)
    const flicker = 0.9 + 0.1 * sin(shared.uTime.value * 23) * sin(shared.uTime.value * 37), burn = balloon.flame * flicker
    this.skin.uBurn.value = burn; this.foot.value = ground
    this.crew.visible = !aboard; this.flame.visible = this.halo.visible = burn > 0.02
    this.dark.visible = shared.uSun.value > 0.02
    shared.uLamp.value.set(pose.x - x, pose.y + 4, pose.z - z, burn)
  }
  dispose() { this.skin.uPattern.value?.dispose(); for (const m of this.made) m.dispose() }
}

const WICKER = '#a9713f', DARK = '#4a3224'
function basket() {
  const b = new Build(0.05), h = B * 1.5, y = DOWN + h / 2
  // Four sides with rounded corners, woven light and dark. It's open at the top, so you can look in.
  const side = (a: number, r: number): V3 => { const c = cos(a), s = sin(a), k = (Math.abs(c) ** 4 + Math.abs(s) ** 4) ** -0.25; return [c * r * k, 0, s * r * k] }
  const n = 40, rows = 9
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
    const at = (k: number, v: number): V3 => { const [x, , z] = side(k / n * PI * 2 + PI / 4, B * (0.86 + 0.14 * v / rows)); return [x, DOWN + v / rows * h, z] }
    b.tri((floor(i / 2) + j) % 2 ? WICKER : '#8f5c32', at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1))
  }
  b.box('#6f4a2c', [0, DOWN + 0.06, 0], [B * 1.7, 0.1, B * 1.7])
  for (const [v, r] of [[0.04, 0.06], [1, 0.085]] as const) {
    const round = new CatmullRomCurve3(Array.from({ length: 24 }, (_, i) => { const [x, , z] = side(i / 24 * PI * 2, B * (0.87 + 0.14 * v)); return new Vector3(x, DOWN + v * h, z) }), true)
    b.add(new TubeGeometry(round, 64, r, 8, true), '#6f4a30')
  }
  // Ropes up to the mouth, uprights, and the burner on its frame.
  for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * PI * 2, [x, , z] = side(PI / 4 + floor(i / 3) * PI / 2, B * 0.98); b.bar(DARK, [x * 0.9, y + 2.4, z * 0.9], [cos(a) * NECK * 0.82, MOUTH - R * 0.1, sin(a) * NECK * 0.82], 0.022, 0.022, 4) }
  for (let i = 0; i < 4; i++) { const [x, , z] = side(PI / 4 + i * PI / 2, B * 0.98); b.bar('#6f4a2c', [x, DOWN + h, z], [x * 0.9, y + 2.4, z * 0.9], 0.012); const [u, , v] = side(PI / 4 + (i + 1) * PI / 2, B * 0.98); b.bar('#5a5350', [x * 0.9, y + 2.4, z * 0.9], [u * 0.9, y + 2.4, v * 0.9], 0.04) }
  b.bar('#5a5350', [-B * 0.88, y + 2.4, 0], [B * 0.88, y + 2.4, 0], 0.04).tube('#8a8480', [0, y + 2.58, 0], 0.2, 0.26, 0.36, 10).tube('#c9973f', [0, y + 2.8, 0], 0.28, 0.28, 0.06, 10)
  return b.done()
}
function passengers() {
  const b = new Build(0.03), y = DOWN + 0.1
  for (const [x, z, coat, hair, skin] of [[-0.35, 0.3, '#2f5f78', '#4a3428', '#c98f68'], [0.42, -0.25, '#d8442e', '#e0b060', '#f0c4a0']] as const) {
    b.tube(coat, [x, y + 0.95, z], 0.23, 0.18, 0.95, 8).bar(coat, [x, y + 1.32, z], [x + 0.2, y + 1.2, z + (z > 0 ? 0.42 : -0.42)], 0.065).bar(coat, [x, y + 1.32, z], [x - 0.24, y + 1.2, z + (z > 0 ? 0.36 : -0.36)], 0.065)
    b.ball(skin, [x, y + 1.68, z], [0.15, 0.18, 0.15], 1).ball(hair, [x - 0.03, y + 1.75, z], [0.17, 0.15, 0.17], 1)
  }
  return b.done()
}
