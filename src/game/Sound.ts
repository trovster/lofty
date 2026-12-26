import type { Location } from '../sim/Locations.ts'
import { clamp, lerp, smooth } from '../sim/Noise.ts'

const LOUD = 1.1
export interface Air {
  up: number; speed: number
  /** 0 to 1. */
  flame: number; vent: boolean; dusk: number; landed: boolean
  /** The other balloons: how far away each is, and how hard its burner is going. */
  others: number[][]
}
const { random, max, min, floor } = Math, between = (a: number, b: number) => a + random() * (b - a), pick = <T>(list: readonly T[]) => list[floor(random() * list.length)]!
interface Layer { filter: BiquadFilterNode; gain: GainNode }

/** The burner, then quiet, with sounds from the ground that thin out as you climb. All synthesised, from Soar's sound. */
export class Sound {
  readonly ctx: BaseAudioContext
  private master: GainNode
  private world: GainNode
  /** Sounds from the ground, and the music, each with its own share of the echo. */
  private land: GainNode
  private notes: GainNode
  private pink: AudioBuffer
  private wind: Layer; private hush: Layer; private roar: Layer; private rumble: Layer; private far: Layer; private hiss: Layer
  private location: Location
  private next: number[] = []
  private nextCreak = 0; private nextNote = 0; private nextCricket = 0; private quietSince = 0
  private lit = false
  private at = 4

