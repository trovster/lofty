import { BackSide, BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, ShaderMaterial, SphereGeometry, Vector2 } from 'three'
import { fbm, noise, smooth } from '../sim/Noise.ts'
import type { Location } from '../sim/Locations.ts'
import { AIR, shared } from './Paint.ts'

const drift = { uDrift: { value: new Vector2() } }

/** From Soar. */
const dome = () => new Mesh(new SphereGeometry(1000, 48, 24), new ShaderMaterial({
  uniforms: { ...shared, ...drift }, side: BackSide, depthWrite: false,
  vertexShader: 'varying vec3 ray; void main() { ray = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }',
  fragmentShader: `${AIR}
    uniform vec3 uCloud, uUnder;
    uniform vec2 uDrift;
    uniform float uStars;
    varying vec3 ray;
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
    }
    float billows(vec2 p) { return noise(p) * 0.5 + noise(2.04 * p) * 0.27 + noise(4.1 * p) * 0.14 + noise(8.2 * p) * 0.07 + noise(16.7 * p) * 0.035; }
    void main() {
      vec3 d = normalize(ray);
      float h = max(d.y, 0.0), s = max(dot(d, uSunDirection), 0.0);
      vec3 c = skyAt(d);
      // A few stars, each a soft dot in its own cell of the sky.
      if (uStars > 0.0) {
        vec2 q = vec2(atan(d.z, d.x) * 26.0, d.y * 34.0), i = floor(q);
        float pick = hash(i), dot2 = smoothstep(0.075, 0.0, length((fract(q) - 0.25 - 0.5 * vec2(hash(i + 7.3), hash(i + 19.1))) * vec2(sqrt(1.0 - d.y * d.y), 1.0)));
        c = mix(c, vec3(1.0, 0.97, 0.9), dot2 * step(0.68, pick) * uStars * smoothstep(0.10, 0.4, h) * (0.4 + 0.6 * fract(pick * 17.0)));
      }
      c = mix(c, vec3(1.0, 0.985, 0.93), smoothstep(0.99930, 0.99955, dot(d, uSunDirection)) * uSun);
      // Clouds lie on a flat sheet overhead, squeezed together towards the horizon.
      vec2 uv = d.xz / (h + 0.13) * vec2(0.62, 1.05) - uDrift;
      float v = billows(uv), body = smoothstep(0.50, 0.74, v) * smoothstep(0.02, 0.2, h);
      if (body > 0.0) {
        float towards = billows(uv - uSunDirection.xz * 0.16);
        vec3 cloud = mix(uUnder, uCloud, clamp(0.6 + (v - towards) * 4.0 - smoothstep(0.6, 0.85, v) * 0.3, 0.0, 1.0));
        c = mix(c, mix(cloud, uGlow, 0.5 * pow(s, 7.0) * uSun), body * 0.62);
      }
      gl_FragColor = vec4(c, 1.0);
    }`,
}))

/** What stands on the horizon, as heights in thousandths of the distance for three layers, far to near. */
const RIDGES: Record<Location['skyline'], (x: number, z: number, layer: number, summit: number) => [height: number, snow: number]> = {
  hills: (x, z, i) => [24 - i * 4 + noise(x * 3.4, z * 3.4, 12 + i * 773) * 17 + noise(x * 9, z * 9, 40 + i) * 5, 0],
  mountain: (x, z, i, s) => (i ? [20 + noise(x * 4.1, z * 4.1, 12 + i * 773) * 15, 0] : [22 + noise(x * 3, z * 3, 5) * 10 + 74 * smooth(0, 1, s) + noise(x * 24, z * 24, 9) * 3 * s, 62]),
  volcano: (x, z, i, s) => (i ? [14 + noise(x * 5, z * 5, 12 + i * 773) * 9, 0] : [14 + noise(x * 3, z * 3, 5) * 7 + 112 * s ** 1.7 + noise(x * 30, z * 30, 9) * 6 * s, 66]),
  // Flat tops: anything over the edge is cut off level.
  mesa: (x, z, i, s) => { const v = noise(x * (3.2 + i), z * (3.2 + i), 21 + i * 57); return [7 + (i === 0 ? 44 : 22 - i * 5) * smooth(0.12, 0.26, v + (i ? 0 : s * 0.7)) + noise(x * 40, z * 40, 9) * 1.2, 0] },
}

