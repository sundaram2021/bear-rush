import * as THREE from 'three'
import { atlas } from './alpine'
import { seededRandom } from './noise'

export type Rig = {
  root: THREE.Group
  body: THREE.Group
  head: THREE.Group
  legs: THREE.Group[]
  jaw?: THREE.Group
  tail?: THREE.Group
  distant?: THREE.Mesh
  ears?: THREE.Group[]
}
type Point = [number, number, number]
type Ring = [number, number, number, number, number?]

export const leather = new THREE.MeshStandardMaterial({ color: '#251b17', roughness: 0.55 })
export const eye = new THREE.MeshStandardMaterial({ color: '#170d07', roughness: 0.14 })
const oval = new THREE.SphereGeometry(1, 16, 12)
const coat = atlas('grizzly')
if (coat) coat.wrapS = coat.wrapT = THREE.MirroredRepeatWrapping
export const pelt = new THREE.MeshStandardMaterial({
  map: coat,
  roughness: 0.92,
  vertexColors: true,
  bumpMap: coat,
  bumpScale: 0.002,
})
const strands = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
// Both faces of a hair use the outward normal of its follicle.
strands.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <normal_fragment_begin>',
    '#include <normal_fragment_begin>\nnormal *= faceDirection;',
  )
}
const claw = new THREE.MeshStandardMaterial({ color: '#8b7661' })
const inner = new THREE.MeshStandardMaterial({ color: '#37271d' })

export function detail(parent: THREE.Object3D, material: THREE.Material, at: Point, radii: Point): THREE.Mesh {
  const mesh = new THREE.Mesh(oval, material)
  mesh.position.set(...at)
  mesh.scale.set(...radii)
  mesh.castShadow = true
  parent.add(mesh)
  return mesh
}

/** Sweep elliptical sections from nose to rump, or from shoulder to toes.
 * Each ring stores axis position, center offset, two radii and an optional
 * pigment multiplier. The UV seam runs underneath the animal. */
