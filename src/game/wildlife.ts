import * as THREE from 'three'
import type { FoodKind } from './config'
import { atlas } from './alpine'
import { groom, profile, type Rig } from './anatomy'

export type Species = Exclude<FoodKind, 'salmon' | 'honey'>
const colors = { rabbit: '#b29e85', coyote: '#ad9075', fawn: '#b97446', deer: '#977357', elk: '#b19068', moose: '#665043' }
const hair = atlas('pelage')
if (hair) hair.wrapS = hair.wrapT = THREE.MirroredRepeatWrapping

export function coatFor(kind: Species) {
  // The source coat is tawny. Compensate its average albedo before tinting.
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(colors[kind]).multiply(new THREE.Color(2.45, 3.4, 4.55)),
    map: hair,
    bumpMap: hair,
    bumpScale: 0.0018,
    vertexColors: true,
    roughness: 0.93,
  })
}

export function markings(body: THREE.Group, kind: Species) {
  const elk = kind === 'elk',
    moose = kind === 'moose',
    hare = kind === 'rabbit',
    canine = kind === 'coyote'
  const smooth = THREE.MathUtils.smoothstep
  const pigment = new THREE.Color(),
    pale = new THREE.Color(2, 3.25, 4.55)
  body.traverse((obj) => {
    if (
      !(obj instanceof THREE.Mesh) ||
      obj.material.map !== hair ||
      !obj.material.vertexColors ||
      !obj.geometry.attributes.color
    )
      return
    const { position: p, color: c, normal: n, uv } = obj.geometry.attributes
    const leg = obj.parent?.name.startsWith('leg') || obj.parent?.name === 'hock'
    const head = obj.parent?.name === 'head'
    const skull = obj.parent?.name === 'skull'
    const torso = obj.name === 'flank'
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i),
        z = p.getZ(i),
        up = n.getY(i)
      let white = 0,
        shade = 1
      if (torso) {
        white = smooth(-up, 0.11, 0.83) * (moose ? 0.13 : 0.77)
        const saddle = smooth(up, 0.15, 0.99)
        shade -= saddle * (canine ? 0.69 : hare ? 0.48 : 0.27)
        if (elk || moose) shade *= 0.46 + 0.54 * smooth(z, -0.78, -0.25)
        if (!moose && !canine) white += smooth(z, 0.54, 0.85) * (1 - smooth(up, 0.23, 0.95)) * (elk ? 0.94 : 0.57)
      }
      if (skull) {
        const ring = 1 - smooth(Math.hypot((z + 0.134) * 0.76, y + 0.036), 0.03, 0.103)
        white = ring * 0.8 + smooth(-up, 0.37, 0.84) * 0.75
        white += smooth(-z, 0.35, 0.52) * (1 - smooth(y, -0.282, -0.27))
        shade = 1 - 0.52 * smooth(up, 0.15, 0.9) - 0.34 * smooth(-z, 0.23, 0.5)
      }
      if (head) {
        if (elk || moose) shade *= 0.44
        if (!moose) white += smooth(-up, 0.1, 0.94) * 0.73
        if (!canine && !hare && !moose) white += 0.82 * smooth(-z, 0.29, 0.55) * smooth(-up, 0.21, 0.73)
      }
      if (leg) shade *= obj.parent?.name === 'hock' ? (moose ? 1.73 : 0.67) : 0.94
      pigment.setRGB(1, 1, 1).multiplyScalar(shade).lerp(pale, Math.min(white, 1))
      c.setXYZ(i, pigment.r, pigment.g, pigment.b)
      // Orient the nap down the shank and towards the tail on the flanks.
      const old = uv.getX(i)
      uv.setXY(i, leg ? -y * 2 : z * 2.34 - 0.31 * up + 0.35, old * 1.22)
    }
  })
  const flank = body.getObjectByName('flank') as THREE.Mesh
  if (kind === 'fawn') {
    const spots = (flank.material as THREE.MeshStandardMaterial).clone()
    spots.onBeforeCompile = (s: THREE.WebGLProgramParametersWithUniforms) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 flank;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nflank=position;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 flank;').replace(
        '#include <color_fragment>',
        `#include <color_fragment>
          vec2 cells=vec2(flank.z*7.5,(flank.y-1.14+.044*sin(5.*flank.z))*10.);
          cells.x+=mod(floor(cells.y),2.)*.44;
          vec2 id=floor(cells);
          float rand=fract(sin(dot(id,vec2(17.4,3.75)))*3623.);
          float mask=smoothstep(.08,.24,abs(flank.x))*(1.-smoothstep(.6,.85,abs(flank.z)));
          float radius=length(fract(cells)-vec2(.38+.23*rand,.46+sin(rand*6.)*.18));
          float spot=step(.16,rand)*(1.-smoothstep(.14,.32,radius))*mask*step(1.04,flank.y);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.88,.78,.61),spot*.93);`,
      )
    }
    flank.material = spots
  }
  groom(flank, hare ? 2300 : 1450, canine || moose ? 0.04 : 0.024, false, colors[kind])
}

