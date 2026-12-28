import { activeMix } from '../weather/BiomeManager';
import * as THREE from 'three';
import { TerrainField } from './TerrainField';
import { GRASS_TILE_SIZE as SIZE, grassTileData } from './GrassTileData';
import type { GrassTileData } from './GrassTileData';
import type { TerrainBounds, TerrainSettings, TerrainStroke } from './TerrainSettings';
import { createTerrainGrassMaterial } from './GrassMaterial';

type Tile = { mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; box: THREE.Box3; lastUsed: number; active: boolean };
type Request = { type: 'tile'; revision: number; key: string; x: number; z: number };
type Result = Request & { data: GrassTileData };
const MAX_BLADES = 60, MID_BLADES = 5;
const MID_VERTICES = MID_BLADES * 3, TOTAL_VERTICES = MID_VERTICES + MAX_BLADES * 9;
export function grassLOD(distance: number, radius: number, blades: number) {
  if (distance >= radius) return { start:0, count:0 };
  if (distance >= Math.min(12,radius * 0.44)) return { start:0, count:3*Math.min(MID_BLADES,blades) };
  return { start:MID_VERTICES, count:blades*9 };
}
const MAX_TILES = 192;
const MAX_VISIBLE = 128;
const shaderKeys = new Set(['climates','mixtures','landscapeName','natureByLandscape','treeStyle','ezRatio','natureDensity','foliage','water2','grassColorA','grassColorB','grassColorSamples','grassBaseDarkness','grassWindSpeed','grassWindSize','grassWindDisplacement','grassUpBias','grassBladesPerPoint','grassClusterRadius','grassHeightMin','grassHeightMax','grassWidthMin','grassWidthMax','grassMaxDistance']);
/** Independently streamed 8m grass tiles. Workers produce roots, GPU instances expand the blades. */
export class GrassStreaming {
  readonly tiles = new Map<string,Tile>();
  readonly material = createTerrainGrassMaterial();
  readonly stats = { residentTiles: 0, visibleTiles: 0, clusters: 0, triangles: 0, bytes: 0, pending: 0, radius: 0, worker: false };
  private settings!: TerrainSettings;
  private bounds: TerrainBounds | null = null;
  private signature = '';
  private revision = 0;
  private worker?: Worker;
  private workerFailed = false;
  private busy: Request | null = null;
  private result: Result | null = null;
  private fallback: Generator<void,GrassTileData> | null = null;
  private fallbackField?: TerrainField;
  private wanted = new Map<string,Request>();
  private clock = 0;
  private frame = 0;
  private frustum = new THREE.Frustum();
  private matrix = new THREE.Matrix4();
  private box = new THREE.Box3();
  private hasFrustum = false;
  private template = new THREE.Float32BufferAttribute(new Float32Array(TOTAL_VERTICES*3),3);
  private blades = new THREE.Float32BufferAttribute(new Float32Array(TOTAL_VERTICES*2),2);

