import {riftMask,riftStart,riftWidth} from '../../../server/shared/rift';
import { activeMix } from '../weather/BiomeManager';
import { WorldSampler, desertHeight } from './WorldBiomes';
import type { Region } from './WorldBiomes';
import { voxelHeight,applyLandscape } from './TerrainSettings';
import type { TerrainBounds, TerrainSettings, TerrainStroke } from './TerrainSettings';
export const TERRAIN_LAYERS = ['dirt', 'grass', 'rock', 'sand', 'gravel', 'mud', 'snow', 'vegetation'] as const;
import { lerp, smooth, perlin } from './TerrainNoise';
export { smooth, perlin } from './TerrainNoise';
import { biomeHeight, biomeWeights, caveSection, plot, riverX, riverWidth } from './BiomeProfiles';

export class TerrainField {
  private buckets = new Map<string, TerrainStroke[]>();
  private cuts = new Map<string, TerrainStroke[]>();
  private sampler?:WorldSampler;
  private hasCaves=false;
  private children=new Map<TerrainSettings,TerrainField>();
  constructor(public settings: TerrainSettings) {
    if(settings.world.enabled){
      const profiles=new Map<string,TerrainSettings>();
      for(const name of Object.keys(settings.world.weights)){
        const region=applyLandscape({...settings,strokes:[]},name);
        // One sea plane and one protected spawn, independent of the chosen presets.
        const shift=settings.waterLevel-region.waterLevel;
        region.baseHeight+=shift; region.snowLine+=shift;
        region.waterLevel=settings.waterLevel;
        region.waterEnabled &&= settings.waterEnabled;
        region.waterMode=settings.waterMode;
        region.spawnPlateau=0;
        if(region.biome==='caves')this.hasCaves=true;
        profiles.set(name,region);
        this.children.set(region,new TerrainField(region));
      }
      this.sampler=new WorldSampler(settings.world,settings.seed,profiles);
    }
    for (const stroke of settings.strokes) {
      const rectangular = stroke.tool === 'rect_flatten' || stroke.tool === 'ramp';
      const dig = stroke.tool === 'dig';
      const cell = dig ? 4 : 64;
      const extent = rectangular ? stroke.blend ?? 8 : stroke.radius + (dig ? Math.max(2*this.spacing,3) : 0);
      const buckets = dig ? this.cuts : this.buckets;
      const x2 = rectangular ? stroke.x2 ?? stroke.x : stroke.x, z2 = rectangular ? stroke.z2 ?? stroke.z : stroke.z;
      for (let x = Math.floor((Math.min(stroke.x,x2) - extent) / cell); x <= Math.floor((Math.max(stroke.x,x2) + extent) / cell); x++) {
        for (let z = Math.floor((Math.min(stroke.z,z2) - extent) / cell); z <= Math.floor((Math.max(stroke.z,z2) + extent) / cell); z++) {
          const key = `${x},${z}`;
          if (!buckets.has(key)) buckets.set(key, []);
          buckets.get(key)!.push(stroke);
        }
      }
    }
  }
  get spacing() { return this.settings.chunkSize / this.settings.resolution; }
  get verticalStep() { return voxelHeight(this.settings); }
  cutsAt(x: number, z: number) {
    return this.cuts.get(`${Math.floor(x / 4)},${Math.floor(z / 4)}`) ?? [];
  }
  regions(x:number,z:number) {
    return this.sampler?.at(x,z,this.buckets.get(Math.floor(x/64)+','+Math.floor(z/64)));
  }
  cavity(x:number,z:number,regions?:Region[]){
    if(!this.sampler)return caveSection(this.settings,x,z);
    if(!this.hasCaves)return null;
    regions??=this.regions(x,z)!;
    const r=regions.find(r=>r.profile.biome==='caves'&&r.weight>.35);
    if(!r)return null;
    const c=caveSection(r.profile,x,z);
    if(c)c.roof=lerp(c.floor,c.roof,smooth((r.weight-.35)/.55));
    return c;
  }
  // Positive inside solid ground. Subtract the union of the shovel's spheres.
  density(x: number, y: number, z: number, height = this.height(x, z), cuts = this.cutsAt(x,z), cavity = this.cavity(x,z)) {
    let value = height - y;
    if (cavity) value = Math.min(value, Math.max(cavity.floor-y, y-cavity.roof));
    for (const cut of cuts) {
      const d = Math.hypot(x - cut.x, y - cut.height, z - cut.z) - cut.radius;
      if (d < this.spacing * 2) value = Math.min(value, d);
    }
    return value;
  }
  trail(z: number) {
    const phase = this.settings.seed * 0.37;
    return 2.95 * (Math.sin(z * 0.114 + phase) - Math.sin(phase)) + 0.82 * Math.sin(z * 0.24);
  }
  base(x: number, z: number, regions=this.regions(x,z)): number {
    const s = this.settings;
    if(regions) {
      let h=0;
      for(const {profile,weight} of regions)h+=weight*this.children.get(profile)!.base(x,z);
      return s.spawnPlateau>0?lerp(s.spawnHeight,h,smooth((Math.hypot(x,z)/s.spawnPlateau-.45)/1.25)):h;
    }
    if (s.height === 0 && !s.spawnPlateau) return s.baseHeight;
    let sum = 0, weight = 0, amplitude = 1, frequency = 1, dx = 0, dz = 0;
    for (let i = 0; i < s.octaves; i++) {
      const [n, nx, nz] = perlin(x / s.scale * frequency + 19.3, z / s.scale * frequency - 7.1, s.seed + i * 101);
      const damping = 1 / (1 + s.erosion * (dx * dx + dz * dz));
      const value = lerp(n * 1.4, 1 - Math.abs(n) * 4, s.ridges);
      sum += value * amplitude * damping;
      weight += amplitude;
      dx += nx * amplitude; dz += nz * amplitude;
      amplitude *= s.persistence; frequency *= s.lacunarity;
    }
    let height = s.baseHeight + (0.5 + sum / weight * 0.5) * s.height;
    if(s.biome==='desert') height=desertHeight(s,x,z,sum/weight);
    else if (s.biome !== 'classic') height = biomeHeight(s,x,z,sum/weight);
    else if (s.valley) {
      // Cut a winding pass into the ridges. Offset shelves expose short rock faces.
      const lateral = Math.abs(x - this.trail(z));
      const noise = perlin(x / 13, z / 15, s.seed + 17)[0];
      const side = lateral + noise * 3.2 + 2.2 * Math.sin(z * 0.23 + (x < 0 ? 0 : 3));
      const wall = smooth((side - 12) / 1.65) * (0.145 + 0.029 * Math.sin(z * 0.29));
      const shelf = smooth((side - 23) / 2.1) * 0.095;
      const ridge = smooth((Math.hypot(lateral, z * 0.72) - 22) / 28);
      const floor = noise * 0.053 * smooth(lateral / 7) + 0.018 * Math.sin(z * 0.32)
        + 0.067 * smooth((lateral - 1) / 12) + 0.027 * Math.sin(z * 0.16);
      height = s.baseHeight + s.height * (floor + wall + shelf)
        + ridge * (height - s.baseHeight) * 0.94;
    }
    if (s.spawnPlateau > 0) {
      const classic=s.biome==='classic';
      const r=Math.hypot(x,z);
      const blend=classic ? 0.35 : s.biome==='caves'?0.64:1.48;
      height=lerp(s.spawnHeight,height,smooth((r-s.spawnPlateau*(classic?0.65:0.4))/(s.spawnPlateau*blend)));
    }
    return height;
  }
  sample(x: number, z: number) {
    const regions=this.regions(x,z);
    let height = this.base(x, z,regions), water = this.settings.waterMode === 'sea' ? 1 : 0;
    if(regions&&water)water=regions.reduce((sum,r)=>sum+(r.profile.waterEnabled?r.weight:0),0);
    const paint = { dirt: 0, grass: 0, rock: 0, sand: 0, gravel: 0, mud: 0, snow: 0, vegetation: 0 };
    let grassMask: number | null = null, fracture = 0, ridge=0;
    for (const stroke of this.buckets.get(`${Math.floor(x / 64)},${Math.floor(z / 64)}`) || []) {
      if(stroke.fracture){
        const force=riftMask(stroke.fracture,x,z);
        if(force>0){
          fracture=Math.max(fracture,stroke.strength*force);
          paint.rock=1; grassMask=0;
          if(stroke.fracture.cascade)water=0;
        }else{
          // Lift the lips without ever filling an older cut. All samples are world anchored.
          const c=stroke.fracture;
          const d=(x-c.x)*c.dx+(z-c.z)*c.dz-riftStart;
          if(d>0&&d<c.length){
            const side=(z-c.z)*c.dx-(x-c.x)*c.dz;
            const k=Math.abs(side)-riftWidth(c,d);
            if(k>0&&k<5){
              const rim=smooth(k/1.35)*smooth((5-k)/3.65)*smooth(Math.min(d,c.length-d)/4);
              const lift=rim*Math.min(2,c.depth*.18)*(.76+.2*Math.sin(d*1.23+side)+.14*Math.sin(x*3+z));
              ridge=Math.max(ridge,lift);
              paint.rock=Math.max(paint.rock,rim);
              if(rim>.45)grassMask=0;
            }
          }
        }
        continue;
      }
      if (stroke.tool === 'rect_flatten' || stroke.tool === 'ramp') {
        const x2=stroke.x2??stroke.x,z2=stroke.z2??stroke.z;
        const dx=Math.max(Math.min(stroke.x,x2)-x,0,x-Math.max(stroke.x,x2));
        const dz=Math.max(Math.min(stroke.z,z2)-z,0,z-Math.max(stroke.z,z2));
        const weight=1-smooth(Math.hypot(dx,dz)/(stroke.blend??8));
        let target=stroke.height;
        if(stroke.tool==='ramp') {
          const vx=x2-stroke.x,vz=z2-stroke.z;
          const t=Math.max(0,Math.min(1,((x-stroke.x)*vx+(z-stroke.z)*vz)/Math.max(0.0001,vx*vx+vz*vz)));
          target=lerp(target,stroke.endHeight??target,t);
        }
        height=lerp(height,target,weight);
        continue;
      }
      const distance = Math.hypot(x - stroke.x, z - stroke.z) / stroke.radius;
      if (distance >= 1) continue;
      const falloff = smooth(1 - distance), influence = falloff * Math.min(1, stroke.strength / 10);
      switch (stroke.tool) {
        case 'mountain': height += stroke.strength * falloff * falloff; break;
        case 'lake':
          height=lerp(height,Math.min(height,stroke.height-Math.max(0.1,stroke.strength)),1-smooth((distance-0.55)/0.45));
          water=Math.max(water,falloff); grassMask=lerp(grassMask??1,0,falloff); break;
        case 'raise': height += falloff * stroke.strength; break;
        case 'lower': height -= falloff * stroke.strength; break;
        case 'flatten': height = lerp(height, stroke.height, influence); break;
        case 'water': water = lerp(water, 1, influence); break;
        case 'dry': water = lerp(water, 0, influence); break;
        case 'no_grass':
          grassMask = lerp(grassMask ?? 1, 0, influence);
          break;
        case 'dirt': case 'grass': case 'rock': case 'sand': case 'gravel':
        case 'mud': case 'snow': case 'vegetation': case 'natural': {
          for (const layer of TERRAIN_LAYERS) {
            paint[layer] = lerp(paint[layer], stroke.tool === layer ? 1 : 0, influence);
          }
          if (stroke.tool === 'natural') {
            if (influence > 0.35) grassMask = null;
          } else {
            const lush = stroke.tool === 'grass' || stroke.tool === 'vegetation';
            grassMask = lerp(grassMask ?? 0.5, lush ? 1 : 0, influence);
          }
          break;
        }
      }
    }
    const s=this.settings;
    let path=0;
    if(!regions && (s.biome==='fields' || (s.valley && s.biome==='classic'))) {
      const center=s.biome==='fields' ? Math.min(this.trail(z),riverX(s,z)-riverWidth(s)*1.55-1.8) : this.trail(z);
      path=1-smooth((Math.abs(x-center)-0.69-0.19*Math.sin(z*0.81))/1.04);
    }
    if(regions)for(const {profile,weight} of regions){
      if(profile.biome==='fields'||profile.valley) {
        const center=profile.biome==='fields'?Math.min(this.trail(z),riverX(profile,z)-riverWidth(profile)*1.55-1.8):this.trail(z);
        path+=weight*(1-smooth((Math.abs(x-center)-.69-.19*Math.sin(z*.81))/1.04));
      }
    }
    if(!fracture)fracture=-ridge;
    return { height:height-fracture, water, ...paint, grassMask, path, regions, fracture };
  }

