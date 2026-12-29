import * as THREE from 'three'
import { atlas } from './alpine'
import { Obstacles } from './obstacles'
import { CONFIG } from './config'
import { fbm, smoothstep } from './noise'
import { createNaturalTexture, loadAlpinePbrTextures } from './textures'

export type GroundSample = { height: number; slope: number; normal: THREE.Vector3; snowMask: number }

/** A continuous global heightfield shared by streamed meshes, footing, wildlife and hazards. */
export class Terrain {
  readonly obstacles = new Obstacles()
  private readonly winter = { value: 0 }
  readonly chunkSize = CONFIG.world.chunkSize
  readonly trenchWidth = CONFIG.world.trenchWidth

  riverX(z: number): number {
    return -5 + fbm(0.35, z * 0.0037, 4, 1447) * 21 + Math.sin(z * 0.018) * 5.8
  }

  trenchX(z: number): number {
    return 54 + fbm(1.8, z * 0.0045, 4, 3779) * 26 + Math.sin(z * 0.017 + 1.1) * 3.2
  }

  heightAt(x: number, z: number): number {
    const broad = fbm(x * 0.0047, z * 0.0047, 5, 981) * 10.5
    const landform = fbm(x * 0.0095, z * 0.0095, 4, 5521) * 12.5
    const ridges = 1 - Math.abs(fbm(x * 0.018, z * 0.018, 5, 2718))
    const mountainMask = smoothstep(-0.24, 0.4, fbm(x * 0.0029, z * 0.0029, 4, 7883))
    const alpine = mountainMask * (5 + ridges * 24)
    const rolling = Math.sin(x * 0.031 + z * 0.012) * 1.35 + Math.sin(z * 0.026 - x * 0.018) * 1.1
    const riverDistance = x - this.riverX(z)
    const bank = Math.abs(riverDistance)
    // Keep a single, shallow, continuous bed even when a ridge crosses the river.
    const bed = this.channel(z) + 0.35 * Math.pow(Math.min(bank / (CONFIG.world.riverWidth / 2), 1.7), 2)
    const trenchDistance = Math.abs(x - this.trenchX(z))
    const trench = trenchDistance < 10 ? Math.pow(1 - trenchDistance / 10, 1.45) * CONFIG.world.trenchDepth : 0
    const talus = fbm(x * 0.075, z * 0.075, 3, 551) * 0.42
    const hills = broad + landform + rolling + alpine + talus - trench
    const shore = Math.max(bed, hills)
    return THREE.MathUtils.lerp(bed, THREE.MathUtils.lerp(shore, hills, smoothstep(10, 23, bank)), smoothstep(4, 17, bank))
  }

  sample(x: number, z: number): GroundSample {
    const step = 0.8
    const height = this.heightAt(x, z)
    const dx = (this.heightAt(x + step, z) - this.heightAt(x - step, z)) / (step * 2)
    const dz = (this.heightAt(x, z + step) - this.heightAt(x, z - step)) / (step * 2)
    const normal = new THREE.Vector3(-dx, 1, -dz).normalize()
    const slope = Math.acos(THREE.MathUtils.clamp(normal.y, -1, 1))
    const snowMask =
      smoothstep(CONFIG.world.snowLine - 12, CONFIG.world.snowLine + 16, height) * (1 - smoothstep(0.8, 1.35, slope))
    return { height, slope, normal, snowMask }
  }

  private channel(z: number): number {
    return -4 + 1.5 * Math.sin(z * 0.018) + fbm(3, z * 0.007, 3, 401) * 2
  }
  waterY(z: number): number {
    return this.channel(z) + 0.16
  }

  surfaceY(z: number): number {
    return this.waterY(z) + 0.19
  }

  isInRiver(x: number, z: number): boolean {
    return Math.abs(x - this.riverX(z)) <= CONFIG.world.riverWidth * 0.5
  }

  trenchDistance(x: number, z: number): number {
    return Math.abs(x - this.trenchX(z))
  }

  isInTrench(x: number, z: number): boolean {
    return this.trenchDistance(x, z) < this.trenchWidth * 0.66
  }

  isSafeSurface(x: number, z: number): boolean {
    return !this.isInTrench(x, z) && this.sample(x, z).slope < 0.98 && !this.isInRiver(x, z)
  }

