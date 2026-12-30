import {riftMask, riftPoint, type RiftCast} from '../../../server/shared/rift';
import { WeatherManager } from '../weather/WeatherManager';
import { surfaceWeather } from '../weather/SurfaceWeather';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { normalizeTerrain, terrainBounds } from './TerrainSettings';
import type { TerrainSettings, TerrainBounds, TerrainStroke } from './TerrainSettings';
import { TerrainField } from './TerrainField';
import { buildTerrainVolume, terrainSurface } from './TerrainVolume';
import { NaturalElements } from './NaturalElements';
import { TerrainWater } from './TerrainWater';
import { TerrainMaterial } from './TerrainMaterial';
import { GrassStreaming } from './GrassStreaming';

function changedLocalStrokes(before: TerrainSettings, after: TerrainSettings) {
  const a = before.strokes, b = after.strokes;
  let first = 0;
  while (first < a.length && first < b.length && JSON.stringify(a[first]) === JSON.stringify(b[first])) first++;
  const delta = a.slice(first).concat(b.slice(first));
  return delta.every(t => !!t.fracture||t.tool === 'dig'||t.tool==='biome') ? delta : null;
}

type Volume = ReturnType<typeof buildTerrainVolume> extends Generator<any,infer V> ? V : never;
function withFractures(raw:Partial<TerrainSettings> | null, cuts:RiftCast[]) {
  const settings=normalizeTerrain(raw);
  if(settings.enabled) for(const c of cuts){
    const mid=riftPoint(c,c.length/2);
    settings.strokes.push({tool:'lower',height:c.y,strength:c.depth,radius:Math.hypot(c.length/2,c.width/2+5)+1,...mid,fracture:c});
  }
  return settings;
}
export type FutureTerrain = {
  field:TerrainField;
  source:TerrainField;
  settings:TerrainSettings;
  bounds:TerrainBounds | null;
  volumes:Map<string,Volume>;
};

