import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { riverMix } from '../src/engine/audio'
import { FrameBudget } from '../src/engine/frame-budget'
import { FoodField } from '../src/game/food'
import { createPrey } from '../src/game/models'
import { Terrain } from '../src/game/terrain'
import { poseAtDistance } from '../src/game/wildlife'
import { Player } from '../src/game/player'
import { World } from '../src/game/world'

describe('river', () => {
  it('pans relative to the camera and fades inland', () => {
    const right = riverMix(9, 0),
      left = riverMix(9, Math.PI)
    expect(right.pan).toBeGreaterThan(0)
    expect(left.pan).toBeCloseTo(-right.pan)
    expect(left.volume).toBeCloseTo(right.volume)
    expect(riverMix(0, 0).volume).toBeGreaterThan(right.volume)
    expect(riverMix(-40, 0).cutoff).toBeLessThan(right.cutoff)
    expect(riverMix(99, 0).volume).toBe(0)
    expect(riverMix(0, 0).pan).toBe(0)
  })

  it('keeps a three-fish school in water and retires a ripple per catch', () => {
    const terrain = new Terrain(),
      field = new FoodField()
    const at = new Vector3(terrain.riverX(0), terrain.surfaceY(0), 0)
    for (let i = 0; i < 3; i++) expect(field.spawnAround('salmon', at, terrain)).toBe(true)
    expect(field.spawnAround('salmon', at, terrain)).toBe(false)
    const waves = [new Vector3(), new Vector3(), new Vector3()]
    for (let i = 0; i < 240; i++) field.step(1 / 60, at, terrain)
    for (const fish of field.group.children) {
      const { x, y, z } = fish.position
      expect(terrain.isInRiver(x, z)).toBe(true)
      expect(y).toBeLessThan(terrain.surfaceY(z))
      expect(y).toBeGreaterThan(terrain.heightAt(x, z))
    }
    field.writeRipples(waves)
    expect(waves.filter((w) => w.z > 0)).toHaveLength(3)
    const strike = field.group.children[0].position.clone()
    strike.z += 1
    expect(field.collectNearby(strike, false, new Vector3(0, 0, -1), 1, strike, true)?.kind).toBe('salmon')
    field.writeRipples(waves)
    expect(waves.filter((w) => w.z > 0)).toHaveLength(2)
    field.reset()
    field.writeRipples(waves)
    expect(waves.every((w) => w.z === 0)).toBe(true)
  })

  it('lets both a light stick and a keyboard stalk close the gap within strike speed', () => {
    const terrain = new Terrain()
    for (const strength of [0.47, 1]) {
      const bear = new Player({ terrain } as World)
      const z = 7,
        x = terrain.riverX(z)
      bear.position.set(x, terrain.heightAt(x, z), z)
      for (let i = 0; i < 45; i++) bear.step(1 / 60, 0, strength, 6.6, false, 0, false, strength === 1)
      expect(bear.wading).toBe(true)
      expect(bear.stalking).toBe(true)
      expect(bear.speed).toBeGreaterThan(1.75)
      expect(bear.speed).toBeLessThanOrEqual(2.4)
    }
  })

  it('never replaces a catch next to the bear even when the school is nearby', () => {
    const terrain = new Terrain(),
      field = new FoodField()
    const bear = new Vector3(terrain.riverX(0), terrain.surfaceY(0), 0)
    field.spawn('salmon', bear.clone().setZ(-1), terrain)
    expect(field.spawnAround('salmon', bear, terrain)).toBe(true)
    expect(field.group.children[1].position.distanceTo(bear)).toBeGreaterThan(20)
  })

  it('allows stalking closer before a salmon bolts downstream', () => {
    const terrain = new Terrain()
    const z = 12,
      fish = new Vector3(terrain.riverX(z), terrain.surfaceY(z), z)
    const bear = fish.clone().setZ(z + 6)
    function follow(stalk: boolean) {
      const field = new FoodField()
      field.spawn('salmon', fish, terrain)
      for (let i = 0; i < 40; i++) field.step(1 / 60, bear, terrain, undefined, 1, stalk)
      return field.group.children[0].position.z
    }
    expect(follow(true)).toBeLessThan(z)
    expect(follow(false)).toBeGreaterThan(z)
  })
})

describe('frame workload', () => {
  it('absorbs transient stalls, backs off under load and eventually restores full detail', () => {
    const budget = new FrameBudget()
    for (let i = 0; i < 60; i++) budget.observe(i === 12 ? 0.12 : 1 / 60)
    expect(budget.scale).toBe(1)
    for (let i = 0; i < 240; i++) budget.observe(1 / 18)
    expect(budget.scale).toBe(0.56)
    for (let i = 0; i < 60; i++) budget.observe(1 / 60)
    expect(budget.scale).toBe(0.56)
    for (let i = 0; i < 1100; i++) budget.observe(1 / 60)
    expect(budget.scale).toBe(1)
  })

  it('animates a single distant mesh with separate thresholds for entering and leaving', () => {
    const first = createPrey('deer'),
      second = createPrey('deer')
    expect(poseAtDistance(first, 33, 1, 1)).toBe(true)
    expect(first.body.visible).toBe(false)
    expect(first.distant!.morphTargetInfluences![0]).toBeCloseTo(Math.sin(1))
    expect(second.distant!.morphTargetInfluences![0]).toBe(0)
    expect(poseAtDistance(first, 25, 1, 1)).toBe(true)
    expect(poseAtDistance(first, 19, 1, 1)).toBe(false)
    expect(poseAtDistance(first, 25, 1, 1)).toBe(false)
    expect(first.body.visible).toBe(true)
  })

  it('replaces at most one outer tile per ordinary frame and survives a quick reversal', () => {
    const world = new World()
    const at = new Vector3(-5, 0, 5)
    let builds = 0
    const build = world.terrain.createGeometry.bind(world.terrain)
    world.terrain.createGeometry = (x, z) => {
      builds++
      return build(x, z)
    }
    for (const z of [-0.1, 0.1, -0.1, -1, -2, -3, -4, -5]) {
      builds = 0
      world.update(1 / 60, at.setZ(z))
      expect(builds).toBeLessThanOrEqual(1)
      expect(world.chunkCount).toBe(25)
    }
    expect(builds).toBe(0)
    world.update(1 / 60, at.set(3490, 0, -1800))
    expect(world.chunkCount).toBe(25)
    expect(builds).toBe(25)
  })
})
