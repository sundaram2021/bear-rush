import * as THREE from 'three'
import { CONFIG, type FoodKind } from './config'
import { poseAtDistance } from './wildlife'
import { seededRandom } from './noise'
import { createHoney, createPrey, createSalmon, type AnimalRig } from './models'
import type { Terrain } from './terrain'

export type FoodContact = { kind: FoodKind; position: THREE.Vector3 }
export type WildlifeTrack = {
  id: number
  kind: FoodKind
  x: number
  z: number
  age: number
  state: 'fresh' | 'fading'
  confidence: number
}
type PreyKind = Extract<FoodKind, 'rabbit' | 'coyote' | 'fawn' | 'deer' | 'elk' | 'moose'>
type PreyState = 'roaming' | 'alert' | 'fleeing' | 'exhausted'
export type Lead = {
  kind: FoodKind
  position: THREE.Vector3
  distance: number
  state: PreyState
  fatigue: number
  aligned: boolean
}
type FoodActor = {
  gait: number
  id: number
  kind: FoodKind
  root: THREE.Group
  rig?: AnimalRig
  velocity: THREE.Vector3
  phase: number
  swimZ: number
  fin?: THREE.Object3D
  age: number
  state: PreyState
  stamina: number
  alertTimer: number
  exhaustedTimer: number
  missedTimer: number
  trackAge: number
  trackRefresh: number
  lastKnown?: THREE.Vector3
}

const isPrey = (kind: FoodKind): kind is PreyKind => kind !== 'salmon' && kind !== 'honey'

/** Sparse wildlife field with aging tracks and distinct, stamina-gated hunt styles. */
export class FoodField {
  readonly group = new THREE.Group()
  private actors: FoodActor[] = []
  private random = seededRandom(71027)
  private nextId = 1
  private missedHunt: FoodKind | null = null
  private alertEvent: FoodKind | null = null

  get count(): number {
    return this.actors.length
  }
  get kinds(): FoodKind[] {
    return this.actors.map((actor) => actor.kind)
  }

  spawn(kind: FoodKind, point: THREE.Vector3, terrain: Terrain): void {
    const rig = isPrey(kind) ? createPrey(kind) : undefined
    const root = rig?.root ?? (kind === 'salmon' ? createSalmon() : createHoney())
    root.position.copy(point)
    if (kind !== 'salmon') root.position.y = terrain.heightAt(point.x, point.z)
    else {
      root.position.y = terrain.surfaceY(point.z) - 0.132
      root.scale.setScalar(0.74 + 0.09 * (this.nextId % 3))
    }

    this.group.add(root)
    this.actors.push({
      gait: 0,
      id: this.nextId++,
      kind,
      root,
      rig,
      velocity: new THREE.Vector3(),
      phase: this.random() * Math.PI * 2,
      swimZ: point.z,
      fin: kind === 'salmon' ? root.getObjectByName('fin') : undefined,
      age: 0,
      state: 'roaming',
      stamina: 1,
      alertTimer: 0.5,
      exhaustedTimer: 0,
      missedTimer: 0,
      trackAge: Number.POSITIVE_INFINITY,
      trackRefresh: 0,
    })
  }

  /** Put every food/hunt type on the first local map instead of waiting on a spawn lottery. */
  spawnInitial(bear: THREE.Vector3, terrain: Terrain): void {
    this.reset()
    if (!this.spawnAround('salmon', bear, terrain)) this.spawnFallback('salmon', bear, terrain, 52)
    // Give the opening route a visible reward and a short chase before the long hunts.
    this.spawnFallback('honey', bear, terrain, 25)
    const species: PreyKind[] = ['rabbit', 'coyote', 'fawn', 'deer', 'elk', 'moose']
    const center = -Math.PI / 2
    species.forEach((kind, index) => {
      if (kind === 'fawn') {
        this.spawnFallback(kind, bear, terrain, 41, center - 0.06)
        return
      }
      const spread = ((index / (species.length - 1)) * 2 - 1) * CONFIG.hunt.initialPreyFanHalfAngle
      if (!this.spawnAround(kind, bear, terrain, center + spread, CONFIG.hunt.initialPreyRadiusScale)) {
        this.spawnFallback(kind, bear, terrain, 52 + index * 5, center + spread)
      }
    })
    // The map can be drawn before the first fixed simulation step.
    for (const actor of this.actors) {
      const { x, z } = actor.root.position
      this.updateTrack(actor, Math.hypot(x - bear.x, z - bear.z))
    }
  }

