import * as THREE from 'three'
import { loadAlpinePbrTextures, localTexture } from './textures'
import { seededRandom } from './noise'

/** Local sRGB maps shared across chunks, with a geometry-only path for the simulator. */
const loaded = new Map<string, THREE.Texture>()
export function atlas(name: string): THREE.Texture | null {
  if (typeof document === 'undefined') return null
  if (!loaded.has(name)) {
    const map = localTexture(`${name}.webp`)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
    loaded.set(name, map)
  }
  return loaded.get(name)!
}

// World-space azimuth holds the horizon still when the camera orbits.
// Two mirrored arcs meet behind the valley. The same light is reflected in water.
const skySample = `
  uniform sampler2D peaks;
  uniform float winter;
  vec3 horizon(vec3 ray) {
    float az = atan(ray.x, -ray.z) / 3.14159265;
    float u = 1. - abs(fract(.25 + .5 * az) * 2. - 1.);
    float v = .27 + asin(clamp(ray.y,-1.,1.)) * 2.13;
    vec3 day = texture2D(peaks, vec2(u,clamp(v,0.001,0.999))).rgb;
    day = mix(day, vec3(.19,.34,.54), smoothstep(.89,1.18,v));
    day = mix(vec3(.44,.48,.47), day, smoothstep(-.07,.17,v));
    day = mix(vec3(.42,.48,.49),day,smoothstep(.23,.46,v));
    return mix(day,vec3(.58,.66,.72),.73*winter);
  }
`
export class ValleyLight {
  readonly winter = { value: 0 }
  readonly time = { value: 0 }
  private readonly uniforms = { winter: this.winter, peaks: { value: atlas('peaks') }, clock: this.time }