const earLining = new THREE.MeshStandardMaterial({ color: '#896151', roughness: 1, side: THREE.DoubleSide })
export function pinna(head: THREE.Group, coat: THREE.Material, side: number, kind: Species) {
  const hare = kind === 'rabbit',
    dog = kind === 'coyote'
  const ear = new THREE.Group()
  ear.name = side === 1 ? 'earR' : 'earL'
  ear.position.set(side * (hare || dog ? 0.117 : 0.112), hare || dog ? 0.454 : 0.705, hare || dog ? -0.257 : -0.49)
  ear.rotation.set(hare ? 0.29 : 0.17, -side * 0.52, -side * (hare ? 0.19 : dog ? 0.36 : 0.9))
  ear.scale.set(hare ? 0.78 : 1, hare ? 2.1 : dog ? 0.97 : 1, 1)
  head.add(ear)
  profile(
    ear,
    coat,
    [
      [0.0, 0, 0.034, 0.033],
      [0.107, 0.012, 0.087, 0.055],
      [0.221, 0.016, 0.089, 0.044],
      [0.31, 0.006, 0.051, 0.026],
      [0.388, -0.007, 0.003, 0.005],
    ],
    true,
    10,
  )
  profile(
    ear,
    earLining,
    [
      [0.072, -0.031, 0.004, 0.008],
      [0.132, -0.046, 0.058, 0.012],
      [0.213, -0.031, 0.061, 0.008],
      [0.308, -0.022, 0.016, 0.008],
      [0.336, -0.023, 0.002, 0.003],
    ],
    true,
    8,
  )
}

// One animated silhouette per distant animal. Bake joints once, retain the
// gait as a relative morph, and leave fur, claws and facial detail nearby.
const distantMat = new THREE.MeshLambertMaterial({ vertexColors: true })
export function distantBody(body: THREE.Group, kind: Species) {
  const pos: number[] = [],
    col: number[] = [],
    index: number[] = [],
    stride: number[] = []
  body.updateWorldMatrix(true, true)
  const inverse = body.matrixWorld.clone().invert(),
    matrix = new THREE.Matrix4()
  const v = new THREE.Vector3(),
    rgb = new THREE.Color()
  body.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry.index) return
    if (obj.geometry.type === 'SphereGeometry' && obj.scale.length() < 0.18) return
    const geo = obj.geometry,
      p = geo.attributes.position,
      c = geo.attributes.color
    matrix.multiplyMatrices(inverse, obj.matrixWorld)
    const base = pos.length / 3
    const isLeg = obj.parent?.name.startsWith('leg') || obj.parent?.name === 'hock'
    const color = obj.material.map === hair && obj.material.vertexColors ? new THREE.Color(colors[kind]) : obj.material.color
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix)
      pos.push(v.x, v.y, v.z)
      rgb.copy(color)
      if (c) {
        rgb.r *= c.getX(i)
        rgb.g *= c.getY(i)
        rgb.b *= c.getZ(i)
      }
      col.push(rgb.r, rgb.g, rgb.b)
      stride.push(0, 0, isLeg ? Math.sign(v.x * v.z) * 0.32 * Math.max(0, 1 - v.y) : 0)
    }
    for (let i = 0; i < geo.index.count; i++) index.push(base + geo.index.getX(i))
  })
  const geo = new THREE.BufferGeometry()
  geo.setIndex(index)
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.morphAttributes.position = [new THREE.Float32BufferAttribute(stride, 3)]
  geo.morphTargetsRelative = true
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, distantMat)
  mesh.name = 'distant'
  mesh.visible = false
  return mesh
}

export function poseAtDistance(rig: Rig, distance: number, gait: number, effort: number) {
  const far = rig.distant!
  const useFar = distance > (far.visible ? 26 : 30) * Math.max(0.78, rig.root.scale.x)
  rig.body.visible = !useFar
  far.visible = useFar
  if (useFar) far.morphTargetInfluences![0] = Math.sin(gait) * effort
  return useFar
}
