import assert from 'node:assert/strict'
import { after, describe, test } from 'node:test'
import { modules } from './harness.mjs'

const { server, result: [{ LAYERS, Wind }, { World, SOLID }, { LOCATIONS }, { Balloon, STEP, CEILING }, { MOMENTS }] } =
  await modules(['sim/Wind', 'sim/World', 'sim/Locations', 'sim/Balloon', 'sim/Moments'])
after(() => server.close())
const HOLD = { burn: true, vent: false }, VENT = { burn: false, vent: true }, OFF = { burn: false, vent: false }
const start = seed => [(seed * 7919) % 9000 - 4500, (seed * 104729) % 9000 - 4500]
const run = (b, hands, seconds, each) => { for (let t = 0; t < seconds; t += STEP) { b.step(hands); if (each?.(t) === false) return t } return seconds }

/** Everything that has to be true in every location. Each has its own test file, so that they run side by side. */
export const check = id => {
  const location = LOCATIONS.find(l => l.id === id)
  describe(location.name, () => {
    const world = new World(location)
    test('holding the burner lifts off within 4 s and never passes the ceiling', () => {
      const b = new Balloon(world, new Wind(3), 0, 0)
      assert.ok(run(b, HOLD, 5, () => b.landed) < 4)
      let top = 0
      run(b, HOLD, 400, () => { top = Math.max(top, b.y); assert.ok(b.up > -0.01) })
      assert.ok(top > CEILING - 40 && top <= CEILING, `${top}`)
    })
    test('the hardest landing is still soft', () => {
      for (let seed = 0; seed < 14; seed++) {
        const b = new Balloon(world, new Wind(seed), ...start(seed), 20 + seed * 40)
        run(b, VENT, 900, () => !b.landed)
        assert.ok(b.landed, `seed ${seed} never landed`); assert.ok(b.touch < 1, `seed ${seed}: ${b.touch} m/s`)
        assert.ok(!world.water(b.x, b.z), `seed ${seed} landed in water`)
      }
    })
    test('hands off for 30 minutes, it stays between 60 and 300 m and is never jerked about', () => {
      for (let seed = 0; seed < 3; seed++) {
        const b = new Balloon(world, new Wind(seed), ...start(seed), 120)
        let last = 0
        run(b, OFF, 1800, () => { assert.ok(b.up > 60 && b.up < 300, `${b.up}`); assert.ok(Math.abs(b.vy - last) < 0.4); last = b.vy })
      }
    })
    test('drifting low never puts the basket or the envelope into anything', () => {
      for (let seed = 0; seed < 6; seed++) {
        const b = new Balloon(world, new Wind(seed), ...start(seed + 50), 12)
        let n = 0
        // Skim along: burn below 9 m and let it settle above.
        for (let t = 0; t < 600; t += STEP) {
          b.step(b.up < 9 ? HOLD : { burn: false, vent: b.up > 14 })
          if (n++ % 6) continue
          for (const thing of world.around(b.x, b.z, 20)) {
            const size = SOLID[thing.kind]; if (!size) continue
            const gap = Math.hypot(thing.x - b.x, thing.z - b.z) - size[1] * thing.size, top = thing.y + size[0] * thing.size
            assert.ok(gap > 1.2 || b.y > top - 1.2, `basket in a ${thing.kind}: ${gap.toFixed(1)} m away, ${(top - b.y).toFixed(1)} m below its top`)
            assert.ok(gap > 8.5 || b.y > top - 10, `envelope in a ${thing.kind}: ${gap.toFixed(1)} m away, ${(top - b.y).toFixed(1)} m below its top`)
          }
        }
      }
    })
    test('there is open ground within 400 m of anywhere, and somewhere special to land', () => {
      const open = (x, z) => { for (let a = 0; a < 12; a++) for (const r of [0, 7, 14]) { const u = x + Math.cos(a / 2) * r, v = z + Math.sin(a / 2) * r; if (world.water(u, v) || Math.hypot(...world.slope(u, v)) > 0.4) return false } return world.around(x, z, 15).every(t => !SOLID[t.kind] || Math.hypot(t.x - x, t.z - z) > 15 + SOLID[t.kind][1] * t.size * 0.5) }
      for (let i = 0; i < 12; i++) {
        const [x, z] = start(i * 31 + 5)
        let found = false
        for (let r = 0; r <= 400 && !found; r += 25) for (let a = 0; a < 6.28 && !found; a += 0.35) found = open(x + Math.cos(a) * r, z + Math.sin(a) * r)
        assert.ok(found, `nowhere near ${x}, ${z}`)
      }
      // A 10 km drift, looking half a kilometre to each side.
      const keys = new Set(), titles = new Set()
      for (let x = 0; x <= 10_000; x += 400) for (const s of world.spotsNear(x, 300, 500)) { keys.add(s.key); titles.add(s.moment.title) }
      assert.ok(keys.size >= 15 && keys.size <= 45, `${keys.size} spots`); assert.ok(titles.size >= 6, `${titles.size} different`)
    })
    test('every landing moment can happen', () => {
      const tags = new Set(['field', ...location.sites.map(s => s.name)]), seen = new Set()
      for (let i = 0; i < 9000; i++) for (const t of location.tags(world.info((i % 95) * 131 - 6000, Math.floor(i / 95) * 137 - 6000))) seen.add(t)
      for (const m of MOMENTS[location.id]) assert.ok(tags.has(m.where) || seen.has(m.where), `${m.title}: no ${m.where}`)
    })
    test('burning and venting is enough to land within 60 m of a place 2 km away', () => {
      const misses = []
      const seeds = 10
      for (let seed = 0; seed < seeds; seed++) {
        const wind = new Wind(seed), [x, z] = start(seed + 9), a = seed * 2.4, tx = x + Math.cos(a) * 2000, tz = z + Math.sin(a) * 2000
        const b = new Balloon(world, wind, x, z)
        misses.push(Math.round(pilot(world, wind, b, tx, tz)))
      }
      assert.ok(misses.filter(m => m < 60).length >= seeds * 0.8, `missed by ${misses.join(', ')} m`)
    })
  })
}

