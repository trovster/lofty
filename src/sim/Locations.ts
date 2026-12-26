import { smooth } from './Noise.ts'
import type { Info, World } from './World.ts'

/** The ground is a short table of sine waves, read by both the sim and the shaders. */
export interface Wave { kx: number; kz: number; amp: number; phase: number }
const TAU = Math.PI * 2
const waves = (...rows: [length: number, degrees: number, amp: number][]): Wave[] => rows.map(([length, degrees, amp], i) => {
  const k = TAU / length, a = degrees * TAU / 360
  return { kx: Math.cos(a) * k, kz: Math.sin(a) * k, amp, phase: i * 1.7 + 0.4 }
})
export function sum(list: Wave[], x: number, z: number) {
  let y = 0
  for (const w of list) y += w.amp * Math.sin(w.kx * x + w.kz * z + w.phase)
  return y
}
/** Rivers, lanes and railways: winding lines, side by side for ever. */
export interface Line { angle: number; gap: number; width: number; bends: [amp: number, length: number][] }

/** What grows in a field: the crop, the soil between its rows, and how tall it stands. A `gap` of 0 has no rows. */
export interface Crop { name: string; top: string; soil: string; gap: number; dots?: boolean; tall: number }

/** What a settlement or landmark does to the ground: nothing but clear it, water, a chalk horse, or a palm grove around it. */
export const PAINT = { clear: 0, water: 1, horse: 2, grove: 3 } as const
export interface SiteKind {
  name: string; weight: number; r: number; paint: keyof typeof PAINT; layout: string
  /** Raises the ground, in metres. */
  rise?: number
  /** Of a few places to put it, the one where this is lowest wins. */
  prefer?: (w: World, x: number, z: number) => number
}
/** Scatters one kind of thing over the land: this many tries per chunk, kept where `on` says so. */
export interface Scatter { kind: string; tries: number; size: [number, number]; tints: string[]; on: (i: Info) => number; herd?: [number, number] }

export interface Location {
  id: string; name: string; blurb: string
  /** The time of day it opens at: an index into TIMES. */
  opens: number
  hills: Wave[]
  /** A second set of waves that decides where things are: woods, scrub, valleys or dunes. Its amplitudes add up to 1. */
  zones: Wave[]
  river?: Line; lane?: Line; track?: Line; rail?: Line
  /** The size of a field and how far its edges wander, in metres. Eight crops, repeated to make them common. */
  cell: number; warp: number; crops: Crop[]
  hedge: string; path: string; bare: string
  /** Turns the plain hills into this country. `relief` is the same sum in GLSL. `d` is the distance to the nearest site. */
  shape: (h: number, x: number, z: number, d: number, w: World) => number
  relief: string
  /** 1 where the land is farmed, 0 where it is wild; and in GLSL, with the colour of the wild land. */
  farmed: (i: Info) => number
  ground: string
  sites: SiteKind[]
  scatter: Scatter[]
  /** What sort of spot this is, for choosing what happens when you land. */
  tags: (i: Info) => string[]
  names: { site: string[][]; wild: string }
  /** Other balloons in the sky. */
  others: number
  /** Tints for the sky and horizon, as [colour, how much]. */
  tint: { sky: [string, number]; horizon: [string, number] }
  /** What stands far away. */
  skyline: 'hills' | 'mountain' | 'volcano' | 'mesa'; far: string
  /** Mist at first light: colour and thickness. */
  mist: [string, number]
  voices: [voice: string, every: number, level: number, reach: number][]
  /** Notes for the music, and how they ring. */
  music: { scale: number[]; tone: 'piano' | 'pluck' | 'reed' | 'glass' }
}

const crop = (name: string, top: string, soil: string, gap: number, tall: number, dots = false): Crop => ({ name, top, soil, gap, tall, dots })
const GREENS = ['#5a7a44', '#6f8a48', '#8a8f48', '#4f6e48', '#7d9450']

