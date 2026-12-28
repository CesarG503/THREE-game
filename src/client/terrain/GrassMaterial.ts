import * as THREE from 'three';
import CustomShaderMaterial from 'three-custom-shader-material/vanilla';

/** Both LODs share roots and a deterministic seed. The CPU selects a vertex range per tile. */
export function createTerrainGrassMaterial() {
  return new CustomShaderMaterial({
    baseMaterial: THREE.MeshLambertMaterial,
    side: THREE.DoubleSide,
    uniforms: {
      uBiomeWind: { value:new THREE.Vector4(0,0,0,0) },
      uTime: { value: 0 }, uWindSpeed: { value: 0.8 }, uWindSize: { value: 2.5 }, uWindDisplacement: { value: 0.35 }, uUpBias: { value: 1.5 },
      uColorA: { value: new THREE.Color() }, uColorB: { value: new THREE.Color() }, uBaseDarkness: { value: 0.6 }, uColorSamples: { value: 2 },
      uHeight: { value: new THREE.Vector2() }, uWidth: { value: new THREE.Vector2() }, uClusterRadius: { value: 0.65 },
      uBlades: { value: 25 }, uGrowDuration: { value: 0.65 }, uFocus: { value: new THREE.Vector2() }, uRadius: { value: 15 }, uDetailDistance: { value: 22 },
    },
    vertexShader: `
      attribute vec4 aRoot;
      attribute vec4 aNormalSeed;
      attribute float aBorn;
      attribute vec2 aBlade;
      uniform vec4 uBiomeWind;
      uniform float uTime, uWindSpeed, uWindSize, uWindDisplacement, uUpBias;
      uniform float uBaseDarkness, uColorSamples, uClusterRadius, uBlades, uGrowDuration, uRadius, uDetailDistance;
      uniform vec3 uColorA, uColorB;
      uniform vec2 uHeight, uWidth, uFocus;
      varying vec3 vGrassColor;
      float hash(float n) { return fract(sin(n) * 43758.5453123); }
      float windPatch(vec2 pos) {
        vec2 f=fract(pos);
        f=f*f*(3.0-2.0*f);
        float i=dot(floor(pos),vec2(1.,157.));
        return mix(mix(hash(i),hash(i+1.0),f.x),mix(hash(i+157.0),hash(i+158.0),f.x),f.y);
      }
      void main() {
        float seed = aNormalSeed.w * 251.0 + aBlade.x * 17.731;
        float randomHeight = mix(uHeight.x,uHeight.y,hash(seed+1.0)) * (0.55+0.45*aRoot.w);
        vec3 terrainUp = normalize(aNormalSeed.xyz);
        vec3 tangent = normalize(cross(terrainUp,abs(terrainUp.y)<0.9?vec3(0,1,0):vec3(1,0,0)));
        vec3 bitangent = normalize(cross(terrainUp,tangent));
        float angle = hash(seed+3.0)*6.2831853;
        float spread = aBlade.x<0.5?0.0:sqrt(hash(seed+4.0))*uClusterRadius;
        vec3 root = aRoot.xyz + (tangent*cos(angle)+bitangent*sin(angle))*spread - terrainUp*0.028;
        vec3 world = (modelMatrix*vec4(root,1.0)).xyz;
        float range = length(world.xz-uFocus);
        float detailRange=max(range,length(cameraPosition-world)-12.);
        float detail = 1.0 - smoothstep(uDetailDistance*0.55,uDetailDistance,detailRange);
        float count = max(1.0, floor(mix(min(uBlades,5.0),uBlades,detail)*aRoot.w+0.5));
        float leaf = smoothstep(0.0,1.0,count-aBlade.x);
        float edge = 1.0-smoothstep(uRadius*0.72,uRadius,length(world.xz-uFocus));
        float grown = smoothstep(0.0,uGrowDuration,max(0.0,uTime-aBorn-hash(seed+7.0)*0.16));
        float growth = grown*edge*leaf;
        vec3 rawToCamera = cameraPosition - world;
        vec3 toCamera = rawToCamera / max(length(rawToCamera), 0.0001);
        vec3 refUp = abs(toCamera.y) > 0.995 ? vec3(0,0,1) : vec3(0,1,0);
        vec3 crossRight = cross(refUp, toCamera);
        vec3 right = length(crossRight) > 0.0001 ? normalize(crossRight) : vec3(1,0,0);
        vec3 up = normalize(cross(toCamera,right)+vec3(0,uUpBias,0));
        float width = mix(uWidth.x,uWidth.y,hash(seed+2.0))*(0.7+0.3*aRoot.w)*mix(2.05,1.0,detail);
        float wave = sin((world.x+world.z*0.7)/uWindSize + uTime*uWindSpeed*2.0);
        float wave2 = sin((world.z-world.x*0.4)/uWindSize*1.3-uTime*uWindSpeed*1.4);
        float k = mod(aBlade.y,5.0);
        float t = k == 1.0 ? 1.0 : (k >= 3.0 ? 0.54 : 0.0);
        float side = k == 0.0 || k == 3.0 ? -1.0 : 1.0;
        vec3 bend = vec3(cos(angle),0,sin(angle))*(0.24+hash(seed+7.0)*0.56)*randomHeight;
        if(uBiomeWind.w>0.5) {
          float speed=length(uBiomeWind.xy);
          vec2 dir=uBiomeWind.xy/max(0.01,speed);
          float time=uBiomeWind.z*uWindSpeed;
          // A changing direction must not multiply the absolute clock (phase jumps).
          vec2 patchPos=world.xz/uWindSize-vec2(0.53,0.37)*time;
          float gust=windPatch(patchPos)*0.70+0.65+0.2*sin(dot(world.xz,dir)*1.4-time*3.7);
          bend.xz += dir*gust*uWindDisplacement*speed/(5.0+speed);
        } else bend += vec3(wave,0,wave2)*uWindDisplacement*0.63;
        vec3 offset = up*randomHeight*t + bend*t*t + right*side*width*0.5*(1.0-t*t);
        csm_Position = root + offset*growth - terrainUp*(1.0-growth)*0.025;
        csm_Normal = normalize(terrainUp+0.35*bend);
        float choice = floor(hash(seed+5.0)*uColorSamples)/max(1.0,uColorSamples-1.0);
        float patches = 0.5+0.5*sin(world.x*0.75+wave2*0.16)*sin(world.z*1.14+world.x*0.32);
        float brightness = mix(1.0-uBaseDarkness,1.35,sqrt(t))*(0.82+0.32*aRoot.w);
        vGrassColor = mix(uColorA,uColorB,choice*0.38+patches*0.48)*brightness;
      }
    `,
    fragmentShader: `varying vec3 vGrassColor; void main() { csm_DiffuseColor = vec4(vGrassColor,1.0); }`,
  });
}
