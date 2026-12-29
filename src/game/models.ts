import * as THREE from 'three'
import { coatFor, markings, pinna, distantBody } from './wildlife'
import type { FoodKind } from './config'
import { contactShadow, detail, eye, leather, profile, type Rig } from './anatomy'
import { createNaturalTexture } from './textures'

export { createBear, type Rig as AnimalRig } from './anatomy'
type Prey = Exclude<FoodKind, 'honey' | 'salmon'>
const bone = new THREE.MeshStandardMaterial({ color: '#99714c', roughness: 0.9 })
const cream = new THREE.MeshStandardMaterial({ color: '#eedfc4' })
const poisonMat = new THREE.MeshStandardMaterial({ color: '#aa2842', roughness: 0.82 })
const trapMat = new THREE.MeshStandardMaterial({ color: '#535b5a', metalness: 0.72, roughness: 0.34 })
const prototypes = new Map<Prey, THREE.Group>()

export function preparePrey(kind: Prey): void {
  if (!prototypes.has(kind)) prototypes.set(kind, buildPrey(kind))
}

/** Copy transforms per animal while sharing all mesh buffers and materials. */
export function createPrey(kind: Prey): Rig {
  preparePrey(kind)
  const root = prototypes.get(kind)!.clone()
  const part = (name: string) => root.getObjectByName(name) as THREE.Group
  return {
    root,
    body: part('body'),
    head: part('head'),
    ears: [part('earL'), part('earR')],
    distant: root.getObjectByName('distant') as THREE.Mesh,
    tail: part('tail'),
    legs: [0, 1, 2, 3].map((i) => part('leg' + i)),
  }
}

