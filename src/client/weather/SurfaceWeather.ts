// x wetness, y snow, z wind strength, w phase. World-space rings keep shores
// continuous across adjacent terrain sectors and Water2 reflection passes.
export const surfaceWeather = /* glsl */ `
  uniform vec4 precipitation;
  float dropRing(vec2 pos) {
    vec2 p=pos*2.15;
    vec2 id=floor(p);
    float r=fract(sin(dot(id,vec2(24.67,73.38)))*7312.1);
    float phase=fract(precipitation.w*1.86+r*21.);
    float d=length(fract(p)-.5+(vec2(r,fract(r*87.))-.5)*.24);
    float wave=abs(d-.35*phase);
    return (1.-smoothstep(.008,.043,wave))*(1.-phase);
  }
`;
export const wetGround = /* glsl */ `
  Ground groundSample = terrainBlend();
  float pool=0.;
  float upness=max(0.,normalize(vLandNormal).y);
  if(precipitation.x>0.001) {
    vec2 p=vLandPosition.xz;
    float pockets=sin(p.x*1.6+sin(p.y*2.2))*.32+sin(p.y*2.7+p.x*.62)*.21+groundSample.ao*.37;
    pool=smoothstep(.51,.61,pockets)*smoothstep(.974,.999,upness)*precipitation.x;
    groundSample.color*=1.-precipitation.x*.29;
    groundSample.rough=mix(groundSample.rough,.25,.6*precipitation.x);
    if(pool>.001){
      float ring=dropRing(p);
      float gaze=1.-max(0.,normalize(cameraPosition-vLandPosition).y);
      groundSample.color=mix(groundSample.color,vec3(.17,.285,.37)*(.52+gaze)+.33*ring,pool);
      groundSample.detail*=1.-pool*.91;
      groundSample.rough=mix(groundSample.rough,.09,pool);
    }
  }
  groundSample.color=mix(groundSample.color,vec3(.77,.86,.94),precipitation.y*smoothstep(.45,.94,upness));
  diffuseColor.rgb *= groundSample.color;
  #include <color_fragment>
`;
