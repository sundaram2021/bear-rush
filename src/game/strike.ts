import * as THREE from 'three'
import type { Rig } from './anatomy'
import type { HuntTarget } from './food'

const smooth = THREE.MathUtils.smoothstep
const mix = THREE.MathUtils.lerp
const bitePoint = new THREE.Vector3(0, -0.235, -0.78)

/** A single target and a single contact per action. Time is simulation time,
 * including the brief follow-through after a successful strike. */
export class Strike {
  age = 0
  hitAt = -1
  readonly fish: boolean
  readonly side: number
  readonly impact: number
  readonly deadline: number
  readonly previous = new THREE.Vector3()
  private carried?: THREE.Group
  private readonly dip: number

  constructor(
    readonly target: HuntTarget,
    bear: THREE.Vector3,
    yaw: number,
  ) {
    const p = target.root.position
    this.previous.copy(p)
    this.fish = target.kind === 'salmon'
    this.side = (p.x - bear.x) * Math.cos(yaw) - (p.z - bear.z) * Math.sin(yaw) < 0 ? -1 : 1
    // Vary the neck and foreleg reach with the height of the animal.
    this.dip = this.fish ? 1 : THREE.MathUtils.clamp(1.1 - target.root.scale.x, 0, 1)
    this.impact = this.fish ? 0.235 : 0.26
    this.deadline = this.fish ? 0.56 : 0.65
  }

  get landed() {
    return this.hitAt >= 0
  }
  get canConnect() {
    return !this.landed && this.age >= this.impact && this.age <= this.deadline
  }
  get finished() {
    return this.landed ? this.age - this.hitAt > (this.fish ? 0.54 : 0.42) : this.age > this.deadline + 0.22
  }
  get cameraWeight() {
    const settle = this.landed ? this.age - this.hitAt : this.age - this.deadline
    return smooth(this.age, 0, 0.215) * (1 - smooth(settle, this.fish ? 0.22 : 0.04, this.fish ? 0.53 : 0.4))
  }