  spawnAround(kind: FoodKind, bear: THREE.Vector3, terrain: Terrain, preferredBearing?: number, radiusScale = 1): boolean {
    if (kind === 'salmon') {
      const shoal = this.actors.filter((a) => a.kind === 'salmon')
      if (shoal.length >= 3) return false
      // Only form groups out of reach. Replenishing the nearest fish under
      // the player's paws otherwise allows an endless fishing streak in place.
      const leader = shoal.find((a) => {
        const d = a.root.position.distanceToSquared(bear)
        return d > 24 * 24 && d < 100 * 100
      })
      if (leader) {
        const z = leader.swimZ + (shoal.some((f) => f.swimZ > leader.swimZ) ? -3.8 : 3.2)
        this.spawn(kind, new THREE.Vector3(terrain.riverX(z), terrain.surfaceY(z), z), terrain)
        return true
      }
      for (let attempt = 0; attempt < 36; attempt += 1) {
        const z = bear.z - 21 - this.random() * 42
        const x = terrain.riverX(z)
        if (Math.abs(x - bear.x) > CONFIG.hunt.trackingRadius * 0.85) continue
        this.spawn(kind, new THREE.Vector3(x, terrain.surfaceY(z), z), terrain)
        return true
      }
      return false
    }
    const min = (kind === 'honey' ? CONFIG.hunt.spawnMinRadius * 0.82 : CONFIG.hunt.spawnMinRadius) * radiusScale
    const max = (kind === 'honey' ? CONFIG.hunt.spawnMaxRadius * 0.78 : CONFIG.hunt.spawnMaxRadius) * radiusScale
    for (let attempt = 0; attempt < 96; attempt += 1) {
      const angle =
        preferredBearing === undefined ? this.random() * Math.PI * 2 : preferredBearing + (this.random() - 0.5) * 0.25
      const radius = min + this.random() * (max - min)
      const x = bear.x + Math.cos(angle) * radius
      const z = bear.z + Math.sin(angle) * radius
      if (!terrain.isSafeSurface(x, z) || Math.abs(x - terrain.riverX(z)) < 8) continue
      this.spawn(kind, new THREE.Vector3(x, terrain.heightAt(x, z), z), terrain)
      return true
    }
    if (preferredBearing !== undefined) {
      for (let attempt = 0; attempt < 96; attempt += 1) {
        const angle = this.random() * Math.PI * 2
        const radius = min + this.random() * (max - min)
        const x = bear.x + Math.cos(angle) * radius
        const z = bear.z + Math.sin(angle) * radius
        if (!terrain.isSafeSurface(x, z) || Math.abs(x - terrain.riverX(z)) < 8) continue
        this.spawn(kind, new THREE.Vector3(x, terrain.heightAt(x, z), z), terrain)
        return true
      }
    }
    return false
  }