function buildPrey(kind: Prey): THREE.Group {
  const root = new THREE.Group()
  function joint(parent: THREE.Group, name: string, x: number, y: number, z: number) {
    const node = new THREE.Group()
    node.name = name
    node.position.set(x, y, z)
    parent.add(node)
    return node
  }
  const rabbit = kind === 'rabbit',
    canine = kind === 'coyote',
    moose = kind === 'moose'
  const ungulate = !rabbit && !canine
  const scale = { rabbit: 0.36, coyote: 0.7, fawn: 0.65, deer: 0.88, elk: 1.15, moose: 1.41 }[kind]
  root.scale.setScalar(scale)
  const coat = coatFor(kind)
  const body = joint(root, 'body', 0, 0, 0)
  const y = rabbit ? 0.54 : canine ? 0.91 : 1.14
  const head = joint(body, 'head', 0, y + 0.09, -0.6)
  if (ungulate && !moose) head.scale.set(1, 1.08, 0.93)
  const tail = joint(body, 'tail', 0, y + 0.11, 0.83)
  contactShadow(root, 1.12, 2.26).name = 'contact'
  const torso = profile(body, coat, [
    [-0.87, y, 0.02, 0.04],
    [-0.69, y + 0.03, 0.22, 0.352],
    [-0.46, y + (moose ? 0.082 : 0), canine ? 0.24 : 0.306, moose ? 0.557 : canine ? 0.352 : 0.426],
    [0.02, y - 0.03, canine ? 0.2 : 0.302, canine ? 0.27 : 0.38],
    [0.34, y, canine ? 0.182 : rabbit ? 0.358 : 0.269, rabbit ? 0.412 : 0.295],
    [0.61, y + 0.02, canine ? 0.237 : 0.325, canine ? 0.309 : 0.38],
    [0.84, y - 0.01, 0.22, 0.303],
    [0.94, y - 0.04, 0.01, 0.01],
  ])
  torso.name = 'flank'
  if (ungulate) {
    const neck = profile(head, coat, [
      [-0.74, 0.54, 0.01, 0.01],
      [-0.56, 0.56, 0.15, 0.211, 0.64],
      [-0.39, 0.48, 0.178, 0.278, 0.66],
      [-0.22, 0.24, 0.209, 0.354, 0.69],
      [0, 0.041, 0.264, 0.327, 0.81],
      [0.28, 0, 0.092, 0.14],
    ])
    neck.scale.x = moose ? 1.09 : kind === 'elk' ? 1 : 0.79
    const skull = new THREE.Group()
    // Shorter face on young deer. The jaw hangs below the narrow bridge.
    skull.name = 'skull'
    skull.position.set(0, 0.615, -0.554)
    skull.scale.set(moose ? 1.28 : 1, 1, kind === 'fawn' ? 0.68 : moose ? 1.08 : 0.82)
    head.add(skull)
    profile(skull, coat, [
      [-0.53, -0.29, 0.026, 0.037],
      [-0.48, -0.266, 0.103, 0.107],
      [-0.4, -0.241, 0.105, 0.105],
      [-0.31, -0.191, 0.103, 0.105],
      [-0.208, -0.138, 0.138, 0.15],
      [-0.139, -0.086, 0.162, 0.186],
      [-0.023, -0.041, 0.186, 0.224],
      [0.113, -0.025, 0.152, 0.193],
      [0.205, -0.035, 0.023, 0.053],
    ])
    detail(skull, leather, [0, -0.239, -0.513], [0.103, 0.064, 0.057])
    for (const side of [-1, 1]) {
      detail(skull, eye, [side * 0.067, -0.226, -0.555], [0.023, 0.016, 0.014])
      detail(skull, leather, [side * 0.088, -0.305, -0.452], [0.011, 0.005, 0.065]).rotation.x = -0.08
      const orbit = detail(skull, leather, [side * 0.145, -0.036, -0.128], [0.026, 0.038, 0.059])
      orbit.rotation.set(-0.27, side * 0.42, 0)
      detail(skull, gold, [side * 0.158, -0.035, -0.137], [0.024, 0.033, 0.034])
      detail(skull, eye, [side * 0.169, -0.035, -0.142], [0.019, 0.026, 0.028])
      detail(skull, cream, [side * 0.182, -0.024, -0.154], [0.005, 0.005, 0.005])
    }
    if (moose) detail(head, coat, [0, 0.04, -0.498], [0.075, 0.26, 0.094])
  } else {
    profile(head, coat, [
      [-0.85, 0.189, 0.01, 0.025],
      [-0.79, 0.19, 0.098, 0.085],
      [-0.58, 0.251, 0.143, 0.142],
      [-0.39, 0.32, 0.239, 0.24],
      [-0.18, 0.206, 0.221, 0.302],
      [0.11, 0.014, 0.24, 0.249],
      [0.25, 0, 0.03, 0.05],
    ]).scale.z = rabbit ? 0.76 : 1
    detail(head, leather, [0, 0.217, rabbit ? -0.607 : -0.811], [0.064, 0.05, 0.047])
  }
  for (const side of [-1, 1]) {
    pinna(head, coat, side, kind)
    if (ungulate) {
      if (kind !== 'fawn') antler(head, side, kind)
    } else {
      const z = rabbit ? -0.407 : -0.519
      detail(head, eye, [side * 0.177, 0.347, z], [0.035, 0.033, 0.037])
      detail(head, cream, [side * 0.19, 0.358, z - 0.027], [0.007, 0.006, 0.006])
    }
  }
  detail(
    tail,
    canine ? coat : cream,
    [0, canine ? -0.197 : -0.039, canine ? 0.34 : 0.064],
    [0.093, 0.109, canine ? 0.455 : 0.136],
  ).rotation.x = canine ? 0.62 : -0.48
  for (let i = 0; i < 4; i++) {
    const back = i >= 2
    const leg = joint(body, 'leg' + i, (i % 2 === 0 ? -1 : 1) * 0.176, y, back ? 0.586 : -0.508)
    const thigh = profile(
      leg,
      coat,
      [
        [0.24, 0, 0.01, 0.03],
        [0.08, 0, 0.134, 0.21],
        [-0.18, back ? -0.08 : 0.035, 0.123, back ? 0.207 : 0.15],
        [-0.375, back ? -0.09 : 0.05, 0.069, 0.091],
        [-0.55, back ? 0.088 : 0, 0.047, 0.048],
        [-0.63, back ? 0.127 : -0.012, 0.009, 0.014],
      ],
      true,
      12,
    )
    thigh.scale.y = y
    const hock = joint(leg, 'hock', 0, -0.535 * y, back ? 0.073 : 0.004)
    const shank = profile(
      hock,
      coat,
      [
        [0.079, back ? -0.083 : 0, 0.018, 0.022],
        [0, 0, 0.058, 0.071],
        [-0.13, back ? 0.06 : 0.005, 0.044, 0.043],
        [-0.31, 0.012, 0.039, 0.048],
        [-0.42, -0.019, 0.055, 0.055],
        [-0.456, -0.03, 0.01, 0.01],
      ],
      true,
      10,
    )
    shank.scale.y = y
    if (ungulate) {
      for (const side of [-1, 1]) {
        const toe = profile(
          hock,
          leather,
          [
            [-0.377, -0.037, 0.017, 0.024],
            [-0.421, -0.052, 0.032, 0.063],
            [-0.462, -0.068, 0.031, 0.078],
            [-0.467, -0.068, 0.014, 0.056],
          ],
          true,
          8,
        )
        toe.scale.y = y
        toe.position.x = side * 0.031
        toe.rotation.y = -side * 0.115
      }
    } else detail(hock, coat, [0, -0.424 * y, -0.058], [0.064, 0.054, rabbit ? 0.166 : 0.093])
  }
  markings(body, kind)
  root.add(distantBody(body, kind))
  return root
}