  /** Velocity goes through the player's normal terrain and collision solve.
   * Stop with the target at the muzzle, never warp either animal to a hit. */
  steer(position: THREE.Vector3, velocity: THREE.Vector3, root: THREE.Group, dt: number) {
    if (this.landed || this.age > this.deadline) return
    const p = this.target.root.position
    this.previous.copy(p)
    const dx = p.x - position.x,
      dz = p.z - position.z
    const distance = Math.hypot(dx, dz)
    if (distance < 0.02) {
      velocity.set(0, 0, 0)
      return
    }
    const diff = Math.atan2(-dx, -dz) - root.rotation.y
    root.rotation.y += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-dt * 23))
    const reach = this.fish ? 1.24 : 1.84 - 0.37 * this.dip
    const push = smooth(this.age, 0, 0.095 - 0.045 * this.dip)
    const speed = Math.min(this.fish ? 8.5 : 17.2, Math.max(0, distance - reach) * 17) * push
    velocity.set((dx * speed) / distance, 0, (dz * speed) / distance)
  }

  connect(rig: Rig) {
    this.hitAt = this.age
    if (this.fish) {
      this.carried = this.target.root
      // Slide the fish from the surface into the closing jaw over a few ticks.
      rig.head.worldToLocal(this.previous.copy(this.carried.position))
      rig.head.add(this.carried)
      this.carried.position.copy(this.previous)
      this.carried.rotation.set(0, Math.PI / 2, 0)
    } else {
      // The catch leaves the active field immediately. Keep its existing
      // skeleton in world space for the short, non-graphic impact response.
      rig.root.parent?.add(this.target.root)
    }
  }

  clear() {
    if (this.landed) this.target.root.removeFromParent()
    this.carried = undefined
  }

  /** Compress the hindquarters, drive the shoulders, sweep one leading paw,
   * close the jaw and brace. Fishing instead plants both wrists and lifts. */
  pose(rig: Rig) {
    const { body, head, legs, jaw } = rig
    const t = this.age
    const elapsed = this.landed ? t - this.hitAt : Math.max(0, t - this.deadline)
    const recover = smooth(elapsed, this.fish ? 0.235 : 0.075, this.fish ? 0.53 : 0.415)
    const amount = smooth(t, 0, 0.065) * (1 - recover)
    const load = smooth(t, 0, 0.064) * (1 - smooth(t, 0.064, 0.154))
    const extension = smooth(t, 0.056, 0.199) * (1 - smooth(t, 0.193, 0.31))
    const down = smooth(t, 0.13, this.impact + 0.018) * (1 - smooth(elapsed, 0.015, 0.256))
    const lift = this.fish && this.landed ? smooth(elapsed, 0.038, 0.245) : 0
    const snap = smooth(t, 0.114, 0.225) * (1 - smooth(elapsed, 0, 0.062))
    const arc = this.fish ? 0 : extension
    body.position.y += amount * (0.245 * arc - 0.134 * load - (0.105 + 0.11 * this.dip) * down + 0.095 * lift)
    body.rotation.x += amount * (0.108 * arc - (0.165 + 0.155 * this.dip) * down + 0.14 * lift)
    body.rotation.z += this.side * amount * (0.1 * extension - 0.094 * down)
    head.rotation.x += amount * (-(0.235 + 0.335 * this.dip) * down + 0.18 * lift - 0.065 * arc)
    head.rotation.y = amount * this.side * (0.155 * extension - 0.13 * down - 0.7 * lift)
    head.rotation.z += this.side * amount * (0.118 * down - 0.09 * lift)
    if (jaw) jaw.rotation.x = -amount * (0.61 * snap + 0.15 * lift)
    for (let i = 0; i < 4; i++) {
      const leg = legs[i],
        front = i < 2
      const wrist = leg.getObjectByName('wrist')!
      const side = i % 2 === 0 ? -1 : 1
      const lead = side === this.side
      const sweep = smooth(t, lead ? 0.058 : 0.09, lead ? 0.187 : 0.225) * (1 - smooth(elapsed, 0.01, 0.226))
      const reach = front
        ? (this.fish ? 0.72 : lead ? 1.18 : 0.84) * sweep - 0.12 * load - 0.22 * this.dip * down
        : -0.69 * arc + 0.27 * load + 0.145 * down
      leg.rotation.x = mix(leg.rotation.x, reach, amount)
      leg.rotation.z = mix(leg.rotation.z, side * (front ? 0.27 * extension + 0.115 - 0.17 * down : 0.082), amount)
      wrist.rotation.x = mix(wrist.rotation.x, front ? -0.56 * sweep + 0.2 * down : 0.51 * arc, amount)
      leg.position.y = mix(leg.position.y, 1.13 + 0.08 * load - (front ? 0.22 * sweep : 0.07 * arc) + 0.09 * down, amount)
    }
    if (this.landed && this.target.rig) this.brace(this.target.rig, elapsed)
    if (this.carried) {
      this.carried.position.lerpVectors(this.previous, bitePoint, smooth(elapsed, 0, 0.085))
      this.carried.rotation.x = Math.sin(elapsed * 28) * 0.16
      this.carried.rotation.y = Math.PI / 2 + this.side * 0.52 * lift + Math.sin(elapsed * 16) * 0.085
      const tail = this.carried.getObjectByName('fin')
      if (tail) tail.rotation.y = 0.49 * Math.sin(elapsed * 34)
    }
  }

  private brace(prey: Rig, elapsed: number) {
    const tuck = smooth(elapsed, 0, 0.24)
    const height = prey.legs[0].position.y
    prey.body.position.y = -height * 0.48 * tuck
    prey.body.rotation.z = -this.side * 0.31 * tuck
    prey.head.rotation.x = mix(prey.head.rotation.x, -0.54, tuck)
    for (let i = 0; i < prey.legs.length; i++) {
      const leg = prey.legs[i]
      const bend = i < 2 ? 1 : -1
      leg.rotation.x = mix(leg.rotation.x, 0.95 * bend, tuck)
      const hock = leg.getObjectByName('hock')!
      hock.rotation.x = mix(hock.rotation.x, -1.94 * bend, tuck)
    }
  }
}
