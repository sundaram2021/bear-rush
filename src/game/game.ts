import * as THREE from 'three'
import type { Audio } from '../engine/audio'
import type { Input } from '../engine/input'
import type { Renderer } from '../engine/renderer'
import type { Quality } from '../engine/save'
import { CONFIG, FOOD_KINDS, FOOD_LABELS } from './config'
import { Effects } from './fx'
import { FoodField, type Lead, type WildlifeTrack } from './food'
import { HazardField } from './hazards'
import { Player } from './player'
import { RiverHazardField, type RiverMarker } from './river'
import { applyDamage, createRun, eatFood, speedCap, tick, type LoseReason, type RunState } from './rules'
import { tuning } from './tuning'
import { World } from './world'
import type { Terrain } from './terrain'

export type Mode = 'attract' | 'playing' | 'paused' | 'ended'
export type Hint = 'move' | 'hunt' | 'dangers' | null
export type MapSnapshot = {
  lead: (Lead & { screen: { x: number; y: number }; bearing: number }) | null
  warning: LoseReason | null
  cooldown: number
  gait: 'Wading' | 'Stalking' | 'Recovering' | 'Sprint' | 'Trot' | 'Rest'
  x: number
  z: number
  heading: number
  radius: number
  wind: { x: number; z: number }
  terrain: Terrain
  tracks: WildlifeTrack[]
  riverLogs: RiverMarker[]
  inRiver: boolean
  huntReady: keyof typeof FOOD_LABELS | null
  striking: boolean
}
export type GameHooks = {
  popup(text: string, screen: { x: number; y: number }, kind: 'score' | 'hurt'): void
  hurt(): void
  hint(hint: Hint): void
  tutorialDone(): void
  end(run: RunState): void
}

