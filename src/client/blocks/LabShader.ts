import * as THREE from 'three';
import type { LabSettings } from './LabSettings';

// Keep Three's light loops, shadow maps, fog, color management and environment sampling.
// LabPBR 1.3 stores independent data in all eight channels, including both alphas.
export function labMaterial(
  flat: THREE.MeshLambertMaterial,
  normals: THREE.DataTexture,
  specular: THREE.DataTexture,
  settings: LabSettings,
) {
  const material = new THREE.MeshStandardMaterial({
    map: flat.map,
    normalMap: normals,
    vertexColors: true,
    transparent: flat.transparent,
    alphaTest: flat.alphaTest,
    depthWrite: flat.depthWrite,
    side: flat.side,
  });
  material.name = 'Bloques · LabPBR';
  const surface = new THREE.Vector4();
  const response = new THREE.Vector2();
  function configure(s: LabSettings) {
    surface.set(s.normal, s.depth, s.occlusion, s.reflection);
    response.set(s.emission, s.wetness);
  }
  configure(settings);
  material.onBeforeCompile = (shader, renderer) => {
    flat.onBeforeCompile(shader, renderer);
    shader.uniforms.labSurface = { value: surface };
    shader.uniforms.labResponse = { value: response };
    shader.uniforms.labSpec = { value: specular };
    shader.vertexShader =
      'attribute vec4 labRect; varying vec4 vLabRect;\n' +
      shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvLabRect = labRect;');
    shader.fragmentShader =
      declarations +
      shader.fragmentShader
        .replace('#include <map_fragment>', sampleSurface)
        .replace('#include <normal_fragment_maps>', shadeSurface)
        .replace('#include <lights_physical_fragment>', responseSetup)
        .replace('#include <aomap_fragment>', lighting);
  };
  return { material, configure };
}

const declarations = /* glsl */ `
varying vec4 vLabRect;
uniform sampler2D labSpec;
uniform vec4 labSurface; // normal strength, depth, ambient occlusion, reflections
uniform vec2 labResponse; // emission, wetness

vec3 labMetalF0(float id,vec3 base){
 // ((n-1)^2+k^2)/((n+1)^2+k^2) from the LabPBR conductor table, tinted by the albedo.
 vec3 f0=vec3(1.);
 if(id==230.) f0=vec3(.531,.512,.496);
 else if(id==231.) f0=vec3(.944,.776,.373);
 else if(id==232.) f0=vec3(.912,.914,.920);
 else if(id==233.) f0=vec3(.556,.555,.555);
 else if(id==234.) f0=vec3(.926,.721,.504);
 else if(id==235.) f0=vec3(.632,.626,.641);
 else if(id==236.) f0=vec3(.679,.642,.588);
 else if(id==237.) f0=vec3(.962,.949,.922);
 else return base;
 return f0*mix(vec3(1.),base,.55);
}
`;

const sampleSurface = /* glsl */ `
 // Use unshifted derivatives to orient the tangent frame, including mirrored and rotated faces.
 mat3 labFrame=getTangentFrame(-vViewPosition,normalize(vNormal),vNormalMapUv);
 vec3 labView=isOrthographic?vec3(0.,0.,1.):normalize(vViewPosition);
 vec3 labEye=labView*labFrame;
 vec2 labTexel=1./vec2(textureSize(normalMap,0));
 vec2 labScale=vLabRect.zw*labTexel;
 vec2 labMin=(vLabRect.xy+.5)*labTexel;
 vec2 labMax=(vLabRect.xy+vLabRect.zw-.5)*labTexel;
 vec2 labUV=clamp(vMapUv,labMin,labMax);
 // Fade relief when a texel is smaller than a pixel. Skip the height search at distance.
 float labDetail=1.-smoothstep(.85,4.,length(fwidth(vNormalMapUv)/labTexel));
 float labDepth=labSurface.y*.25*labDetail;
 float labZ=1.-texture2D(normalMap,labUV).a;
 if(labDepth>.0001 && labZ>.001){
   vec2 slope=labEye.xy/max(.25,labEye.z)*labScale*labDepth;
   // Bracket the first intersection and refine, even for very shallow Simplista heights.
   float lo=0.,hi=labZ;
   for(int i=1;i<=8;++i){
     float t=hi*float(i)*.125;
     float level=1.-texture2D(normalMap,clamp(labUV-slope*t,labMin,labMax)).a;
     if(t+.0001>=level){hi=t;break;}
     lo=t;
     if(i==8)hi=max(hi,level);
   }
   for(int i=0;i<3;++i){
     float mid=(lo+hi)*.5;
     if(mid>=1.-texture2D(normalMap,clamp(labUV-slope*mid,labMin,labMax)).a)hi=mid;
     else lo=mid;
   }
   labUV=clamp(labUV-hi*slope,labMin,labMax);
 }
 vec4 labN=texture2D(normalMap,labUV);
 vec4 labS=texture2D(labSpec,labUV);
 diffuseColor*=texture2D(map,labUV);
`;

