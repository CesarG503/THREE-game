import { Color } from 'three';
import type {TerrainSettings} from './TerrainSettings';
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';
import { TerrainField, smooth, TERRAIN_LAYERS } from './TerrainField';
import type { TerrainBounds } from './TerrainSettings';

// Three r182 exports flat arrays. Its declaration currently describes nested arrays.
const edges = edgeTable as unknown as Int32Array;
const triangles = triTable as unknown as Int32Array;
const from = [0,1,3,0,4,5,7,4,0,1,2,3];
const to   = [1,2,2,3,5,6,6,7,4,5,6,7];
const upper = [0,0,1,1,0,0,1,1];
const direction = [0,1,0,1,0,1,0,1,2,2,2,2];
type Column = ReturnType<typeof column>;
type Vertex = (x: number, y: number, z: number) => number;
type Face = (a: number,b: number,c: number) => void;

function column(field: TerrainField, x: number, z: number) {
  const sample = field.sample(x,z);
  const cuts = field.cutsAt(x,z).filter(c => Math.hypot(x-c.x,z-c.z) < c.radius + 2 * field.spacing);
  return { x,z,sample,cuts,cavity:field.cavity(x,z,sample.regions), vertices: new Map<number,number>() };
}

// The original surface intersects only a short run of cells per column.
// Visit additional runs at the cuts, skipping the solid rock between them.
function polygonize(field: TerrainField, a: Column, b: Column, c: Column, d: Column, vertex: Vertex, face: Face) {
  const step = field.verticalStep;
  const corners = [a,b,b,a,c,d,d,c];
  const low = Math.min(a.sample.height,b.sample.height,c.sample.height,d.sample.height);
  const high = Math.max(a.sample.height,b.sample.height,c.sample.height,d.sample.height);
  const spans = [[Math.floor(low / step), Math.floor(high / step)]];
  if (a.cavity || b.cavity || c.cavity || d.cavity) {
    const sections=[a,b,c,d].flatMap(p=>p.cavity ? [p.cavity] : []);
    const floors=sections.map(p=>p.floor), roofs=sections.map(p=>p.roof);
    const start=Math.floor(Math.min(...floors)/step)-1, end=Math.floor(Math.min(high,Math.max(...roofs))/step);
    if (sections.length===4) {
      spans.push([start, Math.floor(Math.max(...floors)/step)]);
      spans.push([Math.floor(Math.min(...roofs)/step)-1,end]);
    } else spans.push([start,end]); // Side wall between open and solid columns.
  }
  for (const corner of [a,b,c,d]) for (const cut of corner.cuts) {
    if (cut.height - cut.radius <= high) {
      spans.push([Math.floor((cut.height - cut.radius)/step)-1,Math.floor(Math.min(high,cut.height + cut.radius)/step)]);
    }
  }
  if (spans.length > 1) spans.sort((l,r) => l[0]! - r[0]!);
  const values = new Float64Array(8), indices = new Int32Array(12);
  let last = -Infinity;
  for (const [start,end] of spans) {
    for (let level = Math.max(start!,last+1); level <= end!; level++) {
      let mask = 0;
      for (let i=0; i<8; i++) {
        const p = corners[i]!, y = (level + upper[i]!) * step;
        const value = p.cuts.length || p.cavity ? field.density(p.x,y,p.z,p.sample.height,p.cuts,p.cavity) : p.sample.height - y;
        values[i] = value;
        if (value < 0) mask |= 1 << i;
      }
      const bits = edges[mask]!;
      if (!bits) continue;
      for (let edge=0; edge<12; edge++) {
        if (!(bits & (1 << edge))) continue;
        const i = from[edge]!, j = to[edge]!, p = corners[i]!, q = corners[j]!;
        const t = values[i]! / (values[i]! - values[j]!);
        // Cache a shared edge by its lower endpoint, welding exact grid corners too.
        const owner = t === 1 ? q : p;
        const key = (level + upper[t === 1 ? j : i]!) * 4 + (t === 0 || t === 1 ? 3 : direction[edge]!);
        let id = owner.vertices.get(key);
        if (id === undefined) {
          id = vertex(p.x + (q.x-p.x)*t, (level + upper[i]! + (upper[j]!-upper[i]!)*t)*step, p.z + (q.z-p.z)*t);
          owner.vertices.set(key,id);
        }
        indices[edge] = id;
      }
      for (let k = mask * 16; triangles[k]! >= 0; k+=3) {
        const u=indices[triangles[k]!]!, v=indices[triangles[k+1]!]!, w=indices[triangles[k+2]!]!;
        if (u !== v && v !== w && w !== u) face(u,v,w);
      }
    }
    last = Math.max(last,end!);
  }
}

