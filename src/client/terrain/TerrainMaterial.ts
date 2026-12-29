import { surfaceWeather, wetGround } from '../weather/SurfaceWeather';
import * as THREE from 'three';
import { TERRAIN_LAYERS } from './TerrainField';
import type { TerrainSettings } from './TerrainSettings';

const SIZE = 512;

// Each profile still occupies eight array slices. Aliases share the base material assets.
export function terrainMaps(s:TerrainSettings) {
  const maps:string[]=[...TERRAIN_LAYERS];
  switch(s.world.enabled?'desert':s.biome) {
    case 'desert': maps[0]='dry';maps[2]='cliff';maps[3]='dune';maps[4]='scree';break;
    case 'jungle':
    case 'wetlands': maps[0]='track';maps[4]='scree';break;
    case 'savanna': maps[0]='dry';maps[2]='cliff';break;
    case 'fields': maps[0]='track';maps[7]='grass';break;
    case 'coast': maps[2]='cliff';maps[3]='dune';break;
    case 'caves': maps[2]='cliff';maps[4]='scree';break;
    case 'mesas': maps[0]='dry';maps[2]='cliff';maps[4]='scree';break;
    case 'temperate': maps[0]='vegetation';maps[7]='track';break;
    case 'volcanic': maps[0]='dry';maps[2]='scree';maps[4]='cliff';break;
  }
  return maps;
}
function texture(data: Uint8Array, size: number, color: boolean) {
  const tex = new THREE.DataArrayTexture(data, size, size, TERRAIN_LAYERS.length);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  if (color) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const fragment = /* glsl */ `
  varying float vScorch;
  uniform highp sampler2DArray terrainAlbedo;
  uniform highp sampler2DArray terrainSurface;
  uniform vec3 terrainTint[8];
  uniform float basalt, sandstone, landSeed;
  varying vec4 vRegionTint;
  // Distance between the two nearest cell sites traces fissures in cooled lava.
  float lava(vec3 p) {
    vec2 uv = p.xz * 0.58 + vec2(landSeed, 0.18*p.y);
    uv += 0.19*sin(uv.yx*4.1)+0.051*cos(uv*14.0);
    vec2 cell=floor(uv), f=fract(uv);
    vec2 best=vec2(9.0);
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++) {
      vec2 offset=vec2(float(i),float(j));
      vec2 site=cell+offset;
      vec2 hash=fract(sin(vec2(dot(site,vec2(127.1,311.7)),dot(site,vec2(269.5,183.3))))*43758.54);
      float d=length(offset+hash-f);
      if(d<best.x) best=vec2(d,best.x);
      else best.y=min(best.y,d);
    }
    float vein=sin(0.29*p.x+sin(p.z*0.48)+landSeed)+cos(p.z*0.27-p.x*0.13);
    float heat=smoothstep(-0.24,1.17,vein);
    float crack=1.0-smoothstep(0.005,0.022+0.052*heat,best.y-best.x);
    return crack*(0.04+heat);
  }
  varying vec3 vLandPosition, vLandNormal;
  varying vec4 vSplat0, vSplat1;
  const float tileSize[8] = float[](2.8, 4.5, 6.0, 3.8, 2.0, 1.9, 5.0, 2.6);
  struct Ground { vec3 color; vec3 detail; float rough; float ao; };
  // Use explicit gradients in non-uniform branches. Skip inactive layers and
  // axes without sacrificing mip selection at the boundaries.
  void addPlane(inout Ground g, int layer, float w, vec2 uv, vec2 dx, vec2 dy, vec3 u, vec3 v) {
    if (w < 0.001) return;
    vec3 coord = vec3(uv, float(layer));
    vec4 base = textureGrad(terrainAlbedo,coord,dx,dy);
    vec3 packN = textureGrad(terrainSurface,coord,dx,dy).rgb;
    vec2 tangent = packN.rg * 2.0 - 1.0;
    #ifdef WORLD_BIOMES
      vec3 tint=vRegionTint.a<0.?terrainTint[layer]:vRegionTint.rgb;
    #else
      vec3 tint=terrainTint[layer];
    #endif
    g.color += w * tint * clamp(base.rgb / 0.4564,vec3(0.32),vec3(2.0));
    g.detail += w * (u * tangent.x - v * tangent.y);
    g.rough += w * packN.b;
    g.ao += w * base.a;
  }
  Ground terrainBlend() {
    vec3 p = vLandPosition;
    vec3 axis = pow(abs(normalize(vLandNormal)),vec3(5.0));
    axis /= dot(axis,vec3(1.0));
    vec3 dx = dFdx(p), dy = dFdy(p);
    const vec3 X = vec3(1,0,0), Y = vec3(0,1,0), Z = vec3(0,0,1);
    Ground g = Ground(vec3(0.0),vec3(0.0),0.0,0.0);
    // Break up regular grid transitions with local surface detail.
    float grain = textureGrad(terrainAlbedo,vec3(p.xz*0.37,0.0),dx.xz*0.37,dy.xz*0.37).r - 0.45;
    vec4 a = max(vec4(0.0),vSplat0 * (1.0 + grain * vec4(1.6,-1.8,0.7,1.1)));
    vec4 b = max(vec4(0.0),vSplat1 * (1.0 + grain * vec4(-1.4,1.3,-0.9,1.4)));
    float total = max(0.001,dot(a+b,vec4(1.0)));
    for (int i=0; i<8; i++) {
      float w = (i < 4 ? a[i] : b[i-4]) / total;
      if (w < 0.002) continue;
      float f = 1.0 / tileSize[i];
      addPlane(g,i,w*axis.y,p.xz*f,dx.xz*f,dy.xz*f,X,Z);
      addPlane(g,i,w*axis.z,vec2(p.x,-p.y)*f,vec2(dx.x,-dx.y)*f,vec2(dy.x,-dy.y)*f,X,-Y);
      addPlane(g,i,w*axis.x,vec2(p.z,-p.y)*f,vec2(dx.z,-dx.y)*f,vec2(dy.z,-dy.y)*f,Z,-Y);
    }
    float patches = sin(p.x*0.52 + sin(p.z*0.36))*sin(p.z*0.69-p.x*0.28);
    g.color *= (0.96 + 0.12*patches) * mix(0.81,1.0,g.ao);
    g.color=mix(g.color, g.color*vec3(.26,.17,.14)+vec3(.022,.011,.008)*(1.+grain),vScorch);
    // Fine wind ridges disappear smoothly below pixel resolution.
    if(a.w>.015){
      float wind=p.x*.84+p.z*.54;
      float bend=sin(.65*p.z+.3*p.x)+.5*sin(.81*p.x-.42*p.z);
      float phase=wind*29.+bend*3.+grain*.8;
      float closeUp=1.-smoothstep(.035,.145,max(length(dx),length(dy)));
      float ripple=sin(phase)*closeUp*a.w/total;
      g.detail+=vec3(.84,0.,.54)*(.18*ripple);
      g.color*=1.+.07*ripple;
    }
    if (sandstone>0.5) {
      float strata=sin(p.y*2.64+patches*0.65+grain*0.8);
      g.color *= 1.0+0.16*strata*vSplat0.z;
    }
    return g;
  }
`;

export class TerrainMaterial extends THREE.MeshStandardMaterial {
  private albedo = { value: texture(new Uint8Array(TERRAIN_LAYERS.flatMap(() => [180,180,180,255])),1,true) };
  private surface = { value: texture(new Uint8Array(TERRAIN_LAYERS.flatMap(() => [128,128,220,255])),1,false) };
  private tint = { value: TERRAIN_LAYERS.map(() => new THREE.Color()) };
  private basalt = {value:0};
  private sandstone = {value:0};
  private landSeed = {value:0};
  private loaded = '';
  private released = false;

  constructor(precipitation = {value:new THREE.Vector4()}) {
    super();
    this.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { precipitation,terrainAlbedo:this.albedo, terrainSurface:this.surface, terrainTint:this.tint, basalt:this.basalt, sandstone:this.sandstone, landSeed:this.landSeed });
      shader.vertexShader = `
        attribute vec4 splat0, splat1;
        attribute float riftScorch; varying float vScorch;
        varying vec4 vRegionTint;
        #ifdef WORLD_BIOMES
          attribute vec4 regionTint;
        #endif
        varying vec4 vSplat0, vSplat1;
        varying vec3 vLandPosition, vLandNormal;
      ` + shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vRegionTint=vec4(-1.); vScorch=riftScorch;
        #if defined(WORLD_BIOMES) && !defined(USE_INSTANCING)
          vRegionTint=regionTint;
        #endif
        #ifdef USE_INSTANCING
          vScorch=0.;
          vSplat0 = vec4(0,0,1,0); vSplat1 = vec4(0);
          vLandPosition = (instanceMatrix*vec4(position,1.0)).xyz;
          vLandNormal = normalize(mat3(instanceMatrix)*normal);
        #else
          vSplat0 = splat0; vSplat1 = splat1;
          vLandPosition = position; vLandNormal = normal;
        #endif`);
      shader.fragmentShader = surfaceWeather + fragment + shader.fragmentShader
        .replace('#include <color_fragment>', wetGround)
        .replace('#include <emissivemap_fragment>', `
          float volcano=max(basalt,vRegionTint.a);
          if (volcano>.005) {
            float heat = volcano*lava(vLandPosition) * clamp(vSplat0.x+vSplat0.z+vSplat1.x,0.0,1.0);
            totalEmissiveRadiance += vec3(3.8*heat,0.52*heat*heat,0.032*heat);
          }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(groundSample.rough, 0.09, 1.0);')
        .replace('#include <normal_fragment_maps>', `
          vec3 perturb = mat3(viewMatrix) * groundSample.detail;
          normal = normalize(normal + (perturb - normal*dot(normal,perturb))*0.84);`)
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= mix(0.55,1.0,groundSample.ao);');
    };
  }

  configure(s: TerrainSettings) {
    if(Boolean(this.defines.WORLD_BIOMES)!==s.world.enabled){
      if(s.world.enabled)this.defines.WORLD_BIOMES=1;
      else delete this.defines.WORLD_BIOMES;
      this.needsUpdate=true;
    }
    TERRAIN_LAYERS.forEach((key,i) => this.tint.value[i]!.set(s[`${key}Color`]));
    this.basalt.value=Number(!s.world.enabled&&s.biome==='volcanic');
    this.sandstone.value=Number(!s.world.enabled&&s.biome==='mesas');
    this.landSeed.value=(s.seed%101)*0.39;
    const maps=terrainMaps(s), key=maps.join(',');
    if (!s.enabled || key===this.loaded || typeof document === 'undefined') return;
    this.loaded=key;
    void this.load(maps,key).catch(error => {
      if(key!==this.loaded) return;
      this.loaded='';
      console.warn('No se pudieron cargar los materiales del terreno. Se mantienen los colores de bioma.',error);
    });
  }

  private async load(maps:string[],signature:string) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const ctx = canvas.getContext('2d',{willReadFrequently:true})!;
    const stride = SIZE*SIZE*4;
    const loader = new THREE.ImageLoader();
    const read = async (name: string) => {
      const data = new Uint8Array(TERRAIN_LAYERS.length * stride);
      await Promise.all(maps.map(async (key,i) => {
        const image = await loader.loadAsync(`/assets/textures/terrain/${key}-${name}.webp`);
        ctx.clearRect(0,0,SIZE,SIZE);
        ctx.drawImage(image,0,0,SIZE,SIZE);
        data.set(ctx.getImageData(0,0,SIZE,SIZE).data,i*stride);
      }));
      return data;
    };
    const [color,normals] = await Promise.all([read('color-ao'),read('normal-roughness')]);
    if (this.released || this.loaded!==signature) return;
    this.albedo.value.dispose(); this.surface.value.dispose();
    this.albedo.value = texture(color,SIZE,true);
    this.surface.value = texture(normals,SIZE,false);
  }

  override dispose() {
    this.released = true;
    this.albedo.value.dispose(); this.surface.value.dispose();
    super.dispose();
  }
}