const shadeSurface = /* glsl */ `
 // DirectX tangent Y points down. Blue is AO, so reconstruct the missing Z.
 vec2 labXY=clamp((labN.rg*255.-127.5)/127.5,-1.,1.)*vec2(1.,-1.);
 labXY*=step(vec2(.005),abs(labXY));
 float labNZ=sqrt(max(.0001,1.-dot(labXY,labXY)));
 normal=normalize(labFrame*vec3(labXY*labSurface.x*mix(.32,1.,labDetail),labNZ));
 float labCode=floor(labS.g*255.+.5);
 metalnessFactor=step(230.,labCode);
 float labPorosity=clamp(labS.b*255./64.,0.,1.);
 float labWet=labResponse.y*(1.-labPorosity);
 // Three's GGX BRDF squares perceptual roughness internally.
 roughnessFactor=max(.13,(1.-labS.r)*(1.-.84*labWet));
 float labEmission=labS.a>=.999?0.:labS.a*255./254.;
 totalEmissiveRadiance+=diffuseColor.rgb*labEmission*labResponse.x;
 diffuseColor.rgb*=1.-.25*labResponse.y*labPorosity*(1.-metalnessFactor);
`;

const responseSetup = /* glsl */ `
 #include <lights_physical_fragment>
 vec3 labF0=mix(vec3(labS.g),labMetalF0(labCode,diffuseColor.rgb),metalnessFactor);
 material.specularColorBlended=labF0;
 // Three uses separate metallic and dielectric terms for environment lighting.
 material.specularColor=mix(labF0,vec3(.04),metalnessFactor);
 material.diffuseColor=mix(diffuseColor.rgb,labF0,metalnessFactor);
 // Keep the block visible if the artist turns down reflections on a pure metal.
 material.diffuseContribution=diffuseColor.rgb*(1.-metalnessFactor*min(labSurface.w,1.));
`;

const lighting = /* glsl */ `
 float labAO=clamp(1.-(1.-labN.b)*labSurface.z,0.,1.);
 float labShadow=1.;
 #if NUM_DIR_LIGHTS > 0
   vec3 labLight=directionalLights[0].direction*labFrame;
   float labHeight=1.-labN.a;
   if(labLight.z>.02 && labDepth>.0001 && labHeight>.001){
     vec2 ray=labScale*labDepth*labLight.xy/max(.18,labLight.z);
     for(int i=1;i<=5;++i){
       float rise=labHeight*float(i)/5.;
       float sampleZ=1.-texture2D(normalMap,clamp(labUV+ray*rise,labMin,labMax)).a;
       labShadow=min(labShadow,1.-.65*smoothstep(.001,.022,labHeight-rise-sampleZ));
     }
   }
   // Soft transmitted sunlight on foliage (LabPBR blue values above 64).
   float labScatter=max(0.,(labS.b*255.-65.)/190.);
   reflectedLight.directDiffuse+=.12*labScatter*diffuseColor.rgb*directionalLights[0].color*max(-labLight.z,0.);
 #endif
 reflectedLight.indirectDiffuse*=labAO;
 reflectedLight.directDiffuse*=labShadow*mix(1.,labAO,.35);
 #ifndef USE_ENVMAP
   // Procedural skies don't supply a reflection probe. Approximate sky and ground
   // irradiance from the scene lights without changing the environment for other objects.
   vec3 labR=inverseTransformDirection(reflect(-labView,normal),viewMatrix);
   vec3 labSky=mix(vec3(.18,.15,.13),vec3(.65,.82,1.),smoothstep(-.18,.35,labR.y));
   vec3 labIrradiance=ambientLightColor;
   #if NUM_DIR_LIGHTS > 0
     labIrradiance+=.35*directionalLights[0].color;
   #endif
   vec3 labFresnel=labF0+(1.-labF0)*pow(1.-clamp(dot(labView,normal),0.,1.),5.);
   reflectedLight.indirectSpecular+=labSky*labIrradiance*labFresnel*(1.-.85*material.roughness);
 #endif
 reflectedLight.directSpecular*=labShadow*labSurface.w;
 reflectedLight.indirectSpecular*=labAO*labSurface.w;
`;
