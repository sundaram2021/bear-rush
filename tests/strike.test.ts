import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { FoodField } from '../src/game/food'
import { Player } from '../src/game/player'
import { Terrain } from '../src/game/terrain'
import type { World } from '../src/game/world'
import { Game } from '../src/game/game'
import { CONFIG, FOOD_KINDS, type FoodKind } from '../src/game/config'
import type { Input } from '../src/engine/input'
import type { Audio } from '../src/engine/audio'
import type { Renderer } from '../src/engine/renderer'

function hunt() {
  const sounds: string[] = []
  const messages: string[] = []
  let pressed = false
  const renderer = {
    canvas: { clientWidth: 1280, clientHeight: 720 },
    shadowMapSize: 1024,
    render() {},
  } as unknown as Renderer
  const input = {
    move: { x: 0, y: 0 },
    takeLook: () => ({ x: 0, y: 0 }),
    endFrame() {},
    reset() {
      pressed = false
    },
    held: () => false,
    consume: () => {
      const value = pressed
      pressed = false
      return value
    },
  } as unknown as Input
  const audio = {
    unlock() {},
    startForest() {},
    stopForest() {},
    pauseForest() {},
    resumeForest() {},
    updateRiver() {},
    play: (sound: string) => sounds.push(sound),
  } as unknown as Audio
  const game = new Game(renderer, input, audio, {
    hint() {},
    popup(text) {
      messages.push(text)
    },
    hurt() {},
    tutorialDone() {},
    end() {},
  })
  const terrain = game.world.terrain
  const p = game.player
  function stage(kind: FoodKind, distance = 5.7) {
    game.start(false)
    game.food.reset()
    if (kind === 'salmon') {
      const x = terrain.riverX(0)
      p.position.set(x, terrain.heightAt(x, -distance), -distance)
      p.root.position.copy(p.position)
    }
    const at = p.position.clone()
    at.z += distance
    game.food.spawn(kind, at, terrain)
    return game.food.group.children[0]
  }
  function frames(count: number) {
    for (let i = 0; i < count; i++) game.step(1 / 60)
  }
  return {
    game,
    stage,
    input,
    frames,
    p,
    terrain,
    sounds,
    messages,
    tap() {
      pressed = true
    },
  }
}

