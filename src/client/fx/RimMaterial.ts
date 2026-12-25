import * as THREE from "three";
import type { RimGroup } from "./RimSettings";

const vertexShader = /* glsl */ `
  #include <common>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>
  varying vec3 vNormal, vView, vLocal;
  varying vec2 vMaskUv;
  uniform mat3 maskTransform;
  void main() {
    #include <morphinstance_vertex>
    #include <beginnormal_vertex>
    #include <morphnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <defaultnormal_vertex>
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>
    #include <project_vertex>
    vView = -mvPosition.xyz;
    vNormal = transformedNormal;
    vLocal = position * vec3(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz),length(modelMatrix[2].xyz));
    vMaskUv = (maskTransform*vec3(uv,1.0)).xy;
  }
`;

const cutout = /* glsl */ `
  uniform sampler2D maskMap;
  uniform float cutoff;
  varying vec2 vMaskUv;
  void clipSkin(){
    if(cutoff > 0.0 && texture2D(maskMap,vMaskUv).a < cutoff) discard;
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vNormal, vView, vLocal;
  uniform highp sampler2D nearestTarget;
  uniform vec3 tint, viewer;
  uniform float uOpacity, radius, exponent, spacing, thickness, fill, grid;
  uniform int edgeWidth;
  float line(vec2 p) {
    vec2 w = max(fwidth(p),vec2(0.0001));
    vec2 d = abs(fract(p+0.5)-0.5);
    vec2 coverage = 1.0-smoothstep(vec2(0.0),max(vec2(thickness*0.5),w),d);
    coverage *= min(vec2(1.0),thickness/w);
    return max(coverage.x,coverage.y);
  }
  void main(){
    clipSkin();
    ivec2 p = ivec2(gl_FragCoord.xy);
    float nearest = texelFetch(nearestTarget,p,0).r;
    // GreaterDepth alone would also show a character's arm behind its torso.
    if (gl_FragCoord.z > nearest + 0.00000012) discard;
    float dist = length(vView + viewer);
    float attenuation = 1.0-smoothstep(radius*0.68,radius,dist);
    if (attenuation <= 0.0) discard;
    float rim = pow(1.0-clamp(dot(normalize(vNormal),normalize(vView)),0.0,1.0),exponent);
    // Screen-space outline also works on a flat, front-facing box.
    ivec2 dx = ivec2(edgeWidth,0), dy = dx.yx;
    float edge = max(max(texelFetch(nearestTarget,p+dx,0).r,texelFetch(nearestTarget,p-dx,0).r),
      max(texelFetch(nearestTarget,p+dy,0).r,texelFetch(nearestTarget,p-dy,0).r));
    rim = max(rim, step(1.0,edge));
    float interior = fill;
    if (grid > 0.5) {
      vec3 q = vLocal / spacing;
      vec3 n = abs(cross(dFdx(q),dFdy(q)));
      n /= max(0.000001,n.x+n.y+n.z);
      interior = dot(n,vec3(line(q.yz),line(q.xz),line(q.xy)));
    }
    gl_FragColor = vec4(tint, uOpacity * attenuation * mix(interior,1.0,rim));
    #include <colorspace_fragment>
  }
`;

export function rimMaterial(depth?: THREE.DepthTexture) {
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader: cutout + (depth ? fragmentShader : "void main(){clipSkin();gl_FragColor=vec4(0.0);}"),
    uniforms: {
      maskMap: new THREE.Uniform(null), maskTransform: new THREE.Uniform(new THREE.Matrix3()), cutoff: new THREE.Uniform(0),
      nearestTarget: new THREE.Uniform(depth), viewer: new THREE.Uniform(new THREE.Vector3()),
      tint: new THREE.Uniform(new THREE.Color()), uOpacity: new THREE.Uniform(0),
      edgeWidth: new THREE.Uniform(2), radius: new THREE.Uniform(0), exponent: new THREE.Uniform(0), spacing: new THREE.Uniform(0),
      thickness: new THREE.Uniform(0), fill: new THREE.Uniform(0), grid: new THREE.Uniform(0)
    },
    side: THREE.FrontSide, depthTest: true, depthWrite: !depth, colorWrite: !!depth,
    transparent: !!depth, depthFunc: depth ? THREE.GreaterDepth : THREE.LessEqualDepth,
    // A fully opaque contour retains its colour even against a white wall.
    blending: depth ? THREE.NormalBlending : THREE.NoBlending,
    polygonOffset: !!depth, polygonOffsetUnits: -1
  });
  return material;
}

export function styleRim(material: THREE.ShaderMaterial, g: RimGroup, viewer: THREE.Vector3, time: number, focused = false) {
  const u = material.uniforms;
  u.viewer.value.copy(viewer);
  const visibility = focused ? g.focusVisibility : g.normalVisibility;
  material.depthFunc = visibility === "direct" ? THREE.LessEqualDepth :
    visibility === "occluded" ? THREE.GreaterDepth : THREE.AlwaysDepth;
  const boost = focused && g.focusBoost;
  u.edgeWidth.value = Math.round(g.width) + (boost ? 1 : 0);
  // Keep alpha independent of the pulse. HDR emission reaches Bloom in the
  // camera pipeline before the final colour conversion.
  const pulse = g.pulse ? 1 - g.amplitude * (0.5 + 0.5*Math.cos(2*Math.PI*g.frequency*time)) : 1;
  u.tint.value.set(g.color).multiplyScalar(pulse * (g.neon ? g.emission : 1) * (boost ? 1.6 : 1));
  u.uOpacity.value = g.opacity;
  u.radius.value = g.radius;
  u.exponent.value = g.fresnel;
  u.spacing.value = g.spacing;
  u.thickness.value = g.thickness/100;
  u.grid.value = Number(g.style === "grid");
  u.fill.value = g.style === "fill" ? g.fill : 0;
}