function antler(head: THREE.Group, side: number, kind: Prey): void {
  const parent = new THREE.Group()
  head.add(parent)
  parent.position.set(side * 0.118, 0.732, -0.549)
  if (kind === 'deer') parent.scale.set(0.86, 0.75, 0.48)
  if (kind === 'elk') parent.scale.set(1.17, 1.08, 1.32)
  if (kind === 'moose') parent.scale.set(1.53, 0.78, 0.96)
  const branch = (points: number[][], radius: number) => {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x * side, y, z)))
    const geo = new THREE.TubeGeometry(curve, 9, radius, 6)
    const v = geo.attributes.position
    const p = new THREE.Vector3()
    for (let i = 0; i <= 9; i++) {
      curve.getPointAt(i / 9, p)
      const taper = 1 - 0.94 * (i / 9) ** 2.42
      for (let j = i * 7; j < (i + 1) * 7; j++) {
        v.setXYZ(j, p.x + (v.getX(j) - p.x) * taper, p.y + (v.getY(j) - p.y) * taper, p.z + (v.getZ(j) - p.z) * taper)
      }
    }
    geo.computeVertexNormals()
    const mesh = new THREE.Mesh(geo, bone)
    parent.add(mesh)
  }
  branch(
    [
      [0, 0, 0],
      [0.11, 0.168, 0.08],
      [0.287, 0.276, 0.18],
      [0.372, 0.495, 0.34],
      [0.409, 0.698, 0.51],
    ],
    0.028,
  )
  if (kind === 'moose') {
    const palm = detail(parent, bone, [side * 0.332, 0.366, 0.232], [0.064, 0.319, 0.26])
    palm.rotation.z = -side * 0.59
    for (let i = 0; i < 5; i++) {
      const z = 0.04 + 0.098 * i
      branch(
        [
          [0.34, 0.4, z],
          [0.46, 0.54, z + 0.013],
          [0.5 + 0.061 * Math.sin(i), 0.73 - 0.05 * Math.cos(i * 2), z + 0.028],
        ],
        0.034,
      )
    }
    return
  }
  for (let i = 0; i < 4; i++) {
    const x = [0.11, 0.287, 0.33, 0.372][i],
      y = [0.168, 0.276, 0.38, 0.495][i],
      z = [0.08, 0.18, 0.26, 0.34][i]
    branch(
      [
        [x, y, z],
        [x + 0.026, y + 0.115, z - 0.094],
        [x + 0.054, y + 0.217, z - 0.125],
      ],
      0.016,
    )
  }
}

