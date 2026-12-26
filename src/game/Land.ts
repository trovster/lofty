import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector2 } from 'three'
import { mulberry32 } from '../sim/Noise.ts'
import type { Location } from '../sim/Locations.ts'
import { AIR, land, shared } from './Paint.ts'

/** Squares of triangles, each twice as coarse as the one inside it. */
const GRID = 96, FINEST = 2.5, LEVELS = 7

/** One square of the ground. `hole` leaves out the middle, where a finer one goes. */
function square(hole: boolean) {
  const n = GRID / 2, positions: number[] = [], index: number[] = [], at = (x: number, z: number) => (z + n) * (GRID + 1) + x + n, edge = n / 2 - 1
  for (let z = -n; z <= n; z++) for (let x = -n; x <= n; x++) positions.push(x, 0, z)
  for (let z = -n; z < n; z++) for (let x = -n; x < n; x++) {
    if (hole && x >= -edge && x < edge && z >= -edge && z < edge) continue
    // Turn every other diagonal, so the folds in the land don't all lean one way.
    if ((x + z) % 2) index.push(at(x, z), at(x, z + 1), at(x + 1, z), at(x + 1, z), at(x, z + 1), at(x + 1, z + 1))
    else index.push(at(x, z), at(x, z + 1), at(x + 1, z + 1), at(x, z), at(x + 1, z + 1), at(x + 1, z))
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3)); g.setIndex(index)
  return g
}

/** The land out to the horizon, and what grows on it when you're close enough to see. */
export class Land {
  readonly root = new Group()
  private levels: { cell: number; snap: Vector2 }[] = []
  private plants: { mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>; centre: Vector2; patch: number }
  private made: { dispose(): void }[] = []

  constructor(location: Location, tufts: number) {
    const shapes = [square(false), square(true)], shader = land(location)
    this.made.push(...shapes)
    for (let i = 0; i < LEVELS; i++) {
      const cell = FINEST * 2 ** i, snap = new Vector2()
      const mesh = new Mesh(shapes[i ? 1 : 0], new ShaderMaterial({
        uniforms: { ...shared, uCell: { value: cell }, uSnap: { value: snap } },
        vertexShader: `${AIR}${shader}
          uniform float uCell; uniform vec2 uSnap;
          varying vec3 vRel;
          void main() {
            vec2 g = position.xz, p = g * uCell + uSnap;
            // Towards the edge, every other corner slides onto its neighbour, so this square meets the coarser one without a crack.
            vec2 a = abs(p) / (${(GRID / 2).toFixed(1)} * uCell);
            float slide = ${i === LEVELS - 1 ? '0.0' : 'clamp((max(a.x, a.y) - 0.70) / 0.22, 0.0, 1.0)'};
            p -= mod(g, 2.0) * uCell * slide;
            vec3 at = vec3(p.x, height(p + uOrigin), p.y);
            vRel = at - cameraPosition;
            gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
          }`,
        fragmentShader: `${AIR}${shader}
          varying vec3 vRel;
          void main() {
            vec2 p = vRel.xz + uOrigin;
            float px = max(length(dFdx(vRel.xz)), length(dFdy(vRel.xz))), shine;
            vec2 slope = slopeAt(p, clamp(px, 0.6, 24.0));
            vec3 c = lit(ground(p, vRel.y + cameraPosition.y, slope, px, shine), normalize(vec3(-slope.x, 1.0, -slope.y)), vRel, 1.0);
            if (shine > 0.0) c = mix(c, water(p, vRel, px), shine);
            gl_FragColor = vec4(air(c, vRel), 1.0);
          }`,
      }))
      mesh.renderOrder = 2; mesh.frustumCulled = false
      this.levels.push({ cell, snap }); this.made.push(mesh.material); this.root.add(mesh)
    }
    this.plants = this.grow(shader, tufts)
  }

