import { PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import { Balloon, STEP } from '../sim/Balloon.ts'
import type { Pose } from '../sim/Balloon.ts'
import { LOCATIONS } from '../sim/Locations.ts'
import type { Location } from '../sim/Locations.ts'
import { distance } from '../sim/Logbook.ts'
import type { Page, Saved } from '../sim/Logbook.ts'
import { QUIET } from '../sim/Moments.ts'
import { clamp, hash, lerp, mulberry32, smooth } from '../sim/Noise.ts'
import { LAYERS, Wind } from '../sim/Wind.ts'
import { SITE, World } from '../sim/World.ts'
import { $, Panels, load, save } from '../ui/UI.ts'
import { BalloonView } from './BalloonView.ts'
import { Haptics } from './Haptics.ts'
import { Input } from './Input.ts'
import { Land } from './Land.ts'
import { Life } from './Life.ts'
import { Others } from './Others.ts'
import { light, place, shared } from './Paint.ts'
import { DAY, TIMES, lightAt } from './Palette.ts'
import type { Time } from './Palette.ts'
import { OWN, PATTERNS } from './Patterns.ts'
import { createSky } from './Sky.ts'
import { Sound } from './Sound.ts'
import { Things } from './Things.ts'
import { Wisps } from './Wisps.ts'

export interface Options { location?: string; seed: number; time?: Time; height?: number; balloon?: number; stats: boolean }
type State = 'title' | 'flying' | 'paused'
const { PI, cos, sin, atan2, hypot, max, min, abs } = Math
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)
/** The shortest way round from one angle to another. */
const round = (a: number) => atan2(sin(a), cos(a))
const FEEL = { burn: [16, 34], land: [40, 60, 24] }
/** Seconds before the buttons fade while you fly, and how long a landing's card stays up. */
const FADE = 6, CARD = 11
const HINTS = [
  'Hold anywhere to light the burner', 'Let go, and the lift comes a moment later',
  'Each height has its own wind. The ring shows the way you’re drifting', 'The small arrows are the winds above and below you', 'Drag to look round', 'A white flag marks somewhere nice to land', 'To come down, let go. Hold the vent to come down sooner',
]

/** One location, and everything in it. */
interface Place { location: Location; world: World; wind: Wind; balloon: Balloon; land: Land; sky: ReturnType<typeof createSky>; things: Things; others: Others; life: Life; view: BalloonView; bearing: number }

export class Game {
  readonly renderer: WebGLRenderer
  state: State = 'title'
  /** The time of day, counted in palettes: 0 is first light, 1 morning and so on. */
  day = 0
  here!: Place
  private saved: Saved = load()
  private options: Options
  private scene = new Scene()
  private camera = new PerspectiveCamera(46, 1, 0.3, 9000)
  private wisps = new Wisps()
  private input: Input
  private haptics = new Haptics($('view'), $('vent'))
  private sound?: Sound
  private panels: Panels
  private root: HTMLElement
  private calm = matchMedia('(prefers-reduced-motion: reduce)')
  private time = 0
  /** Which way the camera faces, and how far you've dragged it from there. */
  private eye = { yaw: 0, pitch: 0, dragYaw: 0, dragPitch: 0, rest: 0, y: 0, far: 0, aboard: 0, shiftX: 0, shiftY: 0 }
  private aboard = false
  private fresh = true
  private ready = false
  private accumulator = 0
  private last = 0
  private quiet = 0
  private card = 0
  private page?: Page
  private hint = { at: 0, held: 0 }
  private width = 1
  private height = 1
  private ratio: number
  private coarse = matchMedia('(pointer: coarse)').matches
  private slow = { time: 0, frames: 0 }
  private stats?: HTMLElement
  private lock?: WakeLockSentinel
  private changing = false
  private controller = new AbortController()

