import * as THREE from "three";
import { galleryTextures, readAnimatedTexture } from "./AnimatedTextureSettings";

const declaration = `
varying vec3 animatedPosition;
uniform float animatedTime;
uniform float animatedScale;
uniform float animatedSpin;
uniform int animatedKind;
float grain(vec3 p) { return fract(sin(dot(p, vec3(17.17, 83.71, 129.13))) * 43758.5453); }
float field(vec3 p) {
 vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
 return mix(mix(mix(grain(i),grain(i+vec3(1,0,0)),f.x),
 mix(grain(i+vec3(0,1,0)),grain(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(grain(i+vec3(0,0,1)),grain(i+vec3(1,0,1)),f.x),
 mix(grain(i+vec3(0,1,1)),grain(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float turbulence(vec3 p) {
 float n=0.0, a=0.5;
 for(int i=0;i<4;i++){n+=a*field(p);p=p*2.03+3.7;a*=0.5;}
 return n;
}
vec3 animatedColor(vec3 p) {
 float t=animatedTime;
 p*=animatedScale;
 float a=animatedSpin;
 p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz;
 float n=turbulence(p+vec3(0,t*0.22,0));
 if(animatedKind==0) {
   vec3 cell=floor(p), f=fract(p); float first=9.0, second=9.0;
   for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
     vec3 g=vec3(x,y,z), q=cell+g;
     vec3 o=0.5+0.4*sin(t+6.28*vec3(grain(q),grain(q+7.0),grain(q+19.0)));
     float d=length(g+o-f);
     second=min(second,max(first,d));first=min(first,d);
   }
   return mix(vec3(0.03,0.12,0.3),vec3(0.1,0.95,0.75),smoothstep(0.01,0.14,second-first));
 }
 if(animatedKind==1) {
   float cracks=1.0-smoothstep(0.03,0.14,abs(turbulence(p+2.0*n)-0.5));
   return mix(vec3(0.04,0.025,0.02),vec3(1.0,0.23,0.015),cracks);
 }
 if(animatedKind==2) return mix(vec3(0.07,0.12,0.18),vec3(0.9,0.92,0.85),0.5+0.5*sin(p.x*4.0+n*13.0));
 if(animatedKind==3) return mix(vec3(0.12,0.035,0.01),vec3(0.6,0.29,0.07),0.5+0.5*sin(length(p.xz)*9.0+n*8.0));
 if(animatedKind==4) {
   float v=sin(p.x+t)+sin(p.y*1.7-t)+sin(length(p)*2.0+t);
   return 0.5+0.5*cos(vec3(0,2,4)+v);
 }
 float arcs=pow(1.0-smoothstep(0.0,0.075,abs(n-0.5)),3.0);
 return mix(vec3(0.005,0.015,0.05),vec3(0.4,0.8,1.0),arcs);
}
`;
const states = new WeakMap<THREE.Material, any>();
export function installGalleryMaterial(material: THREE.Material, path: string | null) {
  const recipe = path ? readAnimatedTexture(path) : null;
  let state = states.get(material);
  if (!state && !recipe) return;
  if (!state) {
    const compile = material.onBeforeCompile;
    const render = material.onBeforeRender;
    const cacheKey = material.customProgramCacheKey.bind(material);
    state = { recipe: null, time: {value:0}, scale:{value:1}, spin:{value:0}, kind:{value:-1}, start:performance.now() };
    states.set(material, state);
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      Object.assign(shader.uniforms, {animatedTime:state.time, animatedScale:state.scale, animatedSpin:state.spin, animatedKind:state.kind});
      shader.vertexShader = "varying vec3 animatedPosition;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nanimatedPosition = position;");
      shader.fragmentShader = declaration + shader.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\nif(animatedKind >= 0) diffuseColor.rgb *= animatedColor(animatedPosition);");
    };
    const originalKey = cacheKey();
    material.customProgramCacheKey = () => originalKey + "-animated-gallery-v1";
    material.onBeforeRender = function(...args) {
      render.apply(this, args);
      if (state.recipe) {
        const elapsed = (performance.now()-state.start)/1000;
        state.time.value = elapsed*state.recipe.speed;
        state.spin.value = elapsed*state.recipe.spin;
      }
    };
  }
  state.recipe = recipe;
  state.start = performance.now();
  state.kind.value = recipe ? galleryTextures.indexOf(recipe.effect) : -1;
  state.scale.value = recipe?.scale ?? 1;
  material.needsUpdate = true;
}