  private minY = 0;
  private maxY = 0;
  private shaderReady = false;
  private warming = false;
  private disposed = false;
  constructor(private group: THREE.Group, private groundReady: (x: number,z: number)=>boolean, private renderer?: THREE.WebGLRenderer, private scene?: THREE.Scene) {
    // First range: broad triangular tufts. Second: two bent segments and a tapered tip.
    let i = 0;
    for(let blade=0;blade<MID_BLADES;blade++) for(const k of [0,2,1]) this.blades.setXY(i++,blade,k);
    for(let blade=0;blade<MAX_BLADES;blade++) for(const k of [0,2,3,2,4,3,3,4,1]) this.blades.setXY(i++,blade,k+5);
  }
  configure(settings: TerrainSettings,bounds: TerrainBounds | null, cuts: TerrainStroke[] | null = null) {
    this.settings = settings; this.bounds = bounds;
    const dataSettings = Object.fromEntries(Object.entries(settings).filter(([key])=>!shaderKeys.has(key)));
    const mix=activeMix(settings);
    const {flora,tumbleweeds,...regionLayout}=settings.world;
    dataSettings.world=regionLayout;
    const grass=settings.world.enabled?Object.keys(settings.world.weights).map(k=>[
      settings.mixtures[k]?.enabled?settings.mixtures[k]?.grass:100,settings.natureByLandscape[k]?.grassEnabled
    ]):mix?.enabled?mix.grass:100;
    const signature = JSON.stringify([dataSettings,bounds,grass]);
    const u=this.material.uniforms;
    u.uWindSpeed.value=settings.grassWindSpeed;u.uWindSize.value=settings.grassWindSize;u.uWindDisplacement.value=settings.grassWindDisplacement;u.uUpBias.value=settings.grassUpBias;
    u.uColorA.value.set(settings.grassColorA);u.uColorB.value.set(settings.grassColorB);u.uBaseDarkness.value=settings.grassBaseDarkness;u.uColorSamples.value=settings.grassColorSamples;
    u.uHeight.value.set(settings.grassHeightMin,settings.grassHeightMax);u.uWidth.value.set(settings.grassWidthMin,settings.grassWidthMax);u.uClusterRadius.value=settings.grassClusterRadius;u.uBlades.value=settings.grassBladesPerPoint;
    if(signature===this.signature) { for(const tile of this.tiles.values()) this.expandBounds(tile); return; }
    this.minY=Math.min(settings.baseHeight-settings.height,settings.spawnHeight);this.maxY=Math.max(settings.baseHeight+settings.height*2,settings.spawnHeight);
    if(settings.world.enabled){this.minY=Math.min(this.minY,settings.waterLevel-55);this.maxY=Math.max(this.maxY,settings.waterLevel+160);}
    for(const stroke of settings.strokes){if((stroke.tool==='raise'||stroke.tool==='mountain'))this.maxY+=stroke.strength;if(stroke.tool==='lower')this.minY-=stroke.strength;if((stroke.tool==='flatten'||stroke.tool==='rect_flatten'||stroke.tool==='ramp'||stroke.tool==='lake')){this.minY=Math.min(this.minY,stroke.height-(stroke.tool==='lake'?stroke.strength:0),stroke.endHeight??stroke.height);this.maxY=Math.max(this.maxY,stroke.height,stroke.endHeight??stroke.height);}}
    this.signature=signature;this.revision++;
    if (cuts?.length) {
      for (const [key,tile] of this.tiles) {
        const p = tile.mesh.position;
        if (cuts.some(c => Math.hypot(Math.max(0,p.x-c.x,c.x-p.x-SIZE),Math.max(0,p.z-c.z,c.z-p.z-SIZE))
          <= c.radius + settings.grassClusterRadius + 3*settings.chunkSize/settings.resolution)) this.remove(key,tile);
      }
    } else this.clear();
    this.busy=null;this.result=null;this.fallback=null;this.fallbackField=undefined;
    if(!settings.enabled||!settings.grassEnabled) { this.worker?.terminate();this.worker=undefined;return; }
    if(!this.worker && !this.workerFailed) {
      try {
        this.worker=new Worker(new URL('./GrassWorker.ts',import.meta.url),{type:'module'});
        this.worker.onmessage=event=>{
          const result=event.data as Result;
          if(this.disposed||result.revision!==this.revision)return;
          this.busy=null;this.result=result;
        };
        this.worker.onerror=()=>{
          this.worker?.terminate();this.worker=undefined;this.workerFailed=true;this.busy=null;this.result=null;
          console.warn('Grass worker unavailable; using incremental generation.');
        };
      } catch { this.workerFailed=true; }
    }
    this.worker?.postMessage({type:'configure',settings,bounds,revision:this.revision});
  }
  update(camera: THREE.Camera | null, position: {x:number;y:number;z:number},player: {x:number;y:number;z:number},dt:number) {
    const s=this.settings;if(!s?.enabled||!s.grassEnabled||this.disposed)return;
    this.clock+=Math.min(Math.max(dt,0),0.1);this.frame++;
    this.hasFrustum=!!camera;
    if(camera){camera.updateMatrixWorld();this.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);this.frustum.setFromProjectionMatrix(this.matrix);}
    const radius=s.grassMaxDistance;
    const u=this.material.uniforms;
    u.uTime.value=this.clock;u.uFocus.value.set(player.x,player.z);u.uRadius.value=radius;
    u.uDetailDistance.value=Math.min(12,radius*0.44);
    this.stats.radius=radius;
    const candidates: {request:Request;score:number}[]=[];
    const pad=s.grassClusterRadius+s.grassWidthMax*3+s.grassWindDisplacement+0.2;
    const minX=Math.floor((player.x-radius)/SIZE),maxX=Math.floor((player.x+radius)/SIZE),minZ=Math.floor((player.z-radius)/SIZE),maxZ=Math.floor((player.z+radius)/SIZE);
    for(let z=minZ;z<=maxZ;z++)for(let x=minX;x<=maxX;x++){
      const x0=Math.max(x*SIZE,this.bounds?.minX??-Infinity),x1=Math.min((x+1)*SIZE,this.bounds?.maxX??Infinity);
      const z0=Math.max(z*SIZE,this.bounds?.minZ??-Infinity),z1=Math.min((z+1)*SIZE,this.bounds?.maxZ??Infinity);
      if(x0>=x1||z0>=z1)continue;
      const distance=Math.hypot(Math.max(x0-player.x,0,player.x-x1),Math.max(z0-player.z,0,player.z-z1));
      if(distance>radius)continue;
      if(!this.groundReady(x0+0.01,z0+0.01)||!this.groundReady(x1-0.01,z0+0.01)||!this.groundReady(x0+0.01,z1-0.01)||!this.groundReady(x1-0.01,z1-0.01))continue;
      const key=`${x},${z}`,tile=this.tiles.get(key);
      if(tile) this.box.copy(tile.box);
      else {
        // Conservative height envelope; no terrain sampling on the render thread for unseen grass.
        this.box.min.set(x0-pad,this.minY-pad,z0-pad);this.box.max.set(x1+pad,this.maxY+s.grassHeightMax+pad,z1+pad);
      }
      if(this.hasFrustum&&!this.frustum.intersectsBox(this.box))continue;
      candidates.push({request:{type:'tile',revision:this.revision,key,x,z},score:distance});
    }
    candidates.sort((a,b)=>a.score-b.score);
    this.wanted=new Map(candidates.slice(0,MAX_VISIBLE).map(item=>[item.request.key,item.request]));
    if(this.result){const result=this.result;this.result=null;if(this.wanted.has(result.key))this.install(result);}
    if(!this.shaderReady&&!this.warming&&this.tiles.size){
      const first=this.tiles.values().next().value!;
      if(this.renderer&&camera){
        this.warming=true;
        this.renderer.compileAsync(first.mesh,camera,this.scene).then(()=>{if(!this.disposed)this.shaderReady=true;}).catch(error=>{console.warn('Grass shader warmup:',error);this.shaderReady=true;});
      }else this.shaderReady=true;
    }
    let visible=0,triangles=0;
    for(const [key,tile] of this.tiles){
      const active=this.shaderReady&&this.wanted.has(key)&&(!this.hasFrustum||this.frustum.intersectsBox(tile.box));
      if(active){
        tile.lastUsed=this.frame;
        if(!tile.active){const born=tile.mesh.geometry.getAttribute('aBorn') as THREE.InstancedBufferAttribute;(born.array as Float32Array).fill(this.clock);born.needsUpdate=true;}
        const p = tile.mesh.position;
        const distance=Math.hypot(Math.max(0,p.x-player.x,player.x-p.x-SIZE),Math.max(0,p.z-player.z,player.z-p.z-SIZE));
        // Keep the player's coverage radius stable, but render distant clusters
        // as simple blades when an editor or spectator camera pulls back.
        const cameraDistance=Math.hypot(Math.max(0,p.x-position.x,position.x-p.x-SIZE),
          Math.max(0,p.z-position.z,position.z-p.z-SIZE),
          Math.max(0,tile.box.min.y-position.y,position.y-tile.box.max.y));
        const detailRange=Math.min(radius-.001,Math.max(distance,cameraDistance-12));
        const lod=grassLOD(detailRange,radius,s.grassBladesPerPoint);
        tile.mesh.geometry.setDrawRange(lod.start,lod.count);
        triangles+=tile.mesh.geometry.instanceCount*lod.count/3;
        visible++;
      }
      tile.mesh.visible=active;tile.active=active;
    }
    if(this.tiles.size>MAX_TILES)for(const [key,tile]of [...this.tiles].sort((a,b)=>a[1].lastUsed-b[1].lastUsed)){
      if(this.tiles.size<=MAX_TILES)break;if(!tile.active)this.remove(key,tile);
    }
    if(this.fallback&&this.busy){
      if(!this.wanted.has(this.busy.key)){this.fallback=null;this.busy=null;}
      else{const end=performance.now()+1;do{const next=this.fallback.next();if(next.done){this.result={...this.busy,data:next.value};this.busy=null;this.fallback=null;break;}}while(performance.now()<end);}
    }
    if(!this.busy&&!this.result){
      const next=[...this.wanted.values()].find(request=>!this.tiles.has(request.key));
      if(next){this.busy=next;if(this.worker)this.worker.postMessage(next);else{this.fallbackField??=new TerrainField(s);this.fallback=grassTileData(this.fallbackField,this.bounds,next.x,next.z);}}
    }
    let clusters=0,bytes=0;for(const tile of this.tiles.values()){clusters+=tile.mesh.geometry.instanceCount;bytes+=tile.mesh.geometry.instanceCount*36+this.template.array.byteLength+this.blades.array.byteLength;}
    Object.assign(this.stats,{residentTiles:this.tiles.size,visibleTiles:visible,clusters,triangles,bytes,pending:Number(!!this.busy)+Number(!!this.result),worker:!!this.worker});
  }
  private install(result:Result){
    const data=result.data,geometry=new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position',this.template.clone());geometry.setAttribute('aBlade',this.blades.clone());
    geometry.setAttribute('aRoot',new THREE.InstancedBufferAttribute(data.roots,4));geometry.setAttribute('aNormalSeed',new THREE.InstancedBufferAttribute(data.normals,4));
    geometry.instanceCount=data.roots.length/4;
    geometry.setAttribute('aBorn',new THREE.InstancedBufferAttribute(new Float32Array(geometry.instanceCount).fill(this.clock),1));
    const mesh=new THREE.Mesh(geometry,this.material);mesh.position.set(result.x*SIZE,0,result.z*SIZE);mesh.name=`Grama ${result.key}`;
    mesh.userData.ignorePlacementRaycast=true;mesh.raycast=()=>{};mesh.castShadow=false;mesh.receiveShadow=true;
    mesh.userData.grassHeightRange=[Number.isFinite(data.minY)?data.minY:0,Number.isFinite(data.maxY)?data.maxY:0];
    const tile={mesh,box:new THREE.Box3(),lastUsed:this.frame,active:false};this.expandBounds(tile);
    this.tiles.set(result.key,tile);this.group.add(mesh);
  }
  private expandBounds(tile:Tile){
    const s=this.settings,pad=s.grassClusterRadius+s.grassWidthMax*3+s.grassWindDisplacement+0.2;
    const [minY,maxY]=tile.mesh.userData.grassHeightRange;
    const box=new THREE.Box3(new THREE.Vector3(-pad,minY-pad,-pad),new THREE.Vector3(SIZE+pad,maxY+s.grassHeightMax+pad,SIZE+pad));
    tile.mesh.geometry.boundingBox=box;tile.mesh.geometry.boundingSphere=box.getBoundingSphere(new THREE.Sphere());tile.box.copy(box).translate(tile.mesh.position);
  }
  private remove(key:string,tile:Tile){
    tile.mesh.removeFromParent();
    tile.mesh.geometry.dispose();this.tiles.delete(key);
  }
  private clear(){for(const[key,tile]of this.tiles)this.remove(key,tile);this.wanted.clear();Object.assign(this.stats,{residentTiles:0,visibleTiles:0,clusters:0,triangles:0,bytes:0,pending:0,worker:!!this.worker});}
  dispose(){this.disposed=true;this.worker?.terminate();this.worker=undefined;this.fallback=null;this.busy=null;this.result=null;this.clear();this.material.dispose();}
}