describe('one-button hunts', () => {
  it.each(FOOD_KINDS.filter((k) => k !== 'honey'))(
    'turns to fresh %s behind a stationary bear, animates, scores once and releases the rig',
    (kind) => {
      const { game, stage, p, frames, tap, sounds, messages } = hunt()
      const fish = kind === 'salmon'
      const animal = stage(kind, fish ? 4.1 : 5.7)
      expect(game.mapSnapshot.huntReady).toBe(kind)
      expect(game.mapSnapshot.lead?.kind).toBe(kind)
      expect(game.mapSnapshot.lead?.fatigue).toBe(0)
      const start = p.position.clone()
      tap()
      frames(12)
      expect(game.mapSnapshot.huntReady).toBeNull()
      expect(game.mapSnapshot.striking).toBe(true)
      expect(p.position.distanceTo(start)).toBeLessThan(3.2)
      expect(p.forward.z).toBeGreaterThan(0.95)
      expect(p.rig.jaw!.rotation.x).toBeLessThan(-0.28)
      expect(p.rig.legs[0].getObjectByName('wrist')!.rotation.x).toBeLessThan(-0.2)
      expect(game.run.collected).toBe(0)
      frames(18)
      expect(p.strike?.landed).toBe(true)
      if (fish) expect(animal.parent).toBe(p.rig.head)
      else {
        expect(animal.parent).toBe(game.world.scene)
        expect(animal.getObjectByName('body')!.position.y).toBeLessThan(0)
      }
      expect(game.run.tally[kind]).toBe(1)
      expect(game.run.score).toBe(CONFIG.score[kind] + game.run.travelPoints)
      expect(sounds).toContain(fish ? 'fish-catch' : 'bear-catch')
      expect(messages.filter((m) => m.startsWith('+'))).toHaveLength(1)
      tap()
      frames(42)
      expect(game.run.collected).toBe(1)
      expect(p.strike).toBeUndefined()
      expect(p.cooldown).toBe(0)
      expect(animal.parent).toBeNull()
      expect(p.rig.jaw!.rotation.x).toBe(0)
    },
  )

  it('reaches fleeing animals at the outside of the green marker across twelve phases of their escape gait', () => {
    const terrain = new Terrain()
    const bear = new Player({ terrain } as World)
    for (const kind of FOOD_KINDS) {
      if (kind === 'honey' || kind === 'salmon') continue
      for (let phase = 0; phase < 12; phase++) {
        bear.reset()
        const field = new FoodField()
        const pos = bear.position.clone()
        pos.z += CONFIG.hunt.landReach - 0.001
        field.spawn(kind, pos, terrain)
        const [actor] = (field as unknown as { actors: { state: string; age: number; velocity: Vector3 }[] }).actors
        actor.state = 'fleeing'
        actor.age = phase / 10
        actor.velocity.z = CONFIG.hunt.fleeSpeed[kind]
        const target = field.target(bear.position, 0, terrain)!
        bear.beginStrike(target)
        for (let frame = 0; frame < 41; frame++) {
          const start = bear.position.clone()
          bear.step(1 / 60, 0, 1, 8, true, 0, false)
          field.step(1 / 60, bear.position, terrain, new Vector3(), bear.speed, false, bear.forward)
          const strike = bear.strike!
          if (strike.canConnect && field.strike(target, start, bear.position, terrain, strike.previous)) break
        }
        expect(field.count, kind + ' escape phase ' + phase).toBe(0)
      }
    }
  })

  it('catches while running into range on an early tap and does not chain to another target', () => {
    const { game, stage, p, frames, input, tap, terrain } = hunt()
    stage('deer', 6.1)
    input.move.y = -1
    expect(game.mapSnapshot.huntReady).toBeNull()
    tap()
    frames(9)
    expect(p.strike?.target.kind).toBe('deer')
    game.food.spawn('rabbit', p.position.clone(), terrain)
    frames(70)
    expect(game.run.tally.deer).toBe(1)
    expect(game.run.tally.rabbit).toBe(0)
  })

  it('allows a fast approach to salmon from the riverbank and clears the carry pose on restart', () => {
    const { game, stage, p, input, frames, tap, terrain } = hunt()
    const animal = stage('salmon', 0)
    const x = terrain.riverX(0) - 4
    p.position.set(x, terrain.heightAt(x, 0), 0)
    p.velocity.set(6, 0, 0)
    input.move.x = 1
    frames(2)
    expect(p.speed).toBeGreaterThan(2.4)
    expect(game.mapSnapshot.huntReady).toBe('salmon')
    tap()
    frames(26)
    expect(game.run.tally.salmon).toBe(1)
    expect(animal.parent).toBe(p.rig.head)
    game.start(false)
    expect(animal.parent).toBeNull()
    expect(p.strike).toBeUndefined()
    expect(game.run.collected).toBe(0)
  })

  it('pauses in midair and reports one miss when a target escapes behind cover', () => {
    const { game, stage, p, frames, tap, terrain, sounds } = hunt()
    stage('deer')
    tap()
    frames(4)
    const age = p.strike!.age
    game.pause()
    frames(30)
    expect(p.strike!.age).toBe(age)
    terrain.obstacles.add(p.position.x, p.position.z + 1.25, 0.5)
    game.resume()
    frames(60)
    expect(sounds.filter((s) => s === 'hunt-miss')).toHaveLength(1)
    expect(game.run.tally.deer).toBe(0)
    expect(p.strike).toBeUndefined()
  })
})
