import { Vector2, Vector3, Vector4 } from 'three'
import { KNOWN, SITE, terrain } from '../sim/World.ts'
import type { World } from '../sim/World.ts'
import { PAINT } from '../sim/Locations.ts'
import type { Location } from '../sim/Locations.ts'
import { rgb } from './Palette.ts'
import type { Light } from './Palette.ts'

const paint = () => ({ value: new Vector3() })
const REPEAT = 256
/** How far you can see, in metres. The land ends just beyond it. */
export const FAR = 7000

/** Every material shares these uniform objects, so the land, the balloons and the sky always agree. */
export const shared = {
  /** The camera's place in the world. Everything is drawn around it, so nothing far from the start loses precision. */
  uOrigin: { value: new Vector2() },
  uAnchor: { value: new Vector2() },
  uTime: { value: 0 },
  /** How far the wind near the ground has blown, and which way it goes. */
  uBreeze: { value: new Vector2() }, uWind: { value: new Vector2(1, 0) },
  uSky: paint(), uHorizon: paint(), uLight: paint(), uShade: paint(), uGlow: paint(), uCloud: paint(), uUnder: paint(), uMistColour: paint(), uFarLand: paint(),
  uSunDirection: paint(),
  uSun: { value: 1 }, uStars: { value: 0 }, uNight: { value: 0 },
  /** Mist: how thick, how high it reaches and where its floor is. */
  uMist: { value: new Vector3() },
  /** Your balloon, relative to the camera: x, y, z and how brightly the burner lights the ground. */
  uLamp: { value: new Vector4() },
  uFirst: { value: { x: 0, y: 0 } },
  uSites: { value: Array.from({ length: KNOWN * KNOWN }, () => new Vector4(1e6, 1e6, 1, 0)) },
  uLevels: { value: Array.from({ length: KNOWN * KNOWN }, () => new Vector4()) },
}
const wrap = (v: number, by: number) => ((v % by) + by) % by

/** Tells the shaders where the camera is, and which landmarks are around it. */
export function place(world: World, x: number, z: number) {
  const s = shared, ix = Math.floor(x / SITE) - (KNOWN >> 1), iz = Math.floor(z / SITE) - (KNOWN >> 1), first = s.uFirst.value
  s.uOrigin.value.set(x, z); s.uAnchor.value.set(wrap(x, REPEAT), wrap(z, REPEAT))
  if (first.x === ix && first.y === iz && placed === world) return
  placed = world; first.x = ix; first.y = iz
  for (let j = 0; j < KNOWN; j++) for (let i = 0; i < KNOWN; i++) {
    const site = world.site(ix + i, iz + j), n = j * KNOWN + i
    s.uSites.value[n]!.set(site?.x ?? 1e6, site?.z ?? 1e6, site?.r ?? 1, site ? PAINT[site.kind.paint] : 0); s.uLevels.value[n]!.set(site?.level ?? 0, site?.turn ?? 0, 0, 0)
  }
}
let placed: World | undefined
export function light(l: Light, location: Location) {
  const s = shared, mist = rgb(location.mist[0])
  s.uSky.value.set(...l.sky); s.uHorizon.value.set(...l.horizon); s.uLight.value.set(...l.light); s.uShade.value.set(...l.shade)
  s.uGlow.value.set(...l.glow); s.uCloud.value.set(...l.cloud); s.uUnder.value.set(...l.under); s.uFarLand.value.set(...rgb(location.far))
  s.uSunDirection.value.set(...l.sunDirection)
  s.uSun.value = l.sun; s.uStars.value = l.stars; s.uNight.value = l.night
  // The mist takes on the colour of the sky at night.
  s.uMistColour.value.set(...mist).multiply(s.uLight.value).lerp(s.uHorizon.value, 0.35)
  s.uMist.value.set(l.mist * location.mist[1] * 0.0075, 19, -13)
}

