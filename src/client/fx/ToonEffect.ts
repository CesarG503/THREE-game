import * as THREE from 'three';
import { Effect, EffectAttribute } from 'postprocessing';
export const toonDefaults={toneSteps:3,outlineWidth:1.5,outlineColor:'#151019',rimLight:0.2,hatching:0};
export function normalizeToon(raw:any={}) {
 const s={...toonDefaults};for(const k of ['toneSteps','outlineWidth','rimLight','hatching'] as const){const v=raw?.[k];s[k]=Number.isFinite(v)?Math.max(k==='toneSteps'?2:0,Math.min(k==='toneSteps'?12:k==='outlineWidth'?6:1,v)):s[k];}s.toneSteps=Math.round(s.toneSteps);s.outlineColor=/^#[\da-f]{6}$/i.test(raw?.outlineColor)?raw.outlineColor:s.outlineColor;return s;
}
export function createToon(normalTexture:THREE.Texture){
 const uniforms=new Map<string,THREE.Uniform>(Object.entries({...toonDefaults,outlineColor:new THREE.Color(toonDefaults.outlineColor),normalBuffer:normalTexture,amount:1}).map(([k,v])=>[k,new THREE.Uniform(v)]));
 const effect=new Effect('MapToon',`
 uniform sampler2D normalBuffer; uniform float toneSteps,outlineWidth,rimLight,hatching,amount;uniform vec3 outlineColor;
 void mainImage(const in vec4 inputColor,const in vec2 uv,out vec4 outputColor){
 vec3 n=texture2D(normalBuffer,uv).xyz*2.0-1.0;float depth=readDepth(uv);if(depth>=0.999999){outputColor=inputColor;return;}
 float edge=0.0;vec2 d=texelSize*outlineWidth;
 for(int i=0;i<4;i++){vec2 o=i==0?vec2(d.x,0.0):i==1?vec2(-d.x,0.0):i==2?vec2(0.0,d.y):vec2(0.0,-d.y);vec3 nn=texture2D(normalBuffer,uv+o).xyz*2.0-1.0;float dd=readDepth(uv+o);edge=max(edge,max(smoothstep(0.25,0.65,length(n-nn)),smoothstep(0.001,0.008,abs(depth-dd))));}
 float lum=max(dot(inputColor.rgb,vec3(0.2126,0.7152,0.0722)),0.001);float band=floor(clamp(lum,0.0,1.0)*toneSteps)/max(1.0,toneSteps-1.0);vec3 c=inputColor.rgb*(max(0.08,band)/lum);
 c+=rimLight*pow(1.0-abs(normalize(n).z),3.0)*0.3;
 float hatch=step(0.72,fract((uv.x/texelSize.x+uv.y/texelSize.y)/7.0));c*=1.0-hatching*hatch*(1.0-clamp(lum,0.0,1.0))*0.65;
 c=mix(c,outlineColor,outlineWidth>0.0?edge:0.0);outputColor=vec4(mix(inputColor.rgb,c,amount),inputColor.a);
 }`,{attributes:EffectAttribute.DEPTH|EffectAttribute.CONVOLUTION,uniforms});
 return {effect,set:(raw:any,strength:number)=>{const s=normalizeToon(raw);for(const [k,v]of Object.entries(s)){if(k==='outlineColor')uniforms.get(k)!.value.set(v);else uniforms.get(k)!.value=v;}uniforms.get('amount')!.value=strength;}};
}
