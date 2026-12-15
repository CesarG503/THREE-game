import * as THREE from 'three';
import {Effect,EffectAttribute} from 'postprocessing';
export const chromaticDefaults={strength:1.5,centerX:0.5,centerY:0.5,scale:1.2,animated:false,speed:1};
export function normalizeChromatic(raw:any={}){
 const s={...chromaticDefaults};
 for(const [key,min,max] of [['strength',0,3],['centerX',-1,1],['centerY',-1,1],['scale',0.5,2],['speed',0,5]] as const)s[key]=Number.isFinite(raw?.[key])?Math.max(min,Math.min(max,raw[key])):s[key];
 s.animated=raw?.animated===true;return s;
}
export function createChromatic(){
 const uniforms=new Map<string,THREE.Uniform>([['caStrength',new THREE.Uniform(1.5)],['caCenter',new THREE.Uniform(new THREE.Vector2(.5,.5))],['caScale',new THREE.Uniform(1.2)],['caAnimated',new THREE.Uniform(0)],['caSpeed',new THREE.Uniform(1)],['caMix',new THREE.Uniform(1)]]);
 const effect=new Effect('ChromaticAberrationMap',`
 uniform float caStrength,caScale,caAnimated,caSpeed,caMix;uniform vec2 caCenter;
 void mainImage(const in vec4 inputColor,const in vec2 uv,out vec4 outputColor){
 float strength=caStrength*mix(1.0,0.65+0.35*sin(time*caSpeed),caAnimated);
 vec2 delta=uv-caCenter;vec2 shift=delta*strength*(0.02*caScale+0.01*length(delta));
 vec3 color=vec3(texture2D(inputBuffer,clamp(uv+shift,vec2(0.0),vec2(1.0))).r,inputColor.g,texture2D(inputBuffer,clamp(uv-shift,vec2(0.0),vec2(1.0))).b);
 outputColor=vec4(mix(inputColor.rgb,color,caMix),inputColor.a);
 }`,{attributes:EffectAttribute.CONVOLUTION,uniforms});
 return {effect,set:(raw:any,mix:number)=>{const s=normalizeChromatic(raw);uniforms.get('caCenter')!.value.set(s.centerX,s.centerY);for(const [key,value]of Object.entries({caStrength:s.strength,caScale:s.scale,caAnimated:s.animated?1:0,caSpeed:s.speed,caMix:mix}))uniforms.get(key)!.value=value;}};
}
