import * as THREE from 'three'
import { CONFIG } from './config'
import { seededRandom, smoothstep } from './noise'
import { Terrain } from './terrain'
import { ValleyLight, crag, plantGeometry } from './alpine'
import { createNaturalTexture, loadAlpinePbrTextures } from './textures'

type Chunk = { root: THREE.Group; disposables: THREE.BufferGeometry[] }
type Swap = { remove: string; key: string; x: number; z: number }
type Matrix = THREE.Matrix4

/** Seeded, seamless landscape streamed around a player at arbitrary world coordinates. */
export class World {
  readonly scene = new THREE.Scene()
  readonly terrain = new Terrain()
  private readonly ground: THREE.MeshStandardMaterial
  private readonly chunks = new Map<string, Chunk>()
  private readonly light = new ValleyLight()
  private readonly firs = this.light.leaves('firs')
  private readonly meadow = this.light.leaves('meadow')
  private readonly sun: THREE.DirectionalLight
  private snow!: THREE.Points
  private snowPositions!: Float32Array
  private snowAmount = 0
  private time = 0
  private readonly snowRandom = seededRandom(1822)
  private readonly trunkGeo = new THREE.CylinderGeometry(0.12, 0.52, 1, 9)
  private readonly trees = [0, 1].map((i) => plantGeometry(i, 2, 3))
  private readonly plant = plantGeometry(0, 3, 2)
  private readonly rockGeo = crag()
  private readonly gravelGeo = crag(0)
  private readonly bark = new THREE.MeshStandardMaterial({ map: createNaturalTexture('bark'), roughness: 0.96 })
  private readonly stone = new THREE.MeshStandardMaterial({
    map: loadAlpinePbrTextures()?.rockDiffuse ?? null,
    color: '#dedad5',
    roughness: 0.72,
  })
  private readonly waterMaterial = this.light.water()
  private cell = ''
  private swaps: Swap[] = []
  private coverCell = ''
  private cover = new Map<string, THREE.Group>()
  private economy = false