  constructor(root: HTMLElement, options: Options) {
    this.root = root; this.options = options
    const canvas = root.querySelector('canvas')!
    this.renderer = new WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' })
    this.ratio = min(devicePixelRatio, this.coarse ? 1.75 : 2)
    if (options.balloon !== undefined) this.saved.balloon = options.balloon
    this.scene.add(this.wisps.mesh)

    const { signal } = this.controller, click = (id: string, act: () => void) => { $(id).addEventListener('click', act, { signal }); this.haptics.button($(id)) }
    click('start', () => this.play()); click('resume', () => this.play()); click('pause', () => this.pause()); click('mute', () => this.mute()); click('photo', () => this.photo()); click('lean', () => this.lean())
    click('home', () => void this.go(this.here.location.id)); click('previous', () => this.swipe(-1)); click('next', () => this.swipe(1)); click('music', () => this.music())
    $('dots').replaceChildren(...LOCATIONS.map(l => { const b = document.createElement('button'); b.type = 'button'; b.ariaLabel = l.name; b.addEventListener('click', () => void this.go(l.id), { signal }); return b }))
    this.input = new Input($('view'), $('vent'), {
      look: (dx, dy) => this.look(dx, dy), pause: () => this.pause(), mute: () => this.mute(), lean: () => this.lean(), photo: () => this.photo(),
      swipe: way => { if (this.state === 'title') this.swipe(way) }, start: () => this.play(), flying: () => this.state === 'flying',
    })
    this.panels = new Panels(this.saved, () => this.wear())
    for (const type of ['pointermove', 'pointerdown', 'keydown'] as const) addEventListener(type, () => { this.quiet = 0 }, { signal, passive: true })
    // Losing focus is fine, so it can play on a second screen. Hiding the tab stops the picture by itself, and this stops the sound.
    document.addEventListener('visibilitychange', () => { this.sound?.setActive(!document.hidden && this.state === 'flying'); if (!document.hidden) this.stayAwake() }, { signal })
    if (options.stats) { this.stats = document.createElement('output'); this.stats.className = 'stats'; root.append(this.stats) }
    this.showSwitches()
    this.build(options.location ?? this.saved.location, options.seed)

    const sizer = new ResizeObserver(() => { this.resize(); if (this.state === 'paused') this.draw(this.here.balloon.pose(1), 0) })
    sizer.observe(canvas); signal.addEventListener('abort', () => sizer.disconnect())
    this.resize()
    this.last = performance.now()
    this.renderer.setAnimationLoop(now => this.frame(now))
  }

