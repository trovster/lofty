/** One landing. */
export interface Page { location: string; place: string; title: string; note: string; date: string; drift: number; picture?: string }
export interface Saved { pages: Page[]; location?: string; balloon?: number; own?: string[]; count: number }
/** Pictures are a few kilobytes each, and browsers give a game about five megabytes. */
export const KEPT = 150

const text = (v: unknown): v is string => typeof v === 'string'
/** Reads what was saved. Anything that can't be read becomes an empty book rather than an error. */
export function read(json: string | null): Saved {
  const empty: Saved = { pages: [], count: 0 }
  try {
    const data = JSON.parse(json ?? '') as Partial<Saved> | null
    if (!data || !Array.isArray(data.pages)) return empty
    const pages = data.pages.filter(p => p && text(p.location) && text(p.place) && text(p.title) && text(p.note) && text(p.date) && Number.isFinite(p.drift) && (p.picture === undefined || /^data:image\//.test(p.picture)))
    return {
      pages, count: Math.max(pages.length, Number.isFinite(data.count) ? data.count! : 0),
      location: text(data.location) ? data.location : undefined, balloon: Number.isInteger(data.balloon) ? data.balloon : undefined,
      own: Array.isArray(data.own) && data.own.every(c => /^#[0-9a-f]{6}$/i.test(c)) ? data.own : undefined,
    }
  } catch { return empty }
}
export function write(saved: Saved) { return JSON.stringify({ ...saved, pages: saved.pages.slice(-KEPT) }) }
/** Pages needed for each of the twelve patterns. The first few are there from the start, and the rest turn up as the book fills. */
export const PAGES = [0, 0, 0, 0, 1, 2, 3, 5, 7, 10, 14, 0]
export const distance = (metres: number) => (metres < 950 ? `${Math.round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`)