function cellBounds(field:TerrainField, bounds:TerrainBounds | null, x:number, z:number) {
  const step = field.spacing;
  const ix = bounds && x === bounds.maxX ? Math.ceil(x/step)-1 : Math.floor(x/step);
  const iz = bounds && z === bounds.maxZ ? Math.ceil(z/step)-1 : Math.floor(z/step);
  const x0 = Math.max(bounds?.minX ?? -Infinity, ix*step), x1 = Math.min(bounds?.maxX ?? Infinity,(ix+1)*step);
  const z0 = Math.max(bounds?.minZ ?? -Infinity, iz*step), z1 = Math.min(bounds?.maxZ ?? Infinity,(iz+1)*step);
  return {x0,x1,z0,z1};
}

/** Inspect the eight density samples in the same order as the case table. */
export function inspectCell(field:TerrainField, bounds:TerrainBounds|null, x:number, y:number, z:number) {
  const {x0,x1,z0,z1} = cellBounds(field,bounds,x,z);
  const step = field.verticalStep;
  const level = Math.floor(y/step);
  const corners = [[x0,z0],[x1,z0],[x1,z0],[x0,z0],[x0,z1],[x1,z1],[x1,z1],[x0,z1]];
  const points = corners.map(([px,pz],i) => {
    const py = (level+upper[i]!)*step;
    return {x:px!,y:py,z:pz!,inside:field.density(px!,py,pz!)>=0};
  });
  const mask = points.reduce((index,p,i) => p.inside ? index : index | (1<<i),0);
  let count = 0;
  while (triangles[mask*16+count*3]!>=0) count++;
  return {mask,count,points};
}

// A scatter pass may sample hundreds of stones on the same cells. Reuse
// only the case triangles of that field and release the lookup after the pass.
function surfaceCell(field:TerrainField, x0:number,x1:number,z0:number,z1:number) {
  const points: {x:number;y:number;z:number}[] = [];
  const faces:number[]=[];
  polygonize(field,column(field,x0,z0),column(field,x1,z0),column(field,x0,z1),column(field,x1,z1),
    (x,y,z) => points.push({x,y,z})-1, (i,j,k) => faces.push(i,j,k));
  return {points,faces};
}
type CellCache=Map<string, ReturnType<typeof surfaceCell>>;
export function terrainSurfaceSampler(field:TerrainField,bounds:TerrainBounds|null) {
  const cache:CellCache=new Map();
  return (x:number,z:number)=>terrainSurface(field,bounds,x,z,Infinity,cache);
}

/** Ray from above against the very same case triangles, also usable by workers and unloaded sectors. */
export function terrainSurface(field: TerrainField, bounds: TerrainBounds | null, x: number, z: number, maxY = Infinity,cache?:CellCache) {
  const {x0,x1,z0,z1} = cellBounds(field,bounds,x,z);
  const key=cache ? x0+','+z0 : '';
  let cell=cache?.get(key);
  if(!cell) {
    cell=surfaceCell(field,x0,x1,z0,z1);
    cache?.set(key,cell);
  }
  const {points,faces}=cell;
  let height = -Infinity, dx = 0, dz = 0;
  for(let n=0;n<faces.length;n+=3){
      const i=faces[n]!,j=faces[n+1]!,k=faces[n+2]!;
      const a = points[i]!, b = points[j]!, c = points[k]!;
      const bx=b.x-a.x, bz=b.z-a.z, cx=c.x-a.x, cz=c.z-a.z;
      const det = bx*cz-bz*cx;
      if (Math.abs(det) < 1e-12) continue;
      const u = ((x-a.x)*cz-(z-a.z)*cx)/det, v = ((z-a.z)*bx-(x-a.x)*bz)/det;
      if (u < -1e-6 || v < -1e-6 || u+v > 1.000001) continue;
      const h = a.y + (b.y-a.y)*u + (c.y-a.y)*v;
      if (h <= maxY && h > height) {
        height = h;
        dx = ((b.y-a.y)*cz-(c.y-a.y)*bz)/det;
        dz = ((c.y-a.y)*bx-(b.y-a.y)*cx)/det;
      }
  }
  return {height:Number.isFinite(height) ? height : field.height(x,z), dx,dz};
}

function axis(min: number, max: number, step: number) {
  const values = [min];
  for (let i = Math.floor(min/step)+1; i*step < max-1e-6; i++) if (i*step > min + 1e-6) values.push(i*step);
  values.push(max);
  return values;
}

