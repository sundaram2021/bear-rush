import { it, expect } from 'vitest'
import { Game } from '../src/game/game'
import type { Renderer } from '../src/engine/renderer'
import type { Input } from '../src/engine/input'
import type { Audio } from '../src/engine/audio'
import { seededRandom } from '../src/game/noise'
import { CONFIG } from '../src/game/config'

it('soaks streamed traversal at fixed 60 Hz across weather and fresh starts', { timeout: 180000 }, () => {
  const original = Math.random
  Math.random = seededRandom(427)
  try {
    const renderer = {
      canvas: { clientWidth: 1280, clientHeight: 720 },
      shadowMapSize: 1024,
      render() {},
    } as unknown as Renderer
    let dx = 0,
      attempt = false
    const input = {
      move: { x: 0, y: 1 },
      takeLook: () => ({ x: dx, y: 0 }),
      endFrame() {},
      reset() {},
      held: (key: string) => key === 'sprint',
      consume: () => attempt,
    } as unknown as Input
    const audio = { unlock() {}, startForest() {}, updateRiver() {}, stopForest() {}, play() {} } as unknown as Audio
    const game = new Game(renderer, input, audio, { hint() {}, popup() {}, hurt() {}, tutorialDone() {}, end() {} })
    const duration = Number(import.meta.env.TRAVERSE_SECONDS ?? 30)
    let runs = 1,
      meters = 0,
      collected = 0,
      maxNoLead = 0,
      noLead = 0
    let detours = 0,
      slowSeconds = 0,
      previousMeters = 0
    game.start(false)
    for (let i = 0; i < duration * 60; i++) {
      if (game.mode === 'ended') {
        game.start(false)
        runs++
      }
      const before = game.run
      if (i % 60 === 0) {
        // A human can steer around a solid trunk. Give the automated player
        // one second of lateral input if the straight route stops advancing.
        slowSeconds = i > 0 && meters - previousMeters < 0.5 ? slowSeconds + 1 : 0
        expect(slowSeconds).toBeLessThan(8)
        previousMeters = meters
        input.move.x = slowSeconds ? (detours++ % 2 ? -1 : 1) : 0
        input.move.y = slowSeconds ? -0.25 : 1
      }
      if (i % 15 === 0) {
        const lead = game.mapSnapshot.lead
        noLead = lead ? 0 : noLead + 0.25
        maxNoLead = Math.max(maxNoLead, noLead)
        dx = lead ? Math.max(-0.018, Math.min(0.018, lead.bearing * 0.044)) : 0.003
        const fishing = lead?.kind === 'salmon' && lead.distance < 3.65 && game.player.wading
        if (!slowSeconds) input.move.y = fishing ? 0.47 : 1
        attempt = (lead?.state === 'exhausted' && lead.distance < 7) || (fishing && lead.distance < 2.5)
      }
      game.step(1 / 60)
      attempt = false
      if (i % 2 === 0) game.render(1, 1 / 30)
      if (i % 60 === 0) {
        expect(game.world.chunkCount).toBe(25)
        expect(game.food.count).toBeLessThanOrEqual(CONFIG.run.maxFood)
        expect(game.hazards.count).toBeLessThanOrEqual(CONFIG.run.maxHazards)
        expect(game.run.score).toBeGreaterThanOrEqual(before.score)
        expect(game.riverHazards.count).toBe(CONFIG.river.logCount)
        expect(game.player.stamina).toBeGreaterThanOrEqual(0)
        expect(game.player.stamina).toBeLessThanOrEqual(1)
        expect(Number.isFinite(game.player.position.length())).toBe(true)
      }
      meters += game.run.distance - before.distance
      collected += game.run.collected - before.collected
    }
    if (import.meta.env.TRAVERSE_SECONDS) console.log({ duration, runs, meters, collected, maxNoLead, detours })
    expect(meters).toBeGreaterThan(3 * duration)
    expect(collected).toBeGreaterThanOrEqual(1)
    expect(maxNoLead).toBeLessThan(10)
  } finally {
    Math.random = original
  }
})
