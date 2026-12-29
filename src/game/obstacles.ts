import type { Vector3 } from 'three'

type Obstacle = { x: number; z: number; radius: number }
const SIZE = 8

/** Only trunks and large rocks have a solid core. Keep the broad phase local
 * and retire the corresponding cells alongside their terrain chunk. */
export class Obstacles {
  private cells = new Map<string, Obstacle[]>()

  add(x: number, z: number, radius: number): void {
    const key = `${Math.floor(x / SIZE)},${Math.floor(z / SIZE)}`
    const cell = this.cells.get(key) ?? []
    cell.push({ x, z, radius })
    this.cells.set(key, cell)
  }

  release(x: number, z: number, width: number): void {
    for (let i = x; i < x + width; i += SIZE)
      for (let j = z; j < z + width; j += SIZE) {
        this.cells.delete(`${Math.floor(i / SIZE)},${Math.floor(j / SIZE)}`)
      }
  }

  /** Check the short segment to a proposed strike, including cells across a tile seam. */
  blocks(a: Vector3, b: Vector3): boolean {
    const dx = b.x - a.x,
      dz = b.z - a.z
    const lengthSq = dx * dx + dz * dz
    if (lengthSq < 1e-6) return false
    const margin = 3
    const left = Math.floor((Math.min(a.x, b.x) - margin) / SIZE),
      right = Math.floor((Math.max(a.x, b.x) + margin) / SIZE)
    const bottom = Math.floor((Math.min(a.z, b.z) - margin) / SIZE),
      top = Math.floor((Math.max(a.z, b.z) + margin) / SIZE)
    for (let x = left; x <= right; x++)
      for (let z = bottom; z <= top; z++) {
        const cell = this.cells.get(`${x},${z}`)
        if (!cell) continue
        for (const obstacle of cell) {
          const ox = obstacle.x - a.x,
            oz = obstacle.z - a.z
          const t = (ox * dx + oz * dz) / lengthSq
          if (t > 0 && t < 1 && (ox - t * dx) ** 2 + (oz - t * dz) ** 2 < (obstacle.radius + 0.1) ** 2) return true
        }
      }
    return false
  }

  // Project penetration onto the boundary, retaining tangential motion.
  resolve(point: Vector3, padding: number): void {
    const cx = Math.floor(point.x / SIZE),
      cz = Math.floor(point.z / SIZE)
    for (let x = cx - 1; x <= cx + 1; x++)
      for (let z = cz - 1; z <= cz + 1; z++) {
        const cell = this.cells.get(`${x},${z}`)
        if (!cell) continue
        for (const solid of cell) {
          const dx = point.x - solid.x,
            dz = point.z - solid.z
          const radius = padding + solid.radius
          const squared = dx * dx + dz * dz
          if (squared >= radius * radius) continue
          const scale = radius / Math.sqrt(squared || 1)
          point.x = solid.x + (squared === 0 ? radius : dx * scale)
          point.z = solid.z + dz * scale
        }
      }
  }
}