/** They always sit around the camera, so they never come any closer. */
function skyline(kind: Location['skyline'], bearing: number) {
  const positions: number[] = [], look: number[] = [], index: number[] = [], samples = 900, rows = 9
  for (let layer = 0; layer < 3; layer++) {
    const base = positions.length / 3
    for (let i = 0; i <= samples; i++) {
      const a = i / samples * Math.PI * 2, x = Math.cos(a), z = Math.sin(a)
      // One landmark a little to the side of the opening view.
      const off = Math.abs(Math.atan2(Math.sin(a - bearing + 0.42), Math.cos(a - bearing + 0.42))), [height, line] = RIDGES[kind](x, z, layer, Math.max(0, 1 - off / 0.36)), peak = Math.max(3, height) / 1000
      for (let j = 0; j <= rows; j++) {
        const t = j / rows, y = peak * t - 0.05 * (1 - t) ** 2
        positions.push(x * 900, y * 900, z * 900)
        const face = smooth(-0.5, 0.6, fbm(x * 19 + t * 1.7, z * 19 - t * 1.2, 15 + layer) * 0.95 + fbm(x * 47 + t * t * 3, z * 47 + t * 4, 193 + layer) * 0.6)
        look.push(layer, face, line ? smooth(line * 0.9, line * 1.15, y * 1000 + (face - 0.5) * 22) : 0)
        if (i && j) { const n = base + i * (rows + 1) + j; index.push(n - 1, n, n - rows - 1, n - rows - 1, n - rows - 2, n - 1) }
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3)); geometry.setAttribute('look', new Float32BufferAttribute(look, 3)); geometry.setIndex(index)
  return new Mesh(geometry, new ShaderMaterial({
    uniforms: shared, side: DoubleSide,
    vertexShader: `attribute vec3 look; varying vec3 vLook, ray;
      void main() {
        vLook = look; ray = position;
        // Behind all the land and just in front of the sky, with a depth of its own for each layer.
        gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww;
        gl_Position.z *= 0.99999 - 0.00001 * look.x;
      }`,
    fragmentShader: `${AIR}
      uniform vec3 uFarLand;
      varying vec3 vLook, ray;
      void main() {
        vec3 d = normalize(ray), air = skyAt(normalize(vec3(d.x, 0.001, d.z))), land = uFarLand * mix(uShade, uLight, 0.45 + 0.4 * uSun);
        vec3 rock = mix(land * 0.9, mix(land, uHorizon, 0.3), vLook.y);
        rock = mix(rock, mix(uLight, land, 0.35 * (1.0 - vLook.y)), vLook.z * 0.85);
        // Paler with distance, and lost in haze at the foot.
        gl_FragColor = vec4(mix(air, rock, mix(0.42, 0.62, vLook.x * 0.5) * smoothstep(-0.012, 0.05 - 0.012 * vLook.x, d.y)), 1.0);
      }`,
  }))
}

/** Behind everything, centred on the camera. Drawn last, so no sky is painted where the land will cover it. */
export function createSky(location: Location, bearing: number) {
  const root = new Group(), parts = [dome(), skyline(location.skyline, bearing)]
  parts.forEach((part, i) => { part.renderOrder = 9 - i; part.frustumCulled = false; root.add(part) })
  return {
    root,
    update(x: number, z: number) { drift.uDrift.value.set(x, z).multiplyScalar(0.00042) },
    dispose() { for (const p of parts) { p.geometry.dispose(); p.material.dispose() } },
  }
}