/** Rides whichever layer leads closest, and comes down once the way down ends there. */
function pilot(world, wind, b, tx, tz) {
  // How far a descent drifts from each height. The wind is the same everywhere at one height, so this only needs working out once.
  const drift = [[0, 0]]
  for (let h = 1; h <= 600; h++) { const [wx, wz] = wind.at(h), v = Math.max(0.45, Math.min(3.5, 0.45 + h * 0.2)), [x, z] = drift[h - 1]; drift.push([x + wx / v, z + wz / v]) }
  const fall = (x, z, up) => { const [dx, dz] = drift[Math.max(0, Math.min(600, Math.round(up)))]; return Math.hypot(tx - x - dx, tz - z - dz) }
  const heights = [40, ...LAYERS.slice(1).map((h, i) => (h + (LAYERS[i + 2] ?? 480)) / 2)]
  let aim = 120, down = false, next = 0
  for (let t = 0; t < 5400; t += STEP) {
    const up = b.up
    if (t >= next) {
      next = t + 1
      // On the way down, short burns and longer vents still make small corrections.
      if (down) { if (up > 25 && fall(b.x, b.z, up) > 70) down = false }
      else if (up > 15 && fall(b.x + b.vx * 2, b.z + b.vz * 2, up) < 30) down = true
      else {
        // Try each layer for a while, allowing for the ride there, and pick the one whose way down passes nearest.
        let best = Infinity, last = aim
        for (const h of heights) {
          let x = b.x, z = b.z, u = up
          for (let s = 0; s < 420; s += 4) {
            const d = fall(x, z, u) + s * 0.25 + (h === last ? 0 : 12)
            if (d < best) { best = d; aim = h }
            const [wx, wz] = wind.at(u); x += wx * 4; z += wz * 4; u += Math.max(-7, Math.min(11, h - u))
          }
        }
      }
    }
    b.step(down ? VENT : { burn: up + b.vy * 2 < aim, vent: up + b.vy * 2 > aim + 12 })
    if (b.landed && t > 20) { const miss = Math.hypot(b.x - tx, b.z - tz); if (miss < 60) return miss; down = false }
  }
  return Math.hypot(b.x - tx, b.z - tz)
}
