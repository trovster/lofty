import { LOCATIONS } from '../sim/Locations.ts'
import { PAGES, distance, read, write } from '../sim/Logbook.ts'
import type { Page, Saved } from '../sim/Logbook.ts'
import { OWN, PATTERNS, portrait } from '../game/Patterns.ts'

const KEY = 'lofty:book'
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, props: object = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); Object.assign(e, props); e.append(...children); return e }

export function load(): Saved { try { return read(localStorage.getItem(KEY)) } catch { return read(null) } }
export function save(saved: Saved) {
  try { localStorage.setItem(KEY, write(saved)) } catch {
    // Full up: let go of the oldest pictures first. If storage is off altogether, the book lasts until you close the page.
    const old = saved.pages.find(p => p.picture)
    if (old) { delete old.picture; save(saved) }
  }
}

/** The balloon chooser and the logbook. */
export class Panels {
  private open?: HTMLElement
  private from?: HTMLElement
  private saved: Saved
  private wear: () => void
  private pages = 0
  constructor(saved: Saved, wear: () => void) {
    this.saved = saved; this.wear = wear
    for (const p of document.querySelectorAll<HTMLElement>('.panel')) {
      p.querySelector('.close')!.addEventListener('click', () => this.close())
      p.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); this.close() } })
    }
    for (const b of document.querySelectorAll<HTMLElement>('[data-open]')) b.addEventListener('click', () => { this.from = b; this.show(b.dataset.open!) })
  }
  get isOpen() { return !!this.open }
  show(id: string) {
    this.close(); this.open = $(id)
    if (id === 'balloons') this.balloons(); else this.book()
    this.open.hidden = false; this.open.querySelector<HTMLElement>('.close')!.focus({ preventScroll: true })
  }
  close() { if (this.open) { this.open.hidden = true; this.open = undefined; this.from?.focus({ preventScroll: true }) } }

  private balloons() {
    const list = $('patterns'), { saved } = this, own = saved.own ?? OWN
    list.replaceChildren(...PATTERNS.map(({ name }, i) => {
      const left = PAGES[i]! - saved.count, locked = left > 0, picture = portrait(i, own)
      const b = make('button', { type: 'button', disabled: locked }, picture, make('span', { textContent: locked ? `${left} more ${left === 1 ? 'landing' : 'landings'}` : name }))
      b.setAttribute('aria-pressed', String((saved.balloon ?? 0) === i))
      b.addEventListener('click', () => { saved.balloon = i; save(saved); this.wear(); for (const o of list.children) o.setAttribute('aria-pressed', String(o === b)); $('own').hidden = i !== PATTERNS.length - 1; if (i === PATTERNS.length - 1) $('own').scrollIntoView({ block: 'nearest' }) })
      return b
    }))
    $('own').hidden = saved.balloon !== PATTERNS.length - 1
    $('colours').replaceChildren(...own.map((value, i) => {
      const input = make('input', { type: 'color', value, ariaLabel: `Colour ${i + 1}` })
      input.addEventListener('input', () => {
        const colours = [...(saved.own ?? OWN)]; colours[i] = input.value; saved.own = colours; save(saved); this.wear()
        list.lastElementChild!.querySelector('canvas')!.replaceWith(portrait(PATTERNS.length - 1, colours))
      })
      return input
    }))
  }
  private book() {
    const { pages, count } = this.saved, list = $('pages'), SHOWN = 24
    $('count').textContent = count ? `${count} ${count === 1 ? 'landing' : 'landings'}` : 'Your landings go in here. The first page is waiting.'
    this.pages = SHOWN
    const latest = [...pages].reverse(), more = make('button', { type: 'button', className: 'plain', textContent: 'Older pages' })
    list.replaceChildren(...latest.slice(0, SHOWN).map(p => this.page(p)))
    more.addEventListener('click', () => { more.before(...latest.slice(this.pages, this.pages + SHOWN).map(p => this.page(p))); this.pages += SHOWN; if (this.pages >= latest.length) more.remove() })
    if (latest.length > SHOWN) list.append(more)
  }
  private page(p: Page) {
    const place = LOCATIONS.find(l => l.id === p.location)?.name ?? '', when = new Date(p.date)
    const picture = p.picture ? make('img', { src: p.picture, alt: `The view after landing: ${p.place}`, width: 240, height: 160 }) : make('div', { className: 'blank' })
    return make('article', {}, picture, make('h3', { textContent: p.title }), make('p', { textContent: p.note }),
      make('small', { textContent: [p.place, place, Number.isNaN(+when) ? '' : when.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }), p.drift > 20 ? `drifted ${distance(p.drift)}` : ''].filter(Boolean).join(' · ') }))
  }
}