/** Third-person mountain hunter. The global world can be traversed without a board edge. */
export class Game {
  mode: Mode = 'attract'
  run: RunState
  reducedMotion = false
  readonly world = new World()
  readonly player = new Player(this.world)
  readonly camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 1, 0.1, 520)
  readonly food = new FoodField()
  readonly hazards = new HazardField()
  readonly riverHazards = new RiverHazardField()
  private readonly fx = new Effects()
  private time = 0
  private nextFood = CONFIG.hunt.foodSpawnMinSeconds
  private foodCursor = 2
  private nextHazard = CONFIG.hazards.initialDelay
  private tutorialTimer = 0
  private recoveryTimer = 0
  private invulnerabilityTimer = 0
  private huntBuffer = 0
  private pantTimer = 0
  private riverMixTimer = 0
  private cameraShake = 0
  private cameraYaw = 0
  private cameraPitch = CONFIG.camera.pitch

  constructor(
    private readonly renderer: Renderer,
    private readonly input: Input,
    private readonly audio: Audio,
    private readonly hooks: GameHooks,
  ) {
    this.world.scene.add(this.player.root, this.food.group, this.hazards.group, this.riverHazards.group, this.fx.mesh)
    this.run = createRun()
    this.world.setShadowSize(this.renderer.shadowMapSize)
    this.setCamera(true)
  }

  get speed(): number {
    return this.player.speed
  }
  get stamina(): number {
    return this.player.stamina
  }
  get speedLimit(): number {
    return speedCap(this.run.elapsed)
  }
  get weather(): 'Clear' | 'Changing' | 'Snowing' {
    return this.world.weatherLabel
  }
  get mapSnapshot(): MapSnapshot {
    const wind = this.world.windVector()
    const p = this.player
    const strike = p.strike
    const striking = !!strike && !strike.landed && strike.age <= strike.deadline
    const finishing = strike?.landed && p.cooldown > 0
    const focus = striking ? strike.target : this.food.target(p.position, this.cameraYaw, this.world.terrain)
    const target = finishing ? null : this.food.lead(p.position, this.cameraYaw, focus)
    let lead = null
    if (target) {
      const delta = target.position.clone().sub(p.position)
      const angle = Math.atan2(delta.x, -delta.z) + this.cameraYaw
      const height = target.kind === 'salmon' ? 0.75 : target.kind === 'rabbit' ? 0.9 : target.kind === 'honey' ? 1.85 : 2.8
      lead = {
        ...target,
        screen: this.project(target.position.clone().add(new THREE.Vector3(0, height, 0))),
        bearing: Math.atan2(Math.sin(angle), Math.cos(angle)),
      }
    }
    const trench = this.world.terrain.trenchDistance(p.position.x, p.position.z) < 10
    return {
      lead,
      cooldown: p.cooldown,
      warning: trench ? 'fall' : this.hazards.warning(p.position, p.forward),
      gait: p.wading
        ? 'Wading'
        : p.stalking
          ? 'Stalking'
          : p.recovering
            ? 'Recovering'
            : p.sprinting
              ? 'Sprint'
              : p.speed > 0.5
                ? 'Trot'
                : 'Rest',
      x: this.player.position.x,
      z: this.player.position.z,
      heading: this.player.root.rotation.y,
      radius: CONFIG.hunt.trackingRadius,
      wind: { x: wind.x, z: wind.z },
      terrain: this.world.terrain,
      tracks: this.food.tracks(this.player.position),
      riverLogs: this.riverHazards.markers(),
      inRiver: this.world.terrain.isInRiver(this.player.position.x, this.player.position.z),
      huntReady: p.cooldown === 0 && this.recoveryTimer <= 0 ? (focus?.kind ?? null) : null,
      striking,
    }
  }

  start(tutorial: boolean): void {
    tuning.activate('run')
    this.player.reset()
    this.world.reset(this.player.position)
    this.hazards.reset()
    this.riverHazards.reset(this.player.position, this.world.terrain)
    this.fx.clear()
    this.run = { ...createRun(), unranked: tuning.unranked }
    this.food.spawnInitial(this.player.position, this.world.terrain)
    this.foodCursor = 2
    this.nextFood = CONFIG.hunt.foodSpawnMinSeconds
    this.nextHazard = CONFIG.hazards.initialDelay
    this.tutorialTimer = tutorial ? 15 : 0
    this.recoveryTimer = 0
    this.invulnerabilityTimer = 0
    this.huntBuffer = 0
    this.pantTimer = 0
    this.cameraYaw = 0
    this.cameraPitch = CONFIG.camera.pitch
    this.mode = 'playing'
    this.cameraShake = 0
    this.setCamera(true)
    this.input.reset()
    this.audio.unlock()
    this.audio.startForest()
    this.riverMixTimer = 0
    this.hooks.hint(tutorial ? 'move' : null)
  }

  pause(): void {
    if (this.mode !== 'playing') return
    this.huntBuffer = 0
    this.mode = 'paused'
    this.audio.pauseForest()
  }

  resume(): void {
    if (this.mode !== 'paused') return
    this.mode = 'playing'
    this.audio.unlock()
    this.audio.resumeForest()
    this.riverMixTimer = 0
    this.input.endFrame()
  }

  bankRun(): void {
    if (this.mode !== 'paused') return
    this.run = { ...this.run, phase: 'completed' }
    this.finishRun()
  }

  toTitle(): void {
    this.mode = 'attract'
    this.audio.stopForest()
    this.hooks.hint(null)
  }

  setQuality(quality: Quality): void {
    this.renderer.applyQuality(quality)
    this.world.setShadowSize(this.renderer.shadowMapSize)
  }

  step(dt: number): void {
    if (this.mode !== 'playing') return
    const look = this.input.takeLook()
    this.cameraYaw -= look.x
    this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + look.y, 0.04, 0.52)
    this.invulnerabilityTimer = Math.max(0, this.invulnerabilityTimer - dt)
    if (this.recoveryTimer > 0) {
      this.recoveryTimer -= dt
      this.player.animate(dt, this.time)
      if (this.recoveryTimer <= 0 && this.run.phase === 'playing') this.player.respawn()
      this.run = tick(this.run, dt, 0)
      return
    }

    // Act immediately on the highlighted target. Allow a slightly early tap
    // when closing the gap or finishing the previous attack.
    if (this.input.consume('catch') && this.player.cooldown <= 0.14) this.huntBuffer = 0.16
    let freePounce = false
    if (this.huntBuffer > 0 && !this.player.cooldown) {
      const lock = this.food.target(this.player.position, this.cameraYaw, this.world.terrain)
      if (lock) {
        this.huntBuffer = 0
        this.player.beginStrike(lock)
        this.audio.play(lock.kind === 'salmon' ? 'water-step' : 'hunt')
      } else {
        this.huntBuffer = Math.max(0, this.huntBuffer - dt)
        if (!this.huntBuffer) {
          freePounce = !this.player.wading && !!(this.input.move.x || this.input.move.y)
          if (!freePounce) this.hooks.popup('Move closer', this.project(this.player.position), 'hurt')
        }
      }
    }
    const previousPosition = this.player.position.clone()
    const pounceStarted = this.player.step(
      dt,
      this.input.move.x,
      this.input.move.y,
      this.speedLimit,
      this.input.held('sprint'),
      this.cameraYaw,
      freePounce,
      this.input.held('stalk'),
    )
    this.pantTimer -= dt
    if (this.player.sprinting && this.player.stamina < 0.43 && this.pantTimer <= 0) {
      this.audio.play('pant')
      this.pantTimer = 2.25
    }
    if (pounceStarted) {
      this.audio.play('hunt')
      this.fx.burst(this.player.position.clone().add(new THREE.Vector3(0, 0.8, -0.4)), '#d6b57a', 7, 1.4)
    }
    this.player.animate(dt, this.time)
    this.playFootfalls()
    this.food.step(
      dt,
      this.player.position,
      this.world.terrain,
      this.world.windVector(),
      this.player.speed,
      this.player.stalking,
      this.player.forward,
    )
    this.riverHazards.step(dt, this.player.position, this.world.terrain)
    if (this.food.consumeAlert()) this.audio.play('wildlife-alert')
    this.hazards.step(dt, this.world.terrain, this.player.position)
    this.run = tick(this.run, dt, this.player.speed)

    const honey = this.food.forage(previousPosition, this.player.position)
    if (honey) this.collectFood(honey.kind, honey.position)
    const strike = this.player.strike
    if (strike?.canConnect) {
      const contact = this.food.strike(
        strike.target,
        previousPosition,
        this.player.position,
        this.world.terrain,
        strike.previous,
      )
      if (contact) {
        this.player.capture()
        this.collectFood(contact.kind, contact.position)
        if (!this.reducedMotion) this.cameraShake = strike.fish ? 0.23 : 0.4
      }
    } else if (strike && !strike.landed && strike.age > strike.deadline && strike.age - dt <= strike.deadline) {
      this.audio.play('hunt-miss')
      this.hooks.popup('Missed · close in', this.project(this.player.position), 'hurt')
    }

    this.nextFood -= dt
    if (this.food.count < 4) this.nextFood = Math.min(this.nextFood, 0.45)
    if (this.nextFood <= 0 && this.food.count < CONFIG.run.maxFood) {
      const kind = this.pickFood()
      const angle = Math.atan2(this.player.forward.z, this.player.forward.x) + (Math.random() - 0.5) * 1.68
      if (!this.food.spawnAround(kind, this.player.position, this.world.terrain, angle, 0.86)) {
        this.food.spawnAround('honey', this.player.position, this.world.terrain, angle, 0.8)
      }
      this.nextFood =
        CONFIG.hunt.foodSpawnMinSeconds + Math.random() * (CONFIG.hunt.foodSpawnMaxSeconds - CONFIG.hunt.foodSpawnMinSeconds)
    }

    this.nextHazard -= dt
    if (this.nextHazard <= 0 && this.hazards.count < CONFIG.run.maxHazards) {
      const kind = Math.random() < 0.56 ? 'poison' : 'trap'
      const point = this.findHazardPoint()
      if (point) this.hazards.spawn(kind, point, this.world.terrain)
      const pressure = THREE.MathUtils.clamp(this.run.elapsed / 180, 0, 1)
      const intervalScale = 1 - pressure * 0.18
      const minInterval = CONFIG.hazards.minInterval * intervalScale
      const maxInterval = CONFIG.hazards.maxInterval * intervalScale
      this.nextHazard = minInterval + Math.random() * (maxInterval - minInterval)
    }

    const hazard = this.hazards.collisions(this.player.position)[0]
    if (hazard) this.resolveDanger(hazard.kind, hazard.position)
    else if (!this.player.wading && this.world.terrain.isInTrench(this.player.position.x, this.player.position.z)) {
      this.resolveDanger('fall', this.player.position.clone())
    } else {
      const driftwood = this.riverHazards.collisions(previousPosition, this.player.position, this.world.terrain)
      if (driftwood) {
        this.riverHazards.deflect(driftwood.id, this.world.terrain)
        this.resolveDanger('river-log', driftwood.position)
      }
    }

    if (this.tutorialTimer > 0) {
      const previous = this.tutorialTimer
      this.tutorialTimer -= dt
      if (previous > 10 && this.tutorialTimer <= 10) this.hooks.hint('hunt')
      if (previous > 4.5 && this.tutorialTimer <= 4.5) this.hooks.hint('dangers')
      if (this.tutorialTimer <= 0) {
        this.hooks.hint(null)
        this.hooks.tutorialDone()
      }
    }
  }

  render(_alpha: number, frameSeconds: number): void {
    if (this.mode !== 'playing') return
    this.riverMixTimer -= frameSeconds
    if (this.riverMixTimer <= 0) {
      const { x, z } = this.player.position
      this.audio.updateRiver(this.world.terrain.riverX(z) - x, this.cameraYaw)
      this.riverMixTimer = 0.075
    }
    this.time += frameSeconds
    this.world.setWake(this.player.position, this.speed, this.player.wading)
    this.food.writeRipples(this.world.fishRipples)
    this.world.update(frameSeconds, this.player.position)
    this.fx.update(frameSeconds)
    this.setCamera(false, frameSeconds)
    this.renderer.render(this.world.scene, this.camera, frameSeconds)
  }

  private playFootfalls(): void {
    const count = this.player.consumeFootfalls()
    if (!count || this.player.speed < 0.8) return
    const sample = this.world.terrain.sample(this.player.position.x, this.player.position.z)
    if (count && (this.player.wading || this.world.weatherIntensity > 0.65)) {
      const foot = this.player.position.clone()
      foot.y += this.player.wading ? 0.33 : 0.05
      this.fx.burst(foot, this.player.wading ? '#a9d5db' : '#ecf4fd', 5, 1.2)
    }
    const sound = this.player.wading
      ? 'water-step'
      : sample.snowMask + this.world.weatherIntensity > 0.94
        ? 'snow-step'
        : 'footstep'
    for (let i = 0; i < Math.min(count, 2); i += 1)
      this.audio.play(sound, this.player.stalking ? 0.08 : this.player.speed / 9)
  }

  private collectFood(kind: keyof typeof FOOD_LABELS, at: THREE.Vector3): void {
    const result = eatFood(this.run, kind)
    this.run = result.state
    this.player.feed(kind === 'honey' ? 0.65 : kind === 'salmon' ? 0.45 : 0.32)
    this.audio.play(kind === 'honey' ? 'forage' : kind === 'salmon' ? 'fish-catch' : 'bear-catch')
    if (kind !== 'honey') this.audio.play('bear-grunt')
    if (kind === 'honey') this.fx.burst(at, '#e6b84e', 12, 3.3)
    else if (kind === 'salmon') this.fx.burst(at, '#c7f1fa', 24, 4.1)
    else this.fx.puff(at, 0.75)
    this.hooks.popup(
      `+${result.points - result.bonus} · ${FOOD_LABELS[kind].toUpperCase()}${result.bonus ? ' · VARIETY +' + result.bonus : ''}`,
      this.project(at),
      'score',
    )
  }

  private resolveDanger(reason: LoseReason, at: THREE.Vector3): void {
    if (this.invulnerabilityTimer > 0 || this.run.phase !== 'playing') return
    const hazardDamage =
      reason === 'poison'
        ? CONFIG.hazards.poisonDamage
        : reason === 'trap'
          ? CONFIG.hazards.trapDamage
          : reason === 'river-log'
            ? CONFIG.river.logDamage
            : Math.min(
                CONFIG.hazards.fallMaxDamage,
                CONFIG.hazards.fallBaseDamage + this.player.speed * CONFIG.hazards.fallSpeedDamage,
              )
    const result = applyDamage(this.run, hazardDamage, reason)
    if (result.healthLost <= 0) return
    this.run = result.state
    this.huntBuffer = 0
    this.player.hit()
    if (reason === 'fall') this.player.root.position.y = at.y - 1.1
    this.invulnerabilityTimer = CONFIG.run.invulnerabilitySeconds
    this.recoveryTimer = this.run.phase === 'playing' && reason !== 'river-log' ? (reason === 'fall' ? 1.05 : 0.42) : 0
    this.hooks.hurt()
    this.cameraShake = 0.3 + (result.healthLost / 100) * 0.42
    const source =
      reason === 'poison'
        ? 'POISONOUS FOOD'
        : reason === 'trap'
          ? 'BEAR TRAP'
          : reason === 'river-log'
            ? 'DRIFTWOOD IMPACT'
            : 'SLIPPED INTO THE TRENCH'
    const copy = `${source} · −${Math.round(result.healthLost)}% HEALTH`
    this.audio.play(
      reason === 'poison' ? 'poison' : reason === 'trap' ? 'trap' : reason === 'river-log' ? 'driftwood-hit' : 'fall',
    )
    this.audio.play('bear-hit')
    this.fx.burst(at, reason === 'poison' ? '#954d72' : reason === 'trap' ? '#a9aa9b' : '#8b8174', 16, 3.2)
    this.hooks.popup(copy, this.project(at), 'hurt')
    if (this.run.phase === 'lost') this.finishRun()
  }

  private finishRun(): void {
    if (this.mode === 'ended') return
    this.player.root.visible = true
    this.mode = 'ended'
    this.audio.stopForest()
    this.audio.play(this.run.phase === 'completed' ? 'win' : 'lose')
    this.hooks.hint(null)
    this.hooks.end({ ...this.run, unranked: this.run.unranked || tuning.unranked })
  }

  private pickFood(): (typeof FOOD_KINDS)[number] {
    const present = new Set(this.food.kinds)
    for (let i = 0; i < FOOD_KINDS.length; i++) {
      const kind = FOOD_KINDS[this.foodCursor++ % FOOD_KINDS.length]
      if (!present.has(kind)) return kind
    }
    return this.food.kinds.filter((kind) => kind === 'salmon').length < 3 ? 'salmon' : 'honey'
  }

  private findHazardPoint(): THREE.Vector3 | null {
    const forward = this.player.forward
    const heading = Math.atan2(forward.z, forward.x)
    for (let attempt = 0; attempt < 42; attempt += 1) {
      const angle = heading + (Math.random() * 2 - 1) * CONFIG.hazards.forwardHalfAngle
      const distance = CONFIG.hazards.minDistance + Math.random() * (CONFIG.hazards.maxDistance - CONFIG.hazards.minDistance)
      const x = this.player.position.x + Math.cos(angle) * distance
      const z = this.player.position.z + Math.sin(angle) * distance
      if (this.world.terrain.isSafeSurface(x, z) && Math.abs(x - this.world.terrain.riverX(z)) > 8) {
        return new THREE.Vector3(x, this.world.terrain.heightAt(x, z), z)
      }
    }
    return null
  }

  private setCamera(snap: boolean, dt = 1 / 60): void {
    const extraFov = this.reducedMotion ? 0 : THREE.MathUtils.clamp(this.speed - 6, 0, 7)
    const targetFov = CONFIG.camera.fov + extraFov
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = snap ? targetFov : THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt)
      this.camera.updateProjectionMatrix()
    }
    const p = this.player.position
    const strike = this.player.strike
    const weight = this.reducedMotion ? 0 : (strike?.cameraWeight ?? 0)
    const distance = CONFIG.camera.distance + (this.camera.aspect < 0.8 ? 1.15 : 0) - (strike?.fish ? 1.4 * weight : 0)
    const shoulder = (strike?.side ?? 1) * weight * (strike?.fish ? 3.6 : 1.7)
    const backX = Math.sin(this.cameraYaw) * distance + Math.cos(this.cameraYaw) * shoulder
    const backZ = Math.cos(this.cameraYaw) * distance - Math.sin(this.cameraYaw) * shoulder
    const height = CONFIG.camera.height + Math.sin(this.cameraPitch) * 2.5
    const wanted = new THREE.Vector3(p.x + backX, p.y + height + weight * 0.48, p.z + backZ)
    wanted.y = Math.max(wanted.y, this.world.terrain.heightAt(wanted.x, wanted.z) + 0.9)
    if (snap) this.camera.position.copy(wanted)
    else this.camera.position.lerp(wanted, 1 - Math.exp(-CONFIG.camera.follow * dt))
    const ahead = 3.4 - (strike?.fish ? 2.3 * weight : 0)
    const aimX = p.x - Math.sin(this.cameraYaw) * ahead
    const aimZ = p.z - Math.cos(this.cameraYaw) * ahead
    this.camera.lookAt(aimX, p.y + 1.68 - weight * (strike?.fish ? 0.78 : 0.44), aimZ)
    if (this.cameraShake > 0 && !this.reducedMotion) {
      const s = this.cameraShake * this.cameraShake * 0.19
      this.camera.position.x += Math.sin(this.time * 48) * s
      this.camera.position.y += Math.cos(this.time * 41) * s * 0.48
      this.cameraShake = Math.max(0, this.cameraShake - dt * 2.8)
    }
  }

  private project(world: THREE.Vector3): { x: number; y: number } {
    const v = world.clone().project(this.camera)
    return { x: ((v.x + 1) / 2) * this.renderer.canvas.clientWidth, y: ((1 - v.y) / 2) * this.renderer.canvas.clientHeight }
  }
}
