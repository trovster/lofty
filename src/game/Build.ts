import { BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Euler, Float32BufferAttribute, IcosahedronGeometry, Matrix4, Quaternion, Vector3 } from 'three'
import { hash } from '../sim/Noise.ts'

export type V3 = readonly [number, number, number]
export type Paint = string | ((x: number, y: number, z: number) => string)
const m = new Matrix4(), q = new Quaternion(), e = new Euler(), colour = new Color(), a = new Vector3(), b = new Vector3(), UP = new Vector3(0, 1, 0)

/** What a part is made of: plain paint, paint that takes the thing's own colour, a window that lights up at night, or skin. */
export const PLAIN = 0, DYED = 1, WINDOW = 2, SKIN = 3
/** How a part moves: a waving arm, turning sails, a beating wing, or a flag. */
export const ARM = 1, SAIL = 2, WING = 3, FLAG = 4

/** Puts simple shapes together into one flat-shaded shape. From Roll. */
export class Build {
  private p: number[] = []
  private c: number[] = []
  private s: number[] = []
  private act: number[] = []
  private moves = false
  private parts = 0
  /** Everything added next is made of this, moves like this about a point, and is moved by this. */
  stuff = PLAIN
  action: readonly [kind: number, x: number, y: number, z: number] = [0, 0, 0, 0]
  base = new Matrix4()
  private vary: number
  constructor(vary = 0.05) { this.vary = vary }
  as(stuff: number) { this.stuff = stuff; return this }
  add(g: BufferGeometry, paint: Paint, at: V3 = [0, 0, 0], turn: V3 = [0, 0, 0], size: V3 | number = 1) {
    const flat = g.index ? g.toNonIndexed() : g, s = typeof size === 'number' ? [size, size, size] as const : size
    flat.applyMatrix4(m.compose(a.set(...at), q.setFromEuler(e.set(...turn, 'YXZ')), b.set(...s))).applyMatrix4(this.base)
    return this.take(flat, paint)
  }
  private take(flat: BufferGeometry, paint: Paint) {
    // The fraction is a different number for each part, so windows don't all light up at once.
    const { array: p } = flat.attributes.position!, stuff = this.stuff + 0.9 * hash(this.parts++, 7, 5)
    for (let i = 0; i < p.length; i += 9) {
      const x = (p[i]! + p[i + 3]! + p[i + 6]!) / 3, y = (p[i + 1]! + p[i + 4]! + p[i + 7]!) / 3, z = (p[i + 2]! + p[i + 5]! + p[i + 8]!) / 3
      colour.set(typeof paint === 'string' ? paint : paint(x, y, z))
      const k = 1 + (hash(Math.round(x * 90), Math.round(z * 90 + y * 170), 3) - 0.5) * 2 * this.vary
      for (let j = 0; j < 9; j++) this.p.push(p[i + j]!)
      for (let j = 0; j < 3; j++) { this.c.push(colour.r * k, colour.g * k, colour.b * k); this.s.push(stuff); this.act.push(...this.action) }
    }
    this.moves ||= !!this.action[0]
    flat.dispose()
    return this
  }
  box(paint: Paint, at: V3, size: V3, turn?: V3) { return this.add(new BoxGeometry(...size), paint, at, turn) }
  ball(paint: Paint, at: V3, r: V3 | number, detail = 1, turn?: V3) { return this.add(new IcosahedronGeometry(1, detail), paint, at, turn, r) }
  /** `r` is the radius at the bottom and `R` at the top. */
  tube(paint: Paint, at: V3, r: number, R: number, tall: number, n = 8, turn?: V3) { return this.add(new CylinderGeometry(R, r, tall, n), paint, at, turn) }
  cone(paint: Paint, at: V3, r: number, tall: number, n = 8, turn?: V3) { return this.add(new ConeGeometry(r, tall, n), paint, at, turn) }
  /** A round bar from one point to another. */
  bar(paint: Paint, from: V3, to: V3, r: number, R = r, n = 5) {
    a.set(...to).sub(b.set(...from)); const long = a.length(), g = new CylinderGeometry(R, r, long, n, 1, n > 5)
    g.applyMatrix4(m.makeRotationFromQuaternion(q.setFromUnitVectors(UP, a.divideScalar(long))).setPosition((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2)).applyMatrix4(this.base)
    return this.take(g.toNonIndexed(), paint)
  }
  /** A flat shape. */
  tri(paint: Paint, ...corners: V3[]) {
    const g = new BufferGeometry(), p: number[] = []
    for (let i = 1; i + 1 < corners.length; i++) p.push(...corners[0]!, ...corners[i]!, ...corners[i + 1]!)
    g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.applyMatrix4(this.base)
    return this.take(g, paint)
  }
  /** A pitched roof along x, with its gable ends. */
  roof(paint: Paint, at: V3, long: number, wide: number, rise: number, ends?: Paint) {
    const [x, y, z] = at, l = long / 2, w = wide / 2
    this.tri(paint, [x - l, y, z + w], [x + l, y, z + w], [x + l, y + rise, z], [x - l, y + rise, z]); this.tri(paint, [x + l, y, z - w], [x - l, y, z - w], [x - l, y + rise, z], [x + l, y + rise, z])
    const stuff = this.stuff
    if (ends) this.stuff = PLAIN
    const k = ends ? 0.94 : 1
    this.tri(ends ?? paint, [x + l * k, y, z + w], [x + l * k, y, z - w], [x + l * k, y + rise, z]); this.tri(ends ?? paint, [x - l * k, y, z - w], [x - l * k, y, z + w], [x - l * k, y + rise, z])
    this.stuff = stuff
    return this
  }
  done() {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.p, 3)); g.setAttribute('paint', new Float32BufferAttribute(this.c, 3)); g.setAttribute('stuff', new Float32BufferAttribute(this.s, 1))
    if (this.moves) g.setAttribute('act', new Float32BufferAttribute(this.act, 4))
    g.computeVertexNormals()
    return g
  }
}
