import * as THREE from 'three';
export const subsurfaceDefaults={enabled:false,strength:0.7,thickness:0.5,power:3,color:'#ffb080'};
export function normalizeSubsurface(raw:any={}){const s={...subsurfaceDefaults,enabled:raw?.enabled===true};for(const k of ['strength','thickness','power'] as const)s[k]=Number.isFinite(raw?.[k])?Math.max(k==='power'?1:0,Math.min(k==='power'?16:k==='strength'?3:1,raw[k])):s[k];s.color=/^#[\da-f]{6}$/i.test(raw?.color)?raw.color:s.color;return s;}
const states=new WeakMap<THREE.Material,any>();
const owned=new WeakMap<THREE.Object3D,any>();
export function updateSubsurface(scene:THREE.Scene){
 scene.traverseVisible((object:any)=>{
  if(!object.isMesh)return;let owner=object;while(owner&&!owner.userData?.textureSettings?.subsurface)owner=owner.parent;
  const config=normalizeSubsurface(owner?.userData.textureSettings.subsurface);
  if(!config.enabled&&!([object.material].flat().some((m:any)=>states.has(m))))return;
  if(config.enabled&&owned.get(object)!==object.material){object.material=Array.isArray(object.material)?object.material.map((m:any)=>{const c=m.clone();c.onBeforeCompile=m.onBeforeCompile;c.customProgramCacheKey=m.customProgramCacheKey;return c;}):(()=>{const m=object.material,c=m.clone();c.onBeforeCompile=m.onBeforeCompile;c.customProgramCacheKey=m.customProgramCacheKey;return c;})();owned.set(object,object.material);}
  for(const material of [object.material].flat()){
   if(!material?.isMeshStandardMaterial&&!material?.isMeshPhongMaterial)continue;
   let state=states.get(material);
   if(!state||material.onBeforeCompile!==state.hook){
    const previous=material.onBeforeCompile,cache=material.customProgramCacheKey.bind(material);
    const uniforms={sssStrength:new THREE.Uniform(0),sssThickness:new THREE.Uniform(0.5),sssPower:new THREE.Uniform(3),sssColor:new THREE.Uniform(new THREE.Color())};
    const hook=(shader:any,renderer:any)=>{previous.call(material,shader,renderer);Object.assign(shader.uniforms,uniforms);shader.fragmentShader='uniform float sssStrength,sssThickness,sssPower;uniform vec3 sssColor;\n'+shader.fragmentShader;shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      for(int sssI=0;sssI<NUM_DIR_LIGHTS;sssI++) {
       float back=max(0.0,dot(-normal,directionalLights[sssI].direction));
       float forward=pow(max(0.0,dot(normalize(vViewPosition),-directionalLights[sssI].direction)),sssPower);
       reflectedLight.indirectDiffuse+=sssColor*diffuseColor.rgb*directionalLights[sssI].color*sssStrength*(1.0-sssThickness)*(back*0.6+forward*0.4);
      }
      #endif`);};
    material.onBeforeCompile=hook;material.customProgramCacheKey=()=>cache()+'|subsurface-v1';material.needsUpdate=true;state={hook,uniforms};states.set(material,state);
   }
   state.uniforms.sssStrength.value=config.enabled?config.strength:0;state.uniforms.sssThickness.value=config.thickness;state.uniforms.sssPower.value=config.power;state.uniforms.sssColor.value.set(config.color);
  }
 });
}
