import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { grassHash } from './GrassTileData';
import { terrainSurface } from './TerrainVolume';
import type { TerrainField } from './TerrainField';
import type { TerrainBounds } from './TerrainSettings';

type Kind = 'fir'|'tree'|'bush'|'stone'|'flowers';
type Instance = {x:number; y:number; z:number; size:number; angle:number; tint:THREE.Color};
const tau = Math.PI * 2;

/** Irregular, faceted rings used for broken ledges and drooping fir boughs. */
function rings(n:number, rows:number[][], seed:number) {
  const vertices:number[] = [], indices:number[] = [];
  for (let j=0; j<rows.length; j++) for (let i=0; i<n; i++) {
    const a=tau*i/n, k=j*n+i, next=j*n+(i+1)%n;
    const [radius=1,h=0,ragged=0] = rows[j]!;
    const r = radius * (0.78 + grassHash(i,0,seed)*0.42);
    const y = h + (grassHash(i,j,seed)-0.5)*0.13 - (i%2)*ragged;
    vertices.push(Math.cos(a)*r,y,Math.sin(a)*r);
    if (j) indices.push(k-n,k,next-n,next-n,k,next);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setIndex(indices);
  return geo;
}

function prototype(kind:Kind) {
  const parts: THREE.BufferGeometry[] = [];
  const add = (source:THREE.BufferGeometry, color:number, x:number,y:number,z:number, sx=1,sy=1,sz=1, tilt=0, spin=0) => {
    const g=source.index ? source.toNonIndexed() : source;
    g.deleteAttribute('uv');
    g.scale(sx,sy,sz).rotateZ(tilt).rotateY(spin).translate(x,y,z);
    g.computeVertexNormals();
    const p=g.getAttribute('position'), colors:number[]=[], tint=new THREE.Color(color);
    for(let i=0; i<p.count; i++) {
      const shade = (0.83 + 0.24 * grassHash(Math.floor(i/3),parts.length,7))
        * (kind==='flowers' ? 1 : 0.84+Math.min(0.33,Math.max(0,p.getY(i))*0.13));
      colors.push(tint.r*shade,tint.g*shade,tint.b*shade);
    }
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    parts.push(g);
  };
  if (kind==='fir' || kind==='tree') add(new THREE.CylinderGeometry(0.095,0.24,4.4,8),0x72492e,0,1.63,0);
  if (kind==='fir') {
    for(let i=0;i<7;i++) {
      const r = 1.63-i*0.16;
      add(rings(24,[[0,0],[1,0.05,0.46],[0.7,0.46,0.17],[0.15,1.43],[0,1.62]],18+i),
        [0x205641,0x28674a,0x31754f,0x327f53,0x479355,0x58a459,0x7db856][i]!,0,1.35+i*0.69,0,r,1,r,0,i*1.41);
    }
  } else if(kind==='tree' || kind==='bush') {
    const tree=kind==='tree', scale=tree ? 1 : 0.44;
    for(let i=0;i<12;i++) {
      const a=i*2.4, r=(i<7?1.27:0.66)*scale, h=(tree?3.02:0.46)+scale*(i*0.135+Math.sin(i*12)*0.25);
      if(tree&&i<7) add(new THREE.CylinderGeometry(0.075,0.128,2.1,6),0x855536,Math.cos(a)*0.59,2.44,Math.sin(a)*0.59,1,1,1,-0.76,-a);
      const leaf = tree ? [0x458736,0x65aa38,0x8dbe39] : [0x23643b,0x42883b,0x71a83c];
      add(new THREE.IcosahedronGeometry(1,1),leaf[Math.floor(i/4)]!,Math.cos(a)*r,h,Math.sin(a)*r,
        1.02*scale,0.8*scale,scale,0.3*Math.sin(i),a);
    }
  } else if(kind==='stone') {
    add(rings(8,[[0,-0.6],[1,-0.42],[1.02,0.37],[0.74,0.71],[0,0.77]],74),0xffffff,0,0,0,1.3,1.17,0.94,0.12);
  } else {
    for (let i=0;i<7;i++) {
      const a=i*2.4, x=Math.cos(a)*0.35, z=Math.sin(a)*0.35, h=0.38+0.15*Math.sin(i*5);
      add(new THREE.CylinderGeometry(0.006,0.011,h,3),0x5c9a38,x,h/2,z);
      for(let j=0;j<5;j++) {
        const angle=j*tau/5;
        add(new THREE.OctahedronGeometry(1),i%3===0?0xffbad0:0xfff9ee,x+0.045*Math.cos(angle),h,z+0.045*Math.sin(angle),
          0.05,0.024,0.032,0.3,-angle);
      }
      add(new THREE.OctahedronGeometry(0.037),0xffc226,x,h+0.02,z);
    }
  }
  const result = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  return result;
}

/** Decorative instances only. The density field and its collision mesh remain authoritative. */
export class ValleyFoliage {
  constructor(private stoneMaterial:THREE.Material) {}
  private material = new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.87,side:THREE.DoubleSide});
  private shapes = new Map<Kind,THREE.BufferGeometry>();
  build(field:TerrainField, bounds:TerrainBounds) {
    const out: THREE.InstancedMesh[] = [];
    const s = field.settings;
    if (!s.foliage || !s.valley) return out;
    const batches = new Map<Kind,Instance[]>();

    const gap = Math.max(2.2,s.chunkSize/25);
    for(let iz=Math.floor(bounds.minZ/gap);iz*gap<bounds.maxZ;iz++) for(let ix=Math.floor(bounds.minX/gap);ix*gap<bounds.maxX;ix++){
      const rand = (id:number)=>grassHash(ix,iz,s.seed+id);
      const x=(ix+rand(10))*gap, z=(iz+rand(11))*gap;
      if(x<bounds.minX||x>=bounds.maxX||z<bounds.minZ||z>=bounds.maxZ||Math.hypot(x,z)<3.2) continue;
      const lateral=Math.abs(x-field.trail(z));
      if(lateral<1.75)continue;
      const p=field.sample(x,z);
      const {height:y,dx,dz}=terrainSurface(field,bounds,x,z);
      if((s.waterEnabled&&p.water>0.1&&y<s.waterLevel+0.3)||(s.snowEnabled&&y>s.snowLine+s.snowBlend))continue;
      if(field.cutsAt(x,z).some(c=>Math.hypot(x-c.x,y-c.height,z-c.z)<c.radius+1.8))continue;
      const t=rand(4), slope=Math.hypot(dx,dz);
      let kind: Kind, size:number;
      if (slope>1.18 && t<0.43 && lateral>9 && lateral<26) {
        kind='stone'; size=1.05+rand(5)*1.44;
      } else if (slope<0.74 && field.grassDensity(x,z,slope,bounds,p)>0.24) {
        if (t<0.135 && lateral>4 && Math.hypot(x,z)>7) {
          kind = lateral>13 || rand(20)<0.51 ? 'fir' : 'tree';
          size = 0.74 + rand(5)*0.66;
        } else if(t<0.195 && lateral>3) { kind='bush'; size=0.6+rand(5)*0.75; }
        else if(t<0.24) { kind='stone'; size=0.23+rand(5)*0.55; }
        else if(t<0.45) { kind='flowers'; size=0.86+rand(5)*0.4; }
        else continue;
      } else continue;
      const tint = new THREE.Color(0xffffff).multiplyScalar(0.78+rand(7)*0.45);
      const sink = kind==='stone' && slope>1 ? 0.56*size/Math.max(1,slope) : 0;
      if(!batches.has(kind))batches.set(kind,[]);
      batches.get(kind)!.push({x:x+dx*sink,y:y-(kind==='bush'?0.22:0),z:z+dz*sink,size,angle:tau*rand(8),tint});
    }
    const obj=new THREE.Object3D();
    for(const [kind,items] of batches) {
      if(!this.shapes.has(kind))this.shapes.set(kind,prototype(kind));
      const mesh = new THREE.InstancedMesh(this.shapes.get(kind)!,kind==='stone'?this.stoneMaterial:this.material,items.length);
      items.forEach((item,i)=>{
        obj.position.set(item.x,item.y,item.z);
        obj.rotation.y=item.angle;
        obj.scale.setScalar(item.size);
        obj.updateMatrix();
        mesh.setMatrixAt(i,obj.matrix);
        mesh.setColorAt(i,item.tint);
      });
      mesh.name=kind;
      mesh.userData.ignorePlacementRaycast=true;
      mesh.raycast=()=>{};
      mesh.castShadow=kind!=='flowers';
      mesh.receiveShadow=true;
      out.push(mesh);
    }
    return out;
  }
  dispose(){
    for (const shape of this.shapes.values()) shape.dispose();
    this.shapes.clear();
    this.material.dispose();
  }
}