  /** Same normalized splat weights for the mesh, painting preview and plant distribution. */
  weights(x: number, y: number, z: number, slope: number, p = this.sample(x,z), exposed = 0):number[] {
    if(this.sampler&&p.regions) {
      const result=Array(8).fill(0);
      for(const {profile,weight} of p.regions){
        const a=this.children.get(profile)!.weights(x,y,z,slope,p,exposed);
        for(let i=0;i<8;i++)result[i]+=a[i]!*weight;
      }
      return result;
    }
    const s = this.settings;
    const n = perlin(x / 6, z / 6, s.seed + 812)[0];
    const moisture = smooth(0.45 + perlin(x / 12, z / 12, s.seed + 73)[0] * 1.65);
    const rock = smooth((slope / s.rockSlope - 0.54 + n * 0.3) / 0.56);
    const shore = s.waterEnabled ? p.water * (1 - smooth((y - s.waterLevel) / s.shoreWidth + n * 0.3)) : 0;
    const snow = s.snowEnabled ? smooth((y - s.snowLine) / s.snowBlend + n * 0.55)
      * (1 - smooth((slope / Math.max(0.001, s.snowSlope) - 0.55) / 0.45)) : 0;
    const path = p.path, gravel = 0.17 + 0.6 * smooth(n * 1.5 + 0.36);
    const grass = (1 - path) * (1 - rock) * (1 - shore);
    const undergrowth = moisture * 0.51;
    const dirt = smooth(n * 2.5 - 0.26) * 0.51;
    const bank = (1 - rock) * shore;
    const track = (1 - rock) * (1 - shore) * path;
    const a = biomeWeights(s,x,z,[
      grass * dirt + track * (1 - gravel), grass * (1 - dirt) * (1 - undergrowth),
      rock * rock, bank * (1 - moisture), track * gravel + rock * (1 - rock),
      bank * moisture, 0, grass * (1 - dirt) * undergrowth,
    ], rock, shore, moisture, n);
    const manual = TERRAIN_LAYERS.reduce((v,k) => v + p[k], 0);
    const wet = s.waterEnabled ? p.water * (1 - smooth((y - s.waterLevel) / 0.8)) : 0;
    for (let i = 0; i < a.length; i++) {
      const natural = i === 6 ? snow : a[i]! * (1 - snow);
      const cut = i === 0 ? (1 - wet) * 0.8 : i === 2 ? 0.2 : i === 5 ? wet * 0.8 : 0;
      a[i] = lerp(natural * (1 - manual) + p[TERRAIN_LAYERS[i]!], cut, exposed);
    }
    return a;
  }
  grassDensity(
    x: number,
    z: number,
    slope: number,
    bounds: TerrainBounds | null,
    cachedSample?: ReturnType<TerrainField['sample']>
  ): number {
    const s = this.settings;
    if (!s.grassEnabled) return 0;
    const p = cachedSample ?? this.sample(x, z);
    if(p.fracture>0)return 0;

    if(this.sampler&&p.regions){
      let density=0;
      for(const {profile,weight} of p.regions){
        density+=weight*this.children.get(profile)!.grassDensity(x,z,slope,bounds,p);
      }
      return density;
    }

    // Underwater never grows grass (unless dried)
    if (s.waterEnabled && p.water > 0.25 && p.height < s.waterLevel + 0.05) return 0;

    // 1. Shoreline fade: sparse near water, gradually denser inland
    let shoreFactor = 1;
    if (s.waterEnabled && p.water > 0.05) {
      const aboveWater = p.height - (s.waterLevel + s.grassShoreMargin);
      shoreFactor = lerp(1, smooth(aboveWater / Math.max(0.1, s.grassShoreFade)), p.water);
    }

    // 2. Slope fade: sparse on steep hills, none on cliffs
    const slopeStart = Math.max(0, s.grassSlopeMax - s.grassSlopeFade);
    const slopeFactor = 1 - smooth((slope - slopeStart) / Math.max(0.05, s.grassSlopeFade));

    // 3. Snow/altitude fade: sparse near snow line, none in snow
    let snowFactor = 1;
    if (s.snowEnabled) {
      snowFactor = 1 - smooth((p.height - (s.snowLine - s.grassSnowFade)) / Math.max(0.1, s.grassSnowFade));
    }

    // 4. Map border fade: natural tapering at finite terrain edges
    let edgeFactor = 1;
    if (bounds && s.grassEdgeFade > 0) {
      const edgeDist = Math.min(x - bounds.minX, bounds.maxX - x, z - bounds.minZ, bounds.maxZ - z);
      edgeFactor = smooth(edgeDist / s.grassEdgeFade);
    }

    // 5. Procedural Perlin patchiness: natural clearings and lush meadows
    let patchFactor = 1;
    if (s.grassPatchContrast > 0.01) {
      const n = perlin(x / Math.max(1, s.grassPatchScale) + 41.7, z / Math.max(1, s.grassPatchScale) - 13.2, s.seed + 777)[0];
      const rawPatch = smooth((n + 0.35 - s.grassPatchContrast * 0.35) / Math.max(0.15, 0.75 - s.grassPatchContrast * 0.35));
      patchFactor = lerp(1, rawPatch, s.grassPatchContrast);
    }

    let density = shoreFactor * slopeFactor * snowFactor * edgeFactor * patchFactor;
    if (s.biome==='fields') density *= 1-plot(s,x,z);
    if (s.biome==='mesas') density *= 0.14;
    if (s.biome==='temperate') density *= 0.58;
    if (p.grassMask !== null) {
      density = p.grassMask > 0.5 ? Math.max(density, p.grassMask) : Math.min(density, p.grassMask);
    }
    if (this.cutsAt(x,z).some(c => Math.hypot(x-c.x,p.height-c.height,z-c.z) < c.radius + s.grassClusterRadius)) return 0;
    const mix=activeMix(s);
    if(mix?.enabled) density*=mix.grass/100;
    return Math.max(0, Math.min(1, density * (1 - p.path * (1 - p.grass - p.vegetation))));
  }
  height(x: number, z: number) { return this.buckets.size ? this.sample(x,z).height : this.base(x,z); }
}
