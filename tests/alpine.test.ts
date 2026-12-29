import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { CONFIG, FOOD_KINDS } from '../src/game/config'
import { applyDamage, createRun, eatFood, speedCap, tick } from '../src/game/rules'
import { FoodField } from '../src/game/food'
import { createPrey } from '../src/game/models'
import { Player } from '../src/game/player'
import { Terrain } from '../src/game/terrain'
import type { World } from '../src/game/world'

const terrain = new Terrain()
const player = () => new Player({ terrain } as World)

describe('expedition scoring', () => {
  it('banked distance is independent of step size and idle time', () => {
    for (const hz of [20, 30, 60, 120]) {
      let run = createRun()
      for (let i = 0; i < hz * 60; i++) run = tick(run, 1 / hz, 10)
      expect(run.score).toBe(120)
      expect(run.travelPoints).toBe(120)
      expect(tick(run, 100, 0).score).toBe(120)
      expect(tick(run, 1, Infinity)).toBe(run)
      expect(tick(run, -1, 10)).toBe(run)
    }
  })

  it('awards the eighth new food once and keeps the multiplier separate from bonuses', () => {
    let run = createRun()
    for (const [i, kind] of FOOD_KINDS.entries()) {
      const reward = eatFood(run, kind)
      const bonus = i === 0 ? 0 : i === 7 ? 1000 : 100
      expect(reward.bonus).toBe(bonus)
      expect(reward.points).toBe(CONFIG.score[kind] * Math.min(i + 1, 5) + bonus)
      run = tick(reward.state, 11, 6)
    }
    expect(run.bonusPoints).toBe(1600)
    expect(run.variety).toBe(8)
    expect(eatFood(run, 'moose').bonus).toBe(0)
    const damaged = applyDamage(run, 20, 'trap').state
    expect(damaged.peakCombo).toBe(5)
    expect(eatFood(damaged, 'honey').points).toBe(180)
    expect(eatFood(tick(run, 30, 0), 'honey').points).toBe(180)
  })
})

describe('movement and hunting', () => {
  it('does not switch in and out of a sprint every other frame when exhausted', () => {
    const bear = player()
    const advance = () => bear.step(1 / 60, -1, 0, 8, true, 0, false)
    for (let i = 0; i < 340; i++) advance()
    expect(bear.recovering).toBe(true)
    for (let i = 0; i < 70; i++) {
      advance()
      expect(bear.sprinting).toBe(false)
    }
    bear.feed(0.65)
    advance()
    expect(bear.recovering).toBe(false)
  })
  it('turns through the short arc across the negative-pi seam', () => {
    const bear = player()
    bear.root.rotation.y = Math.PI - 0.02
    bear.step(0.1, 0.02, -1, 8, false, 0, false)
    expect(bear.forward.z).toBeGreaterThan(0.99)
  })
  it('buffers a moving start but never queues a stationary pounce', () => {
    const bear = player()
    bear.step(1 / 60, 0, 0, 7, false, 0, true)
    for (let i = 0; i < 18; i++) bear.step(1 / 60, 0, 1, 7, false, 0, false)
    expect(bear.pouncing).toBe(false)
    bear.reset()
    for (let i = 0; i < 12; i++) bear.step(1 / 60, 0, 1, 7, false, 0, i === 0)
    expect(bear.pouncing).toBe(true)
  })

  it('turns to a fish behind the bear only on an explicit strike', () => {
    const field = new FoodField()
    const x = terrain.riverX(0)
    const start = new THREE.Vector3(x, terrain.waterY(0), 0)
    field.spawn('salmon', start.clone().setZ(1), terrain)
    expect(field.forage(start, start.clone().setZ(-0.2))).toBeNull()
    const fish = field.target(start, 0, terrain)!
    expect(field.strike(fish, start, start, terrain)?.kind).toBe('salmon')
  })

  it('runs the opening route and finishes the first chase without teleporting or modifying prey stamina', () => {
    const bear = player(),
      field = new FoodField()
    field.spawnInitial(bear.position, terrain)
    expect(field.tracks(bear.position)).toHaveLength(8)
    const wind = new THREE.Vector3(0, 0, 1)
    let run = createRun()
    const dt = 1 / 60
    for (let i = 0; i < 60 * 30 && !run.tally.fawn; i++) {
      const before = bear.position.clone()
      const prey = field.group.children[field.kinds.indexOf('fawn')]
      const dx = prey.position.x - before.x,
        dz = prey.position.z - before.z
      const yaw = run.tally.honey ? Math.atan2(-dx, -dz) : 0
      const lock = field.target(before, yaw, terrain)
      if (run.tally.honey && bear.cooldown === 0 && lock?.kind === 'fawn') bear.beginStrike(lock)
      bear.step(dt, 0, 1, speedCap(run.elapsed), true, yaw, false)
      field.step(dt, bear.position, terrain, wind, bear.speed, bear.stalking, bear.forward)
      run = tick(run, dt, bear.speed)
      if (i === 0) expect(field.lead(bear.position, 0)?.kind).toBe('honey')
      const a = bear.strike
      const food =
        field.forage(before, bear.position) ??
        (a?.canConnect ? field.strike(a.target, before, bear.position, terrain, a.previous) : null)
      if (food && food.kind !== 'honey') bear.capture()
      if (food) {
        run = eatFood(run, food.kind).state
        bear.feed(food.kind === 'honey' ? 0.65 : 0.32)
      }
    }
    expect(run.tally.honey).toBe(1)
    expect(run.tally.fawn).toBe(1)
    expect(run.peakCombo).toBe(2)
  })
})

describe('scenery and rig integrity', () => {
  it('keeps the shallow water channel above its bed and away from the trench', () => {
    for (let z = -10000; z < 10000; z += 37) {
      const x = terrain.riverX(z)
      expect(terrain.trenchDistance(x, z)).toBeGreaterThan(10)
      expect(terrain.heightAt(x + 2.8, z)).toBeLessThan(terrain.waterY(z) + 0.19)
      expect(terrain.isSafeSurface(x + 3.4, z)).toBe(false)
    }
  })
  it('shares mesh buffers but animates distinct joints', () => {
    const a = createPrey('elk'),
      b = createPrey('elk')
    const mesh = (root: THREE.Group) => root.getObjectByProperty('isMesh', true) as THREE.Mesh
    expect(mesh(a.body).geometry).toBe(mesh(b.body).geometry)
    a.legs[2].rotation.x = 0.5
    expect(b.legs[2].rotation.x).toBeCloseTo(0)
    for (const node of [player().root, a.root, b.root]) {
      node.traverse((obj) => {
        if (obj instanceof THREE.Mesh) expect(obj.geometry.attributes.position.array.every(Number.isFinite)).toBe(true)
      })
    }
  })
})

it('slides along a trunk and releases it with its source chunk', () => {
  const world = new Terrain()
  world.obstacles.add(-0.1, 0, 0.4)
  const point = new THREE.Vector3(0.03, 0, 0.12)
  world.obstacles.resolve(point, 0.4)
  expect(Math.hypot(point.x + 0.1, point.z)).toBeCloseTo(0.8)
  world.obstacles.release(-80, 0, 80)
  point.set(0.03, 0, 0.12)
  world.obstacles.resolve(point, 0.4)
  expect(point.x).toBe(0.03)
})
