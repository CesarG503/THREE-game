import * as T from 'three';

// The same packed PBR maps as the terrain. Sample in world coordinates to keep
// rock detail aligned across a sliced edge, even on faces with no UV channel.
let maps: T.Texture[] | undefined;
export function* uploadRubble(renderer: T.WebGLRenderer) {
  for (const map of maps ?? []) {
    if (map.image) renderer.initTexture(map);
    yield;
  }
}
export function rubbleMaterial(color: T.ColorRepresentation, vertexColors = false) {
  const mat = new T.MeshStandardMaterial({
    color,
    vertexColors,
    flatShading: true,
    side: T.DoubleSide,
    roughness: 0.94,
  });
  if (typeof document === 'undefined') return mat;
  if (!maps) {
    const loader = new T.TextureLoader();
    maps = ['color-ao', 'normal-roughness'].map((suffix, i) => {
      const tex = loader.load('/assets/textures/terrain/rock-' + suffix + '.webp');
      tex.wrapS = tex.wrapT = T.RepeatWrapping;
      if (!i) tex.colorSpace = T.SRGBColorSpace;
      return tex;
    });
  }
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.riftColor = { value: maps![0] };
    shader.uniforms.riftSurface = { value: maps![1] };
    shader.vertexShader =
      'varying vec3 vRiftWorld;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vec4 rockPos=vec4(position,1.);
      #ifdef USE_INSTANCING
        rockPos=instanceMatrix*rockPos;
      #endif
      vRiftWorld=(modelMatrix*rockPos).xyz;`,
      );
    shader.fragmentShader =
      'varying vec3 vRiftWorld; uniform sampler2D riftColor,riftSurface;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      vec3 wPos=vRiftWorld*0.36;
      vec3 wn=abs(cross(dFdx(wPos),dFdy(wPos)));
      vec3 axis=pow(wn/max(max(wn.x,wn.y),max(1e-12,wn.z)),vec3(5.));
      axis/=max(.00001,dot(axis,vec3(1.)));
      vec4 baseRock=axis.x*texture2D(riftColor,wPos.zy)+axis.y*texture2D(riftColor,wPos.xz)+axis.z*texture2D(riftColor,wPos.xy);
      vec3 sx=texture2D(riftSurface,wPos.zy).rgb;
      vec3 sy=texture2D(riftSurface,wPos.xz).rgb;
      vec3 sz=texture2D(riftSurface,wPos.xy).rgb;
      vec3 grit=axis.x*vec3(0.,sx.g-.5,sx.r-.5)+axis.y*vec3(sy.r-.5,0.,sy.g-.5)+axis.z*vec3(sz.r-.5,sz.g-.5,0.);
      vec2 rockUV=vec2(wPos.x+wPos.z*.73,wPos.y+wPos.z*.52);
      float crust=texture2D(riftColor,rockUV*.42).r+baseRock.r*.44;
      float seam=sin(14.*wPos.y+2.*sin(wPos.x*3.+wPos.z*2.)+crust*8.);
      float soot=1.-smoothstep(-.98,-.43,seam);
      float fissure=1.-smoothstep(.001,.038,abs(crust-.58));
      diffuseColor.rgb*=clamp(baseRock.rgb*2.65,.19,2.05)*mix(.5,1.,baseRock.a)*(1.-soot*.26-fissure*.42);
      diffuseColor.rgb*=mix(vec3(.41,.31,.23),vec3(1.06,.91,.8),smoothstep(.27,.95,crust));
    `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
      float roughnessFactor=clamp(dot(axis,vec3(sx.b,sy.b,sz.b)),.46,1.);
    `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
      vec3 relief=mat3(viewMatrix)*grit;
      normal=normalize(normal+(relief-dot(relief,normal)*normal)*1.44);
    `,
        );
  };
  return mat;
}