  /** Sets up a location, with the balloon on the ground somewhere nice. */
  private build(id: string | undefined, seed: number) {
    const location = LOCATIONS.find(l => l.id === id) ?? LOCATIONS[0]!, old = this.here as Place | undefined
    if (old) { for (const r of [old.land.root, old.sky.root, old.things.root, old.others.mesh, old.view.root]) this.scene.remove(r); for (const o of [old.land, old.sky, old.things, old.others, old.view]) o.dispose() }
    const world = new World(location), wind = new Wind(seed), start = begin(world, wind, seed)
    const balloon = new Balloon(world, wind, start.x, start.z, this.options.height), things = new Things(world)
    this.here = {
      location, world, wind, balloon, things, bearing: start.bearing, land: new Land(location, this.coarse ? 9_000 : 26_000), sky: createSky(location, start.bearing), others: new Others(world, wind, balloon, seed), life: new Life(things, world, wind), view: new BalloonView(location),
    }
    const { land, sky, others, view } = this.here
    this.scene.add(land.root, sky.root, things.root, others.mesh, view.root)
    this.day = this.options.time ? TIMES.indexOf(this.options.time) : location.opens
    Object.assign(this.eye, { yaw: start.bearing, dragYaw: 0, dragPitch: 0, pitch: 0 }); this.fresh = true; this.aboard = false; this.card = 0; this.page = undefined
    this.wear(); this.sound?.go(location)
    this.saved.location = location.id
    $('place').textContent = location.name; $('blurb').textContent = location.blurb
    const n = LOCATIONS.indexOf(location); [...$('dots').children].forEach((d, i) => d.setAttribute('aria-current', String(i === n)))
    this.root.dataset.location = location.id
  }
  private wear() { this.here.view.wear(clamp(this.saved.balloon ?? 0, 0, PATTERNS.length - 1), this.saved.own ?? OWN) }
  /** Through cloud, to another place. */
  private async go(id: string) {
    if (this.changing) return
    this.changing = true
    this.root.classList.add('cloudy'); this.sound?.setActive(false)
    await new Promise(done => setTimeout(done, 700))
    this.show('title'); this.root.classList.remove('landed', 'again')
    this.build(id, Math.floor(Math.random() * 2 ** 31)); save(this.saved)
    // Let the first few frames go by behind the cloud, while the shaders and the nearest chunks get ready.
    for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame)
    this.root.classList.remove('cloudy'); this.changing = false
  }
  private swipe(way: number) { const n = LOCATIONS.indexOf(this.here.location); void this.go(LOCATIONS[(n + way + LOCATIONS.length) % LOCATIONS.length]!.id) }

  private show(state: State) { this.state = state; this.root.dataset.state = state }
  private play() {
    if (this.state === 'flying' || this.changing || this.panels.isOpen) return
    this.show('flying')
    this.quiet = 0; save(this.saved)
    ;(document.activeElement as HTMLElement | null)?.blur()
    try { this.sound ??= new Sound(this.here.location, setting('muted'), !setting('no-music')); this.sound.setActive(true) } catch { /* Sound is optional. */ }
    this.stayAwake()
  }
  private pause() {
    if (this.state === 'paused') return this.panels.isOpen ? this.panels.close() : this.play()
    if (this.state !== 'flying') return
    if (this.page) { this.picture(); this.draw(this.here.balloon.pose(1), 0) }
    this.show('paused')
    this.root.classList.remove('quiet')
    this.input.clear(); this.haptics.stop()
    this.sound?.setActive(false)
    void this.lock?.release()
    $('resume').focus({ preventScroll: true })
  }
  private mute() { setting('muted', !setting('muted')); this.sound?.setMuted(setting('muted')); this.showSwitches() }
  private music() { setting('no-music', !setting('no-music')); this.sound?.setMusic(!setting('no-music')); this.showSwitches() }
  private showSwitches() { $('mute').setAttribute('aria-pressed', String(setting('muted'))); $('music').setAttribute('aria-checked', String(!setting('no-music'))) }
  private lean() { if (this.state !== 'flying') return; this.aboard = !this.aboard; if (this.aboard) this.here.view.face(this.eye.yaw + this.eye.dragYaw); this.eye.dragYaw = this.eye.dragPitch = 0; $('lean').setAttribute('aria-pressed', String(this.aboard)) }
  private look(dx: number, dy: number) {
    const e = this.eye, k = 3.1 / max(420, min(this.width, 900))
    e.dragYaw = round(e.dragYaw - dx * k); e.dragPitch = clamp(e.dragPitch + dy * k * 0.7, -0.75, 0.9); e.rest = 0
  }
  /** Saves the view. The lettering and buttons aren't on the canvas, so they stay out of the picture. */
  private photo() {
    // Draw the same frame again, because the browser empties the canvas once it has been shown.
    this.renderer.render(this.scene, this.camera)
    this.renderer.domElement.toBlob(blob => { if (blob) void share(blob) })
  }
  /** A small picture for the logbook, the same shape on every screen. Call it before drawing the next frame, which covers it up. */
  private snap() {
    const { camera } = this, { aspect, fov } = camera, c = document.createElement('canvas')
    camera.clearViewOffset(); camera.aspect = 1.5; camera.fov = this.aboard ? 62 : 44; camera.updateProjectionMatrix()
    this.renderer.render(this.scene, camera)
    c.width = 360; c.height = 240; c.getContext('2d')!.drawImage(this.renderer.domElement, 0, 0, 360, 240)
    camera.aspect = aspect; camera.fov = fov
    return c.toDataURL('image/jpeg', 0.72)
  }
  /** Without this an iPad dims while the wind does the flying. */
  private stayAwake() {
    if (this.state !== 'flying' || (this.lock && !this.lock.released)) return
    navigator.wakeLock?.request('screen').then(lock => { this.lock = lock }, () => {})
  }

  private resize() {
    const { clientWidth, clientHeight } = this.renderer.domElement
    if (!clientWidth || !clientHeight) return
    this.width = clientWidth; this.height = clientHeight
    this.renderer.setPixelRatio(min(this.ratio, 2560 / this.width)); this.renderer.setSize(this.width, this.height, false)
    this.camera.aspect = this.width / this.height
  }
  /** If the device can't keep up, thin the plants, then draw fewer pixels. */
  private pace(ms: number) {
    const s = this.slow
    if (ms > 250) { s.time = s.frames = 0; return }
    s.time += ms; s.frames++
    if (s.time < 3000) return
    const mean = s.time / s.frames
    if (mean > 21 && !(this.here.balloon.up < 42 && this.here.land.thin()) && this.ratio > 1) { this.ratio = max(1, this.ratio - 0.25); this.resize() }
    s.time = s.frames = 0
  }

  private landed() {
    const { balloon: b, world, location, life } = this.here, spot = world.spotsNear(b.x, b.z, 40)[0]
    const key = Math.floor(hash(Math.round(b.x), Math.round(b.z), 9) * 2 ** 31), quiet = QUIET[key % QUIET.length]!, title = spot?.moment.title ?? quiet[0], note = spot?.moment.note ?? quiet[1]
    const near = world.nearestSite(b.x, b.z), place = spot?.name ?? (near && hypot(near.x - b.x, near.z - b.z) < 900 ? `Near ${near.name}` : 'Miles from anywhere')
    b.jolt(0.12 + b.touch * 0.15); this.haptics.play(FEEL.land); this.sound?.down(spot?.moment.voice)
    life.gather(spot?.moment, b.x, b.z, key)
    this.page = { location: location.id, place, title, note, date: new Date().toISOString(), drift: Math.round(b.drifted) }
    this.saved.pages.push(this.page); this.saved.count++; save(this.saved)
    $('card-title').textContent = title; $('card-note').textContent = note; $('card-place').textContent = `${place} · ${distance(b.drifted)}`
    this.card = 0.001; this.root.classList.add('landed')
  }
  private away() { this.picture(); this.here.life.leave(); this.card = 0; this.root.classList.remove('landed') }
  private picture() { if (this.page) { this.page.picture = this.snap(); this.page = undefined; save(this.saved) } }

  private frame(now: number) {
    const ms = now - this.last, dt = min(0.1, ms / 1000)
    this.last = now
    if (this.state === 'paused') return
    if (this.ready) this.pace(ms)
    const { here, input } = this, { balloon, wind } = here, flying = this.state === 'flying'
    this.time += dt; this.accumulator += dt
    // On the title it stands there with the burner ticking over, so there's something glowing.
    const hands = flying ? input : { burn: false, vent: false }
    while (this.accumulator >= STEP) {
      const down = balloon.landed
      if (!flying) balloon.idle = 0
      balloon.step(hands)
      if (!down && balloon.landed) this.landed(); else if (down && !balloon.landed) this.away()
      this.accumulator -= STEP
    }
    if (!flying && balloon.landed) balloon.flame = smooth(0.55, 0.95, sin(this.time * 0.9)) * 0.9
    if (!this.options.time && flying) this.day += dt / DAY * TIMES.length
    if (this.card) { this.card += dt; if (this.card > 7) this.picture(); if (this.card > CARD) { this.card = 0; this.root.classList.remove('landed') } }
    const b = wind.at(20); shared.uBreeze.value.x += b[0] * dt * 2; shared.uBreeze.value.y += b[1] * dt * 2
    shared.uWind.value.set(...b).normalize(); shared.uTime.value = this.time % 3600
    this.quiet += dt
    this.root.classList.toggle('quiet', flying && this.quiet > FADE)
    this.draw(balloon.pose(this.accumulator / STEP), dt)
    if (flying) this.dash(dt)
    this.haptics.loop(flying && balloon.flame > 0.5 && input.burn ? FEEL.burn : undefined)
    this.sound?.update({ up: balloon.up, speed: balloon.speed, flame: balloon.flame, vent: input.vent && !balloon.landed, dusk: shared.uStars.value, landed: balloon.landed, others: here.others.list.map(o => [hypot(o.x - balloon.x, o.y - balloon.y, o.z - balloon.z), o.burn]) })
    if (this.stats) {
      const { triangles, calls } = this.renderer.info.render
      this.stats.textContent = `${(1000 / ms).toFixed(0)} fps  ${this.renderer.domElement.width}×${this.renderer.domElement.height}  ${(triangles / 1000).toFixed(0)}k tris  ${calls} calls\n${balloon.speed.toFixed(1)} m/s  ${balloon.up.toFixed(0)} m up  day ${(this.day % TIMES.length).toFixed(2)}`
    }
  }

  /** The ring, the height and the hints. */
  private dash(dt: number) {
    const { balloon: b, wind } = this.here, up = b.up, at = Math.round(wind.layerAt(up)), yaw = this.eye.yaw + this.eye.dragYaw, turn = (a: number) => `${((a - yaw) * 180 / PI).toFixed(1)}deg`
    const point = (id: string, angle: number | undefined, on: boolean) => { const e = $(id); if (angle !== undefined) e.style.setProperty('rotate', turn(angle)); e.style.opacity = on ? '1' : '0' }
    point('drift', atan2(b.vz, b.vx), b.speed > 0.25); point('above', wind.layers[at + 1]?.angle, at + 1 < LAYERS.length); point('below', wind.layers[at - 1]?.angle, at > 0 && !b.landed)
    const text = b.landed ? 'On the ground' : `${Math.round(up)} m`
    if ($('up').textContent !== text) $('up').textContent = text
    // The hints come one at a time on your first flight, each once you've done what the last one said.
    const h = this.hint, first = this.saved.count === 0, n = h.at
    h.held += dt
    if (n === 0 && !b.landed && up > 2) h.at = 1; else if (n === 1 && h.held > 7) h.at = 2; else if (n > 1 && n < HINTS.length && h.held > 9 && (n > 2 || up > 40)) h.at++
    if (h.at !== n) h.held = 0
    const show = this.card ? '' : (first && !(n === 2 && up < 40) ? HINTS[n] : b.landed && b.idle > 9 ? HINTS[0] : '') ?? '', e = $('hint')
    e.classList.toggle('on', !!show); if (show && e.textContent !== show) e.textContent = show
  }

  private draw(pose: Pose, dt: number) {
    const { camera, eye, here } = this, { balloon, world, things, land, sky, others, life, view } = here, first = this.fresh, title = this.state === 'title', calm = this.calm.matches
    const portrait = smooth(1.15, 0.6, camera.aspect), ground = world.height(pose.x, pose.z), up = pose.y - ground, go = (rate: number) => (first ? 1 : ease(rate, dt))
    // Face the way it's drifting, slowly, unless you're looking somewhere else.
    if (title) eye.yaw = here.bearing + sin(this.time * 0.05) * 0.22
    else if (balloon.speed > 1.2) eye.yaw += round(atan2(balloon.vz, balloon.vx) - eye.yaw) * ease(0.16 * smooth(1.2, 3, balloon.speed), dt)
    if (this.input.turn) this.look(-this.input.turn * dt * 330, 0)
    eye.rest = this.input.looking || this.input.burn ? 0 : eye.rest + dt
    if (eye.rest > 5 && !this.aboard) { const back = ease(0.5 * smooth(5, 8, eye.rest), dt); eye.dragYaw -= eye.dragYaw * back; eye.dragPitch -= eye.dragPitch * back }
    eye.aboard += (Number(this.aboard) - eye.aboard) * ease(3.2, dt); if (abs(eye.aboard - Number(this.aboard)) < 0.002) eye.aboard = Number(this.aboard)

    // From outside: level with it near the ground, then higher until you look down over the top of it.
    const yaw = eye.yaw + eye.dragYaw, pitch = clamp(lerp(0.0, 0.27, smooth(12, 320, up)) + eye.dragPitch, -0.32, 1.2), far = lerp(title ? 52 : 47, title ? 76 : 66, portrait) + smooth(0, 300, up) * 12
    eye.pitch += (pitch - eye.pitch) * go(eye.rest ? 1.6 : 9); eye.far += (far - eye.far) * go(1.4)
    const dx = cos(yaw), dz = sin(yaw), inn = smooth(0, 1, eye.aboard), flat = cos(eye.pitch) * eye.far
    // From the basket: near the rim, whichever way you face.
    const lean = lerp(0.1, 0.32, portrait), bx = pose.x + dx * lean, bz = pose.z + dz * lean, swing = calm ? 0 : 1
    let cx = pose.x - dx * flat, cz = pose.z - dz * flat, cy = pose.y + 11.5 + sin(eye.pitch) * eye.far
    cy = max(cy, world.height(cx, cz) + 2.6, min(world.clear(cx, cz), pose.y + 40))
    // See over any hill in between.
    for (const t of [0.35, 0.7]) cy = max(cy, min(pose.y + 40, pose.y + 3 + (world.height(lerp(pose.x, cx, t), lerp(pose.z, cz, t)) - pose.y - 1.5) / t))
    if (first) eye.y = cy - pose.y
    eye.y += (cy - pose.y - eye.y) * go(4); cy = max(pose.y + eye.y, world.height(cx, cz) + 1.6)
    const inside = inn > 0.5 // Moving there is a cut to the basket with a soft edge, because the envelope would be in the way.
    const ex = inside ? bx : cx, ez = inside ? bz : cz, ey = inside ? pose.y + 2.05 : cy
    camera.position.set(0, ey, 0)
    if (inside) { const p = clamp(-0.1 + eye.dragPitch * 1.3, -0.85, 1.15); camera.up.set(swing * pose.swingX * 0.5, 1, swing * pose.swingZ * 0.5); camera.lookAt(dx * cos(p) * 10, ey + sin(p) * 10, dz * cos(p) * 10) }
    else { camera.up.set(0, 1, 0); camera.lookAt(pose.x - ex + dx * 10, pose.y + lerp(12.5, 9, smooth(20, 260, up)), pose.z - ez + dz * 10) }
    const fov = inside ? lerp(62, 76, portrait) : lerp(44, 56, portrait)
    if (abs(camera.fov - fov) > 0.01) camera.fov = fov
    // The title has lettering on it, so the balloon stands to one side, or below.
    eye.shiftX += ((title ? 0.2 * (1 - portrait) : 0) - eye.shiftX) * go(1.1); eye.shiftY += ((title ? 0.015 * portrait : 0) - eye.shiftY) * go(1.1)
    camera.setViewOffset(this.width, this.height, -eye.shiftX * this.width, -eye.shiftY * this.height, this.width, this.height)

    // The scene is drawn around the camera's spot on the ground, so nothing loses precision however far you drift.
    place(world, ex, ez)
    light(lightAt(this.day, here.bearing, here.location.tint), here.location)
    const half = Math.atan(Math.tan(fov * PI / 360) * max(1, camera.aspect) * (1 + 2 * abs(eye.shiftX)))
    view.update(balloon, pose, ex, ez, ground, inside)
    sky.root.position.copy(camera.position); sky.update(this.time * 14, this.time * 6)
    land.update(ex, ez, dx, dz, ey - world.height(ex, ez))
    things.shy.value += ((balloon.landed ? 0 : 1) - things.shy.value) * ease(0.5, dt)
    life.update(balloon, ex, ez, this.time, dt)
    others.update(balloon, ex, ez, shared.uStars.value, dt)
    things.update(ex, ez, yaw, half, first ? 900 : this.ready ? 5 : 40)
    this.wisps.update(things, here.wind, balloon, ex, ez, ey, this.time)
    this.renderer.render(this.scene, camera)
    this.root.classList.toggle('blink', abs(eye.aboard - 0.5) < 0.46)
    this.fresh = false
    if (!this.ready) { this.ready = true; this.root.classList.add('ready') }
  }

  dispose() {
    this.controller.abort(); this.renderer.setAnimationLoop(null)
    this.input.dispose(); this.sound?.dispose(); this.haptics.stop(); void this.lock?.release(); this.stats?.remove(); this.renderer.dispose()
  }
}

