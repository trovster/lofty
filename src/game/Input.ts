import type { Hands } from '../sim/Balloon.ts'

const BURN = ['Space', 'ArrowUp', 'KeyW'], VENT = ['ArrowDown', 'KeyS'], LEFT = ['ArrowLeft', 'KeyA'], RIGHT = ['ArrowRight', 'KeyD']
/** Hold still for this many milliseconds to burn. Move this many pixels first, and you look round instead. */
const HOLD = 120, MOVED = 9
/** A quick tap gives a short puff. */
const PUFF = 260

interface Actions { look(dx: number, dy: number): void; pause(): void; mute(): void; lean(): void; photo(): void; /** Left or right, on the title. */ swipe(way: number): void; start(): void; flying(): boolean }

/** One finger burns, or looks round if it moves. A second finger vents, and so does the button. */
export class Input implements Hands {
  private keys = new Set<string>()
  private finger?: { id: number; x: number; y: number; startX: number; startY: number; mode: 'wait' | 'burn' | 'look' }
  private second?: number
  private venting = false
  private puff = 0
  private timer = 0
  private controller = new AbortController()

  constructor(surface: HTMLElement, vent: HTMLElement, act: Actions) {
    const options = { signal: this.controller.signal }
    addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.('input, .panel')) return
      const on = (list: string[]) => list.includes(e.code), press = e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter')
      if (press) return
      if (!act.flying()) {
        if (e.repeat) return
        if (on(LEFT)) act.swipe(-1); else if (on(RIGHT)) act.swipe(1); else if (on(BURN) || e.code === 'Enter') { e.preventDefault(); act.start(); if (on(BURN)) this.keys.add(e.code) }
      } else if (on([...BURN, ...VENT, ...LEFT, ...RIGHT])) { e.preventDefault(); this.keys.add(e.code) }
      if (e.repeat) return
      if (e.code === 'KeyP' || e.code === 'Escape') act.pause(); else if (e.code === 'KeyM') act.mute(); else if (e.code === 'KeyC') act.lean(); else if (e.code === 'KeyF') act.photo()
    }, options)
    addEventListener('keyup', e => this.keys.delete(e.code), options)
    addEventListener('blur', () => this.clear(), options)
    document.addEventListener('visibilitychange', () => document.hidden && this.clear(), options)

    surface.addEventListener('pointerdown', e => {
      if (e.button) return
      if (this.finger) { if (e.pointerId !== this.finger.id) this.second = e.pointerId; return }
      surface.setPointerCapture(e.pointerId)
      const f = this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, mode: 'wait' as 'wait' | 'burn' | 'look' }
      clearTimeout(this.timer)
      this.timer = window.setTimeout(() => { if (this.finger === f && f.mode === 'wait') f.mode = 'burn' }, HOLD)
    }, options)
    surface.addEventListener('pointermove', e => {
      const f = this.finger
      if (f?.id !== e.pointerId) return
      if (f.mode === 'wait' && Math.hypot(e.clientX - f.startX, e.clientY - f.startY) > MOVED) f.mode = 'look'
      if (f.mode !== 'wait' && act.flying()) act.look(e.clientX - f.x, e.clientY - f.y)
      f.x = e.clientX; f.y = e.clientY
    }, options)
    const end = (e: PointerEvent) => {
      if (this.second === e.pointerId) this.second = undefined
      const f = this.finger
      if (f?.id !== e.pointerId) return
      this.finger = undefined; this.second = undefined
      if (e.type !== 'pointerup') return
      const dx = e.clientX - f.startX
      if (!act.flying()) { if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(e.clientY - f.startY)) act.swipe(dx < 0 ? 1 : -1) } else if (f.mode === 'wait') this.puff = performance.now() + PUFF
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) surface.addEventListener(type, end, options)
    vent.addEventListener('pointerdown', e => { if (!e.button) { vent.setPointerCapture(e.pointerId); this.venting = true } }, options)
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) vent.addEventListener(type, () => { this.venting = false }, options)
    for (const el of [surface, vent]) el.addEventListener('contextmenu', e => e.preventDefault(), options)
    // Safari pinches the page, whatever the viewport tag says.
    for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, e => e.preventDefault(), { ...options, passive: false })
  }
  private down(list: string[]) { return list.some(k => this.keys.has(k)) }
  get vent() { return this.venting || this.second !== undefined || this.down(VENT) }
  get burn() { return !this.vent && (this.finger?.mode === 'burn' || performance.now() < this.puff || this.down(BURN)) }
  /** Looking round with the keys, -1 to 1. */
  get turn() { return Number(this.down(RIGHT)) - Number(this.down(LEFT)) }
  get looking() { return this.finger?.mode === 'look' || this.turn !== 0 }
  clear() { this.keys.clear(); this.finger = this.second = undefined; this.venting = false; this.puff = 0 }
  dispose() { this.controller.abort(); this.clear() }
}