  isWalkableTerrain(x: number, z: number): boolean {
    return !this.isInTrench(x, z) && this.sample(x, z).slope < 0.98
  }

  /** Build one terrain tile. Vertex heights/normals are sampled in global coordinates. */
  createGeometry(chunkX = 0, chunkZ = 0): THREE.BufferGeometry {
    const n = CONFIG.world.chunkGrid
    const size = this.chunkSize
    const originX = chunkX * size
    const originZ = chunkZ * size
    const step = size / n
    const positions = new Float32Array((n + 1) * (n + 1) * 3)
    const normals = new Float32Array((n + 1) * (n + 1) * 3)
    const channel = new Float32Array((n + 1) * (n + 1))
    const colors = new Float32Array((n + 1) * (n + 1) * 3)
    const uvs = new Float32Array((n + 1) * (n + 1) * 2)
    const indices = new Uint32Array(n * n * 6)
    const meadow = new THREE.Color('#efe3be')
    const alpineGrass = new THREE.Color('#bcc293')
    const exposedRock = new THREE.Color('#e3dbcd')
    // Reuse a one-vertex halo for seamless normals. Avoid five noise evaluations per vertex.
    const row = n + 3
    const heights = new Float32Array(row * row)
    for (let j = -1; j <= n + 1; j++) {
      for (let i = -1; i <= n + 1; i++) {
        heights[(j + 1) * row + i + 1] = this.heightAt(originX + i * step, originZ + j * step)
      }
    }
    const normal = new THREE.Vector3()
    let vertex = 0
    let index = 0
    for (let iz = 0; iz <= n; iz += 1) {
      const localZ = iz * step
      const z = originZ + localZ
      const river = this.riverX(z)
      for (let ix = 0; ix <= n; ix += 1) {
        const localX = ix * step
        const x = originX + localX
        channel[vertex] = x - river
        const cell = (iz + 1) * row + ix + 1
        normal.set(heights[cell - 1] - heights[cell + 1], 2 * step, heights[cell - row] - heights[cell + row]).normalize()
        const ground = { height: heights[cell], normal, slope: Math.acos(normal.y) }
        positions[vertex * 3] = localX
        positions[vertex * 3 + 1] = ground.height
        positions[vertex * 3 + 2] = localZ
        normals[vertex * 3] = ground.normal.x
        normals[vertex * 3 + 1] = ground.normal.y
        normals[vertex * 3 + 2] = ground.normal.z
        uvs[vertex * 2] = x / 7.5
        uvs[vertex * 2 + 1] = z / 7.5
        const altitude = smoothstep(8, 31, ground.height)
        const steep = smoothstep(0.34, 1.1, ground.slope)
        const base = meadow
          .clone()
          .lerp(alpineGrass, altitude * 0.78)
          .lerp(exposedRock, steep * 0.86)
        const variation = 1.12 + fbm(x * 0.125, z * 0.125, 3, 1481) * 0.42
        colors[vertex * 3] = base.r * variation
        colors[vertex * 3 + 1] = base.g * variation
        colors[vertex * 3 + 2] = base.b * variation
        if (ix < n && iz < n) {
          const a = iz * (n + 1) + ix
          const b = a + n + 1
          indices[index++] = a
          indices[index++] = b
          indices[index++] = a + 1
          indices[index++] = a + 1
          indices[index++] = b
          indices[index++] = b + 1
        }
        vertex += 1
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geometry.setAttribute('channel', new THREE.BufferAttribute(channel, 1))
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    geometry.setIndex(new THREE.BufferAttribute(indices, 1))
    geometry.computeBoundingSphere()
    return geometry
  }

  createMaterial(): THREE.MeshStandardMaterial {
    const pbr = loadAlpinePbrTextures()
    const groundTexture = pbr ? null : createNaturalTexture('ground')
    const bumpTexture = groundTexture?.clone()
    if (bumpTexture) {
      bumpTexture.colorSpace = THREE.NoColorSpace
      bumpTexture.needsUpdate = true
    }
    const parameters: THREE.MeshStandardMaterialParameters = {
      color: '#ffffff',
      roughness: pbr ? 0.94 : 0.98,
      vertexColors: true,
    }
    if (pbr) {
      parameters.map = pbr.rockDiffuse
      parameters.normalMap = pbr.rockNormal
      parameters.normalScale = new THREE.Vector2(0.78, 0.78)
    } else {
      if (groundTexture) parameters.map = groundTexture
      if (bumpTexture) {
        parameters.bumpMap = bumpTexture
        parameters.bumpScale = 0.14
      }
    }
    const material = new THREE.MeshStandardMaterial(parameters)
    const meadow = atlas('duff'),
      gravel = atlas('bed')
    for (const t of [meadow, gravel]) if (t) t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping
    material.onBeforeCompile = (shader) => {
      shader.uniforms.duff = { value: meadow }
      shader.uniforms.pebbles = { value: gravel }
      shader.uniforms.uSnowAmount = this.winter
      shader.uniforms.uSnowMap = { value: pbr?.snowDiffuse ?? groundTexture }
      shader.uniforms.uSnowNormalMap = { value: pbr?.snowNormal ?? groundTexture }
      shader.uniforms.uSnowNormalScale = { value: 0.22 }
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float channel; varying float bankDistance; varying float vGroundHeight;\nvarying float vGroundSteepness;\nvarying vec2 vTerrainUv;',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nbankDistance=channel; vGroundHeight = position.y;\nvGroundSteepness = 1.0 - normalize(normal).y;\nvTerrainUv = uv;',
        )
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform sampler2D pebbles; uniform sampler2D duff; varying float bankDistance; uniform float uSnowAmount;\nuniform sampler2D uSnowMap;\nuniform sampler2D uSnowNormalMap;\nuniform float uSnowNormalScale;\nvarying float vGroundHeight;\nvarying float vGroundSteepness;\nvarying vec2 vTerrainUv;',
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float macro = texture2D(map, vTerrainUv * 0.19).g;
          diffuseColor.rgb *= mix(vec3(0.64, 0.82, 0.46), vec3(1.3, 1.1, 0.92), smoothstep(0.01, 0.20, macro));
          float groundMask=(1.-smoothstep(.045,.31,vGroundSteepness))*(1.-smoothstep(7.,23.,vGroundHeight));
          vec3 grass=texture2D(duff,vTerrainUv*2.98+macro*.078).rgb;
          diffuseColor.rgb=mix(diffuseColor.rgb,grass*vec3(.77,.83,.7),groundMask*clamp(.5+1.4*macro,.58,.91));
          float bank=abs(bankDistance);
          float gravelMix=1.-smoothstep(3.86,5.7,bank+.79*macro);
          float wet=1.-smoothstep(3.25,4.75,bank);
          vec2 bedUv= vTerrainUv*4.8;
          vec3 riverStone=texture2D(pebbles,bedUv).rgb;
          diffuseColor.rgb=mix(diffuseColor.rgb,riverStone*(1.-wet*.22),gravelMix);
          float highSnow = smoothstep(9.0, 35.0, vGroundHeight + 12. * macro);
          float slopeSnow = 1.0 - smoothstep(0.28, 0.9, vGroundSteepness);
          float snowCover = clamp(highSnow * 0.7 + uSnowAmount * 0.62, 0.0, 0.93) * slopeSnow*(1.-wet);
          vec2 snowUv = vTerrainUv * 3.75;
          vec3 snowAlbedo = texture2D(uSnowMap, snowUv).rgb;
          diffuseColor.rgb = mix(diffuseColor.rgb, snowAlbedo, snowCover);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.92, snowCover)-.56*wet;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          #if defined(USE_NORMALMAP_TANGENTSPACE) && !defined(USE_TANGENT)
            vec3 snowMapN = texture2D(uSnowNormalMap, vTerrainUv * 3.75).xyz * 2.0 - 1.0;
            snowMapN.xy *= uSnowNormalScale;
            mat3 snowTbn = getTangentFrame(-vViewPosition, normal, vTerrainUv * 3.75);
            vec3 snowMappedNormal = normalize(snowTbn * normalize(snowMapN));
            normal = normalize(mix(normal, snowMappedNormal, snowCover));
          #endif`,
        )
    }
    material.customProgramCacheKey = () => 'bear-rush-polyhaven-alpine-pbr-v1'
    return material
  }

  setSnow(amount: number): void {
    this.winter.value = amount
  }
}