const england: Location = {
  id: 'england', name: 'England', blurb: 'Fields, hedges and church bells', opens: 0,
  hills: waves([1450, 20, 15], [930, 95, 10], [610, 160, 7], [370, 50, 3], [210, 120, 1.2]),
  zones: waves([820, 65, 0.42], [510, 150, 0.34], [290, 15, 0.24]),
  river: { angle: 0.5, gap: 2700, width: 9, bends: [[150, 1300], [55, 520], [18, 210]] },
  lane: { angle: 1.25, gap: 760, width: 2.2, bends: [[60, 900], [22, 330]] },
  track: { angle: 2.7, gap: 1030, width: 2, bends: [[70, 1100], [26, 410]] },
  rail: { angle: 0.05, gap: 4300, width: 2.6, bends: [[120, 2900]] },
  cell: 82, warp: 34, hedge: '#4c6b3f', path: '#dccba0', bare: '#8fae5c',
  crops: [
    crop('pasture', '#a3bd62', '#93ad58', 0, 0.35), crop('wheat', '#e3c465', '#cfa94f', 2.6, 0.8), crop('pasture', '#8fae5a', '#7f9f50', 0, 0.35), crop('barley', '#d8c47a', '#c4ab5e', 3.4, 0.7),
    crop('hay', '#c2c66a', '#a9b559', 5.5, 0.3), crop('plough', '#b98a55', '#a27545', 2.2, 0), crop('pasture', '#b1c56b', '#a0b55f', 0, 0.4), crop('beans', '#7f9f56', '#a08a56', 2.8, 0.5, true),
  ],
  shape: (h, x, z, _d, w) => { const r = w.lineAt('river', x, z); return h * (0.14 + 0.86 * smooth(30, 420, r)) - 2.4 * (1 - smooth(8, 16, r)) },
  relief: 'float relief(float h, vec2 p, float d) { float r = river(p); return h * (0.14 + 0.86 * smoothstep(30.0, 420.0, r)) - 2.4 * (1.0 - smoothstep(8.0, 16.0, r)); }',
  farmed: i => (i.zone < 0.52 && i.river > 22 ? 1 : 0),
  ground: `
    float farmed(vec2 p, float h, vec2 s) { return (1.0 - smoothstep(0.50, 0.54, zones(p))) * smoothstep(18.0, 26.0, river(p)); }
    vec3 wild(vec2 p, float h, vec2 s, float near) { return mix(vec3(0.36, 0.49, 0.27), vec3(0.55, 0.66, 0.36), 0.55 * mottle(p, 24.0) + 0.45 * mottle(p, 5.0) * near) * mix(1.0, 0.8, smoothstep(0.5, 0.6, zones(p))); }`,
  sites: [
    { name: 'village', weight: 5, r: 105, paint: 'clear', layout: 'village' }, { name: 'windmill', weight: 2, r: 34, paint: 'clear', layout: 'windmill', rise: 9 },
    { name: 'castle', weight: 2, r: 60, paint: 'clear', layout: 'castle', rise: 12 }, { name: 'lake', weight: 2, r: 105, paint: 'water', layout: 'lake' },
    { name: 'horse', weight: 1.4, r: 70, paint: 'horse', layout: 'none' },
  ],
  scatter: [
    { kind: 'tree', tries: 640, size: [2.3, 4.8], tints: GREENS, on: i => (i.lane < 5 || i.track < 5 || i.river < 13 ? 0 : i.zone > 0.53 ? 0.86 : i.edge < 3.2 ? 0.62 : i.river < 26 ? 0.3 : 0.006) },
    { kind: 'bale', tries: 40, size: [1, 1.2], tints: ['#d9bd62'], on: i => (i.crop.name === 'hay' && i.edge > 8 ? 0.8 : 0) },
    { kind: 'sheep', tries: 1, size: [0.9, 1.1], tints: ['#f4efe2'], herd: [9, 15], on: i => (i.crop.name === 'pasture' && i.edge > 18 ? 1 : 0) },
    { kind: 'cow', tries: 1, size: [0.95, 1.1], tints: ['#f2ece0', '#8a5a3c'], herd: [5, 9], on: i => (i.crop.name === 'pasture' && i.edge > 18 ? 0.6 : 0) },
    { kind: 'person', tries: 1, size: [0.95, 1.05], tints: ['#d8442e', '#2f5f78', '#f0b545'], herd: [1, 3], on: i => (i.lane < 14 && i.lane > 4 ? 1 : 0.12) },
  ],
  tags: i => [i.river < 60 ? 'river' : '', i.zone > 0.46 ? 'wood' : '', i.height > 14 ? 'hill' : '', i.lane < 40 ? 'lane' : '', i.crop.name === 'hay' ? 'hay' : '', i.crop.name === 'pasture' ? 'pasture' : '', 'field'],
  names: { site: [['Little', 'Great', 'Upper', 'Nether', 'Long', 'Much'], ['Marrow', 'Haddle', 'Puddock', 'Thistley', 'Wimble', 'Ambling', 'Tarrow', 'Fennick', 'Dawdle', 'Merriford']], wild: 'A field near' },
  others: 5, tint: { sky: ['#8fb6c8', 0], horizon: ['#fbe0c0', 0] }, skyline: 'hills', far: '#8fa3b4', mist: ['#f4e6dc', 1],
  voices: [['bird', 4, 1, 90], ['bell', 34, 0.8, 420], ['tractor', 46, 0.5, 200], ['sheep', 23, 0.5, 130], ['dog', 37, 0.5, 260]],
  music: { scale: [55, 62, 67, 69, 71, 74, 76, 79, 83], tone: 'piano' },
}