  sky(): THREE.Mesh {
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      depthWrite: false,
      side: THREE.BackSide,
      vertexShader: `
        varying vec3 ray;
        void main() {
          ray = position;
          gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
          gl_Position.z = gl_Position.w;
        }`,
      fragmentShader: `varying vec3 ray;
        ${skySample}
        void main() {
          gl_FragColor = vec4(horizon(normalize(ray)),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 24), material)
    mesh.frustumCulled = false
    mesh.renderOrder = 10
    return mesh
  }

  readonly wake = { value: new THREE.Vector3() }
  readonly fish = { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] }

  water(): THREE.MeshStandardMaterial {
    // Draw the actual bed and submerged fish first. Looking across the river
    // reflects the ridge. Looking down reveals stones through the shallows.
    const water = new THREE.MeshStandardMaterial({
      roughness: 0.42,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    })
    water.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms, { wake: this.wake, fish: this.fish })
      shader.uniforms.ripples = { value: loadAlpinePbrTextures()?.rockNormal }
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 riverPos; varying float lateral; uniform float clock;',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          riverPos=(modelMatrix*vec4(position,1.)).xyz;
          lateral=uv.x;
          float run=riverPos.z-clock*1.65;
          transformed.y+=(.016*sin(run*3.7+lateral*4.)+.012*sin(run*5.-lateral*3.))*max(0.,1.-abs(lateral)*.24);`,
        )
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float clock;
          varying vec3 riverPos;
          varying float lateral;
          uniform vec3 wake;
          uniform vec3 fish[3];
          uniform sampler2D ripples;
          ${skySample}
          vec3 rings(vec3 source, float size) {
            vec2 delta=riverPos.xz-source.xy;
            float r=length(delta);
            float fade=source.z*(1.-smoothstep(.0,size,r));
            float phase=r*16.-clock*10.;
            return vec3(delta/(.06+r)*cos(phase)*.12,smoothstep(.82,1.,sin(phase)))*fade;
          }`,
        )
        .replace(
          '#include <opaque_fragment>',
          `
          float edge=smoothstep(2.1,3.7,abs(lateral));
          vec2 channel=vec2(lateral,riverPos.z);
          vec2 flow=channel-vec2(.09*sin(riverPos.z*1.6+clock),clock*1.38);
          vec2 ripple=texture2D(ripples,flow*vec2(.31,.16)).xy-.5;
          ripple+=texture2D(ripples,flow.yx*vec2(.073,.19)+clock*.024).yx-.5;
          vec3 ringsAround=rings(wake,2.8);
          for(int i=0;i<3;i++)ringsAround+=rings(fish[i],1.28);
          float roll=sin(3.8*flow.y+3.2*ripple.y+sin(flow.x*5.));
          vec2 slope=vec2(.19,.27)*ripple+ringsAround.xy+vec2(.017,.032)*roll;
          vec3 n=normalize(vec3(slope.x,1.,slope.y));
          vec3 view=normalize(cameraPosition-riverPos);
          vec3 reflected=reflect(-view,n);
          float fresnel=pow(1.-clamp(dot(n,view),0.,1.),3.);
          float glint=pow(max(dot(normalize(vec3(-.7,.6,-.65)),reflected),0.),175.);
          float turbulence=abs(ripple.x)+abs(ripple.y)*.57;
          float white=smoothstep(.32,.62,turbulence+.165*edge+.055*roll)*(.13+.81*edge);
          float foam=clamp(white+ringsAround.z*.63,0.,1.);
          vec3 sky=horizon(reflected)*vec3(.64,.88,.96);
          outgoingLight=mix(outgoingLight,sky,.14+.74*fresnel)+vec3(4.,3.4,2.7)*glint;
          outgoingLight=mix(outgoingLight,vec3(.74,.88,.88),foam);
          diffuseColor.a=clamp(.37-.18*edge+.57*fresnel+.51*foam+.12*turbulence,.17,.98);
          #include <opaque_fragment>`,
        )
    }
    return water
  }

  leaves(name: 'meadow' | 'firs'): THREE.MeshLambertMaterial {
    const pine = name === 'firs'
    const mat = new THREE.MeshLambertMaterial({
      map: atlas(name),
      side: THREE.DoubleSide,
      alphaTest: pine ? 0.36 : 0.44,
      color: pine ? '#bac9b9' : '#c6bd98',
    })
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
        uniform float clock;
        ${pine ? '' : 'attribute float plantType;'}
        varying float height;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          height = uv.y;
          ${pine ? '' : 'vMapUv.x+=plantType/3.;'}
          vec3 base = instanceMatrix[3].xyz;
          float sway = sin(clock * 1.8 + dot(base.xz,vec2(.9,1.7)));
          transformed.x += sway * height * height * ${pine ? '0.006' : '0.079'};
        `,
        )
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float winter;
          varying float height;`,
        )
        .replace(
          '#include <alphatest_fragment>',
          `#include <alphatest_fragment>
          ${pine ? 'if (vViewPosition.z < 5.5 && length(vViewPosition.xy) < 2.3) discard;' : ''}`,
        )
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          diffuseColor.rgb *= .55 + .65*smoothstep(0.,.55,height);
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.82,.86,.9),winter*smoothstep(.03,.36,diffuseColor.g)*.8);`,
        )
    }
    mat.customProgramCacheKey = () => name
    return mat
  }
}

/** Radial cutouts retain parallax without drawing thousands of individual needles. */
export function plantGeometry(cell: number, cells: number, planes: number): THREE.BufferGeometry {
  const vertices: number[] = [],
    uv: number[] = [],
    indices: number[] = [],
    normals: number[] = []
  for (let i = 0; i < planes; i++) {
    const a = (i * Math.PI) / planes
    const x = Math.sin(a) * 0.5,
      z = Math.cos(a) * 0.5
    vertices.push(-x, 0, -z, x, 0, z, x, 1, z, -x, 1, -z)
    const u = (cell + 0.008) / cells,
      v = (cell + 0.992) / cells
    uv.push(u, 0, v, 0, v, 1, u, 1)
    for (const side of [-1, 1, 1, -1]) normals.push(x * side, 0.9, z * side)
    const j = i * 4
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  return geometry
}

export function crag(detail = 1): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, detail)
  const v = geo.attributes.position
  const random = seededRandom(2114)
  const corners = new Map<string, number>()
  for (let i = 0; i < v.count; i++) {
    const x = v.getX(i),
      y = v.getY(i),
      z = v.getZ(i)
    const key = [x, y, z].join(',')
    if (!corners.has(key)) corners.set(key, 0.8 + random() * 0.46)
    const s = 0.59 + 0.41 * corners.get(key)!
    v.setXYZ(i, x * s + y * 0.23, y * s * 0.84 + x * 0.12, z * s)
  }
  // Use the rounded parent shape for smooth lighting across UV splits.
  const normal = geo.attributes.normal
  const axis = new THREE.Vector3()
  for (let i = 0; i < v.count; i++) {
    axis.set(v.getX(i), v.getY(i) * 1.3, v.getZ(i)).normalize()
    normal.setXYZ(i, axis.x, axis.y, axis.z)
  }
  return geo
}