const fishSkin = new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.12, vertexColors: true })
fishSkin.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 fishPoint;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nfishPoint=position;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 fishPoint;')
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec2 s=fishPoint.zy*vec2(61.,75.);
      float detail=1.-smoothstep(.35,1.65,fwidth(s.x)+fwidth(s.y));
      s.x+=.5*mod(floor(s.y),2.);
      float rim=length(fract(s)-.5);
      float fleck=fract(sin(dot(floor(s),vec2(47.26,13.07)))*3901.58);
      float back=smoothstep(.055,.13,fishPoint.y);
      float flank=smoothstep(-.41,-.34,fishPoint.z);
      diffuseColor.rgb*=1.+detail*flank*(.38*fleck-.28*smoothstep(.36,.5,rim));
      diffuseColor.rgb*=1.-.82*back*step(.89,fleck)*detail;
    `,
    )
}
const gold = new THREE.MeshStandardMaterial({ color: '#c6a264', roughness: 0.28 })
const gill = new THREE.MeshStandardMaterial({ color: '#64261e', roughness: 0.38 })
const fin = new THREE.MeshStandardMaterial({ color: '#604437', roughness: 0.44, side: THREE.DoubleSide })
function finMesh(points: number[]): THREE.Mesh {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geo.computeVertexNormals()
  return new THREE.Mesh(geo, fin)
}
function buildSalmon(): THREE.Group {
  const fish = new THREE.Group()
  const body = profile(fish, fishSkin, [
    [-0.684, -0.012, 0.014, 0.014],
    [-0.562, 0.025, 0.081, 0.076],
    [-0.353, 0.015, 0.105, 0.138],
    [-0.112, 0.025, 0.121, 0.177],
    [0.199, 0.01, 0.095, 0.131],
    [0.529, 0, 0.037, 0.046],
    [0.6, 0, 0.01, 0.034],
  ])
  const colors = body.geometry.attributes.color,
    positions = body.geometry.attributes.position
  for (let i = 0; i < colors.count; i++) {
    const y = positions.getY(i),
      z = positions.getZ(i)
    const pale = THREE.MathUtils.smoothstep(-y, 0.034, 0.14)
    const spine = THREE.MathUtils.smoothstep(y, 0.072, 0.18)
    const face = THREE.MathUtils.smoothstep(-z, 0.34, 0.47)
    const c = new THREE.Color('#d05339')
      .lerp(new THREE.Color('#d3c9a8'), pale)
      .lerp(new THREE.Color('#39392c'), spine * 0.92)
      .lerp(new THREE.Color('#5b6744'), face * 0.93)
    colors.setXYZ(i, c.r, c.g, c.b)
  }
  const tail = finMesh([
    0, 0.05, 0, 0, 0.176, 0.3, 0, 0, 0.211, 0, -0.05, 0, 0, 0, 0.211, 0, -0.176, 0.3, 0, 0.05, 0, 0, -0.05, 0, 0, 0, 0.211,
  ])
  tail.name = 'fin'
  tail.position.z = 0.511
  tail.scale.set(1, 0.78, 0.82)
  fish.add(tail, finMesh([0, 0.164, -0.125, 0, 0.265, 0.054, 0, 0.105, 0.12]))
  for (const side of [-1, 1]) {
    detail(fish, gold, [side * 0.08, 0.046, -0.526], [0.016, 0.025, 0.025])
    detail(fish, eye, [side * 0.087, 0.046, -0.526], [0.014, 0.016, 0.017])
    detail(fish, gill, [side * 0.096, -0.001, -0.393], [0.009, 0.09, 0.011]).rotation.x = -0.18
    detail(fish, leather, [side * 0.044, -0.019, -0.603], [0.031, 0.006, 0.075]).rotation.y = -side * 0.43
    fish.add(finMesh([0.051 * side, -0.092, 0.057, 0.127 * side, -0.165, 0.221, 0.033 * side, -0.081, 0.187]))
    fish.add(finMesh([0, -0.07, 0.285, 0, -0.152, 0.425, 0, -0.045, 0.404]))
    fish.add(finMesh([0.095 * side, 0, -0.29, 0.212 * side, -0.12, -0.073, 0.094 * side, -0.036, -0.12]))
  }
  fish.add(finMesh([0, 0.067, 0.331, 0, 0.101, 0.413, 0, 0.049, 0.429]))
  return fish
}
const salmon = buildSalmon()
export const createSalmon = () => salmon.clone()

function buildHoney(): THREE.Group {
  const group = new THREE.Group()
  const bark = new THREE.MeshStandardMaterial({ map: createNaturalTexture('bark'), roughness: 0.95 })
  const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.335, 0.51, 1.04, 13), bark)
  stump.position.y = 0.47
  stump.castShadow = true
  group.add(stump)
  const comb = new THREE.CylinderGeometry(0.065, 0.063, 0.098, 6)
  const wax = new THREE.MeshStandardMaterial({ color: '#ffb736', emissive: '#602809', roughness: 0.33 })
  const honey = new THREE.MeshStandardMaterial({ color: '#ce680b', roughness: 0.18 })
  const cells = new THREE.InstancedMesh(comb, wax, 61)
  const temp = new THREE.Object3D()
  let i = 0
  for (let x = -4; x <= 4; x++)
    for (let y = -4; y <= 4; y++) {
      if (Math.abs(x + y) > 4) continue
      temp.position.set((x + y / 2) * 0.118, 1.063 + y * 0.102, 0.01)
      temp.rotation.x = Math.PI / 2
      temp.updateMatrix()
      cells.setMatrixAt(i, temp.matrix)
      cells.setColorAt(i++, new THREE.Color((x * y) % 3 ? '#ffdc8f' : '#fff9cb'))
    }
  group.add(cells)
  for (const side of [-1, 1])
    for (let i = 0; i < 4; i++) {
      detail(group, honey, [(i - 1.5) * 0.122, 0.86, side * 0.339], [0.052, 0.162 + i * 0.021, 0.062])
    }
  contactShadow(group, 1.6, 1.6)
  return group
}
const hive = buildHoney()
export const createHoney = () => hive.clone()
export function createPoison(): THREE.Group {
  const group = new THREE.Group()
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.055, 0.38, 10),
    new THREE.MeshStandardMaterial({ color: '#82926b', roughness: 0.9 }),
  )
  stem.position.y = 0.2
  group.add(stem)
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 12), poisonMat)
  cap.scale.set(1.35, 0.54, 1.15)
  cap.position.y = 0.42
  cap.castShadow = true
  group.add(cap)
  const spots = new THREE.MeshStandardMaterial({ color: '#d8c8a8', roughness: 0.85 })
  for (let i = 0; i < 7; i += 1) {
    const angle = i * 2.399
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.035 + (i % 2) * 0.012, 8, 6), spots)
    dot.position.set(Math.cos(angle) * 0.24, 0.52, Math.sin(angle) * 0.21)
    group.add(dot)
  }
  return group
}

export function createBearTrap(): THREE.Group {
  const group = new THREE.Group()
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.075, 0.62), trapMat)
  plate.position.y = 0.09
  group.add(plate)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.045, 9, 24), trapMat)
  ring.rotation.x = Math.PI / 2
  ring.position.y = 0.18
  group.add(ring)
  for (const side of [-1, 1]) {
    const jaw = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.03, 7, 20, Math.PI), trapMat)
    jaw.rotation.set(Math.PI / 2, 0, side * 0.06)
    jaw.position.y = 0.2
    group.add(jaw)
  }
  const spring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.028, 8, 14), trapMat)
  spring.position.set(0, 0.1, 0.34)
  group.add(spring)
  group.traverse((object) => {
    if ((object as THREE.Mesh).isMesh) (object as THREE.Mesh).castShadow = true
  })
  return group
}