const LAVENDER = crop('lavender', '#8a6cc0', '#8f8a5e', 3.4, 0.75)
const provence: Location = {
  id: 'provence', name: 'Provence', blurb: 'Lavender as far as you can see', opens: 2,
  hills: waves([1900, 35, 20], [1150, 110, 11], [640, 170, 5], [330, 60, 1.6]),
  zones: waves([1050, 25, 0.44], [620, 130, 0.34], [330, 75, 0.22]),
  lane: { angle: 0.8, gap: 980, width: 2.6, bends: [[80, 1200], [24, 430]] }, track: { angle: 2.5, gap: 1250, width: 2, bends: [[60, 900], [30, 380]] },
  cell: 128, warp: 40, hedge: '#8f9a62', path: '#eddcb4', bare: '#b5ad78',
  crops: [LAVENDER, crop('wheat', '#e3c465', '#cda851', 2.4, 0.75), LAVENDER, LAVENDER, crop('sunflowers', '#eebb35', '#7f9048', 3.2, 1.2, true), { ...LAVENDER, top: '#7a5fb6' }, crop('olives', '#a7a76b', '#c9ae78', 7, 0.3, true), { ...LAVENDER, top: '#9a7acb' }],
  shape: h => h,
  relief: 'float relief(float h, vec2 p, float d) { return h; }',
  farmed: i => (i.zone < 0.46 ? 1 : 0),
  ground: `
    float farmed(vec2 p, float h, vec2 s) { return 1.0 - smoothstep(0.43, 0.49, zones(p)); }
    vec3 wild(vec2 p, float h, vec2 s, float near) {
      vec3 c = mix(vec3(0.75, 0.70, 0.52), vec3(0.50, 0.54, 0.33), smoothstep(0.35, 0.65, 0.5 * mottle(p, 16.0) + 0.5 * mottle(p, 4.0)));
      return mix(c, vec3(0.86, 0.82, 0.72), smoothstep(0.12, 0.3, length(s)) * 0.7);
    }`,
  sites: [
    { name: 'hill village', weight: 3, r: 85, paint: 'clear', layout: 'hilltown', rise: 34, prefer: (w, x, z) => -w.raw(x, z) },
    { name: 'farm', weight: 4, r: 46, paint: 'clear', layout: 'mas' }, { name: 'chapel', weight: 1.5, r: 30, paint: 'clear', layout: 'chapel', rise: 10 }, { name: 'hives', weight: 1.5, r: 26, paint: 'clear', layout: 'hives' },
  ],
  scatter: [
    { kind: 'tree', tries: 260, size: [1.6, 3.4], tints: ['#6f7f48', '#86905a', '#5f7046', '#98a070'], on: i => (i.lane < 6 || i.track < 5 ? 0 : i.zone > 0.47 ? 0.5 : i.edge < 3 ? 0.12 : 0) },
    { kind: 'olive', tries: 260, size: [1.7, 2.5], tints: ['#a3aa80', '#949e74'], on: i => (i.crop.name === 'olives' && i.farmed && i.edge > 5 ? 0.5 : 0) },
    { kind: 'cypress', tries: 90, size: [5, 9], tints: ['#44603f', '#4f6c45'], on: i => (i.farmed && i.edge < 2.2 && i.lane > 6 ? 0.4 : 0) },
    { kind: 'goat', tries: 1, size: [0.9, 1.1], tints: ['#efe6d6', '#8a6a4c'], herd: [5, 9], on: i => (i.zone > 0.47 ? 0.8 : 0) },
    { kind: 'person', tries: 1, size: [0.95, 1.05], tints: ['#f6ecd2', '#7fb0ac', '#d8442e'], herd: [1, 3], on: i => (i.edge < 8 ? 0.7 : 0.1) },
  ],
  tags: i => [i.farmed ? i.crop.name : 'scrub', i.height > 18 ? 'hill' : '', i.lane < 40 ? 'lane' : '', 'field'],
  names: { site: [['Mas', 'Bastide', 'Hameau'], ['des Abeilles', 'du Vent', 'des Cigales', 'de la Lune', 'du Figuier', 'des Hirondelles', 'du Vieux Puits', 'de la Fontaine']], wild: 'The rows by' },
  others: 4, tint: { sky: ['#b8a4d0', 0.16], horizon: ['#ffc9b0', 0.25] }, skyline: 'mountain', far: '#a79bbb', mist: ['#f0dfe6', 0.55],
  voices: [['cicada', 7, 0.7, 75], ['bee', 9, 0.5, 30], ['clock', 48, 0.7, 420], ['bird', 11, 0.6, 90], ['dog', 60, 0.35, 220]],
  music: { scale: [50, 57, 62, 65, 69, 72, 74, 77, 81], tone: 'pluck' },
}