  /** Create this inside the first press: iOS only lets sound start from a touch. */
  constructor(location: Location, muted = false, music = true, ctx: BaseAudioContext = new AudioContext()) {
    this.ctx = ctx; this.location = location
    this.master = ctx.createGain(); this.master.gain.value = muted ? 0 : LOUD
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -12; limit.ratio.value = 6
    this.master.connect(limit).connect(ctx.destination)
    this.world = ctx.createGain(); this.world.gain.value = 0; this.world.connect(this.master); this.world.gain.setTargetAtTime(1, ctx.currentTime, 0.8)
    this.land = ctx.createGain(); this.land.connect(this.world)
    this.notes = ctx.createGain(); this.notes.gain.value = music ? 1 : 0; this.notes.connect(this.world)
    this.pink = this.pinkNoise()
    const hall = ctx.createConvolver(), wet = ctx.createGain(), some = ctx.createGain()
    hall.buffer = this.hall(); wet.gain.value = 0.9; some.gain.value = 0.3
    this.notes.connect(wet).connect(hall); this.land.connect(some).connect(hall); hall.connect(this.world)
    this.wind = this.layer('lowpass', 240, 0.4); this.hush = this.layer('bandpass', 1100, 0.6, 0.83); this.far = this.layer('lowpass', 520, 0.5, 0.9)
    this.roar = this.layer('bandpass', 620, 0.45, 1.13); this.rumble = this.layer('lowpass', 130, 0.7, 0.71); this.hiss = this.layer('highpass', 2600, 0.4, 1.31)
    this.go(location)
  }
  go(location: Location) {
    const t = this.ctx.currentTime
    this.location = location; this.next = location.voices.map(([, every], i) => t + 1 + i * 1.7 + random() * every * 0.5)
    this.nextCreak = t + 4; this.nextNote = t + 14; this.quietSince = t
  }
  private layer(type: BiquadFilterType, frequency: number, q: number, rate = 1): Layer {
    const { ctx } = this, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain()
    source.buffer = this.pink; source.loop = true; source.playbackRate.value = rate
    filter.type = type; filter.frequency.value = frequency; filter.Q.value = q; gain.gain.value = 0
    source.connect(filter).connect(gain).connect(this.world); source.start(0, random() * 4)
    return { filter, gain }
  }
  /** Paul Kellet's pink noise filter. */
  private pinkNoise() {
    const { ctx } = this, buffer = ctx.createBuffer(1, ctx.sampleRate * 7, ctx.sampleRate), data = buffer.getChannelData(0)
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
    for (let i = 0; i < data.length; i++) {
      const w = random() * 2 - 1
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
      b6 = w * 0.115926
    }
    // Blend the end into the start, so the loop has no click.
    const fade = floor(ctx.sampleRate / 4)
    for (let i = 0; i < fade; i++) data[data.length - fade + i] = lerp(data[data.length - fade + i]!, data[i]!, i / fade)
    return buffer
  }
  /** A big, soft room with no walls. */
  private hall() {
    const { ctx } = this, n = floor(ctx.sampleRate * 2.8), buffer = ctx.createBuffer(2, n, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c)
      let dull = 0
      for (let i = 0; i < n; i++) { const t = i / n; dull += (random() * 2 - 1 - dull) * lerp(0.5, 0.08, t); data[i] = dull * (1 - t) ** 3.2 * min(1, i / 900) * 0.16 }
    }
    return buffer
  }

  setMuted(muted: boolean) { this.master.gain.setTargetAtTime(muted ? 0 : LOUD, this.ctx.currentTime, 0.05) }
  setMusic(on: boolean) { this.notes.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.4) }
  /** Stops the clock too, so nothing piles up while the tab is hidden or the game is paused. */
  setActive(active: boolean) { if (this.ctx instanceof AudioContext) void (active ? this.ctx.resume() : this.ctx.suspend()).catch(() => {}) }

  update(air: Air) {
    const t = this.ctx.currentTime, set = (p: AudioParam, v: number, by = 0.3) => p.setTargetAtTime(v, t, by), high = smooth(20, 320, air.up)
    // You go with the wind, so there's hardly any to hear.
    set(this.wind.gain.gain, 0.05 + 0.10 * high + 0.02 * Math.sin(t * 0.31), 0.8); set(this.wind.filter.frequency, 180 + 160 * high + 60 * Math.sin(t * 0.17), 0.8)
    set(this.hush.gain.gain, 0.012 + 0.016 * high + 0.006 * Math.sin(t * 0.23 + 1), 0.8)
    const f = air.flame, flutter = 0.86 + 0.14 * Math.sin(t * 41) * Math.sin(t * 27)
    set(this.roar.gain.gain, 0.62 * f ** 1.4 * flutter, 0.05); set(this.roar.filter.frequency, 420 + 460 * f, 0.08); set(this.rumble.gain.gain, 0.75 * f * flutter, 0.08)
    if (f > 0.25 && !this.lit) this.puff(0.35); this.lit = f > 0.12
    set(this.hiss.gain.gain, air.vent ? 0.055 + 0.02 * Math.sin(t * 19) : 0, 0.12)
    // Other burners, rolling across the valley.
    let far = 0
    for (const [d, burn] of air.others) far += burn! / (1 + (d! / 170) ** 2)
    set(this.far.gain.gain, min(0.3, far * 0.55), 0.25)

    this.location.voices.forEach(([voice, every, level, reach], i) => {
      if (t < this.next[i]!) return
      this.next[i] = t + every * between(0.45, 1.6)
      // Every sound has a height it fades out at. Most creatures are asleep by dark.
      const near = 1 - smooth(reach * 0.35, reach * 1.6, air.up), awake = ['bell', 'clock', 'water', 'palm', 'sand'].includes(voice) ? 1 : 1 - 0.9 * smooth(0.3, 0.9, air.dusk)
      if (near * awake > 0.03) this.voice(voice, level * near * awake, 1 - near)
    })
    if (t > this.nextCricket) { this.nextCricket = t + between(0.7, 2.1); if (air.dusk > 0.4 && air.up < 90) this.voice('cricket', 0.5 * air.dusk * (1 - air.up / 90), 0.3) }
    if (t > this.nextCreak) { this.nextCreak = t + between(5, 17); this.creak() }
    if (f > 0.3 || air.landed) this.quietSince = t
    if (t > this.nextNote) this.nextNote = t + (t - this.quietSince > 9 ? this.phrase(t + 0.1) : 2)
  }
  /** The basket settling, then whoever's there. */
  down(voice?: string) {
    const t = this.ctx.currentTime
    this.burst(t, 0.3, 190, 0.8, 0.5, this.world); this.burst(t + 0.16, 0.22, 420, 0.8, 0.16, this.world)
    for (let i = 0; i < 3; i++) this.creak(0.25 + i * 0.4)
    if (voice) for (let i = 0; i < 3; i++) this.voice(voice, 0.9, 0.05, 2.4 + i * between(2.4, 3.8))
  }
  private puff(level: number) { this.burst(this.ctx.currentTime, 0.4, 160, 0.6, level, this.world) }

  /** A burst of soft noise. */
  private burst(t: number, long: number, frequency: number, q: number, level: number, to: AudioNode, type: BiquadFilterType = 'bandpass', slow = 0.03) {
    const { ctx } = this, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain()
    source.buffer = this.pink; filter.type = type; filter.frequency.value = frequency; filter.Q.value = q
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(level, t + slow); gain.gain.exponentialRampToValueAtTime(0.0005, t + long)
    source.connect(filter).connect(gain).connect(to)
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect() }
    source.start(t, random() * 6); source.stop(t + long + 0.02)
  }
  /** One note that slides from one pitch to another. `slow` is how long it takes to start. */
  private tone(to: AudioNode, t: number, from: number, end: number, long: number, level: number, type: OscillatorType = 'sine', slow = 0.02, ring = false) {
    const osc = this.ctx.createOscillator(), gain = this.ctx.createGain()
    osc.type = type; osc.frequency.setValueAtTime(from, t); if (end !== from) osc.frequency.exponentialRampToValueAtTime(end, t + long)
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(level, t + min(slow, long * 0.4))
    if (ring) gain.gain.exponentialRampToValueAtTime(0.0002, t + long); else gain.gain.linearRampToValueAtTime(0, t + long)
    osc.connect(gain).connect(to); osc.onended = () => { osc.disconnect(); gain.disconnect() }
    osc.start(t); osc.stop(t + long + 0.02)
  }
  /** Somewhere for a sound to come from: a side, and a distance that softens it. */
  private perch(level: number, away: number, until: number, to: AudioNode = this.land) {
    const { ctx } = this, pan = ctx.createStereoPanner(), dull = ctx.createBiquadFilter(), gain = ctx.createGain(), d = clamp(away + random() * 0.4, 0, 1)
    pan.pan.value = between(-0.8, 0.8); dull.type = 'lowpass'; dull.frequency.value = lerp(7500, 1500, d); gain.gain.value = level * lerp(1, 0.4, d)
    dull.connect(gain).connect(pan).connect(to)
    setTimeout(() => { dull.disconnect(); gain.disconnect(); pan.disconnect() }, max(0, until - ctx.currentTime) * 1000 + 800)
    return dull
  }
  /** Wicker. */
  private creak(wait = 0) {
    const t = this.ctx.currentTime + wait, n = floor(between(3, 8)), p = this.perch(0.12, 0, t + 1, this.world), f = between(260, 460)
    let at = t
    for (let i = 0; i < n; i++) { this.tone(p, at, f * between(0.9, 1.3), f * 0.8, 0.028, between(0.2, 0.7), 'triangle', 0.004); this.burst(at, 0.03, f * 4, 3, 0.25, p, 'bandpass', 0.003); at += between(0.028, 0.085) }
  }

  private voice(name: string, level: number, away: number, wait = 0.05) {
    const t = this.ctx.currentTime + wait, at = (l: number, long: number) => this.perch(l * level, away, t + long), k = between(0.88, 1.14)
    switch (name) {
      case 'bird': {
        const kind = random()
        if (kind < 0.35) { const n = floor(between(10, 24)), p = at(0.07, 2.6); let u = t, f = 3300 * k; for (let i = 0; i < n; i++) { f = clamp(f * between(0.86, 1.17), 2400, 5000); const long = between(0.035, 0.075); this.tone(p, u, f, f * between(0.8, 1.25), long, between(0.5, 1)); u += long + between(0.012, 0.045) } }
        else if (kind < 0.7) { const p = at(0.08, 1.4), f = 2500 * k; this.tone(p, t, f * 1.04, f * 1.12, 0.17, 0.8); this.tone(p, t + 0.23, f * 1.2, f * 0.92, 0.3, 1); if (random() < 0.5) this.tone(p, t + 0.64, f * 0.98, f * 0.86, 0.34, 0.7) }
        // Two notes, over and over: a cuckoo, or something very like one.
        else { const p = at(0.1, 3), f = 640 * k; for (let i = 0; i < floor(between(2, 5)); i++) { this.tone(p, t + i * 1.15, f, f * 0.99, 0.17, 1, 'sine', 0.04); this.tone(p, t + i * 1.15 + 0.29, f * 0.8, f * 0.79, 0.3, 0.9, 'sine', 0.04) } }
        break
      }
      case 'bell': { const p = at(0.17, 14), order = pick([[0, 1, 2, 3], [3, 1, 2, 0], [0, 2, 1, 3]]); for (let r = 0; r < 2; r++) order.forEach((n, i) => this.strike(p, t + (r * 4 + i) * 0.72 + r * 0.4, [392, 349.2, 329.6, 261.6][n]!, 4)); break }
      case 'clock': { const p = at(0.18, 12), n = floor(between(1, 5)); for (let i = 0; i < n; i++) this.strike(p, t + i * 1.7, 293.7, 4.5); break }
      case 'goatbell': { const p = at(0.13, 4); for (let i = 0, u = t; i < floor(between(5, 13)); i++) { this.strike(p, u, 830 * k * between(0.99, 1.01) * (i % 3 ? 1 : 1.12), 0.5); u += between(0.12, 0.42) } break }
      case 'sheep': case 'goose': case 'cow': case 'camel': case 'horse': {
        const o = { sheep: [340, 300, 0.6, 13, 0.1], goose: [430, 360, 0.2, 40, 0.09], cow: [150, 104, 1.5, 5, 0.17], camel: [118, 84, 1.3, 17, 0.14], horse: [720, 330, 1, 17, 0.08] }[name] as number[], p = at(o[4]!, 4)
        for (let i = 0; i < (name === 'goose' ? floor(between(3, 7)) : random() < 0.4 ? 2 : 1); i++) this.bleat(p, t + i * (o[2]! + between(0.1, 0.7)), o[0]! * k, o[1]! * k, o[2]!, o[3]!)
        break
      }
      case 'duck': { const p = at(0.1, 2), n = floor(between(3, 7)); for (let i = 0; i < n; i++) this.bleat(p, t + i * 0.2, 330 * k * (1 - i * 0.03), 250 * k, 0.13, 55); break }
      case 'dog': { const p = at(0.12, 3), n = floor(between(2, 5)); for (let i = 0; i < n; i++) { const u = t + i * between(0.3, 0.46); this.tone(p, u, 420 * k, 210 * k, 0.12, 0.8, 'sawtooth', 0.008); this.burst(u, 0.12, 900, 1, 0.7, p, 'bandpass', 0.008) } break }
      case 'tractor': { const p = at(0.1, 9), n = 90; for (let i = 0; i < n; i++) { const u = t + i * 0.088, fade = Math.sin(i / n * Math.PI); this.tone(p, u, 88 * k, 52, 0.07, 0.8 * fade, 'triangle', 0.006) } break }
      case 'cicada': { const p = at(0.045, 8), pulses = floor(between(26, 60)); for (let i = 0; i < pulses; i++) { const u = t + i * 0.105, fade = min(1, i / 8, (pulses - i) / 10); this.burst(u, 0.075, 4700 * k, 7, 2.2 * fade, p, 'bandpass', 0.02) } break }
      case 'bee': { const { ctx } = this, long = between(2.5, 5), p = at(0.05, long + 1), osc = ctx.createOscillator(), g = ctx.createGain(); osc.type = 'sawtooth'; osc.frequency.setValueAtTime(196 * k, t); osc.frequency.linearRampToValueAtTime(232 * k, t + long * 0.4); osc.frequency.linearRampToValueAtTime(182 * k, t + long); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.7, t + long * 0.45); g.gain.linearRampToValueAtTime(0, t + long); osc.connect(g).connect(p); osc.onended = () => { osc.disconnect(); g.disconnect() }; osc.start(t); osc.stop(t + long); break }
      case 'pigeon': { const p = at(0.12, 4), f = 330 * k; for (let i = 0; i < floor(between(1, 4)); i++) { const u = t + i * 1.25; this.tone(p, u, f, f * 1.12, 0.2, 0.6, 'sine', 0.06); this.tone(p, u + 0.26, f * 1.2, f * 1.02, 0.5, 1, 'sine', 0.1) } break }
      case 'burner': this.burst(t, between(1.6, 3), 380, 0.5, 0.5 * level, this.perch(1, away * 0.5 + 0.4, t + 4), 'bandpass', 0.2); break
      case 'palm': case 'sand': { const p = at(name === 'palm' ? 0.5 : 0.3, 6); this.burst(t, between(2.5, 5), name === 'palm' ? 2300 : 4200, 0.6, 0.35, p, 'bandpass', 1.3); if (name === 'palm') for (let i = 0; i < 14; i++) this.burst(t + between(0.5, 3), 0.05, between(2800, 5200), 2, 0.4, p, 'bandpass', 0.005); break }
      case 'water': { const p = at(0.09, 5); for (let i = 0; i < 34; i++) { const u = t + random() * 4, f = between(480, 1500); this.tone(p, u, f, f * between(1.15, 1.6), between(0.03, 0.09), between(0.2, 0.7), 'sine', 0.008) } break }
      case 'cricket': { const p = at(0.03, 0.4), f = between(3700, 4300); for (let i = 0; i < floor(between(3, 5)); i++) this.tone(p, t + i * 0.052, f, f * 0.99, 0.034, 1); break }
      case 'band': {
        const p = at(0.13, 9), tune = pick([[0, 2, 4, 2, 5, 4, 2, 0], [4, 4, 2, 0, 2, 4, 5, 7], [0, 4, 7, 4, 5, 2, 0, 0]]), root = 57
        tune.forEach((n, i) => { const u = t + i * 0.42; this.tone(p, u, hertz(root + n + 12), hertz(root + n + 12), 0.36, 0.45, 'triangle', 0.03); this.tone(p, u, hertz(root + n + 5), hertz(root + n + 5), 0.3, 0.16, 'square', 0.03); this.tone(p, u, i % 2 ? 150 : 92, i % 2 ? 100 : 50, 0.14, 0.9, 'sine', 0.004) })
        break
      }
    }
  }
  private strike(to: AudioNode, t: number, f: number, long: number) { for (const [ratio, level, k] of [[0.5, 0.35, 1], [1, 0.7, 0.8], [1.19, 0.35, 0.6], [1.5, 0.22, 0.5], [2, 0.4, 0.45], [2.74, 0.16, 0.25]] as const) this.tone(to, t, f * ratio, f * ratio, long * k, level, 'sine', 0.004, true) }
  /** An animal's voice: a buzz through a throat, shaking as it goes. */
  private bleat(to: AudioNode, t: number, from: number, end: number, long: number, shake: number) {
    const { ctx } = this, osc = ctx.createOscillator(), throat = ctx.createBiquadFilter(), gain = ctx.createGain(), wobble = ctx.createOscillator(), depth = ctx.createGain()
    osc.type = 'sawtooth'; osc.frequency.setValueAtTime(from * 0.92, t); osc.frequency.linearRampToValueAtTime(from, t + long * 0.25); osc.frequency.linearRampToValueAtTime(end, t + long)
    throat.type = 'bandpass'; throat.frequency.value = from * 3.1; throat.Q.value = 1.6; wobble.frequency.value = shake; depth.gain.value = from * 0.035
    wobble.connect(depth).connect(osc.frequency)
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(1, t + long * 0.18); gain.gain.linearRampToValueAtTime(0, t + long)
    osc.connect(throat).connect(gain).connect(to); osc.onended = () => { for (const n of [osc, throat, gain, wobble, depth]) n.disconnect() }
    osc.start(t); wobble.start(t); osc.stop(t + long); wobble.stop(t + long)
  }

  /** A few slow notes that wander up and down the location's scale. Returns how long to wait for the next few. */
  private phrase(t: number) {
    const { scale, tone } = this.location.music, n = pick([1, 2, 3, 3, 4]), gap = pick([0.62, 0.85, 1.1])
    if (random() < 0.45) this.ring(tone, hertz(scale[floor(random() * 2)]!), t, 0.5)
    for (let i = 0; i < n; i++) {
      this.at = clamp(this.at + pick([-2, -1, -1, 1, 1, 2]), 2, scale.length - 1)
      this.ring(tone, hertz(scale[this.at]!), t + 0.12 + i * gap * between(0.94, 1.08), between(0.5, 0.9))
    }
    return n * gap + between(3.5, 9)
  }
  private ring(kind: Location['music']['tone'], f: number, t: number, level: number) {
    const p = this.perch(level * 0.11, 0, t + 5, this.notes)
    if (kind === 'piano') for (const [ratio, l, long] of [[1, 1, 3.4], [2.003, 0.34, 2], [3.01, 0.12, 1.1], [4.03, 0.05, 0.6]] as const) this.tone(p, t, f * ratio, f * ratio, long, l, 'sine', 0.012, true)
    else if (kind === 'pluck') for (const [ratio, l, long] of [[1, 0.9, 1.9], [2, 0.5, 1.2], [3, 0.3, 0.7], [4, 0.16, 0.45], [5, 0.08, 0.3]] as const) this.tone(p, t, f * ratio * 1.004, f * ratio, long, l, 'triangle', 0.004, true)
    else if (kind === 'reed') { this.tone(p, t, f * 0.985, f, 1.9, 0.75, 'triangle', 0.32); this.tone(p, t, f * 2, f * 2.002, 1.7, 0.13, 'sine', 0.4); this.burst(t, 1.4, f * 2, 5, 0.35, p, 'bandpass', 0.3) }
    else for (const [ratio, l, long] of [[1, 0.9, 4], [2.76, 0.22, 1.8], [5.4, 0.07, 0.8]] as const) this.tone(p, t, f * ratio, f * ratio, long, l, 'sine', 0.03, true)
  }
  dispose() { if (this.ctx instanceof AudioContext) void this.ctx.close() }
}
const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12)
