import { contourFunctions } from "./PaintContour";
import type { MeshStandardMaterial } from "three";

// Use the lights already collected by Three. Keep the pigment readable even in
// shadow and compress the specular peak instead of rendering a reflection pass.
export function wetPaint(material: MeshStandardMaterial, ground = false, clip = false) {
  material.roughness = 0.36;
  material.metalness = 0;
  material.toneMapped = false;
  material.customProgramCacheKey = () => "wet-paint-" + ground + "-" + clip;
  material.onBeforeCompile = (shader) => {
    const source = ground
      ? shader.fragmentShader.replace("void main() {", contourFunctions + "\nvoid main() {")
      : shader.fragmentShader;
    const map = source.replace(
      "#include <map_fragment>",
      [
        clip ? "if(any(lessThan(vMapUv,vec2(0.0))) || any(greaterThan(vMapUv,vec2(1.0)))) discard;" : "",
        ground
          ? `
          float wetCoverage;
          diffuseColor *= inkContour(vMapUv,wetCoverage);
          vec2 slope = vec2(dFdx(wetCoverage),dFdy(wetCoverage));
          float wetLip = clamp(dot(slope,vec2(1.35)),-1.,1.) *
            (1.-smoothstep(0.,max(.001,length(slope)*1.6),abs(wetCoverage-.5)));
        `
          : `
          // The atlas is a mask. Its transparent RGB must never tint the pigment.
          diffuseColor.a *= texture2D(map,vMapUv).a;
          vec2 paintStep = (dFdx(vMapUv)+dFdy(vMapUv))*1.1;
          float wetLip = texture2D(map,vMapUv+paintStep).a - texture2D(map,vMapUv-paintStep).a;
        `,
      ].join("\n"),
    );
    shader.fragmentShader = map
      .replace(
        "#include <normal_fragment_maps>",
        `
      #include <normal_fragment_maps>
      vec3 pigmentPos = cameraPosition - inverseTransformDirection(normalize(vViewPosition),viewMatrix)*length(vViewPosition);
      vec2 flow = vec2(pigmentPos.x+pigmentPos.y, pigmentPos.z-pigmentPos.y);
      vec2 ripple = sin(flow*4.0+sin(flow.yx*2.7))*.022;
      normal = normalize(normal+vec3(ripple-wetLip*vec2(.22,.16),0.));`,
      )
      .replace(
        "#include <opaque_fragment>",
        `
        float rim = pow(1.0-clamp(dot(normal,normalize(vViewPosition)),0.0,1.0),3.0);
        vec3 shine=totalSpecular*1.35/(vec3(1.0)+totalSpecular*4.5);
        vec3 illumination=clamp(totalDiffuse+shine,vec3(0.),vec3(1.));
        float lightEnergy=max(max(illumination.r,illumination.g),illumination.b);
        float lipLight=max(0.,-wetLip)*.22;
        vec3 pigment=mix(diffuseColor.rgb,totalDiffuse,0.32)*(1.-max(0.,wetLip)*.14);
        outgoingLight = pigment + shine + lightEnergy*vec3(lipLight+0.12*rim);
        #include <opaque_fragment>`,
      );
  };
}