type Chunk = { cx: number; cz: number; bounds:TerrainBounds; foliage: THREE.InstancedMesh[]; mesh: THREE.Mesh; water: THREE.Mesh; collider?: RAPIER.Collider };
/** Camera-centred streaming with collidable sectors also pinned around the player. */
export class ProceduralTerrain {
  readonly group = Object.assign(new THREE.Group(), {
    surfaceHeight: (x: number, z: number) => this.surfaceHeight(x, z)
  });
  settings: TerrainSettings = normalizeTerrain();
  fractures: RiftCast[]=[];
  field = new TerrainField(this.settings);
  bounds: TerrainBounds | null = null;
  readonly chunks = new Map<string, Chunk>();
  private fingerprint = '';
  private supports = new Map<string,{x:number; z:number; collider:RAPIER.Collider}>();
  private rebuildingColliders = new Map<string, RAPIER.Collider>();
  readonly weather=new WeatherManager(this.group, (x,z)=>this.rainSurface(x,z), pos=>this.sheltered(pos),()=>this.field,()=>this.player);
  private landMaterial = new TerrainMaterial(this.weather.surface);
  private vegetation = new NaturalElements(this.landMaterial,this.weather.wind);
  private hydrology=new TerrainWater(this.group,this.weather.surface);
  private natureJobs=new Map<Chunk,Generator<void,THREE.InstancedMesh[]>>();
  private dirty = new Set<string>();
  private layout = '';
  private waterMaterial = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.23, metalness: 0.25, side: THREE.DoubleSide });
  readonly grass: GrassStreaming;
  private jobs = new Map<string, Generator<void, Chunk>>();
  readonly stats = { updateMs: 0, pendingSectors: 0, pendingNature:0 };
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
    this.grass.material.uniforms.uBiomeWind=this.weather.wind.uniform;
    this.waterMaterial.onBeforeCompile = shader => {
      shader.uniforms.precipitation=this.weather.surface;
      shader.uniforms.terrainTime = this.time;
      shader.uniforms.terrainWaveSpeed = this.waveSpeed;
      shader.uniforms.terrainWaterLevel = this.waterLevel;
      shader.vertexShader = 'attribute vec2 terrainWater; varying vec2 vTerrainWater; varying vec2 vTerrainXZ;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTerrainWater = terrainWater; vTerrainXZ = position.xz;');
      shader.fragmentShader = surfaceWeather+'uniform float terrainTime; uniform float terrainWaveSpeed; uniform float terrainWaterLevel; varying vec2 vTerrainWater; varying vec2 vTerrainXZ;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        if (vTerrainWater.x >= terrainWaterLevel || vTerrainWater.y < 0.05) discard;
        float ripple = sin(vTerrainXZ.x * 0.7 + terrainTime * terrainWaveSpeed) * sin(vTerrainXZ.y * 0.55 - terrainTime * terrainWaveSpeed * 0.8);
        diffuseColor.rgb *= 1.0 + ripple * (0.10+precipitation.z*0.13);
        if(precipitation.x>0.) diffuseColor.rgb+=vec3(.34)*precipitation.x*dropRing(vTerrainXZ);
        diffuseColor.a *= smoothstep(0.05, 0.5, vTerrainWater.y) * smoothstep(0.0, 1.0, terrainWaterLevel - vTerrainWater.x);`);
    };
  }
  private stagedVolumes?:Map<string,Volume>;
  upcoming(raw:Partial<TerrainSettings> | null, cuts:RiftCast[]):FutureTerrain {
    const settings=withFractures(raw,cuts);
    return {settings,field:new TerrainField(settings),source:this.field,bounds:this.bounds,volumes:new Map()};
  }
  *prepareVolumes(terrain:FutureTerrain) {
    const impact=terrain.settings.strokes.at(-1)!;
    const distance=(c:Chunk)=>Math.hypot((c.cx+.5)*terrain.settings.chunkSize-impact.x,(c.cz+.5)*terrain.settings.chunkSize-impact.z);
    const nearby=[...this.chunks.values()].filter(c=>distance(c)<impact.radius+terrain.settings.chunkSize)
      .sort((a,b)=>distance(a)-distance(b)).slice(0,6);
    // Never insert a speculative body, plant or water sector into the live scene.
    let bytes=0;
    for(const chunk of nearby){
      const volume=yield* buildTerrainVolume(terrain.field,chunk.bounds);
      for(const array of Object.values(volume)) if(ArrayBuffer.isView(array))bytes+=array.byteLength;
      if(bytes>12*1024*1024)break;
      terrain.volumes.set(`${chunk.cx},${chunk.cz}`,volume);
      yield;
    }
  }
  configure(raw: Partial<TerrainSettings> | null, environment: any, preview?:FutureTerrain) {
    this.stagedVolumes=undefined;
    const settings = withFractures(raw,this.fractures), bounds = terrainBounds(settings, environment);
    this.weather.configure(settings);
    this.landMaterial.configure(settings);
    const natureKeys = ['grassEnabled','mixtures','treeStyle','ezRatio','natureDensity','foliage','natureByLandscape','landscapeName'] as const;
    const natureChanged=settings.world.flora!==this.settings.world.flora||natureKeys.some(k=>JSON.stringify(this.settings[k])!==JSON.stringify(settings[k]));
    const landSettings = Object.fromEntries(Object.entries(settings).filter(([key]) => !natureKeys.some(k=>k===key) && key !== 'climates' && key !== 'strokes' && !key.startsWith('grass') && !key.endsWith('Color')));
    const {flora,tumbleweeds,...regionLayout}=settings.world;
    landSettings.world=regionLayout;
    const layout = JSON.stringify([landSettings,bounds]);
    const fingerprint = JSON.stringify([layout,settings.strokes]);
    const delta = layout === this.layout ? changedLocalStrokes(this.settings,settings) : null;
    this.grass.configure(settings,bounds,delta);
    this.waterMaterial.color.set(settings.waterColor); this.waterMaterial.opacity = settings.waterOpacity;
    if (fingerprint === this.fingerprint) {
      this.settings = settings; if(natureChanged&&settings.world.enabled)this.field=new TerrainField(settings);
      else this.field.settings = settings;
      this.hydrology.configure(this.field,this.bounds);
      if(natureChanged) for(const chunk of this.chunks.values()) this.queueNature(chunk);
      return false;
    }
    this.fingerprint = fingerprint;
    this.layout = layout;
    this.settings = settings; this.bounds = bounds; this.field = new TerrainField(settings);
    this.hydrology.configure(this.field,bounds);
    if (delta && settings.enabled) {
      if(natureChanged) for(const chunk of this.chunks.values()) this.queueNature(chunk);
      this.invalidate(delta);
      if(preview) {
        this.stagedVolumes = new Map([...preview.volumes].filter(([key])=>this.dirty.has(key)));
      }
      return true;
    }
    // Keep existing collision surfaces until each edited sector is ready. This avoids
    // a gap under the player and reusing removed Rapier handles during sculpting.
    if (settings.enabled && settings.collision) {
      for (const [key, chunk] of this.chunks) if (chunk.collider) {
        this.rebuildingColliders.set(key, chunk.collider);
        chunk.collider = undefined;
      }
      this.clear(false);
    } else this.clear();
    this.group.visible = settings.enabled;
    this.waterLevel.value = settings.waterLevel; this.waveSpeed.value = settings.waveSpeed;
    if (!this.hasFocus) {
      this.camera.set(settings.centerX, 0, settings.centerZ);
      if (bounds) this.camera.set((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ) / 2);
      this.player.copy(this.camera);
    }
    // Geometry is scheduled during updates; configuring a large map must never build it synchronously.
    return true;
  }
  private invalidate(cuts: TerrainStroke[]) {
    // Keep the previous visible surface and Rapier shape together until their
    // replacement is ready. Include neighbours for gradients across the seam.
    const size = this.settings.chunkSize;
    for (const c of cuts) {
      const r = c.radius + Math.max(1.8,3 * this.field.spacing);
      for (let z = Math.floor((c.z-r)/size); z <= Math.floor((c.z+r)/size); z++)
        for (let x = Math.floor((c.x-r)/size); x <= Math.floor((c.x+r)/size); x++) {
          const key = `${x},${z}`;
          this.jobs.get(key)?.return(undefined as never);
          this.jobs.delete(key);
          if (this.chunks.has(key)) this.dirty.add(key);
        }
    }
  }
  // Activation and teleports can reach a sector before the row budget has
  // produced its first mesh. Pin just the cells under the player for physics.
  private supportPlayer(x:number,z:number) {
    if (!this.settings.collision) return;
    const size = this.settings.chunkSize, step = this.field.spacing;
    const radius = Math.max(1.8,step);
    const b = this.bounds;
    const keys = new Set<string>();
    for (let cz=Math.floor((z-radius)/size);cz<=Math.floor((z+radius)/size);cz++)
      for (let cx=Math.floor((x-radius)/size);cx<=Math.floor((x+radius)/size);cx++) {
        const key = `${cx},${cz}`;
        if (this.chunks.has(key) || this.rebuildingColliders.has(key)) continue;
        const minX = Math.max(cx*size,b?.minX??-Infinity,Math.floor((x-radius)/step)*step);
        const maxX = Math.min((cx+1)*size,b?.maxX??Infinity,Math.ceil((x+radius)/step)*step);
        const minZ = Math.max(cz*size,b?.minZ??-Infinity,Math.floor((z-radius)/step)*step);
        const maxZ = Math.min((cz+1)*size,b?.maxZ??Infinity,Math.ceil((z+radius)/step)*step);
        if (minX>=maxX || minZ>=maxZ) continue;
        keys.add(key);
        const old = this.supports.get(key);
        if (old && Math.hypot(x-old.x,z-old.z)<radius*0.5) continue;
        const job = buildTerrainVolume(this.field,{minX,maxX,minZ,maxZ},true);
        let next = job.next();
        while (!next.done) next=job.next();
        const {positions,indices}=next.value;
        const collider = old?.collider;
        if (collider) collider.setShape(new RAPIER.TriMesh(positions,indices));
        this.supports.set(key,{x,z,collider:collider??this.world.createCollider(RAPIER.ColliderDesc.trimesh(positions,indices).setFriction(0.85))});
      }
    for (const [key,support] of this.supports) if (!keys.has(key)) {
      if (support.collider.isValid()) this.world.removeCollider(support.collider,true);
      this.supports.delete(key);
    }
  }
  update(camera: { x: number; y: number; z: number }, player = camera, dt = 0, _immediate = false, viewCamera: THREE.Camera | null = null) {
    this.player.copy(player as THREE.Vector3);
    if (!this.settings.enabled) return;
    const started = performance.now();
    this.camera.copy(camera as THREE.Vector3); this.hasFocus = true;
    this.time.value = this.weather.seconds!==undefined?this.weather.seconds%3600:this.time.value+Math.min(dt,0.1);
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
    for (const [key, chunk] of this.chunks) if (!wanted.has(key)) { this.remove(chunk); this.chunks.delete(key); this.dirty.delete(key); this.stagedVolumes?.delete(key); }
    for (const [key,job] of this.jobs) if (!wanted.has(key)) { job.return(undefined as never); this.jobs.delete(key); }
    // Work in rows within a time budget. Completing one sector cannot trigger building a whole ring.
    const deadline = started + (this.dirty.size ? 5 : 2.5);
    for (const key of this.dirty) if (wanted.has(key)) wanted.get(key)!.priority -= 30;
    for (const [key,item] of [...wanted].sort((a,b)=>a[1].priority-b[1].priority)) {
      if (this.chunks.has(key) && !this.dirty.has(key)) continue;
      let job = this.jobs.get(key);
      if (!job) { job = this.build(item.x,item.z); this.jobs.set(key,job); }
      let done = false;
      do {
        const next = job.next();
        if (next.done) {
          const previous = this.chunks.get(key);
          if (previous) {
            if (previous.collider === next.value.collider) previous.collider = undefined;
            this.remove(previous);
          }
          this.chunks.set(key,next.value); this.jobs.delete(key); this.dirty.delete(key);
          done = true; break;
        }
      } while (performance.now() < deadline);
      if (!done || performance.now() >= deadline) break;
    }
    this.supportPlayer(player.x,player.z);
    // Independent cooperative queue. A tree style edit never rebuilds the terrain or its collider.
    const natureDeadline=performance.now()+1.6;
    for(const [chunk,job] of this.natureJobs) {
      let next=job.next();
      while(!next.done&&performance.now()<natureDeadline) next=job.next();
      if(!next.done) break;
      this.removeNature(chunk);
      chunk.foliage=next.value;
      if(chunk.foliage.length) this.group.add(...chunk.foliage);
      if(performance.now()>=natureDeadline) break;
    }
    this.stats.pendingNature=this.natureJobs.size;
    for (const chunk of this.chunks.values()) {
      const distance = Math.hypot(Math.max(0,Math.abs(camera.x-(chunk.cx+0.5)*s.chunkSize)-s.chunkSize/2),
        Math.max(0,Math.abs(camera.z-(chunk.cz+0.5)*s.chunkSize)-s.chunkSize/2));
      for (const mesh of chunk.foliage) {
        this.vegetation.update(mesh,distance,s);
      }
    }
    this.hydrology.update(dt,camera,(x,z)=>this.chunks.has(`${Math.floor(x/s.chunkSize)},${Math.floor(z/s.chunkSize)}`));
    this.grass.update(viewCamera,camera,player,dt);
    this.stats.updateMs = performance.now()-started;
    this.stats.pendingSectors = [...wanted.keys()].filter(key=>!this.chunks.has(key)||this.dirty.has(key)).length;
  }

  private sheltered(pos:THREE.Vector3) {
    // Skip local precipitation under solid roofs and cave ceilings. Triggers and players never count as cover.
    if(!this.world?.castRay)return false;
    const mask=RAPIER.QueryFilterFlags.ONLY_FIXED|RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
    return !!this.world.castRay(new RAPIER.Ray(pos,{x:0,y:1,z:0}),60,false,mask);
  }
  private rainSurface(x:number,z:number) {
    const s=this.settings;
    if(!s.enabled) return this.fractures.reduce((y,c)=>riftMask(c,x,z)>0 ? Math.min(y,-c.depth) : y,0);
    if(!this.chunks.has(`${Math.floor(x/s.chunkSize)},${Math.floor(z/s.chunkSize)}`))return null;
    const h=this.surfaceHeight(x,z);
    if(h===null)return null;
    return s.waterEnabled&&h<s.waterLevel&&this.field.sample(x,z).water>0.1?s.waterLevel:h;
  }
  surfaceHeight(x: number, z: number): number | null {
    if (!this.settings.enabled) return null;
    const b = this.bounds;
    if (b && (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ)) return null;
    return terrainSurface(this.field,b,x,z).height;
  }
  private *build(cx: number, cz: number): Generator<void,Chunk> {
    const s = this.settings, b = this.bounds;
    const x0 = Math.max(cx * s.chunkSize, b?.minX ?? -Infinity), x1 = Math.min((cx + 1) * s.chunkSize, b?.maxX ?? Infinity);
    const z0 = Math.max(cz * s.chunkSize, b?.minZ ?? -Infinity), z1 = Math.min((cz + 1) * s.chunkSize, b?.maxZ ?? Infinity);
    const sector=`${cx},${cz}`;
    const staged=this.stagedVolumes?.get(sector);
    this.stagedVolumes?.delete(sector);
    const {positions:pos,normals,indices,regionTint,scorch,splat0,splat1,waterPos,waterInfo,waterIndices} =
      staged ?? (yield* buildTerrainVolume(this.field,{minX:x0,maxX:x1,minZ:z0,maxZ:z1}));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(pos,3));
    geometry.setAttribute('normal',new THREE.BufferAttribute(normals,3));
    if(scorch.some(value=>value>0))geometry.setAttribute('riftScorch',new THREE.BufferAttribute(scorch,1,true));
    if(regionTint.length)geometry.setAttribute('regionTint',new THREE.BufferAttribute(regionTint,4,true));
    geometry.setAttribute('splat0',new THREE.BufferAttribute(splat0,4));
    geometry.setAttribute('splat1',new THREE.BufferAttribute(splat1,4));
    geometry.setIndex(new THREE.BufferAttribute(indices,1));
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, this.landMaterial); mesh.name = `Terreno ${cx},${cz}`; mesh.receiveShadow = mesh.castShadow = true; mesh.userData.isGround = true;
    const waterGeometry = new THREE.BufferGeometry();
    waterGeometry.setAttribute('position', new THREE.Float32BufferAttribute(waterPos, 3)); waterGeometry.setAttribute('terrainWater', new THREE.Float32BufferAttribute(waterInfo, 2));
    waterGeometry.setIndex(waterIndices);
    const water = this.hydrology.sector(waterGeometry,this.waterMaterial);
    this.group.add(mesh);
    let collider: RAPIER.Collider | undefined;
    if (s.collision && indices.length >= 3 && x1 - x0 > 1e-3 && z1 - z0 > 1e-3) {
      try {
        const key = `${cx},${cz}`;
        const previous = this.chunks.get(key)?.collider ?? this.rebuildingColliders.get(key);
        if (previous?.isValid()) {
          previous.setShape(new RAPIER.TriMesh(pos, indices));
          collider = previous;
        } else collider = this.world.createCollider(RAPIER.ColliderDesc.trimesh(pos, indices).setFriction(0.85));
        this.rebuildingColliders.delete(key);
      } catch (err) {
        console.warn('ProceduralTerrain: failed to create chunk collider', cx, cz, err);
      }
    }
    if (staged || this.dirty.has(sector)) this.scene.userData.floorRevision=(this.scene.userData.floorRevision??0)+1;
    const chunk:Chunk={cx,cz,mesh,water,collider,foliage:[],bounds:{minX:x0,maxX:x1,minZ:z0,maxZ:z1}};
    this.queueNature(chunk);
    return chunk;
  }
  private queueNature(chunk:Chunk) {
    if(!this.settings.foliage || !this.settings.natureDensity) {this.removeNature(chunk);return;}
    this.natureJobs.set(chunk,this.vegetation.build(this.field,chunk.bounds));
  }
  private removeNature(chunk:Chunk) {
    this.natureJobs.delete(chunk);
    for(const mesh of chunk.foliage) {mesh.removeFromParent();mesh.dispose();}
    chunk.foliage=[];
  }
  private remove(chunk: Chunk) {
    this.removeNature(chunk);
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
    this.stagedVolumes=undefined;
    this.dirty.clear();
    for (const {collider} of this.supports.values()) if (collider.isValid()) this.world.removeCollider(collider,true);
    this.supports.clear();
    if (clearColliders) {
      for (const collider of this.rebuildingColliders.values()) if (collider.isValid()) this.world.removeCollider(collider, true);
      this.rebuildingColliders.clear();
    }
    for (const job of this.jobs.values()) job.return(undefined as never); this.jobs.clear(); for (const chunk of this.chunks.values()) this.remove(chunk); this.chunks.clear(); }
  dispose() { this.clear(); this.weather.dispose(); this.vegetation.dispose(); this.landMaterial.dispose(); this.hydrology.dispose(); this.waterMaterial.dispose(); this.grass.dispose(); this.group.removeFromParent(); }
}