export const AIR = /* glsl */`
uniform vec3 uSky, uHorizon, uGlow, uSunDirection, uMistColour, uMist, uLight, uShade;
uniform vec4 uLamp;
uniform float uSun, uNight;
/** The clear sky. The land fades into this at the horizon, so the two always meet cleanly. */
vec3 skyAt(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 c = mix(uHorizon, uSky, smoothstep(0.0, 0.62, sqrt(h) * 0.82));
  float s = max(dot(d, uSunDirection), 0.0);
  return mix(c, uGlow, (0.34 * pow(s, 5.0) + 0.45 * pow(s, 48.0)) * (0.55 + 0.45 * uSun));
}
/** How much of something is lost in the distance, as mist and then as haze. */
vec2 lost(vec3 rel) {
  float d = length(rel), k = uMist.y, a = max(cameraPosition.y - uMist.z, 0.0), b = max(cameraPosition.y + rel.y - uMist.z, 0.0), dy = b - a;
  // The average thickness between here and there.
  float mean = abs(dy) < 0.5 ? exp(-a / k) : k * (exp(-a / k) - exp(-b / k)) / dy;
  return vec2(1.0 - exp(-uMist.x * d * mean), max(1.0 - exp(-pow(d / 2900.0, 1.35)), smoothstep(${(FAR * 0.8).toFixed(1)}, ${(FAR * 0.97).toFixed(1)}, d)));
}
vec3 air(vec3 c, vec3 rel) {
  vec2 l = lost(rel);
  vec3 d = normalize(rel);
  float s = max(dot(normalize(vec3(d.x, 0.02, d.z)), uSunDirection), 0.0);
  c = mix(c, mix(uMistColour, uGlow, 0.5 * pow(s, 4.0) * uSun), l.x);
  return mix(c, skyAt(normalize(vec3(rel.x, 0.001, rel.z))), l.y);
}
/** Sunlight and shade on something facing \`n\`, plus the burner's glow after dark. */
vec3 lit(vec3 c, vec3 n, vec3 rel, float open) {
  float sun = uSun * open * clamp(0.28 + 1.05 * dot(n, uSunDirection), 0.0, 1.0);
  vec3 l = mix(uShade * (0.86 + 0.16 * n.y), uLight * 1.06, sun);
  vec3 to = uLamp.xyz - (rel + cameraPosition);
  l += vec3(1.0, 0.62, 0.28) * uLamp.w * max(0.0, 0.25 + dot(n, normalize(to))) / (1.0 + dot(to, to) * 0.0016) * (0.25 + 0.75 * uNight);
  return c * l;
}`

const hex = (c: string) => `vec3(${rgb(c).map(v => v.toFixed(4)).join(', ')})`

