import * as THREE from 'three';

// Wind is in world XZ, m/s. Time and gusts are sampled, never integrated per client.
export class WindManager {
  readonly uniform = { value: new THREE.Vector4(0, 0, 0, 0) };
  sample(direction: number, speed: number, gust: number, seconds: number, seed: number) {
    const t = seconds % 3600,
      a = seed % 31,
      phase = (t * Math.PI) / 1800;
    const wave = Math.sin(phase * 183 + a) * 0.6 + Math.sin(phase * 399 - a) * 0.28 + Math.sin(phase * 751) * 0.12;
    const angle = (direction * Math.PI) / 180 + gust * 0.31 * Math.sin(phase * 147 + a);
    const force = speed * (1 + wave * gust * 0.73);
    this.uniform.value.set(Math.cos(angle) * force, Math.sin(angle) * force, t, 1);
  }
  reset() {
    this.uniform.value.set(0, 0, 0, 0);
  }
}

// Shared deformation for the instanced EZ prototypes and the simpler polygon plants.
// Transform the displacement back to the instance frame so rotated trees lean together.
export function windMaterial(material: THREE.Material, wind: WindManager, flutter: number) {
  material.customProgramCacheKey = () => 'plant-wind-' + flutter;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.biomeWind = wind.uniform;
    shader.vertexShader =
      'uniform vec4 biomeWind;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
      if (biomeWind.w>0.5) {
        vec2 root = instanceMatrix[3].xz;
        float phase = dot(root,vec2(0.41,0.31)) - biomeWind.z*2.4;
        float gust = 0.74+0.18*sin(phase)+0.12*sin(phase*0.68+root.x);
        float h = max(0.,position.y);
        float flutter = sin(dot(position,vec3(6,4,2))+phase*3.7)*${flutter.toFixed(3)};
        vec2 drift = biomeWind.xy/(10.0+length(biomeWind.xy)) *
          (h*min(1.0,h*0.35)*0.19*gust + min(1.0,h*2.0)*flutter);
        transformed.xz += (vec3(drift.x,0.,drift.y) * mat3(instanceMatrix)).xz/max(0.001,length(instanceMatrix[0].xyz));
      }
      #endif`,
      );
  };
}