/** Vertical folds in the valley walls. */
const fold = (x: number, z: number) => Math.abs(Math.sin((x * 0.8 + z * 0.6) * 0.085 + 2 * Math.sin(z * 0.02))) + Math.abs(Math.sin((z * 0.8 - x * 0.6) * 0.066 + 1.6 * Math.sin(x * 0.023))) - 1
const cappadocia: Location = {
  id: 'cappadocia', name: 'Cappadocia', blurb: 'Rock chimneys, and company in the sky', opens: 0,
  hills: waves([2100, 40, 16], [1200, 120, 9], [520, 10, 3]),
  zones: waves([760, 30, 0.36], [540, 115, 0.3], [390, 165, 0.2], [250, 70, 0.14]),
  lane: { angle: 1.1, gap: 1400, width: 2.2, bends: [[110, 1000], [40, 420]] },
  cell: 52, warp: 26, hedge: '#a8a070', path: '#f0dfc0', bare: '#d9c39c',
  crops: [crop('vines', '#8ea06a', '#dcc49a', 3.6, 0.7, true), crop('apricots', '#c9b878', '#d8c094', 0, 0.2), crop('vines', '#7f955e', '#d6bd92', 3.6, 0.7, true), crop('stubble', '#e0c37c', '#cfae6c', 3, 0.3), crop('vines', '#9aa870', '#dfc79e', 3.6, 0.7, true), crop('grass', '#b5b878', '#a5aa6c', 0, 0.35), crop('pumpkins', '#a9ab62', '#d3b98a', 4, 0.3, true), crop('fallow', '#dcc7a0', '#cfb78e', 0, 0)],
  shape: (h, x, z, _d, w) => { const v = sum(w.location.zones, x, z) + 0.055 * fold(x, z); return h * 0.35 + 42 * smooth(-0.1, 0.27, v) + 9 * smooth(0.3, 0.8, v) },
  relief: `
    float fold(vec2 p) { return abs(sin((p.x * 0.8 + p.y * 0.6) * 0.085 + 2.0 * sin(p.y * 0.02))) + abs(sin((p.y * 0.8 - p.x * 0.6) * 0.066 + 1.6 * sin(p.x * 0.023))) - 1.0; }
    float relief(float h, vec2 p, float d) { float v = zones(p) + 0.055 * fold(p); return h * 0.35 + 42.0 * smoothstep(-0.1, 0.27, v) + 9.0 * smoothstep(0.3, 0.8, v); }`,
  farmed: i => (i.zone < -0.2 ? 1 : 0),
  ground: `
    float farmed(vec2 p, float h, vec2 s) { return 1.0 - smoothstep(-0.22, -0.17, zones(p)); }
    vec3 wild(vec2 p, float h, vec2 s, float near) {
      float steep = smoothstep(0.12, 0.55, length(s)), y = h + 5.0 * mottle(p, 64.0);
      vec3 rock = mix(vec3(0.93, 0.84, 0.70), vec3(0.88, 0.67, 0.56), smoothstep(0.35, 0.65, 0.5 + 0.5 * sin(y * 0.34)));
      rock = mix(rock, vec3(0.97, 0.92, 0.82), smoothstep(0.7, 0.95, 0.5 + 0.5 * sin(y * 0.81 + 1.0)) * 0.7);
      vec3 top = mix(vec3(0.93, 0.82, 0.65), vec3(0.86, 0.77, 0.57), smoothstep(0.4, 0.7, 0.5 * mottle(p, 16.0) + 0.5 * mottle(p, 5.0)));
      return mix(top, rock, steep) * (1.0 - 0.10 * steep * (1.0 - mottle(p, 8.0)));
    }`,
  sites: [
    { name: 'cave village', weight: 4, r: 80, paint: 'clear', layout: 'cavetown', prefer: (w, x, z) => sum(w.location.zones, x, z) },
    { name: 'rock castle', weight: 2, r: 70, paint: 'clear', layout: 'rockcastle', prefer: (w, x, z) => -sum(w.location.zones, x, z) }, { name: 'pigeon houses', weight: 2, r: 40, paint: 'clear', layout: 'pigeons', prefer: (w, x, z) => sum(w.location.zones, x, z) },
  ],
  scatter: [
    { kind: 'chimney', tries: 190, size: [0.6, 1.5], tints: ['#f8e6c8', '#f3d2b4', '#fbeed6', '#ecc6aa'], on: i => (i.lane < 8 ? 0 : i.zone > -0.24 && i.zone < -0.05 ? 0.42 : i.zone < -0.24 && i.edge < 4 ? 0.05 : 0) },
    { kind: 'poplar', tries: 90, size: [5, 9], tints: ['#9db06a', '#b3b765', '#89a060'], on: i => (i.zone < -0.24 && i.edge < 3 ? 0.4 : 0) },
    { kind: 'tree', tries: 150, size: [1.2, 2.2], tints: ['#8a9a5c', '#a0a868', '#b9a45c'], on: i => (i.zone < -0.22 && i.crop.name === 'apricots' ? 0.6 : i.zone > 0.3 ? 0.03 : 0) },
    { kind: 'horse', tries: 1, size: [0.95, 1.1], tints: ['#8a5a3c', '#c9a57c', '#4a3428'], herd: [3, 6], on: i => (i.zone < -0.24 || i.zone > 0.35 ? 0.7 : 0) },
    { kind: 'person', tries: 1, size: [0.95, 1.05], tints: ['#d8442e', '#2f4f9a', '#f2c63a'], herd: [1, 4], on: i => (i.slope < 0.1 ? 0.5 : 0) },
  ],
  tags: i => [i.zone < -0.2 ? 'valley' : 'plateau', i.zone < -0.2 ? i.crop.name : '', 'field'],
  names: { site: [['Ak', 'Kuşlu', 'Bağlı', 'Kızıl', 'Tatlı', 'Rüzgârlı', 'Sessiz'], ['Vadi', 'Köy', 'Tepe', 'Bahçe']], wild: 'The valley by' },
  others: 40, tint: { sky: ['#c4cfe0', 0.2], horizon: ['#ffcfae', 0.5] }, skyline: 'volcano', far: '#b3a0b4', mist: ['#f6dfd2', 0.35],
  voices: [['burner', 7, 0.6, 600], ['pigeon', 9, 0.6, 90], ['goatbell', 13, 0.5, 200], ['dog', 60, 0.3, 220]],
  music: { scale: [52, 59, 64, 65, 68, 71, 74, 76, 80], tone: 'reed' },
}

