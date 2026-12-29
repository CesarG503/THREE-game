import * as THREE from "three";

// Additive glare brightens the existing sky without painting an opaque disk over it.
export class CelestialGlow extends THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  constructor(name: string, preservePhase = false) {
    super(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: {
        glowColor: { value: new THREE.Color() },
        intensity: { value: 0 },
        spread: { value: 1 },
        extent: { value: 8 },
        beams:{value:new THREE.Vector4(0,0,0,0)},
        pulse:{value:0},
        litSide:{value:new THREE.Vector3()},
        preservePhase: { value: preservePhase }
      },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        varying vec3 vDirection;
        void main() {
          vUv = uv;
          vDirection = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position.z = gl_Position.w;
        }
      `,
      fragmentShader: /* glsl */`
        uniform vec3 glowColor;
        uniform float intensity;
        uniform float spread;
        uniform float extent;
        uniform bool preservePhase;
        uniform vec4 beams;
        uniform vec3 litSide;
        uniform float pulse;
        varying vec2 vUv;
        varying vec3 vDirection;
        void main() {
          float r = length(vUv * 2.0 - 1.0) * extent;
          float core = exp(-0.5 * pow(r / (0.65 + spread * 0.45), 2.0));
          float corona = 0.2 * exp(-0.5 * pow(r / (1.0 + spread * 1.2), 2.0));
          float glow = (core + corona) * intensity;
          vec2 delta=vUv*2.-1.+vec2(.000001);
          if(preservePhase){
            float facing=smoothstep(-.42,.42,dot(normalize(delta),normalize(litSide.xy+vec2(1e-6))));
            glow *= smoothstep(.78,1.04,r)*mix(.09+.91*facing,1.,litSide.z*litSide.z);
          }else{
            glow*=mix(.07,.89,smoothstep(.78,1.5,r));
            if(beams.x>0. && r<beams.y){
              float theta=atan(delta.y,delta.x);
              float spike=.5+.5*cos(theta*beams.z+.075*sin(.74*pulse));
              float fade=1.-smoothstep(1.,beams.y,r);
              float beam=pow(spike,8.)*(.48+.52*pow(.5+.5*cos(3.*theta+.19*pulse),2.));
              if(beams.w==1.)beam=smoothstep(.67,.76,spike-.31*r/beams.y);
              if(beams.w==2.)beam=pow(spike,2.)+.8*exp(-abs(r-2.8)*24.);
              if(beams.w==3.)beam=pow(.5+.5*cos(theta*4.),24.)+.3*pow(spike,6.);
              glow+=beams.x*(.12+beam)*fade*fade*smoothstep(.94,1.28,r)*intensity;
            }
          }
          glow *= 1.0 - smoothstep(0.85, 1.0, r / extent);
          glow *= smoothstep(-0.006, 0.003, normalize(vDirection).y);
          gl_FragColor = vec4(glowColor, clamp(glow, 0.0, 1.0));
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
      fog: false
    }));
    this.name = name;
    this.renderOrder = -925;
    this.frustumCulled = false;
    this.userData.ignorePlacementRaycast = true;
    this.raycast = () => {};
  }

  setGlow(radius: number, intensity: number, spread: number, color: THREE.Color) {
    const b=this.material.uniforms.beams.value;
    const extent = Math.max(5 * (1 + spread * 1.2),b.x>0?b.y:0);
    this.scale.setScalar(radius * extent);
    this.material.uniforms.extent.value = extent;
    this.material.uniforms.intensity.value = intensity;
    this.material.uniforms.spread.value = spread;
    this.material.uniforms.glowColor.value.copy(color);
    this.visible = intensity > 0;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
