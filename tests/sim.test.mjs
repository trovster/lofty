import assert from 'node:assert/strict'
import { after, describe, test } from 'node:test'
import { modules } from './harness.mjs'

const { server, result: [{ Wind }, log] } =
  await modules(['sim/Wind', 'sim/Logbook'])
after(() => server.close())
test('there is always a wind within 50° or so of where you want to go, and it never jumps', () => {
  for (let seed = 0; seed < 200; seed++) {
    const { layers } = new Wind(seed), wind = new Wind(seed)
    for (let a = 0; a < 360; a += 3) {
      const off = Math.min(...layers.map(l => Math.abs(Math.atan2(Math.sin(l.angle - a * Math.PI / 180), Math.cos(l.angle - a * Math.PI / 180)))))
      assert.ok(off < 50 * Math.PI / 180, `seed ${seed}, ${a}°: ${off * 180 / Math.PI}`)
    }
    let last = wind.at(0)
    for (let up = 0; up <= 600; up += 0.5) {
      const now = wind.at(up), speed = Math.hypot(...now)
      assert.ok(Math.hypot(now[0] - last[0], now[1] - last[1]) < 0.35 && speed <= 9.01 && (up < 60 || speed >= 3), `${up} m`)
      last = now
    }
  }
})


describe('the logbook', () => {
  const page = { location: 'england', place: 'Little Marrow', title: 'Geese', note: 'Hm.', date: '2026-12-26', drift: 1200 }
  test('comes back as it was written', () => assert.deepEqual(log.read(log.write({ pages: [page], count: 1, location: 'england', balloon: 2, own: ['#ffffff'] })), { pages: [page], count: 1, location: 'england', balloon: 2, own: ['#ffffff'] }))
  test('is empty when the saved data makes no sense', () => {
    for (const bad of [null, '', '{', '[]', 'null', '7', '{"pages":7}']) assert.deepEqual(log.read(bad), { pages: [], count: 0 })
    assert.deepEqual(log.read(JSON.stringify({ pages: [null, 3, {}, page, { ...page, picture: 'javascript:alert(1)' }] })).pages, [page])
  })
  test('lets go of the oldest pages rather than filling up', () => assert.equal(log.read(log.write({ pages: Array(400).fill(page), count: 400 })).pages.length, log.KEPT))
})