/** The ground of one location: its shape, its fields and everything painted on it. */
export const land = (l: Location) => /* glsl */`
uniform vec2 uOrigin, uAnchor, uBreeze, uWind;
uniform float uTime;
${terrain(l)}
float hash21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** Smooth noise that repeats every ${REPEAT} m, whatever its scale, which must divide that. */
float mottle(vec2 p, vec2 scale) {
  vec2 q = (p - uOrigin + uAnchor) / scale, i = floor(q), f = fract(q), n = ${REPEAT}.0 / scale;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(mod(i, n)), hash21(mod(i + vec2(1, 0), n)), f.x), mix(hash21(mod(i + vec2(0, 1), n)), hash21(mod(i + 1.0, n)), f.x), f.y);
}
float mottle(vec2 p, float scale) { return mottle(p, vec2(scale)); }
struct Crop { vec3 top, soil; float gap, dots, tall; };
const Crop CROPS[8] = Crop[8](${l.crops.map(c => `Crop(${hex(c.top)}, ${hex(c.soil)}, ${c.gap.toFixed(2)}, ${c.dots ? '1.0' : '0.0'}, ${c.tall.toFixed(2)})`).join(',\n  ')});
Crop cropOf(ivec2 id) { return CROPS[int(hash(id, 13u) * 7.999)]; }
/** The way the rows run. */
vec2 rowsOf(ivec2 id) { float a = floor(hash(id, 14u) * 5.0) * 0.628 + 0.35 + 0.3 * hash(id, 15u); return vec2(cos(a), sin(a)); }
${l.ground}
/** How much of the ground here is farmed, with a palm grove's gardens counted in. */
float worked(vec2 p, float h, vec2 s) {
  float f = farmed(p, h, s);
  int i = siteAt(p);
  if (i >= 0) {
    vec4 site = uSites[i];
    float d = distance(p, site.xy);
    if (site.w == 3.0) f = max(f, smoothstep(site.z * 0.78, site.z * 0.9, d) * (1.0 - smoothstep(site.z + 128.0, site.z + 150.0, d)));
    else if (site.w != 2.0) f *= smoothstep(site.z * 0.86, site.z * 1.02, d);
    else f *= smoothstep(site.z * 0.7, site.z * 1.1, d);
  }
  return f;
}
float stroke(vec2 p, vec2 a, vec2 b, float w) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)) - w; }
/** A horse in a few strokes of chalk, about 90 m long. */
float horse(vec2 q) {
  q /= 9.0;
  float d = stroke(q, vec2(-3.4, 0.5), vec2(0.0, 0.9), 0.34);
  d = min(d, stroke(q, vec2(0.0, 0.9), vec2(2.6, 0.1), 0.42)); d = min(d, stroke(q, vec2(2.6, 0.1), vec2(4.3, -1.2), 0.34));
  d = min(d, stroke(q, vec2(4.3, -1.2), vec2(5.4, -0.7), 0.26)); d = min(d, stroke(q, vec2(4.2, -1.3), vec2(4.3, -2.0), 0.12));
  d = min(d, stroke(q, vec2(2.5, 0.3), vec2(3.9, 1.9), 0.22)); d = min(d, stroke(q, vec2(3.9, 1.9), vec2(3.3, 2.9), 0.17));
  d = min(d, stroke(q, vec2(1.9, 0.7), vec2(1.7, 2.6), 0.2)); d = min(d, stroke(q, vec2(-2.8, 0.7), vec2(-3.6, 2.4), 0.22));
  d = min(d, stroke(q, vec2(-3.6, 2.4), vec2(-4.8, 2.9), 0.16)); d = min(d, stroke(q, vec2(-2.2, 0.8), vec2(-1.4, 2.8), 0.19));
  d = min(d, stroke(q, vec2(-3.5, 0.4), vec2(-5.4, -0.6), 0.16)); return d * 9.0;
}
/** The colour of the ground in plain light. \`px\` is how much ground one pixel covers, so fine detail can bow out before it shimmers. */
vec3 ground(vec2 p, float h, vec2 slope, float px, out float shine) {
  float near = 1.0 - smoothstep(0.6, 2.5, px), broad = mottle(p, 64.0) * 0.6 + mottle(p, 16.0) * 0.4;
  shine = 0.0;
  vec3 c = wild(p, h, slope, near);
  float f = worked(p, h, slope);
  if (f > 0.0) {
    ivec2 id;
    float edge = fieldAt(p, id);
    Crop crop = cropOf(id);
    vec3 field = crop.top;
    if (crop.gap > 0.0) {
      vec2 way = rowsOf(id);
      float across = dot(p, way) / crop.gap, keep = 1.0 - smoothstep(0.22, 0.7, px / crop.gap), row = 0.5 + 0.5 * cos(across * 6.2832);
      if (crop.dots > 0.0) row *= 0.45 + 0.55 * (0.5 + 0.5 * cos(dot(p, vec2(-way.y, way.x)) / crop.gap * 6.2832));
      // From far away the rows run together, but you still see mostly the crop.
      field = mix(crop.soil, crop.top, mix(0.72, smoothstep(0.2, 0.62, row), keep));
      // Broad stripes, where whatever sowed it turned round.
      field *= 1.0 + 0.055 * sin(across * 6.2832 / 9.0) * (1.0 - smoothstep(2.0, 9.0, px));
    }
    field *= 0.88 + 0.24 * broad;
    if (crop.top == vec3(${rgb('#8fb4c0').map(v => v.toFixed(4)).join(', ')})) shine = f * 0.8;
    float hedge = 1.0 - smoothstep(1.0 + px * 0.3, 2.3 + px * 0.6, edge);
    field = mix(field, ${hex(l.hedge)} * (0.78 + 0.44 * mottle(p, 4.0)), hedge * 0.92);
    c = mix(c, field, f);
  }
  float way = min(lane(p) - ${(l.lane?.width ?? 0).toFixed(1)}, track(p) - ${(l.track?.width ?? 0).toFixed(1)});
  c = mix(c, ${hex(l.path)} * (0.92 + 0.12 * mottle(p, 4.0)), (1.0 - smoothstep(-0.4 - px * 0.2, 0.7 + px * 0.5, way)) * 0.9);
  ${l.rail ? `float rails = rail(p);
  c = mix(c, vec3(0.62, 0.57, 0.52), (1.0 - smoothstep(2.4, 3.4 + px, rails)) * 0.9);
  c = mix(c, vec3(0.32, 0.30, 0.32), (1.0 - smoothstep(0.08, 0.2, abs(rails - 0.75))) * near);` : ''}
  int i = siteAt(p);
  if (i >= 0) {
    vec4 s = uSites[i];
    vec2 away = p - s.xy;
    float d = length(away);
    if (s.w == 1.0) {
      float edge = d - shore(away, s.z, uLevels[i].y), wet = (1.0 - smoothstep(-1.5, 0.5, edge)) * smoothstep(15.5, 17.5, d);
      c = mix(c, vec3(0.80, 0.75, 0.58), (1.0 - smoothstep(0.0, 5.0, edge)) * 0.6 * step(17.0, d)); shine = max(shine, wet);
    } else if (s.w == 2.0) {
      c = mix(c, vec3(0.60, 0.70, 0.40), 1.0 - smoothstep(s.z * 0.8, s.z * 1.1, d));
      float a = uLevels[i].y;
      c = mix(c, vec3(0.97, 0.96, 0.91), 1.0 - smoothstep(-0.3 - px * 0.2, 0.4 + px * 0.4, horse(mat2(cos(a), -sin(a), sin(a), cos(a)) * away)));
    } else if (d < s.z * 1.1) {
      // Trodden ground between the buildings, and an open middle to land in.
      float worn = (1.0 - smoothstep(s.z * 0.75, s.z * 1.02, d + 9.0 * (mottle(p, 16.0) - 0.5)));
      vec3 yard = mix(${hex(l.path)}, ${hex(l.bare)}, 0.35 + 0.5 * mottle(p, 8.0));
      c = mix(c, mix(${hex(l.bare)}, yard, smoothstep(13.0, 21.0, d + 4.0 * mottle(p, 4.0))), worn * 0.92);
    }
  }
  ${l.river ? `float r = river(p);
  c = mix(c, vec3(0.78, 0.74, 0.56), (1.0 - smoothstep(${l.river.width.toFixed(1)}, ${(l.river.width + 3).toFixed(1)}, r)) * 0.7);
  shine = max(shine, 1.0 - smoothstep(${(l.river.width - 1).toFixed(1)}, ${(l.river.width + 0.4).toFixed(1)} + px * 0.4, r));` : ''}
  // Paint is never quite even.
  return c * (0.93 + 0.14 * mottle(p, 8.0)) * (1.0 + near * 0.12 * (mottle(p, 1.0) - 0.5));
}
/** Still water: the sky, upside down, with a little of the bank's green in it. */
vec3 water(vec2 p, vec3 rel, float px) {
  vec2 q = p + uWind * uTime * 0.5;
  vec3 n = normalize(vec3((mottle(q, 4.0) - 0.5) * 0.10, 1.0, (mottle(q + 31.0, 4.0) - 0.5) * 0.10)), d = reflect(normalize(rel), n);
  d.y = abs(d.y);
  vec3 c = mix(vec3(0.42, 0.60, 0.62) * mix(uShade, uLight, 0.6), skyAt(d), 0.62);
  return c + uGlow * uSun * 0.7 * pow(max(dot(d, uSunDirection), 0.0), 160.0);
}`