/** Long slopes up the wind and short ones down it, meeting at a sharp crest. */
const crest = (t: number) => { const f = t - Math.floor(t), v = f < 0.7 ? f / 0.7 : (1 - f) / 0.3; return v ** 1.5 }
const timimoun: Location = {
  id: 'timimoun', name: 'Timimoun', blurb: 'The red oasis, and the quiet of the dunes', opens: 2,
  hills: waves([2300, 25, 8], [1300, 115, 5], [560, 70, 1.6]),
  zones: waves([1700, 15, 0.46], [900, 100, 0.34], [470, 55, 0.2]),
  track: { angle: 0.7, gap: 2100, width: 2.6, bends: [[140, 1700], [40, 600]] },
  cell: 30, warp: 9, hedge: '#b0673c', path: '#e9b583', bare: '#d58a56',
  crops: [crop('barley', '#8c9a4c', '#c98252', 1.6, 0.4), crop('henna', '#6f8446', '#b9744a', 2.2, 0.5, true), crop('fallow', '#cf8f5c', '#c27f50', 0, 0), crop('barley', '#a3a552', '#c98252', 1.6, 0.4), crop('mint', '#5f8148', '#a86a44', 1.8, 0.3), crop('water', '#8fb4c0', '#8fb4c0', 0, 0), crop('beans', '#7d9048', '#bd7a4e', 2, 0.4, true), crop('fallow', '#d8995f', '#c98a58', 0, 0)],
  shape: (h, x, z, d, w) => {
    const m = smooth(0.02, 0.34, sum(w.location.zones, x, z)) * smooth(260, 410, d)
    return h + m * (19 * crest((x * 0.86 + z * 0.51) / 190 + 0.42 * Math.sin((z * 0.86 - x * 0.51) / 130) + 0.2 * Math.sin(x / 310)) + 5 * crest((x * 0.6 - z * 0.8) / 74 + 0.3 * Math.sin(z / 90)))
  },
  relief: `
    float crest(float t) { float f = fract(t); return pow(f < 0.7 ? f / 0.7 : (1.0 - f) / 0.3, 1.5); }
    float relief(float h, vec2 p, float d) {
      float m = smoothstep(0.02, 0.34, zones(p)) * smoothstep(260.0, 410.0, d);
      return h + m * (19.0 * crest((p.x * 0.86 + p.y * 0.51) / 190.0 + 0.42 * sin((p.y * 0.86 - p.x * 0.51) / 130.0) + 0.2 * sin(p.x / 310.0)) + 5.0 * crest((p.x * 0.6 - p.y * 0.8) / 74.0 + 0.3 * sin(p.y / 90.0)));
    }`,
  farmed: i => (i.site?.kind.paint === 'grove' && i.siteD < i.site.r + 150 && i.siteD > i.site.r * 0.8 ? 1 : 0),
  ground: `
    float farmed(vec2 p, float h, vec2 s) { return 0.0; }
    vec3 wild(vec2 p, float h, vec2 s, float near) {
      float z = zones(p), sand = smoothstep(-0.02, 0.2, z), salt = 1.0 - smoothstep(-0.62, -0.5, z);
      vec3 gravel = mix(vec3(0.80, 0.52, 0.34), vec3(0.67, 0.42, 0.30), 0.6 * mottle(p, 32.0) + 0.4 * mottle(p, 4.0));
      vec3 dune = mix(vec3(0.93, 0.60, 0.37), vec3(0.98, 0.72, 0.47), mottle(p, 64.0));
      // Ripples, and sand streaming off the crests with the wind.
      dune *= 1.0 + near * 0.05 * sin(dot(p, vec2(0.86, 0.51)) * 2.6 + 2.0 * mottle(p, 8.0));
      float stream = mottle(p - uBreeze, vec2(32.0, 4.0));
      dune = mix(dune, vec3(1.0, 0.84, 0.64), 0.35 * smoothstep(0.62, 0.9, stream));
      vec3 c = mix(gravel, dune, sand);
      return mix(c, mix(vec3(0.93, 0.86, 0.80), vec3(0.86, 0.72, 0.64), mottle(p, 16.0)), salt);
    }`,
  sites: [
    { name: 'ksar', weight: 5, r: 95, paint: 'grove', layout: 'ksar', prefer: (w, x, z) => sum(w.location.zones, x, z) }, { name: 'camp', weight: 1.6, r: 30, paint: 'clear', layout: 'camp' },
    { name: 'old fort', weight: 1.6, r: 40, paint: 'clear', layout: 'fort', rise: 14 },
  ],
  scatter: [
    { kind: 'palm', tries: 760, size: [0.8, 1.35], tints: ['#6d7d42', '#5d6b3a', '#7f8a48', '#8a8c4c'], on: i => (i.farmed ? (i.edge < 2.5 ? 0.8 : 0.3) : 0) },
    { kind: 'bush', tries: 60, size: [0.4, 0.9], tints: ['#a89a5c', '#8f8a50'], on: i => (i.farmed || i.zone > 0.1 ? 0.01 : 0.2) },
    { kind: 'camel', tries: 1, size: [0.95, 1.1], tints: ['#d9a878', '#c08a5c', '#ecd2ac'], herd: [4, 9], on: i => (i.siteD > 260 && i.zone < 0.3 ? 0.55 : 0) },
    { kind: 'person', tries: 1, size: [0.95, 1.05], tints: ['#f4ead6', '#2f4f9a', '#7fb0ac'], herd: [2, 5], on: i => (i.farmed ? 1 : 0.06) },
  ],
  tags: i => [i.farmed ? 'garden' : i.zone > 0.12 ? 'dune' : i.zone < -0.52 ? 'salt' : 'plain', 'field'],
  names: { site: [['Ksar'], ['el-Nakhla', 'er-Rih', 'el-Qamar', 'el-Hamra', 'es-Saqiya', 'el-Fajr', 'er-Raml', 'en-Najma']], wild: 'The sands beyond' },
  others: 7, tint: { sky: ['#769cd3', 0.5], horizon: ['#febd62', 0.55] }, skyline: 'mesa', far: '#a06f62', mist: ['#f3cfa8', 0.22],
  voices: [['palm', 6, 0.6, 80], ['water', 8, 0.5, 45], ['bird', 17, 0.5, 80], ['camel', 41, 0.4, 160], ['sand', 9, 0.6, 60]],
  music: { scale: [50, 57, 62, 64, 65, 69, 72, 74, 77], tone: 'glass' },
}

export const LOCATIONS = [england, provence, cappadocia, timimoun]