/** Somewhere flat and open to start, just upwind of a village, so the first thing you drift over is worth seeing. */
function begin(world: World, wind: Wind, seed: number) {
  const random = mulberry32(seed), ix = Math.floor((random() - 0.5) * 60), iz = Math.floor((random() - 0.5) * 60), main = world.location.sites[0]!
  let site = world.site(ix, iz)
  for (let r = 0; r < 5 && site?.kind !== main; r++) for (let i = -r; i <= r && site?.kind !== main; i++) for (let j = -r; j <= r; j++) { const s = world.site(ix + i, iz + j); if (s?.kind === main) { site = s; break } }
  const [x0, z0] = site ? [site.x, site.z] : [ix * SITE, iz * SITE], way = wind.layers[1]!.angle, from = (site?.r ?? 0) + (world.location.id === 'timimoun' ? 215 : 90)
  let best = { x: x0, z: z0, score: Infinity }
  for (let i = 0; i < 90; i++) {
    const a = way + PI + (random() - 0.5) * 1.5, d = from + random() * 190, x = x0 + cos(a) * d, z = z0 + sin(a) * d, info = world.info(x, z)
    let score = info.slope * 60 + max(0, 34 - info.river) + max(0, 14 - info.lane) + max(0, 14 - info.track) + max(0, 30 - world.lineAt('rail', x, z)) + max(0, 14 - info.edge) * 0.6 + (world.water(x, z) ? 99 : 0) + abs(round(a - way - PI)) * 6
    if (score > best.score) continue
    // Nothing solid under the basket, or between it and the camera.
    for (const [back, side] of [[0, 0], [16, 0], [30, 5], [30, -5], [46, 11], [46, -11], [60, 0], [62, 17], [62, -17], [76, 0], [76, 12], [76, -12]] as const) { const u = x + cos(a) * back - sin(a) * side, v = z + sin(a) * back + cos(a) * side; score += max(0, world.height(u, v) - info.height - 3) * 3; if (world.clear(u, v) > world.height(u, v) + 0.5) score += back ? 16 : 60 }
    if (score < best.score) best = { x, z, score }
  }
  return { x: best.x, z: best.z, bearing: atan2(z0 - best.z, x0 - best.x) }
}
/** Switches that outlast the page, if storage is on. */
const switches = new Map<string, boolean>()
function setting(key: string, to?: boolean) {
  if (to !== undefined) { switches.set(key, to); try { localStorage.setItem(`lofty:${key}`, to ? '1' : '0') } catch { /* It lasts until the page closes. */ } }
  if (!switches.has(key)) try { switches.set(key, localStorage.getItem(`lofty:${key}`) === '1') } catch { switches.set(key, false) }
  return switches.get(key)!
}
async function share(blob: Blob) {
  const file = new File([blob], 'lofty.png', { type: blob.type })
  // On an iPhone or iPad only the share sheet can save to Photos.
  if ('standalone' in navigator && navigator.maxTouchPoints > 1 && navigator.canShare?.({ files: [file] })) {
    try { return await navigator.share({ files: [file] }) } catch (error) { if ((error as Error).name === 'AbortError') return }
  }
  const url = URL.createObjectURL(file)
  Object.assign(document.createElement('a'), { href: url, download: file.name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