  /** Grass, corn and lavender: tufts on an endless repeating square, each standing in for whatever its field grows. */
  private grow(shader: string, count: number) {
    const random = mulberry32(7), patch = 118, blades = 6, positions: number[] = [], index: number[] = []
    for (let b = 0; b < blades; b++) { const n = positions.length / 3; positions.push(-1, 0, b, 1, 0, b, -0.7, 0.55, b, 0.7, 0.55, b, 0, 1, b); index.push(n, n + 1, n + 2, n + 2, n + 1, n + 3, n + 2, n + 3, n + 4) }
    const g = new InstancedBufferGeometry(), centre = new Vector2()
    g.setAttribute('position', new Float32BufferAttribute(positions, 3)); g.setIndex(index); g.instanceCount = count
    g.setAttribute('seed', new InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, random), 4))
    const mesh = new Mesh(g, new ShaderMaterial({
      uniforms: { ...shared, uCentre: { value: centre } }, side: DoubleSide,
      vertexShader: `${AIR}${shader}
        uniform vec2 uCentre;
        attribute vec4 seed;
        varying vec3 vColour;
        void main() {
          const float patch2 = ${patch.toFixed(1)};
          vec2 p = mod(seed.xy * patch2 - uOrigin - uCentre, patch2) - 0.5 * patch2 + uCentre + uOrigin;
          gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vColour = vec3(0.0);
          float rise = 1.0 - smoothstep(24.0, 42.0, cameraPosition.y - height(uOrigin));
          if (rise <= 0.0) return;
          ivec2 id;
          float edge = fieldAt(p, id), t = position.y;
          Crop crop = cropOf(id);
          vec2 way = rowsOf(id);
          bool bush = crop.dots > 0.0 || crop.tall > 0.7 && crop.gap > 3.0;
          // Plants stand in their rows, exactly where the ground is painted.
          if (crop.gap > 0.0) { float n = dot(p, way) / crop.gap; p += way * ((round(n) - n) * crop.gap + (seed.z - 0.5) * 0.5); }
          vec2 slope = slopeAt(p, 1.0);
          float y = height(p), f = worked(p, y, slope), size = rise * crop.tall * step(0.5, f) * step(1.6, edge) * step(2.6, min(lane(p), track(p)));
          vec3 rel = vec3(p.x - uOrigin.x, y, p.y - uOrigin.y) - cameraPosition;
          vec2 off = abs(rel.xz + cameraPosition.xz - uCentre) / (0.5 * patch2);
          size *= 1.0 - smoothstep(0.7, 1.0, max(off.x, off.y));
          if (size < 0.02) return;
          float r = fract(seed.w * 7.3 + position.z * 0.37), turn = 6.2832 * (position.z / ${blades}.0 + seed.z);
          vec2 out2 = vec2(cos(turn), sin(turn)), side = vec2(-out2.y, out2.x);
          float tall = size * (0.7 + 0.6 * r), gust = sin(uTime * 1.7 + dot(p, uWind) * 0.35 + seed.z * 3.0) * 0.12 + 0.1;
          vec3 at = vec3(p.x - uOrigin.x, y, p.y - uOrigin.y);
          at.xz += out2 * t * (bush ? 0.55 : 0.22) * tall * (0.6 + r) + uWind * gust * t * t * tall + side * position.x * (bush ? 0.17 : 0.09) * (0.4 + tall);
          at.y += t * tall - 0.03;
          vec3 c = mix(mix(crop.soil, crop.top, 0.35) * 0.72, crop.top * 1.12, t);
          c = lit(c, normalize(vec3(out2.x * 0.35, 1.0, out2.y * 0.35)), rel, 1.0);
          c = mix(c, uGlow * crop.top * 1.3, 0.4 * t * pow(max(dot(normalize(rel), uSunDirection), 0.0), 3.0) * uSun);
          vColour = air(c, rel);
          gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
        }`,
      fragmentShader: 'varying vec3 vColour; void main() { gl_FragColor = vec4(vColour, 1.0); }',
    }))
    mesh.frustumCulled = false; mesh.renderOrder = 1
    this.root.add(mesh); this.made.push(g, mesh.material)
    return { mesh, centre, patch }
  }
  /** Fewer plants, if the device is struggling. Returns false once there's nothing left to spare. */
  thin() {
    const g = this.plants.mesh.geometry
    if (g.instanceCount < 1500) return false
    g.instanceCount = Math.floor(g.instanceCount * 0.6)
    return true
  }
  /** (x, z) is the camera, (dx, dz) the way it faces and `up` its height above the ground. */
  update(x: number, z: number, dx: number, dz: number, up: number) {
    for (const { cell, snap } of this.levels) snap.set(Math.floor(x / (2 * cell)) * 2 * cell - x, Math.floor(z / (2 * cell)) * 2 * cell - z)
    this.plants.mesh.visible = up < 42
    this.plants.centre.set(dx, dz).multiplyScalar(this.plants.patch * 0.4)
  }
  dispose() { for (const m of this.made) m.dispose() }
}
