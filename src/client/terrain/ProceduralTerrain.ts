import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { normalizeTerrain, terrainBounds } from './TerrainSettings';
import type { TerrainSettings, TerrainBounds } from './TerrainSettings';
import { TerrainField, smooth } from './TerrainField';
import { GrassStreaming } from './GrassStreaming';

type Chunk = { cx: number; cz: number; mesh: THREE.Mesh; water: THREE.Mesh; collider?: RAPIER.Collider };
/** Camera-centred streaming with collidable sectors also pinned around the player. */
export class ProceduralTerrain {
  readonly group = Object.assign(new THREE.Group(), {
    surfaceHeight: (x: number, z: number) => this.surfaceHeight(x, z)
  });
  settings: TerrainSettings = normalizeTerrain();
  field = new TerrainField(this.settings);
  bounds: TerrainBounds | null = null;
  readonly chunks = new Map<string, Chunk>();
  private fingerprint = '';
  private rebuildingColliders = new Map<string, RAPIER.Collider>();
  private landMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 });
  private waterMaterial = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.23, metalness: 0.25, side: THREE.DoubleSide });
  readonly grass: GrassStreaming;
  private jobs = new Map<string, Generator<void, Chunk>>();
  readonly stats = { updateMs: 0, pendingSectors: 0 };
  private time = { value: 0 };
  private waveSpeed = { value: 1 };
  private waterLevel = { value: 0 };
  private camera = new THREE.Vector3();
  private player = new THREE.Vector3();
  private hasFocus = false;
  constructor(private scene: THREE.Scene, private world: RAPIER.World, renderer?: THREE.WebGLRenderer) {
    this.group.name = 'procedural-terrain';
    scene.add(this.group);
    this.grass = new GrassStreaming(this.group,(x,z)=>this.chunks.has(`${Math.floor(x/this.settings.chunkSize)},${Math.floor(z/this.settings.chunkSize)}`),renderer,scene);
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
    this.grass.configure(settings,bounds);
    const landSettings = Object.fromEntries(Object.entries(settings).filter(([key])=>!key.startsWith('grass')||key==='grassColor'));
    const fingerprint = JSON.stringify([landSettings, bounds]);
    if (fingerprint === this.fingerprint) { this.settings = settings; this.field.settings = settings; return false; }
    this.fingerprint = fingerprint;
    this.settings = settings; this.bounds = bounds; this.field = new TerrainField(settings);
    // Keep existing collision surfaces until each edited sector is ready. This avoids
    // a gap under the player and reusing removed Rapier handles during sculpting.
    if (settings.enabled && settings.collision) {
      for (const [key, chunk] of this.chunks) if (chunk.collider) {
        this.rebuildingColliders.set(key, chunk.collider);
        chunk.collider = undefined;
      }
      this.clear(false);
    } else this.clear();
    this.group.visible = settings.enabled; this.waterCells.clear();
    this.waterMaterial.color.set(settings.waterColor); this.waterMaterial.opacity = settings.waterOpacity;
    this.waterLevel.value = settings.waterLevel; this.waveSpeed.value = settings.waveSpeed;
    if (!this.hasFocus) {
      this.camera.set(settings.centerX, 0, settings.centerZ);
      if (bounds) this.camera.set((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ) / 2);
      this.player.copy(this.camera);
    }
    // Geometry is scheduled during updates; configuring a large map must never build it synchronously.
    return true;
  }
  update(camera: { x: number; y: number; z: number }, player = camera, dt = 0, _immediate = false, viewCamera: THREE.Camera | null = null) {
    if (!this.settings.enabled) return;
    const started = performance.now();
    this.camera.copy(camera as THREE.Vector3); this.player.copy(player as THREE.Vector3); this.hasFocus = true;
    this.time.value += Math.min(dt, 0.1);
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
    for (const [key, collider] of this.rebuildingColliders) if (!wanted.has(key)) {
      if (collider.isValid()) this.world.removeCollider(collider, true);
      this.rebuildingColliders.delete(key);
    }
    for (const [key, chunk] of this.chunks) if (!wanted.has(key)) { this.remove(chunk); this.chunks.delete(key); }
    for (const [key,job] of this.jobs) if (!wanted.has(key)) { job.return(undefined as never); this.jobs.delete(key); }
    // Work in rows within a time budget. Completing one sector cannot trigger building a whole ring.
    const deadline = started + 2.5;
    for (const [key,item] of [...wanted].sort((a,b)=>a[1].priority-b[1].priority)) {
      if (this.chunks.has(key)) continue;
      let job = this.jobs.get(key);
      if (!job) { job = this.build(item.x,item.z); this.jobs.set(key,job); }
      let done = false;
      do {
        const next = job.next();
        if (next.done) { this.chunks.set(key,next.value); this.jobs.delete(key); done = true; break; }
      } while (performance.now() < deadline);
      if (!done || performance.now() >= deadline) break;
    }
    this.grass.update(viewCamera,camera,player,dt);
    this.stats.updateMs = performance.now()-started;
    this.stats.pendingSectors = [...wanted.keys()].filter(key=>!this.chunks.has(key)).length;
  }

  private waterCells = new Map<string, boolean>();
  /** Height of the lake or sea over a point, as it is drawn; null on dry land. Whole metres are remembered: a boat asks hundreds of times per second. */
  waterHeight(x: number, z: number): number | null {
    const s = this.settings;
    if (!s.enabled || !s.waterEnabled) return null;
    const cx = Math.floor(x), cz = Math.floor(z), key = `${cx},${cz}`;
    let wet = this.waterCells.get(key);
    if (wet === undefined) {
      const ground = this.surfaceHeight(cx + 0.5, cz + 0.5);
      wet = ground !== null && ground < s.waterLevel && this.field.sample(cx + 0.5, cz + 0.5).water >= 0.05;
      if (this.waterCells.size > 20000) this.waterCells.clear();
      this.waterCells.set(key, wet);
    }
    return wet ? s.waterLevel : null;
  }
  surfaceHeight(x: number, z: number): number | null {
    if (!this.settings.enabled) return null;
    const b = this.bounds;
    if (b && (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ)) return null;
    // Match the two triangles per cell even before the sector is streamed in.
    const step = this.settings.chunkSize / this.settings.resolution;
    const cellX = Math.floor(x / step), cellZ = Math.floor(z / step);
    const x0 = Math.max(cellX * step, b?.minX ?? -Infinity);
    const z0 = Math.max(cellZ * step, b?.minZ ?? -Infinity);
    const x1 = Math.min((cellX + 1) * step, b?.maxX ?? Infinity);
    const z1 = Math.min((cellZ + 1) * step, b?.maxZ ?? Infinity);
    const u = x1 > x0 ? (x - x0) / (x1 - x0) : 0;
    const v = z1 > z0 ? (z - z0) / (z1 - z0) : 0;
    const h10 = this.field.height(x1, z0), h01 = this.field.height(x0, z1);
    if (u + v <= 1) return (1 - u - v) * this.field.height(x0, z0) + u * h10 + v * h01;
    return (u + v - 1) * this.field.height(x1, z1) + (1 - v) * h10 + (1 - u) * h01;
  }
  private *build(cx: number, cz: number): Generator<void,Chunk> {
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
    for (let j = 0; j < zs.length; j++) {
      for (let i = 0; i < xs.length; i++) {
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
      yield;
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
    let collider: RAPIER.Collider | undefined;
    if (s.collision && indices.length >= 3 && x1 - x0 > 1e-3 && z1 - z0 > 1e-3) {
      try {
        const key = `${cx},${cz}`;
        const previous = this.rebuildingColliders.get(key);
        if (previous?.isValid()) {
          previous.setShape(new RAPIER.TriMesh(pos, new Uint32Array(indices)));
          collider = previous;
        } else collider = this.world.createCollider(RAPIER.ColliderDesc.trimesh(pos, new Uint32Array(indices)).setFriction(0.85));
        this.rebuildingColliders.delete(key);
      } catch (err) {
        console.warn('ProceduralTerrain: failed to create chunk collider', cx, cz, err);
      }
    }
    return { cx, cz, mesh, water, collider };
  }
  private remove(chunk: Chunk) {
    chunk.mesh.removeFromParent(); chunk.water.removeFromParent();
    chunk.mesh.geometry.dispose(); chunk.water.geometry.dispose();
    if (chunk.collider) {
      try {
        if (chunk.collider.isValid()) this.world.removeCollider(chunk.collider, true);
      } catch (err) {
        console.warn('ProceduralTerrain: failed to remove chunk collider', err);
      }
    }
  }
  private clear(clearColliders = true) {
    if (clearColliders) {
      for (const collider of this.rebuildingColliders.values()) if (collider.isValid()) this.world.removeCollider(collider, true);
      this.rebuildingColliders.clear();
    }
    for (const job of this.jobs.values()) job.return(undefined as never); this.jobs.clear(); for (const chunk of this.chunks.values()) this.remove(chunk); this.chunks.clear(); }
  dispose() { this.clear(); this.landMaterial.dispose(); this.waterMaterial.dispose(); this.grass.dispose(); this.group.removeFromParent(); }
}