export function profile(
  parent: THREE.Object3D,
  material: THREE.Material,
  rings: Ring[],
  vertical = false,
  sides = 20,
): THREE.Mesh {
  const pos: number[] = [],
    uv: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const point = (i: number, j: number) => rings[Math.max(0, Math.min(rings.length - 1, i))][j] ?? 1
  const rows = (rings.length - 1) * 3
  for (let i = 0; i <= rows; i++) {
    const row = Math.floor(i / 3),
      t = i / 3 - row
    const interpolate = (j: number) => {
      const a = point(row, j),
        b = point(row + 1, j)
      const start = (b - point(row - 1, j)) * 0.5,
        end = (point(row + 2, j) - a) * 0.5
      return a + t * (start + t * (3 * (b - a) - 2 * start - end + t * (2 * (a - b) + start + end)))
    }
    const axis = interpolate(0),
      center = interpolate(1),
      radius = Math.max(0.002, interpolate(2))
    const depth = Math.max(0.002, interpolate(3)),
      tone = interpolate(4)
    for (let j = 0; j <= sides; j++) {
      const angle = (j / sides - 0.5) * 2 * Math.PI
      const x = radius * Math.sin(angle),
        y = center + depth * Math.cos(angle)
      if (vertical) pos.push(x, axis, y)
      else pos.push(x, y, axis)
      uv.push((3 * j) / sides, vertical ? axis * 1.5 : -axis * 1.34 + Math.cos(angle) * 0.56)
      const shade = tone * (vertical ? 1 : 0.87 + 0.23 * Math.cos(angle))
      colors.push(shade, shade, shade)
      if (i < rows && j < sides) {
        const a = i * (sides + 1) + j,
          b = a + sides + 1
        indices.push(a, b, a + 1, a + 1, b, b + 1)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

/** Area-weighted tapered guard hairs. Each tuft inherits its root normal
 * and follows the same moving part as the undercoat, with no per-frame rebuild. */
export function groom(mesh: THREE.Mesh, density: number, length: number, vertical = false, pigment?: string): void {
  const geo = mesh.geometry,
    indices = geo.index!
  const points = geo.attributes.position,
    normals = geo.attributes.normal
  const random = seededRandom(2297)
  const p: number[] = [],
    n: number[] = [],
    c: number[] = []
  const v = new THREE.Vector3(),
    normal = v.clone(),
    tangent = v.clone(),
    tip = v.clone()
  const a = v.clone(),
    b = v.clone(),
    d = v.clone(),
    tri = new THREE.Triangle(a, b, d)
  const tint = new THREE.Color()
  for (let i = 0; i < indices.count; i += 3) {
    const ia = indices.getX(i),
      ib = indices.getX(i + 1),
      ic = indices.getX(i + 2)
    a.fromBufferAttribute(points, ia)
    b.fromBufferAttribute(points, ib)
    d.fromBufferAttribute(points, ic)
    const count = Math.floor(tri.getArea() * density + random())
    for (let j = 0; j < count; j++) {
      const u = Math.sqrt(random()),
        w = random() * u
      v.copy(a)
        .multiplyScalar(1 - u)
        .addScaledVector(b, u - w)
        .addScaledVector(d, w)
      normal.fromBufferAttribute(normals, ia)
      const size = length * (0.48 + random() * 0.9)
      tangent
        .set(random() - 0.5, random() - 0.5, random() - 0.5)
        .cross(normal)
        .normalize()
        .multiplyScalar(0.003 + size * 0.055)
      tip
        .set((random() - 0.5) * 0.56, vertical ? -0.94 : -0.52, vertical ? (random() - 0.5) * 0.32 : 0.78)
        .addScaledVector(normal, 0.61)
        .multiplyScalar(size)
        .add(v)
      v.addScaledVector(normal, -0.005)
      p.push(
        v.x - tangent.x,
        v.y - tangent.y,
        v.z - tangent.z,
        v.x + tangent.x,
        v.y + tangent.y,
        v.z + tangent.z,
        tip.x,
        tip.y,
        tip.z,
      )
      const value = geo.attributes.color.getX(ia) * (0.48 + random() * 0.69)
      tint.set(pigment ?? (random() > 0.96 ? '#af855b' : '#704328')).multiplyScalar(value)
      for (const k of [0.62, 0.62, 1.33]) {
        n.push(normal.x, normal.y, normal.z)
        c.push(tint.r * k, tint.g * k, tint.b * k)
      }
    }
  }
  const hairs = new THREE.BufferGeometry()
  hairs.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  hairs.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3))
  hairs.setAttribute('color', new THREE.Float32BufferAttribute(c, 3))
  const fur = new THREE.Mesh(hairs, strands)
  fur.receiveShadow = true
  mesh.add(fur)
}

export function contactShadow(parent: THREE.Object3D, width: number, depth: number): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2)
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 v;
      void main(){v = uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 v;
      void main(){ gl_FragColor=vec4(.04,.026,.015,.65*(1.-smoothstep(.04,.5,length(v)))); }`,
  })
  const shadow = new THREE.Mesh(geometry, mat)
  shadow.position.y = 0.057
  parent.add(shadow)
  return shadow
}

export function createBear(): Rig {
  const root = new THREE.Group(),
    body = new THREE.Group(),
    head = new THREE.Group()
  root.add(body)
  body.add(head)
  contactShadow(root, 2.28, 3.55).name = 'contact'
  // High scapular hump, low waist, rounded haunches and a sloping neck.
  const torso = profile(
    body,
    pelt,
    [
      [-1.31, 1.25, 0.02, 0.02],
      [-1.18, 1.28, 0.36, 0.32],
      [-0.94, 1.28, 0.48, 0.47, 1.3],
      [-0.67, 1.23, 0.55, 0.625, 1.52],
      [-0.43, 1.19, 0.59, 0.68, 1.4],
      [-0.08, 1.1, 0.61, 0.62, 0.94],
      [0.26, 1.07, 0.59, 0.61, 0.88],
      [0.61, 1.095, 0.565, 0.59, 1.1],
      [0.83, 1.08, 0.5, 0.565, 1.04],
      [1.04, 1.05, 0.35, 0.43, 0.86],
      [1.14, 1.045, 0.2, 0.27, 0.76],
      [1.19, 1.04, 0.001, 0.001, 0.67],
    ],
    false,
    36,
  )
  groom(torso, 2550, 0.075)
  head.position.set(0, 1.36, -1.02)
  head.scale.set(1.12, 1.09, 0.78)
  const face = profile(
    head,
    pelt,
    [
      [-0.94, -0.08, 0.05, 0.055, 1.3],
      [-0.89, -0.085, 0.158, 0.125, 2.2],
      [-0.72, -0.056, 0.19, 0.17, 2.6],
      [-0.59, 0.006, 0.21, 0.183, 2.24],
      [-0.46, 0.04, 0.284, 0.253, 1.35],
      [-0.31, 0.057, 0.374, 0.329, 1.7],
      [-0.1, 0.058, 0.403, 0.356, 1.45],
      [0.14, 0.01, 0.36, 0.31, 1.17],
      [0.27, -0.06, 0.03, 0.06],
    ],
    false,
    32,
  )
  groom(face, 2400, 0.045)
  detail(head, leather, [0, -0.027, -0.91], [0.148, 0.097, 0.088])
  const jaw = new THREE.Group()
  jaw.name = 'jaw'
  jaw.position.set(0, -0.147, -0.491)
  head.add(jaw)
  detail(jaw, inner, [0, -0.041, -0.238], [0.155, 0.058, 0.188])
  detail(jaw, peltEar, [0, -0.081, -0.214], [0.146, 0.057, 0.203])
  const tooth = new THREE.ConeGeometry(0.022, 0.093, 8)
  for (const side of [-1, 1]) {
    const canine = new THREE.Mesh(tooth, claw)
    canine.position.set(side * 0.105, -0.218, -0.785)
    canine.rotation.x = Math.PI
    head.add(canine)
  }
  for (const side of [-1, 1]) {
    detail(head, eye, [side * 0.073, -0.032, -0.982], [0.035, 0.025, 0.014])
    detail(head, inner, [side * 0.207, 0.122, -0.515], [0.068, 0.045, 0.061])
    detail(head, eye, [side * 0.222, 0.133, -0.554], [0.027, 0.024, 0.026])
    detail(head, new THREE.MeshBasicMaterial({ color: '#f8e4c1' }), [side * 0.227, 0.14, -0.577], [0.004, 0.004, 0.004])
    const ear = detail(head, peltEar, [side * 0.275, 0.349, -0.105], [0.137, 0.156, 0.094])
    ear.rotation.z = -side * 0.39
    detail(head, inner, [side * 0.281, 0.364, -0.15], [0.093, 0.11, 0.065]).rotation.z = -side * 0.39
  }
  const legs: THREE.Group[] = []
  for (const front of [true, false])
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group()
      shoulder.position.set(side * (front ? 0.362 : 0.35), 1.13, front ? -0.638 : 0.677)
      const upper = profile(
        shoulder,
        pelt,
        [
          [0.4, 0, 0.01, 0.01, 1.3],
          [0.25, 0, 0.16, 0.232, 1.2],
          [0, 0, 0.24, front ? 0.308 : 0.38, 1],
          [-0.25, front ? 0.038 : -0.055, 0.225, 0.316, 0.75],
          [-0.46, front ? 0.08 : -0.073, 0.174, 0.216, 0.57],
          [-0.636, 0, 0.043, 0.08, 0.54],
        ],
        true,
      )
      groom(upper, 1200, 0.066, true)
      const joint = new THREE.Group()
      joint.name = 'wrist'
      joint.position.set(0, -0.47, front ? 0.065 : -0.05)
      shoulder.add(joint)
      const lower = profile(
        joint,
        pelt,
        [
          [0.126, 0, 0.07, 0.065, 0.6],
          [0, 0, 0.167, 0.193, 0.52],
          [-0.216, front ? -0.04 : 0.123, 0.146, 0.159, 0.49],
          [-0.387, front ? -0.072 : 0.13, 0.136, 0.15, 0.4],
          [-0.5, -0.025, 0.172, 0.221, 0.39],
          [-0.58, -0.1, 0.195, 0.246, 0.32],
          [-0.655, -0.1, 0.14, 0.185, 0.29],
          [-0.667, -0.1, 0.012, 0.012],
        ],
        true,
      )
      groom(lower, 690, 0.048, true)
      const nails = new THREE.InstancedMesh(nailShape, claw, 5)
      for (let toe = -2; toe <= 2; toe++) {
        const placement = new THREE.Matrix4().makeRotationX(-1.85)
        placement.setPosition(toe * 0.064, -0.584, -0.353 + toe * toe * 0.015)
        nails.setMatrixAt(toe + 2, placement)
      }
      joint.add(nails)
      body.add(shoulder)
      legs.push(shoulder)
    }
  return { root, body, head, legs, jaw }
}
const peltEar = new THREE.MeshStandardMaterial({ map: coat, roughness: 1 })
const nailShape = new THREE.ConeGeometry(0.022, 0.146, 7)