/** Rolling pair of rows of a world-aligned density lattice. Water keeps its own horizontal topology. */
export function* buildTerrainVolume(field: TerrainField, b: TerrainBounds, collisionOnly = false) {
  const s = field.settings, step = field.spacing;
  const xs = axis(b.minX,b.maxX,step), zs = axis(b.minZ,b.maxZ,step);
  // One packed attribute on mixed sectors, no extra texture units or draw passes.
  const palettes=new Map<TerrainSettings,Color[]>();
  const regionTint:number[]=[],scorch:number[]=[];
  const positions: number[] = [], normals: number[] = [], indices: number[] = [], splat0: number[] = [], splat1: number[] = [];
  const waterPos: number[] = [], waterInfo: number[] = [], waterIndices: number[] = [];
  const wet=(k:number)=>waterInfo[k*2]!<s.waterLevel && waterInfo[k*2+1]!>=0.05;
  const e = Math.min(0.32,step*0.47);
  const vertex = (x:number,y:number,z:number) => {
    if (collisionOnly) return positions.push(x,y,z)/3 - 1;
    const sample = field.sample(x,z), cuts = field.cutsAt(x,z);
    const gx = field.density(x-e,y,z) - field.density(x+e,y,z);
    const gz = field.density(x,y,z-e) - field.density(x,y,z+e);
    const gy = cuts.length || s.biome==='caves'||(s.world.enabled&&s.world.weights['Cuevas y cavernas']) ? field.density(x,y-e,z,sample.height,cuts) - field.density(x,y+e,z,sample.height,cuts) : 2*e;
    const length = Math.hypot(gx,gy,gz);
    if (length < 1e-8) normals.push(0,1,0);
    else normals.push(gx/length,gy/length,gz/length);
    let exposed = 0;
    for (const cut of cuts) {
      const dist = Math.hypot(x-cut.x,y-cut.height,z-cut.z) - cut.radius;
      exposed = Math.max(exposed, 1 - smooth((dist - 0.1*step)/step));
    }
    const w = field.weights(x,y,z,Math.hypot(gx,gz)/Math.max(gy,1e-6),sample,exposed);
    if(sample.regions){
      let red=0,green=0,blue=0,heat=0;
      for(const {profile,weight} of sample.regions){
        let colors=palettes.get(profile);
        if(!colors){
          colors=TERRAIN_LAYERS.map(layer=>new Color(profile[`${layer}Color`]));
          palettes.set(profile,colors);
        }
        for(let i=0;i<w.length;i++){
          const v=w[i]!*weight,c=colors[i]!;
          red+=c.r*v;green+=c.g*v;blue+=c.b*v;
        }
        if(profile.biome==='volcanic')heat+=weight;
      }
      for(const value of [red,green,blue,heat])regionTint.push(Math.round(255*Math.max(0,Math.min(1,value))));
    }
    scorch.push(Math.round(255*(sample.fracture>0 ? 1 : Math.min(0.76,Math.abs(sample.fracture)*1.4))));
    splat0.push(w[0]!,w[1]!,w[2]!,w[3]!);
    splat1.push(w[4]!,w[5]!,w[6]!,w[7]!);
    positions.push(x,y,z);
    return positions.length / 3 - 1;
  };
  const face = (a:number,b:number,c:number) => { indices.push(a,b,c); };
  let previous: Column[] = [];
  for (let j=0; j<zs.length; j++) {
    const z = zs[j]!, row = xs.map(x => column(field,x,z));
    for (let i=0; i<row.length; i++) {
      const p=row[i]!, k=j*xs.length+i;
      if (!collisionOnly && s.waterEnabled) {
        const underground = p.cavity && p.cavity.roof>s.waterLevel;
        const height = p.cuts.length
          ? terrainSurface(field,b,p.x,z,underground ? (p.cavity!.floor+p.cavity!.roof)/2 : Infinity).height
          : underground ? Math.min(p.cavity!.floor,p.sample.height) : p.sample.height;
        waterPos.push(p.x,s.waterLevel,z);
        waterInfo.push(height,p.sample.water);
        if (i && j && ((!s.water2&&!s.world.enabled&&s.biome!=='desert') || wet(k) || wet(k-1) || wet(k-xs.length) || wet(k-xs.length-1))) waterIndices.push(k-xs.length-1,k-1,k-xs.length,k-xs.length,k-1,k);
      }
      if (i && j) polygonize(field,previous[i-1]!,previous[i]!,row[i-1]!,p,vertex,face);
    }
    previous = row;
    yield;
  }
  return { positions:new Float32Array(positions), normals:new Float32Array(normals), indices:new Uint32Array(indices),
    regionTint:new Uint8Array(regionTint),scorch:new Uint8Array(scorch),splat0:new Float32Array(splat0), splat1:new Float32Array(splat1), waterPos,waterInfo,waterIndices };
}