  constructor() {
    this.bark.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        'if(vViewPosition.z < 5.5 && length(vViewPosition.xy)<2.3) discard;\n#include <opaque_fragment>',
      )
    }
    this.scene.add(this.light.sky())
    this.scene.fog = new THREE.FogExp2('#b3bcb9', 0.0085)
    this.scene.add(new THREE.HemisphereLight('#ddeaff', '#796449', 1.78))
    this.sun = new THREE.DirectionalLight('#ffdfac', 3.85)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.camera.left = -39
    this.sun.shadow.camera.right = 39
    this.sun.shadow.camera.top = 39
    this.sun.shadow.camera.bottom = -39
    this.sun.shadow.camera.near = 1
    this.sun.shadow.camera.far = 250
    this.sun.shadow.bias = -0.00015
    this.sun.shadow.normalBias = 0.025
    this.scene.add(this.sun, this.sun.target)
    const fill = new THREE.DirectionalLight('#c3defc', 0.74)
    fill.position.set(30, 24, 44)
    this.scene.add(fill)
    this.ground = this.terrain.createMaterial()
    this.addSnow()
    this.update(0, new THREE.Vector3(-5, 0, 5))
  }

  get fishRipples() {
    return this.light.fish.value
  }

  setWake(center: THREE.Vector3, speed: number, wading: boolean): void {
    this.light.wake.value.set(center.x, center.z, wading ? Math.min(1, speed * 0.36) : 0)
  }

  get weatherLabel(): 'Clear' | 'Changing' | 'Snowing' {
    if (this.snowAmount > 0.68) return 'Snowing'
    if (this.snowAmount < 0.32) return 'Clear'
    return 'Changing'
  }

  get weatherIntensity(): number {
    return this.snowAmount
  }
  get chunkCount(): number {
    return this.chunks.size
  }

  reset(center: THREE.Vector3): void {
    this.time = 0
    this.update(0, center)
  }

  setShadowSize(size: number): void {
    this.economy = size <= 512
    this.coverCell = ''
    const shadow = this.sun.shadow
    if (shadow.mapSize.x === size) return
    shadow.mapSize.set(size, size)
    shadow.map?.dispose()
    shadow.map = null
  }

  windVector(): THREE.Vector3 {
    const angle = Math.sin(this.time * 0.037) * 0.62 + Math.sin(this.time * 0.011 + 1.4) * 0.28
    return new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(1.8 + this.snowAmount * 3.5)
  }

  update(dt: number, center: THREE.Vector3): void {
    this.time += Math.max(0, dt)
    this.ensureChunks(center.x, center.z)
    this.updateCover(center.x, center.z)
    const period = CONFIG.world.seasonPeriod
    this.snowAmount = 0.5 + 0.5 * Math.sin((this.time / period) * Math.PI * 2 - Math.PI / 2)
    this.snowAmount = smoothstep(0.12, 0.9, this.snowAmount)
    this.terrain.setSnow(this.snowAmount)
    this.light.winter.value = this.snowAmount
    this.light.time.value = this.time
    this.sun.intensity = 3.85 - this.snowAmount * 2.65
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setRGB(
        0.45 + 0.13 * this.snowAmount,
        0.49 + 0.17 * this.snowAmount,
        0.49 + 0.23 * this.snowAmount,
      )
      this.scene.fog.density = 0.0085 + 0.009 * this.snowAmount
    }
    this.sun.target.position.set(center.x, center.y, center.z)
    this.sun.position.set(center.x - 70, center.y + 60, center.z - 65)
    this.sun.target.updateMatrixWorld()
    this.snow.visible = this.snowAmount > 0.01
    if (this.snow.visible) this.animateSnow(dt, center)
    for (const { root } of this.chunks.values()) {
      const size = this.terrain.chunkSize
      const dx = Math.max(0, Math.abs(center.x - root.position.x - size / 2) - size / 2)
      const dz = Math.max(0, Math.abs(center.z - root.position.z - size / 2) - size / 2)
      const distance = Math.hypot(dx, dz)
      root.visible = distance < (this.economy ? 126 : 182)
      if (!root.visible) continue
      for (const obj of root.children) {
        if (!(obj instanceof THREE.InstancedMesh)) continue
        const gravel = obj.geometry === this.gravelGeo
        obj.visible = distance < (gravel ? 39 : obj.geometry === this.rockGeo ? 95 : 157)
        obj.castShadow = !gravel && distance < 54
      }
    }
  }

  private ensureChunks(x: number, z: number): void {
    const size = this.terrain.chunkSize
    const cx = Math.floor(x / size)
    const cz = Math.floor(z / size)
    const next = `${cx},${cz}`
    if (this.cell !== next) {
      this.cell = next
      const radius = CONFIG.world.renderChunkRadius
      const wanted = new Set<string>()
      const missing: Omit<Swap, 'remove'>[] = []
      for (let dz = -radius; dz <= radius; dz++)
        for (let dx = -radius; dx <= radius; dx++) {
          const key = `${cx + dx},${cz + dz}`
          wanted.add(key)
          if (!this.chunks.has(key)) missing.push({ key, x: cx + dx, z: cz + dz })
        }
      const stale = [...this.chunks.keys()].filter((key) => !wanted.has(key))
      // Cold starts and teleports need a complete local collision field immediately.
      // Adjacent crossings replace one distant tile per frame, nearest first.
      const near = (c: (typeof missing)[number]) => Math.max(Math.abs(cx - c.x), Math.abs(cz - c.z))
      missing.sort((a, b) => near(a) - near(b))
      this.swaps = missing.map((tile, i) => ({ ...tile, remove: stale[i] }))
      if (missing.length && near(missing[0]) < radius) {
        while (this.swaps.length) this.swapChunk(this.swaps.shift()!)
      }
    }
    if (this.swaps.length) this.swapChunk(this.swaps.shift()!)
  }

  private swapChunk({ remove, key, x, z }: Swap): void {
    const stale = this.chunks.get(remove)
    if (stale) {
      this.terrain.obstacles.release(stale.root.position.x, stale.root.position.z, this.terrain.chunkSize)
      this.scene.remove(stale.root)
      for (const mesh of stale.root.children) if (mesh instanceof THREE.InstancedMesh) mesh.dispose()
      for (const geometry of stale.disposables) geometry.dispose()
      this.chunks.delete(remove)
    }
    this.chunks.set(key, this.createChunk(x, z))
  }

  private createChunk(chunkX: number, chunkZ: number): Chunk {
    const size = this.terrain.chunkSize
    const originX = chunkX * size
    const originZ = chunkZ * size
    const root = new THREE.Group()
    root.position.set(originX, 0, originZ)
    const disposables: THREE.BufferGeometry[] = []
    const groundGeometry = this.terrain.createGeometry(chunkX, chunkZ)
    disposables.push(groundGeometry)
    const ground = new THREE.Mesh(groundGeometry, this.ground)
    ground.receiveShadow = true
    root.add(ground)
    this.addRiver(root, originX, originZ, disposables)
    this.addDressing(root, chunkX, chunkZ, groundGeometry)
    this.scene.add(root)
    return { root, disposables }
  }

  private addRiver(root: THREE.Group, originX: number, originZ: number, disposables: THREE.BufferGeometry[]): void {
    const size = this.terrain.chunkSize
    const middle = originZ + size * 0.5
    if (Math.floor(this.terrain.riverX(middle) / size) * size !== originX) return
    const segments = 80
    const across = 12
    const uv: number[] = []
    const positions: number[] = []
    const colors: number[] = []

    const indices: number[] = []
    const deep = new THREE.Color('#145c60')
    const shallows = new THREE.Color('#749987')
    for (let i = 0; i <= segments; i += 1) {
      const z = originZ + (i / segments) * size
      const center = this.terrain.riverX(z)
      const y = this.terrain.surfaceY(z)
      for (let j = 0; j <= across; j += 1) {
        const u = j / across
        const x = center + (u - 0.5) * (CONFIG.world.riverWidth + 1.8)
        positions.push(x - originX, y, z - originZ)
        uv.push(x - center, z)

        const color = deep.clone().lerp(shallows, Math.pow(Math.abs(u - 0.5) * 2, 1.35) * 0.56)
        colors.push(color.r, color.g, color.b)
        if (i < segments && j < across) {
          const a = i * (across + 1) + j
          const b = a + across + 1
          indices.push(a, b, a + 1, a + 1, b, b + 1)
        }
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))

    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    disposables.push(geometry)
    const water = new THREE.Mesh(geometry, this.waterMaterial)
    water.receiveShadow = true
    water.renderOrder = 1
    root.add(water)
  }

  private addDressing(root: THREE.Group, chunkX: number, chunkZ: number, ground: THREE.BufferGeometry): void {
    const size = this.terrain.chunkSize
    const originX = chunkX * size
    const originZ = chunkZ * size
    const random = seededRandom((Math.imul(chunkX, 73856093) ^ Math.imul(chunkZ, 19349663) ^ 880127) >>> 0)
    const trunks: Matrix[] = []
    const pines: Matrix[][] = [[], []]
    const rocks: Matrix[] = []
    const at = this.groundSampler(ground)
    const compose = this.matrixWriter()
    const clear = (x: number, z: number) => {
      const wx = originX + x,
        wz = originZ + z
      const river = Math.abs(wx - this.terrain.riverX(wz))
      return river > 5 && this.terrain.trenchDistance(wx, wz) > 5
    }
    // Avoid narrow V-shaped pockets between neighboring trunks. Reserve the
    // same clearance along tile seams regardless of which side streams first.
    const stems: { x: number; z: number }[] = []
    for (let i = 0; i < 79; i++) {
      const x = random() * size,
        z = random() * size
      const wx = originX + x,
        wz = originZ + z
      if (!clear(x, z) || (Math.abs(wx + 5) < 5 && Math.abs(wz) < 34)) continue
      const y = at(x, z)
      if (y > 25 || (Math.abs(wx - this.terrain.riverX(wz)) < 11 && random() < 0.74)) continue
      const height = 4.5 + random() ** 0.72 * 13
      const width = height * (0.28 + random() * 0.22)
      const yaw = random() * Math.PI * 2
      const kind = random() < 0.52 ? 0 : 1
      if (
        Math.min(x, z, size - x, size - z) < 0.83 ||
        stems.some((tree) => (tree.x - x) ** 2 + (tree.z - z) ** 2 < 1.66 ** 2)
      )
        continue
      stems.push({ x, z })
      if (kind === 0)
        trunks.push(compose(x, y + height * 0.28 - 0.38, z, height * 0.036, height * 0.58, height * 0.036, yaw))
      this.terrain.obstacles.add(wx, wz, 0.08 + height * 0.013)
      pines[kind].push(compose(x, y - 0.36, z, width, height, width, yaw))
    }
    this.addInstances(root, this.trunkGeo, this.bark, trunks, true)
    this.trees.forEach((geo, i) => this.addInstances(root, geo, this.firs, pines[i], true))
    for (let i = 0; i < 148; i++) {
      const x = random() * size,
        z = random() * size
      const wx = originX + x,
        wz = originZ + z
      const shore = Math.abs(wx - this.terrain.riverX(wz))
      const gorge = this.terrain.trenchDistance(wx, wz) < 9
      if (shore < 3 || (shore > 8 && !gorge && random() > 0.35)) continue
      const r = (0.13 + random() ** 3) * (gorge ? 2.5 : shore < 8 ? 1.45 : 0.8)
      if (r > 0.79) this.terrain.obstacles.add(wx, wz, r * 0.71)
      rocks.push(compose(x, at(x, z) - r * 0.13, z, r * 1.3, r * 0.74, r, random() * Math.PI))
    }
    // Gravel bars and scattered half-submerged boulders trace the actual waterline.
    const gravel: Matrix[] = []
    const bank = seededRandom(66511 ^ Math.imul(chunkZ, 1709))
    const nearRiver = Math.abs(originX + size / 2 - this.terrain.riverX(originZ + size / 2)) < size * 0.95
    for (let i = 0; nearRiver && i < 372; i++) {
      const z = bank() * size
      const x = this.terrain.riverX(originZ + z) - originX + (bank() < 0.5 ? -1 : 1) * (2.78 + bank() * 2.1)
      const r = 0.06 + bank() ** 4 * 0.52
      const yaw = bank() * Math.PI
      if (x >= 0 && x < size) (r > 0.27 ? rocks : gravel).push(compose(x, at(x, z), z, r * 1.45, r * 0.69, r, yaw))
    }
    this.addInstances(root, this.gravelGeo, this.stone, gravel, false)
    this.addInstances(root, this.rockGeo, this.stone, rocks, true)
  }

  private matrixWriter() {
    const rotate = new THREE.Euler()
    const position = new THREE.Vector3()
    const scale = new THREE.Vector3()
    const quaternion = new THREE.Quaternion()
    const compose = (x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0): Matrix => {
      position.set(x, y, z)
      scale.set(sx, sy, sz)
      rotate.set(0, yaw, 0)
      quaternion.setFromEuler(rotate)
      return new THREE.Matrix4().compose(position, quaternion, scale)
    }
    return compose
  }

  private groundSampler(ground: THREE.BufferGeometry) {
    const size = this.terrain.chunkSize
    // Use the rendered triangles for plant roots, including on steep banks.
    const grid = CONFIG.world.chunkGrid
    const at = (x: number, z: number) => {
      const gx = (x * grid) / size,
        gz = (z * grid) / size
      const ix = Math.floor(gx),
        iz = Math.floor(gz)
      const u = gx - ix,
        v = gz - iz
      const i = iz * (grid + 1) + ix
      const positions = ground.attributes.position
      const a = positions.getY(i + 1),
        b = positions.getY(i + grid + 1)
      return u + v < 1
        ? a * u + b * v + positions.getY(i) * (1 - u - v)
        : a * (1 - v) + b * (1 - u) + positions.getY(i + grid + 2) * (u + v - 1)
    }
    return at
  }

  // Small, separately culled vegetation patches track the camera. Even after
  // hours of travel there are at most 49 live patches and 25 terrain tiles.
  private updateCover(x: number, z: number): void {
    const width = this.terrain.chunkSize / 5
    const cx = Math.floor(x / width),
      cz = Math.floor(z / width),
      next = cx + ',' + cz
    if (this.coverCell === next) return
    const radius = this.economy ? 2 : 3
    const keep = new Set<string>()
    this.coverCell = next
    for (let j = -radius; j <= radius; j++)
      for (let i = -radius; i <= radius; i++) {
        if (i * i + j * j > (radius + 0.45) ** 2) continue
        const gx = cx + i,
          gz = cz + j,
          key = gx + ',' + gz
        keep.add(key)
        if (this.cover.has(key)) continue
        const tile = this.chunks.get(Math.floor(gx / 5) + ',' + Math.floor(gz / 5))
        if (!tile) continue
        const root = new THREE.Group()
        root.position.set(gx * width, 0, gz * width)
        const at = this.groundSampler(tile.disposables[0])
        const originX = root.position.x - tile.root.position.x,
          originZ = root.position.z - tile.root.position.z
        const compose = this.matrixWriter()
        const cover: Matrix[] = [],
          species: number[] = []
        const random = seededRandom(Math.imul(gx, 19349663) ^ Math.imul(gz, 73856093) ^ 1773)
        for (let k = 0; k < 172; k++) {
          const u = random() * width,
            v = random() * width
          const wx = root.position.x + u,
            wz = root.position.z + v
          const bank = Math.abs(wx - this.terrain.riverX(wz))
          if (bank < 4.15 || this.terrain.trenchDistance(wx, wz) < 4.8) continue
          const y = at(originX + u, originZ + v)
          if (y > 23) continue
          const patch = Math.sin(wx * 0.23 + Math.cos(wz * 0.13)) * Math.sin(wz * 0.35 + wx * 0.12)
          const shore = bank < 5.7
          const cell = shore ? 0 : patch > 0.45 && random() < 0.43 ? 1 : patch < -0.2 && random() < 0.77 ? 2 : 0
          const h = (0.1 + random() ** 1.6 * 0.44) * (cell === 1 ? 1.66 : shore ? 1.35 : 1)
          const w = h * (shore ? 1.1 : 1.5 + random() * 0.94)
          species.push(cell)
          cover.push(compose(u, y - h * 0.11, v, w, h, w, random() * Math.PI))
        }
        if (cover.length) {
          const geo = this.plant.clone()
          geo.setAttribute('plantType', new THREE.InstancedBufferAttribute(new Float32Array(species), 1))
          this.addInstances(root, geo, this.meadow, cover, false)
        }
        this.cover.set(key, root)
        this.scene.add(root)
      }
    for (const [key, root] of this.cover) {
      if (keep.has(key)) continue
      for (const mesh of root.children)
        if (mesh instanceof THREE.InstancedMesh) {
          mesh.geometry.dispose()
          mesh.dispose()
        }
      this.scene.remove(root)
      this.cover.delete(key)
    }
  }

  private addInstances(
    root: THREE.Group,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    matrices: Matrix[],
    shadow: boolean,
  ): void {
    if (!matrices.length) return
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length)
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix))
    if (material === this.stone || material === this.meadow) {
      const tint = new THREE.Color()
      const random = seededRandom(matrices.length * 39943)
      for (let i = 0; i < matrices.length; i++) {
        if (material === this.meadow) tint.setRGB(0.53 + random() * 0.47, 0.75 + random() * 0.3, 0.68 + random() * 0.35)
        else tint.setHSL(0.065 + random() * 0.08, 0.03 + random() * 0.23, 0.48 + random() * 0.46)
        mesh.setColorAt(i, tint)
      }
    }
    mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    root.add(mesh)
  }

  private addSnow(): void {
    const count = 950
    this.snowPositions = new Float32Array(count * 3)
    for (let i = 0; i < count; i += 1) {
      this.snowPositions[i * 3] = (this.snowRandom() * 2 - 1) * 55
      this.snowPositions[i * 3 + 1] = 8 + this.snowRandom() * 48
      this.snowPositions[i * 3 + 2] = (this.snowRandom() * 2 - 1) * 55
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3))
    const material = new THREE.PointsMaterial({
      color: '#f5f7f8',
      size: 0.12,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      sizeAttenuation: true,
    })
    this.snow = new THREE.Points(geometry, material)
    this.scene.add(this.snow)
  }

  private animateSnow(dt: number, center: THREE.Vector3): void {
    this.snow.position.copy(center)
    const material = this.snow.material as THREE.PointsMaterial
    material.opacity = this.snowAmount * 0.68
    const wind = this.windVector()
    for (let i = 0; i < this.snowPositions.length; i += 3) {
      this.snowPositions[i] += wind.x * dt * 0.34
      this.snowPositions[i + 1] -= dt * (2.1 + (i % 7) * 0.12)
      this.snowPositions[i + 2] += wind.z * dt * 0.34
      if (this.snowPositions[i + 1] < -8) {
        this.snowPositions[i] = (this.snowRandom() * 2 - 1) * 55
        this.snowPositions[i + 1] = 26 + this.snowRandom() * 34
        this.snowPositions[i + 2] = (this.snowRandom() * 2 - 1) * 55
      }
    }
    ;(this.snow.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true
  }
}