  step(
    dt: number,
    bear: THREE.Vector3,
    terrain: Terrain,
    wind = new THREE.Vector3(0, 0, 1),
    bearSpeed = 0,
    stalking = false,
    bearForward?: THREE.Vector3,
  ): void {
    const windDirection = wind.clone().setY(0).normalize()
    const remove: FoodActor[] = []
    for (const actor of this.actors) {
      actor.age += dt
      actor.phase += dt
      actor.trackAge += dt
      actor.missedTimer = Math.max(0, actor.missedTimer - dt)
      actor.trackRefresh -= dt
      const dx = bear.x - actor.root.position.x
      const dz = bear.z - actor.root.position.z
      const distance = Math.hypot(dx, dz)
      actor.root.visible = distance < 145
      if (
        distance > CONFIG.hunt.trackingRadius + 28 ||
        (distance > CONFIG.hunt.trackingRadius &&
          actor.age > CONFIG.hunt.trackLifetime &&
          actor.trackAge > CONFIG.hunt.trackLifetime)
      ) {
        remove.push(actor)
        continue
      }

      if (actor.kind === 'salmon') {
        // A quiet approach lets the bear get closer before the fish bolts downstream.
        const close = distance < CONFIG.hunt.fishFleeRadius * (stalking ? 0.46 : 1)
        const burst = (actor.phase + actor.id * 0.77) % 4.65
        const rate = close
          ? CONFIG.hunt.fishEscapeSpeed * (burst < 0.75 ? 1.34 : burst < 2.6 ? 0.52 : 1)
          : -CONFIG.hunt.fishUpstreamSpeed
        actor.velocity.z = THREE.MathUtils.damp(actor.velocity.z, rate * (0.94 + 0.13 * Math.sin(actor.phase * 1.12)), 5, dt)
        actor.swimZ += actor.velocity.z * dt
        const z = actor.swimZ
        const lane = ((actor.id % 3) - 1) * 0.77 + 0.39 * Math.sin(actor.phase * 0.73)
        const x = terrain.riverX(z) + lane
        const air = close && burst < 0.64 ? burst / 0.64 : 0
        const leap = 4 * air * (1 - air)
        const y = terrain.surfaceY(z) - 0.135 + 0.036 * Math.sin(2.3 * actor.phase) + leap * 0.62
        const beat = Math.sin(actor.gait)
        actor.gait += dt * (close ? 17 : 8)
        const heading = Math.atan2((terrain.riverX(z + 0.4) - terrain.riverX(z - 0.4)) / 0.8, 1) + (close ? Math.PI : 0)
        const yaw = heading - actor.root.rotation.y
        actor.root.rotation.y += Math.atan2(Math.sin(yaw), Math.cos(yaw)) * (1 - Math.exp(-dt * 8))
        actor.root.position.set(x, y, z)
        actor.root.rotation.x = air > 0 ? 0.85 * (1 - 2 * air) : 0.052 * beat
        actor.root.rotation.z = beat * 0.09
        if (actor.fin) actor.fin.rotation.y = beat * (close ? 0.64 : 0.4)
        this.updateTrack(actor, distance)
        continue
      }
      if (actor.kind === 'honey') {
        this.updateTrack(actor, distance)
        continue
      }

      const kind = actor.kind
      const downwind = new THREE.Vector2(actor.root.position.x - bear.x, actor.root.position.z - bear.z)
        .normalize()
        .dot(new THREE.Vector2(windDirection.x, windDirection.z))
      const scentBoost = downwind > 0.45 ? 20 : downwind < -0.45 ? -7 : 0
      const noiseBoost = THREE.MathUtils.clamp(bearSpeed * (stalking ? 0.42 : 1.25), 0, 24)
      const visualAwareness = CONFIG.hunt.awareness[kind] * (stalking ? CONFIG.hunt.stalkAwarenessMultiplier : 1)
      const detection = Math.max(5, visualAwareness + scentBoost + noiseBoost)

      if (actor.state === 'roaming' && distance < detection) {
        actor.state = 'alert'
        actor.alertTimer = CONFIG.hunt.alertLag[kind] + this.random() * 0.24
        this.alertEvent = kind
      }
      if (actor.state === 'alert') {
        actor.alertTimer -= dt
        if (actor.alertTimer <= 0) actor.state = 'fleeing'
      }

      const pursuitHeading = bearForward && new THREE.Vector2(bearForward.x, bearForward.z).normalize()
      const toPrey = new THREE.Vector2(actor.root.position.x - bear.x, actor.root.position.z - bear.z).normalize()
      const bearingTowardPrey = !!pursuitHeading && pursuitHeading.dot(toPrey) > 0.2
      const chased = distance < CONFIG.hunt.pursuitRadius[kind] && bearSpeed > 0.75 && bearingTowardPrey
      if (actor.state === 'fleeing') {
        if (chased) actor.stamina = Math.max(0, actor.stamina - dt / CONFIG.hunt.chaseDuration[kind])
        else actor.stamina = Math.min(1, actor.stamina + dt * (kind === 'coyote' ? 0.075 : 0.035))
        if (distance > CONFIG.hunt.escapeRadius[kind] && actor.stamina > 0.72) {
          actor.state = 'roaming'
          actor.stamina = Math.min(1, actor.stamina + dt * 0.08)
        }
        if (actor.stamina <= CONFIG.hunt.exhaustionThreshold) {
          actor.state = 'exhausted'
          actor.stamina = CONFIG.hunt.exhaustionThreshold
          actor.exhaustedTimer = CONFIG.hunt.exhaustedWindow[kind]
        }
      } else if (actor.state === 'exhausted') {
        actor.exhaustedTimer -= dt
        if (actor.exhaustedTimer <= 0) {
          actor.state = 'fleeing'
          actor.stamina = 0.44
        }
      } else if (actor.state === 'roaming' && distance > CONFIG.hunt.pursuitRadius[kind]) {
        actor.stamina = Math.min(1, actor.stamina + dt * 0.06)
      }

      const away = new THREE.Vector2(-dx, -dz)
      if (away.lengthSq() < 0.01) away.set(Math.cos(actor.phase), Math.sin(actor.phase))
      away.normalize()
      const frequency = kind === 'rabbit' ? 2.5 : kind === 'coyote' ? 0.48 : kind === 'moose' ? 0.4 : 0.72
      const rabbitDistantFlight = kind === 'rabbit' && distance > CONFIG.hunt.rabbitTightEvasionRange
      const evasive =
        Math.sin(actor.phase * frequency + actor.id * 2.3) * CONFIG.hunt.evasion[kind] * (rabbitDistantFlight ? 0.08 : 1)
      const side = new THREE.Vector2(-away.y, away.x).multiplyScalar(evasive)
      let speed = 0
      if (actor.state === 'alert') speed = kind === 'rabbit' ? 0.04 : 0.7
      else if (actor.state === 'fleeing') {
        const burst = kind === 'rabbit' ? 0.78 + Math.abs(Math.sin(actor.age * 3.2)) * 0.22 : 1
        speed = CONFIG.hunt.fleeSpeed[kind] * (0.9 + actor.stamina * 0.1) * burst
      } else if (actor.state === 'exhausted') speed = 0.46
      else speed = kind === 'rabbit' ? 0.12 : 0.22
      const targetX = actor.state === 'roaming' ? Math.sin(actor.phase * 0.34) * speed : away.x * speed + side.x * speed
      const targetZ = actor.state === 'roaming' ? Math.cos(actor.phase * 0.24) * speed : away.y * speed + side.y * speed
      const response =
        actor.state === 'fleeing' ? (kind === 'rabbit' ? 8.2 : kind === 'coyote' ? 5.1 : kind === 'moose' ? 2.8 : 3.8) : 1.1
      actor.velocity.x = THREE.MathUtils.damp(actor.velocity.x, targetX, response, dt)
      actor.velocity.z = THREE.MathUtils.damp(actor.velocity.z, targetZ, response, dt)
      const nextX = actor.root.position.x + actor.velocity.x * dt
      const nextZ = actor.root.position.z + actor.velocity.z * dt
      if (terrain.isSafeSurface(nextX, nextZ)) {
        actor.root.position.x = nextX
        actor.root.position.z = nextZ
        terrain.obstacles.resolve(actor.root.position, 0.18)
      } else {
        const vx = actor.velocity.x
        actor.velocity.x = -actor.velocity.z * 0.55
        actor.velocity.z = vx * 0.55
      }
      actor.root.position.y = terrain.heightAt(actor.root.position.x, actor.root.position.z)
      if (actor.velocity.lengthSq() > 0.06) {
        const turn = Math.atan2(-actor.velocity.x, -actor.velocity.z) - actor.root.rotation.y
        actor.root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 10))
      }
      if (actor.rig) this.animatePrey(actor, dt, distance, terrain)
      this.updateTrack(actor, distance)
    }
    if (remove.length) {
      remove.forEach((actor) => this.group.remove(actor.root))
      const departed = new Set(remove)
      this.actors = this.actors.filter((actor) => !departed.has(actor))
    }
  }

  /** Land prey need a tired, aligned pounce. Salmon need a slow strike from inside the river. */
  collectNearby(
    bear: THREE.Vector3,
    pouncing: boolean,
    bearForward = new THREE.Vector3(0, 0, -1),
    bearSpeed = 0,
    sweepStart = bear,
    fishStrike = false,
  ): FoodContact | null {
    let nearest: FoodActor | undefined
    let best = Number.POSITIVE_INFINITY
    const moveX = bear.x - sweepStart.x
    const moveY = bear.y - sweepStart.y
    const moveZ = bear.z - sweepStart.z
    const moveLengthSq = moveX * moveX + moveY * moveY + moveZ * moveZ
    for (const actor of this.actors) {
      const along =
        moveLengthSq > 0.0001
          ? THREE.MathUtils.clamp(
              ((actor.root.position.x - sweepStart.x) * moveX +
                (actor.root.position.y - sweepStart.y) * moveY +
                (actor.root.position.z - sweepStart.z) * moveZ) /
                moveLengthSq,
              0,
              1,
            )
          : 1
      const closestX = sweepStart.x + moveX * along
      const closestY = sweepStart.y + moveY * along
      const closestZ = sweepStart.z + moveZ * along
      const dx = actor.root.position.x - closestX
      const dz = actor.root.position.z - closestZ
      const dy = actor.root.position.y - (closestY + 0.6)
      const distanceSq = dx * dx + dz * dz + dy * dy * 0.12
      const range =
        actor.kind === 'honey'
          ? 2.15
          : actor.kind === 'salmon'
            ? CONFIG.hunt.fishStrikeRange
            : CONFIG.hunt.captureRadius[actor.kind]
      if (distanceSq >= range * range || distanceSq >= best) continue
      // Aim at the target at the start of the sweep. Forward movement alone
      // must never allow a catch directly behind the player.
      const approach = new THREE.Vector3(actor.root.position.x - sweepStart.x, 0, actor.root.position.z - sweepStart.z)
      const facing = approach.lengthSq() < 0.01 || approach.normalize().dot(bearForward) >= CONFIG.player.pounceFacingDot
      const committedPounce = pouncing && bearSpeed >= CONFIG.player.pounceMinSpeed && facing
      if (isPrey(actor.kind)) {
        if (!pouncing) continue
        if (actor.state !== 'exhausted' || actor.exhaustedTimer <= 0 || !committedPounce) {
          if (actor.missedTimer <= 0) {
            actor.missedTimer = 1.8
            actor.state = 'fleeing'
            actor.stamina = Math.min(1, actor.stamina + 0.28)
            actor.exhaustedTimer = 0
            actor.velocity.add(new THREE.Vector3(dx, 0, dz).normalize().multiplyScalar(2.7))
            this.missedHunt = actor.kind
          }
          continue
        }
      }
      if (actor.kind === 'salmon' && (!fishStrike || bearSpeed > CONFIG.hunt.fishStrikeMaxSpeed || !facing)) continue
      nearest = actor
      best = distanceSq
    }
    if (!nearest) return null
    const contact = { kind: nearest.kind, position: nearest.root.position.clone() }
    this.group.remove(nearest.root)
    this.actors = this.actors.filter((actor) => actor !== nearest)
    return contact
  }

  /** Surface a concise prompt when a winded land animal is near enough to finish the hunt. */
  huntOpportunity(bear: THREE.Vector3): PreyKind | null {
    let candidate: FoodActor | undefined
    let best = CONFIG.hunt.huntReadyRadius
    for (const actor of this.actors) {
      if (!isPrey(actor.kind) || actor.state !== 'exhausted' || actor.exhaustedTimer <= 0) continue
      const distance = Math.hypot(actor.root.position.x - bear.x, actor.root.position.z - bear.z)
      if (distance <= best) {
        candidate = actor
        best = distance
      }
    }
    return candidate && isPrey(candidate.kind) ? candidate.kind : null
  }

  /** Prefer the chase in front of the player over closer leads behind the camera. */
  lead(bear: THREE.Vector3, forward: THREE.Vector3, yaw: number): Lead | null {
    let best = Infinity
    let lead: Lead | null = null
    for (const actor of this.actors) {
      if (!actor.lastKnown || actor.trackAge >= CONFIG.hunt.trackLifetime) continue
      const nearby = actor.root.position.distanceToSquared(bear) < 48 * 48
      const position = nearby ? actor.root.position : actor.lastKnown
      const dx = position.x - bear.x,
        dz = position.z - bear.z
      const distance = Math.hypot(dx, dz)
      if (distance > CONFIG.hunt.trackingRadius) continue
      const toward = -(dx * Math.sin(yaw) + dz * Math.cos(yaw)) / Math.max(0.001, distance)
      const chasing = actor.state === 'fleeing' || actor.state === 'exhausted'
      const cost = distance * (1.65 - 0.65 * toward) - (chasing && toward > 0.5 ? 16 : 0)
      if (cost >= best) continue
      best = cost
      lead = {
        kind: actor.kind,
        position,
        distance,
        state: actor.state,
        fatigue: THREE.MathUtils.clamp((1 - actor.stamina) / (1 - CONFIG.hunt.exhaustionThreshold), 0, 1),
        aligned: distance < 0.1 || (dx * forward.x + dz * forward.z) / distance >= CONFIG.player.pounceFacingDot,
      }
    }
    return lead
  }

  /** Reuse the three shader slots. Remove the wake as soon as a fish is caught. */
  writeRipples(out: THREE.Vector3[]): void {
    let i = 0
    for (const actor of this.actors) {
      if (actor.kind !== 'salmon' || i >= out.length) continue
      const { x, z } = actor.root.position
      out[i++].set(x, z, Math.abs(actor.velocity.z) > 1 ? 0.94 : 0.42)
    }
    for (; i < out.length; i++) out[i].z = 0
  }

  tracks(bear: THREE.Vector3): WildlifeTrack[] {
    const limit = CONFIG.hunt.trackingRadius + 24
    return this.actors.flatMap((actor) => {
      if (!actor.lastKnown || actor.trackAge > CONFIG.hunt.trackLifetime) return []
      const distance = Math.hypot(actor.lastKnown.x - bear.x, actor.lastKnown.z - bear.z)
      if (distance > limit) return []
      const confidence = THREE.MathUtils.clamp(1 - actor.trackAge / CONFIG.hunt.trackLifetime, 0, 1)
      return [
        {
          id: actor.id,
          kind: actor.kind,
          x: actor.lastKnown.x,
          z: actor.lastKnown.z,
          age: actor.trackAge,
          state: actor.trackAge < 5 ? ('fresh' as const) : ('fading' as const),
          confidence,
        },
      ]
    })
  }

  consumeMissedHunt(): FoodKind | null {
    const kind = this.missedHunt
    this.missedHunt = null
    return kind
  }

  consumeAlert(): FoodKind | null {
    const kind = this.alertEvent
    this.alertEvent = null
    return kind
  }

  reset(): void {
    for (const actor of this.actors) this.group.remove(actor.root)
    this.actors = []
    this.random = seededRandom(71027)
    this.nextId = 1
    this.missedHunt = null
    this.alertEvent = null
  }

  private spawnFallback(
    kind: FoodKind,
    bear: THREE.Vector3,
    terrain: Terrain,
    minRadius: number,
    bearing = -Math.PI / 2,
  ): void {
    for (let ring = 0; ring < 18; ring += 1) {
      const radius = minRadius + ring * 5
      for (let spoke = 0; spoke < 18; spoke += 1) {
        const angle = bearing + (spoke / 18) * Math.PI * 2
        const x = bear.x + Math.cos(angle) * radius
        const z = bear.z + Math.sin(angle) * radius
        if (!terrain.isSafeSurface(x, z) || Math.abs(x - terrain.riverX(z)) < 4.5) continue
        this.spawn(kind, new THREE.Vector3(x, terrain.heightAt(x, z), z), terrain)
        return
      }
    }
  }

  private updateTrack(actor: FoodActor, distance: number): void {
    if (distance > CONFIG.hunt.trackingRadius) return
    if (actor.trackRefresh > 0 && actor.lastKnown) return
    actor.lastKnown = actor.root.position.clone()
    actor.trackAge = 0
    actor.trackRefresh = CONFIG.hunt.trackRefreshSeconds
  }

  private animatePrey(actor: FoodActor, dt: number, distance: number, terrain: Terrain): void {
    if (!actor.rig) return
    const speed = actor.velocity.length()
    const kind = actor.kind as PreyKind
    const stride = THREE.MathUtils.clamp(speed / CONFIG.hunt.fleeSpeed[kind], 0, 1)
    actor.gait += dt * (2.2 + speed * 1.25)
    const phase = actor.gait
    if (poseAtDistance(actor.rig, distance, phase, stride)) return
    const { x, z } = actor.root.position
    const slope = terrain.sample(x, z).normal.applyAxisAngle(THREE.Object3D.DEFAULT_UP, -actor.root.rotation.y)
    const pitch = Math.atan2(slope.z, slope.y)
    actor.root.getObjectByName('contact')!.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, slope)
    const ears = actor.rig.ears!
    for (let i = 0; i < ears.length; i++) {
      const side = i === 1 ? 1 : -1
      const twitch = Math.max(0, Math.sin(actor.phase * 2.73 + i * 3.14)) ** 18
      ears[i].rotation.y = side * (-0.54 + 0.46 * twitch + (actor.state === 'alert' ? 0.31 : 0))
      ears[i].rotation.x = THREE.MathUtils.damp(
        ears[i].rotation.x,
        (kind === 'rabbit' ? 0.32 : 0.18) + stride * 0.67,
        10,
        dt,
      )
    }
    actor.rig.head.rotation.y = Math.sin(actor.phase * 1.44) * (0.07 + (actor.state === 'roaming' ? 0.21 : 0))
    const phases =
      actor.state === 'roaming' || actor.state === 'alert'
        ? [0, Math.PI, Math.PI * 1.5, Math.PI * 0.5]
        : [Math.PI * 1.55, Math.PI * 1.75, 0, 0.18]
    actor.rig.legs.forEach((leg, index) => {
      const flex = Math.max(0, Math.sin(phase + phases[index] + 0.6))
      leg.getObjectByName('hock')!.rotation.x = flex * stride * (index < 2 ? -0.58 : 0.62)
      leg.rotation.x =
        Math.sin(phase + phases[index]) * stride * (actor.state === 'exhausted' ? 0.18 : kind === 'rabbit' ? 0.82 : 0.54)
    })
    actor.rig.head.rotation.x =
      actor.state === 'alert'
        ? 0.14
        : actor.state === 'exhausted'
          ? -0.36
          : actor.state === 'roaming'
            ? Math.min(0, Math.sin(actor.phase * 0.65)) * 0.86
            : Math.sin(phase) * 0.064
    const rabbitHop = kind === 'rabbit' && actor.state === 'fleeing' ? Math.abs(Math.sin(phase * 0.72)) * stride * 0.14 : 0
    actor.rig.body.position.y =
      Math.abs(Math.sin(phase * 2)) * stride * (kind === 'rabbit' ? 0.06 : 0.032) +
      rabbitHop -
      (actor.state === 'exhausted' ? 0.075 : 0)
    actor.rig.body.rotation.z =
      actor.state === 'exhausted'
        ? Math.sin(actor.phase * 4.1) * 0.035
        : kind === 'rabbit'
          ? Math.sin(phase) * stride * 0.04
          : 0
    actor.rig.body.rotation.x = THREE.MathUtils.damp(
      actor.rig.body.rotation.x,
      THREE.MathUtils.clamp(pitch, -0.53, 0.53) + stride * 0.053 * Math.sin(phase - 0.5),
      10,
      dt,
    )
    actor.rig.body.rotation.z -= slope.x * 0.28
    if (actor.rig.tail) actor.rig.tail.rotation.y = Math.sin(actor.phase * 3.4) * (kind === 'coyote' ? 0.35 : 0.12)
    if (actor.rig.tail) actor.rig.tail.rotation.x = Math.sin(phase * 0.35) * stride * (kind === 'coyote' ? 0.14 : 0.045)
  }
}
