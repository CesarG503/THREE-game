import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { normalizeTerrain, terrainBounds } from './TerrainSettings';
import type { TerrainSettings, TerrainBounds } from './TerrainSettings';
import { TerrainField, smooth } from './TerrainField';
import { createGrassShaderMaterial, createPointGrassGeometry } from '../fx/GrassPatch';

type Chunk = { cx: number; cz: number; mesh: THREE.Mesh; water: THREE.Mesh; grass?: THREE.Mesh; collider?: RAPIER.Collider };
/** Camera-centred streaming with collidable sectors also pinned around the player. */
export class ProceduralTerrain {
  readonly group = new THREE.Group();
  settings: TerrainSettings = normalizeTerrain();
  field = new TerrainField(this.settings);
  bounds: TerrainBounds | null = null;
  readonly chunks = new Map<string, Chunk>();
  private fingerprint = '';
  private landMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 });
  private waterMaterial = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.23, metalness: 0.25, side: THREE.DoubleSide });
  private grassMaterial = createGrassShaderMaterial({ windSpeed: 0.8, windSize: 2.5, windDisplacement: 0.35, upBias: 1.5 });
  private time = { value: 0 };
  private waveSpeed = { value: 1 };
  private waterLevel = { value: 0 };
  private camera = new THREE.Vector3();
  private player = new THREE.Vector3();
  private hasFocus = false;
  constructor(private scene: THREE.Scene, private world: RAPIER.World) {
    this.group.name = 'procedural-terrain';
    scene.add(this.group);
    this.waterMaterial.onBeforeCompile = shader => {
      shader.uniforms.terrainTime = this.time;
      shader.uniforms.terrainWaveSpeed = this.waveSpeed;
      shader.uniforms.terrainWaterLevel = this.waterLevel;
      shader.vertexShader = 'attribute vec2 terrainWater; varying vec2 vTerrainWater; varying vec2 vTerrainXZ;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTerrainWater = terrainWater; vTerrainXZ = position.xz;');
      shader.fragmentShader = 'uniform float terrainTime; uniform float terrainWaveSpeed; uniform float terrainWaterLevel; varying vec2 vTerrainWater; varying vec2 vTerrainXZ;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        if (vTerrainWater.x >= terrainWaterLevel || vTerrainWater.y < 0.05) discard;
        float ripple = sin(vTerrainXZ.x * 0.7 + terrainTime * terrainWaveSpeed) * sin(vTerrainXZ.y * 0.55 - terrainTime * terrainWaveSpeed * 0.8);
        diffuseColor.rgb *= 1.0 + ripple * 0.10;
        diffuseColor.a *= smoothstep(0.05, 0.5, vTerrainWater.y) * smoothstep(0.0, 1.0, terrainWaterLevel - vTerrainWater.x);`);
    };
  }
  configure(raw: Partial<TerrainSettings> | null, environment: any) {
    const settings = normalizeTerrain(raw), bounds = terrainBounds(settings, environment);
    const fingerprint = JSON.stringify([settings, bounds]);
    if (fingerprint === this.fingerprint) return false;
    this.fingerprint = fingerprint;
    this.settings = settings; this.bounds = bounds; this.field = new TerrainField(settings);
    this.clear();
    this.group.visible = settings.enabled;
    this.waterMaterial.color.set(settings.waterColor); this.waterMaterial.opacity = settings.waterOpacity;
    this.waterLevel.value = settings.waterLevel; this.waveSpeed.value = settings.waveSpeed;
    this.grassMaterial.uniforms.uWindSpeed.value = settings.grassWindSpeed;
    this.grassMaterial.uniforms.uWindSize.value = settings.grassWindSize;
    this.grassMaterial.uniforms.uWindDisplacement.value = settings.grassWindDisplacement;
    this.grassMaterial.uniforms.uUpBias.value = settings.grassUpBias;
    if (!this.hasFocus) {
      this.camera.set(settings.centerX, 0, settings.centerZ);
      if (bounds) this.camera.set((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ) / 2);
      this.player.copy(this.camera);
    }
    if (settings.enabled) this.update(this.camera, this.player, 0, true);
    return true;
  }
  update(camera: { x: number; y: number; z: number }, player = camera, dt = 0, immediate = false) {
    if (!this.settings.enabled) return;
    this.camera.copy(camera as THREE.Vector3); this.player.copy(player as THREE.Vector3); this.hasFocus = true;
    this.time.value += Math.min(dt, 0.1);
    this.grassMaterial.uniforms.uTime.value = this.time.value;
    const s = this.settings, wanted = new Map<string, { x: number; z: number; priority: number }>();
    const add = (focus: { x: number; z: number }, radius: number, priority: number) => {
      const cx = Math.floor(focus.x / s.chunkSize), cz = Math.floor(focus.z / s.chunkSize);
      for (let z = cz - radius; z <= cz + radius; z++) for (let x = cx - radius; x <= cx + radius; x++) {
        if (this.bounds && (x * s.chunkSize >= this.bounds.maxX || (x + 1) * s.chunkSize <= this.bounds.minX || z * s.chunkSize >= this.bounds.maxZ || (z + 1) * s.chunkSize <= this.bounds.minZ)) continue;
        const key = `${x},${z}`, distance = Math.hypot(x - cx, z - cz) + priority;
        if (!wanted.has(key) || wanted.get(key)!.priority > distance) wanted.set(key, { x, z, priority: distance });
      }
    };
    add(player, 1, -10); add(camera, s.viewDistance, 0);
    // Small finite maps are fully visible even when viewed from outside their bounds.
    if (this.bounds) {
      const b = this.bounds, nx = Math.ceil(b.maxX / s.chunkSize) - Math.floor(b.minX / s.chunkSize), nz = Math.ceil(b.maxZ / s.chunkSize) - Math.floor(b.minZ / s.chunkSize);
      if (nx * nz <= (2 * s.viewDistance + 1) ** 2) for (let z = Math.floor(b.minZ / s.chunkSize); z < Math.ceil(b.maxZ / s.chunkSize); z++) for (let x = Math.floor(b.minX / s.chunkSize); x < Math.ceil(b.maxX / s.chunkSize); x++) {
        const key = `${x},${z}`; if (!wanted.has(key)) wanted.set(key, { x, z, priority: 20 });
      }
    }
    for (const [key, chunk] of this.chunks) if (!wanted.has(key)) { this.remove(chunk); this.chunks.delete(key); }
    let budget = immediate ? Infinity : 2;
    for (const [key, item] of [...wanted].sort((a, b) => a[1].priority - b[1].priority)) {
      if (this.chunks.has(key)) continue;
      // Always make the player's current sector before the next physics step.
      const playerSector = item.x === Math.floor(player.x / s.chunkSize) && item.z === Math.floor(player.z / s.chunkSize);
      if (budget <= 0 && !playerSector) continue;
      this.chunks.set(key, this.build(item.x, item.z)); budget--;
    }
    const maxGrassDist = s.grassMaxDistance + s.chunkSize * 0.75;
    for (const chunk of this.chunks.values()) {
      if (!chunk.grass) continue;
      const centerX = (chunk.cx + 0.5) * s.chunkSize;
      const centerZ = (chunk.cz + 0.5) * s.chunkSize;
      chunk.grass.visible = s.grassEnabled && Math.hypot(centerX - this.camera.x, centerZ - this.camera.z) <= maxGrassDist;
    }
  }
  surfaceHeight(x: number, z: number): number | null {
    if (!this.settings.enabled) return null;
    const b = this.bounds;
    if (b && (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ)) return null;
    return this.field.height(x, z);
  }
  private build(cx: number, cz: number): Chunk {
    const s = this.settings, b = this.bounds;
    const x0 = Math.max(cx * s.chunkSize, b?.minX ?? -Infinity), x1 = Math.min((cx + 1) * s.chunkSize, b?.maxX ?? Infinity);
    const z0 = Math.max(cz * s.chunkSize, b?.minZ ?? -Infinity), z1 = Math.min((cz + 1) * s.chunkSize, b?.maxZ ?? Infinity);
    // Keep world-aligned samples at shared edges, including partially clipped sectors.
    const step = s.chunkSize / s.resolution;
    const axis = (min: number, max: number) => { const a = [min]; for (let n = Math.floor(min / step) + 1; n * step < max - 1e-6; n++) a.push(n * step); a.push(max); return a; };
    const xs = axis(x0, x1), zs = axis(z0, z1), count = xs.length * zs.length;
    const pos = new Float32Array(count * 3), normals = new Float32Array(count * 3), colors = new Float32Array(count * 3);
    const waterPos = new Float32Array(count * 3), waterInfo = new Float32Array(count * 2), indices: number[] = [];
    const grass = new THREE.Color(s.grassColor), rock = new THREE.Color(s.rockColor), sand = new THREE.Color(s.sandColor), snow = new THREE.Color(s.snowColor), color = new THREE.Color();
    const normal = new THREE.Vector3(), e = 0.25;
    for (let j = 0; j < zs.length; j++) for (let i = 0; i < xs.length; i++) {
      const x = xs[i]!, z = zs[j]!, k = j * xs.length + i, sample = this.field.sample(x, z);
      const dx = (this.field.height(x + e, z) - this.field.height(x - e, z)) / (2 * e);
      const dz = (this.field.height(x, z + e) - this.field.height(x, z - e)) / (2 * e);
      const slope = Math.hypot(dx, dz); normal.set(-dx, 1, -dz).normalize();
      pos.set([x, sample.height, z], k * 3); normal.toArray(normals, k * 3);
      color.copy(grass).lerp(rock, smooth((slope - s.rockSlope * 0.5) / (s.rockSlope * 0.5)));
      if (s.waterEnabled) color.lerp(sand, (1 - smooth((sample.height - s.waterLevel) / s.shoreWidth)) * sample.water);
      if (s.snowEnabled) color.lerp(snow, smooth((sample.height - s.snowLine) / s.snowBlend) * (1 - smooth((slope - s.snowSlope * 0.6) / Math.max(0.01, s.snowSlope * 0.4))));
      color.lerp(grass, sample.grass).lerp(rock, sample.rock).lerp(snow, sample.snow); color.toArray(colors, k * 3);
      waterPos.set([x, s.waterLevel, z], k * 3); waterInfo.set([sample.height, sample.water], k * 2);
      if (i < xs.length - 1 && j < zs.length - 1) { const a = k, c = k + xs.length; indices.push(a, c, a + 1, a + 1, c, c + 1); }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3)); geometry.setIndex(indices); geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, this.landMaterial); mesh.name = `Terreno ${cx},${cz}`; mesh.receiveShadow = mesh.castShadow = true; mesh.userData.isGround = true;
    const waterGeometry = new THREE.BufferGeometry();
    waterGeometry.setAttribute('position', new THREE.BufferAttribute(waterPos, 3)); waterGeometry.setAttribute('terrainWater', new THREE.BufferAttribute(waterInfo, 2));
    waterGeometry.setIndex(indices); waterGeometry.computeVertexNormals(); waterGeometry.computeBoundingSphere();
    const water = new THREE.Mesh(waterGeometry, this.waterMaterial); water.name = 'Agua del terreno'; water.visible = s.waterEnabled; water.userData.ignorePlacementRaycast = true; water.raycast = () => {};
    this.group.add(mesh, water);
    let grassMesh: THREE.Mesh | undefined;
    if (s.grassEnabled) {
      const grassGeo = this.buildChunkGrass(cx, cz, x0, x1, z0, z1);
      if (grassGeo) {
        grassMesh = new THREE.Mesh(grassGeo, this.grassMaterial);
        grassMesh.name = `Grama ${cx},${cz}`;
        grassMesh.receiveShadow = true;
        grassMesh.castShadow = false;
        grassMesh.userData.ignorePlacementRaycast = true;
        grassMesh.raycast = () => {};
        this.group.add(grassMesh);
      }
    }
    let collider: RAPIER.Collider | undefined;
    if (s.collision) collider = this.world.createCollider(RAPIER.ColliderDesc.trimesh(pos, new Uint32Array(indices)).setFriction(0.85));
    return { cx, cz, mesh, water, grass: grassMesh, collider };
  }
  private buildChunkGrass(cx: number, cz: number, x0: number, x1: number, z0: number, z1: number): THREE.BufferGeometry | null {
    const s = this.settings, b = this.bounds;
    const spacing = Math.max(0.4, s.grassSpacing);
    const points: [number, number, number][] = [];
    const normals: [number, number, number][] = [];
    const densities: number[] = [];
    const e = 0.25;
    const hash = (ix: number, iz: number, salt: number) => {
      let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(s.seed + salt, 1442695041);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    const ixStart = Math.ceil(x0 / spacing);
    const ixEnd = Math.floor(x1 / spacing);
    const izStart = Math.ceil(z0 / spacing);
    const izEnd = Math.floor(z1 / spacing);
    for (let iz = izStart; iz <= izEnd; iz++) {
      for (let ix = ixStart; ix <= ixEnd; ix++) {
        const jx = (hash(ix, iz, 11) - 0.5) * spacing * 0.7;
        const jz = (hash(ix, iz, 29) - 0.5) * spacing * 0.7;
        const px = Math.min(x1, Math.max(x0, ix * spacing + jx));
        const pz = Math.min(z1, Math.max(z0, iz * spacing + jz));
        const sample = this.field.sample(px, pz);
        const dx = (this.field.height(px + e, pz) - this.field.height(px - e, pz)) / (2 * e);
        const dz = (this.field.height(px, pz + e) - this.field.height(px, pz - e)) / (2 * e);
        const slope = Math.hypot(dx, dz);
        const density = this.field.grassDensity(px, pz, slope, b, sample);
        if (density <= 0.03) continue;
        const nLen = Math.hypot(dx, 1, dz);
        points.push([px, sample.height, pz]);
        normals.push([-dx / nLen, 1 / nLen, -dz / nLen]);
        densities.push(density);
      }
    }
    if (!points.length) return null;
    return createPointGrassGeometry({
      points,
      normals,
      densities,
      seed: (s.seed ^ Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) >>> 0,
      colorA: s.grassColorA,
      colorB: s.grassColorB,
      bladesPerPoint: s.grassBladesPerPoint,
      clusterRadius: s.grassClusterRadius,
      heightVariation: { min: s.grassHeightMin, max: s.grassHeightMax },
      widthVariation: { min: s.grassWidthMin, max: s.grassWidthMax },
      baseDarkness: s.grassBaseDarkness,
      colorSamples: s.grassColorSamples,
    });
  }
  private remove(chunk: Chunk) {
    chunk.mesh.removeFromParent(); chunk.water.removeFromParent();
    chunk.mesh.geometry.dispose(); chunk.water.geometry.dispose();
    if (chunk.grass) { chunk.grass.removeFromParent(); chunk.grass.geometry.dispose(); }
    if (chunk.collider && chunk.collider.isValid()) this.world.removeCollider(chunk.collider, true);
  }
  private clear() { for (const chunk of this.chunks.values()) this.remove(chunk); this.chunks.clear(); }
  dispose() { this.clear(); this.landMaterial.dispose(); this.waterMaterial.dispose(); this.grassMaterial.dispose(); this.group.removeFromParent(); }
}
