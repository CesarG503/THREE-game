// Project noise onto a high cloud deck. The same field veils the sun and
// receives warmer light on the side facing it at twilight.
export const cloudFunctions = /* glsl */ `
  uniform float aridity;
  uniform vec4 climateSky; // enabled, cover, optical thickness, lightning
  uniform vec4 climateAir; // drift XZ, suspended sand, ash
  float skyHash(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float skyNoise(vec2 p){
    vec2 c=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(skyHash(c),skyHash(c+vec2(1,0)),f.x),
               mix(skyHash(c+vec2(0,1)),skyHash(c+1.),f.x),f.y);
  }
  float deck(vec2 p) {
    float total=0., weight=.52;
    for(int i=0;i<5;i++){
      total+=weight*skyNoise(p);
      p=mat2(1.61,1.27,-1.27,1.61)*p+17.;
      weight*=.49;
    }
    return total;
  }
`;
export const cloudLayer = /* glsl */ `
  if(climateSky.x>.001) {
    vec4 originalSky=gl_FragColor;
    float day = smoothstep(-.155,.13,vSunDirection.y);
    float sunset = (1.-smoothstep(.01,.39,abs(vSunDirection.y)))*smoothstep(-.19,0.,vSunDirection.y);
    float zen = smoothstep(.0,.72,direction.y);
    float sunward = pow(max(cosTheta,0.),3.);
    float low = exp(-abs(direction.y)*4.);
    vec3 night = mix(vec3(.046,.11,.285),vec3(.0015,.0055,.061),pow(zen,.45));
    vec3 dusk = vec3(1.,.41,.12)*sunset*(.16+.72*sunward+.42*low);
    vec3 clearColor = mix(night,max(gl_FragColor.rgb,vec3(.045,.16,.32)*(.95-.48*zen)),day);
    if(fullSky) {
      vec3 blue=mix(vec3(.50,.72,.96),vec3(.045,.28,.72),pow(zen,.65));
      clearColor=mix(clearColor,blue,day*.27*(1.-sunward));
      gl_FragColor.rgb=clearColor+dusk*(.92+.24*sunward);
      if(aridity>.001){
        vec3 gradient=mix(vec3(.96,.64,.31),vec3(.085,.32,.65),pow(zen,.62));
        float gold=sunset*(.31+.69*sunward);
        vec3 sunsetSky=mix(gradient,vec3(1.12,.49,.156),gold);
        vec3 desert=mix(night,sunsetSky,day);
        desert+=vec3(1.,.63,.22)*day*pow(max(0.,cosTheta),32.)*.34;
        gl_FragColor.rgb=mix(gl_FragColor.rgb,desert,aridity*.74*(1.-disk));
      }
    }
    float cover = climateSky.y, storm = climateSky.z;
    float alpha=0.;
    vec3 tint=mix(vec3(.56,.70,.86),vec3(.86,.49,.22),climateAir.z);
    tint=mix(tint,vec3(.39,.31,.31),climateAir.w);
    vec3 cloudLight=tint*mix(.095,1.,day);
    if(cover>0.001 && direction.y>-.07) {
      vec2 p=direction.xz*(2.35/(max(0.,direction.y)+.165))-climateAir.xy;
      float f=deck(p);
      float threshold=.77-.535*cover;
      float thick=smoothstep(threshold-.08,threshold+.21,f);
      float rim=smoothstep(threshold-.09,threshold+.025,f)*(1.-thick);
      float bloom=pow(max(0.,cosTheta),8.);
      cloudLight=mix(cloudLight,vec3(.94,.98,1.0)*(.13+.96*day),.62);
      float billow=clamp(.86+.59*(.5-f),.45,1.1);
      cloudLight*=mix(1.18,.67,thick)*billow*(1.-.81*storm);
      cloudLight*=mix(vec3(.24,.47,.91),vec3(1.),day);
      cloudLight*=mix(vec3(1.),vec3(.61,.78,1.),storm);
      cloudLight+=dusk*(.91-.72*thick)+rim*(.12+bloom)*day*(1.-storm);
      cloudLight+=vec3(.62,.74,1.)*climateSky.w*(.37+f);
      alpha=smoothstep(threshold-.105,threshold+.058,f)*smoothstep(-.07,.10,direction.y);
    }
    float haze=clamp((low*.62+.18)*(storm+climateAir.z+climateAir.w),0.,.92);
    vec3 hazy=tint*(.10+.66*day)*(1.-.54*storm);
    float surface=gl_FragColor.a*(1.-alpha);
    vec3 result=gl_FragColor.rgb*surface+cloudLight*alpha;
    gl_FragColor=vec4(mix(result,hazy,haze)/max(.001,mix(surface+alpha,1.,haze)),mix(surface+alpha,1.,haze));
    gl_FragColor=mix(originalSky,gl_FragColor,climateSky.x);
  }
`;
