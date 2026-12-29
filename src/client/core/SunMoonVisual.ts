import { LunarSurface } from './LunarSurface';
import { celestialStyles, type CelestialSettings } from '../platform/CelestialSettings';
import * as THREE from "three";
import { SolarAtmosphere } from "./SolarAtmosphere";
import { CelestialGlow } from "./CelestialGlow";

export interface SunMoonVisualState {
  celestial:CelestialSettings;
  phase:number;
  azimuth:number;
  seconds:number;
  enabled: boolean;
  useShaderSky: boolean;
  sunIntensity: number;
  sunSize: number;
  moonSize: number;
  sunColor: string;
  moonColor: string;
  skyTurbidity: number;
  skyRayleigh: number;
  skyMieCoefficient: number;
  skyMieDirectionalG: number;
  sunGlowIntensity: number;
  sunGlowSize: number;
  moonGlowIntensity: number;
  moonGlowSize: number;
}

export class SunMoonVisual {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private group: THREE.Group;
  readonly atmosphere: SolarAtmosphere;
  readonly moon = new LunarSurface();
  private polySun=new THREE.Mesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,toneMapped:false,fog:false}));
  private glowSide=new THREE.Vector3();
  private inverse=new THREE.Quaternion();
  private fraction=1;
  private sunDirection: THREE.Vector3;
  private enabled: boolean;
  private useShaderSky: boolean;
  private sunIntensity: number;
  private sunSize: number;
  private moonSize: number;
  private sunColor: THREE.Color;
  private moonColor: THREE.Color;
  private sunGlow = new CelestialGlow("sunGlow");
  private moonGlow = new CelestialGlow("moonGlow", true);
  private sunGlowIntensity = 1;
  private sunGlowSize = 1;
  private moonGlowIntensity = 0.45;
  private moonGlowSize = 1;
  private glowColor = new THREE.Color();

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.scene = scene;
    this.camera = camera;
    this.sunDirection = new THREE.Vector3(0, 1, 0);
    this.enabled = true;
    this.useShaderSky = false;
    this.sunIntensity = 1;
    this.sunSize = 0.72;
    this.moonSize = 0.85;
    this.sunColor = new THREE.Color("#ffffff");
    this.moonColor = new THREE.Color("#dbeafe");

    this.group = new THREE.Group();
    this.group.name = "sunMoonVisual";
    this.group.userData.ignorePlacementRaycast = true;

    this.atmosphere = new SolarAtmosphere();
    const poly=this.polySun, n=poly.geometry.getAttribute('normal');
    const colors=new Float32Array(n.count*3);
    for(let i=0;i<n.count;i++)colors.set([1.16,.77+.22*n.getY(i),.33+.23*n.getX(i)],i*3);
    poly.geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
    poly.name='facetedSun';poly.userData.ignorePlacementRaycast=true;poly.raycast=()=>{};
    poly.renderOrder=-929;
    poly.material.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\ngl_Position.z=gl_Position.w;');
    };
    this.group.add(this.atmosphere);
    this.group.add(this.moon, this.polySun);
    this.group.add(this.sunGlow, this.moonGlow);
    this.scene.add(this.group);
  }

  setState(direction: THREE.Vector3, state: SunMoonVisualState) {
    this.sunDirection.copy(direction).normalize();
    const c=state.celestial;
    this.moon.orient(this.sunDirection,c,state.phase,state.azimuth);
    this.fraction=(1-Math.cos(state.phase*2*Math.PI))*.5;
    const style=Object.keys(celestialStyles).indexOf(c.sun);
    this.atmosphere.material.uniforms.solarDetail.value.set(style,state.seconds%3600);
    this.sunGlow.material.uniforms.beams.value.set(c.rays?c.rayStrength/100:0,c.rayLength,c.rayCount,style);
    this.sunGlow.material.uniforms.pulse.value=state.seconds%3600;
    this.enabled = state.enabled;
    this.useShaderSky = state.useShaderSky;
    this.sunIntensity = state.sunIntensity;
    this.sunSize = this.clampScale(state.sunSize, 0.2, 3.5, 0.72);
    this.moonSize = this.clampScale(state.moonSize, 0.2, 3.5, 0.85);
    this.sunColor.set(state.sunColor || "#ffffff");
    this.moonColor.set(state.moonColor || "#dbeafe");
    const uniforms = this.atmosphere.material.uniforms;
    uniforms.turbidity.value = this.clampScale(state.skyTurbidity, 0, 20, 10);
    uniforms.rayleigh.value = this.clampScale(state.skyRayleigh, 0, 4, 2);
    uniforms.mieCoefficient.value = this.clampScale(state.skyMieCoefficient, 0, 0.1, 0.005);
    uniforms.mieDirectionalG.value = this.clampScale(state.skyMieDirectionalG, 0, 1, 0.8);
    this.sunGlowIntensity = this.clampScale(state.sunGlowIntensity, 0, 4, 1);
    this.sunGlowSize = this.clampScale(state.sunGlowSize, 0.2, 4, 1);
    this.moonGlowIntensity = this.clampScale(state.moonGlowIntensity, 0, 4, 0.45);
    this.moonGlowSize = this.clampScale(state.moonGlowSize, 0.2, 4, 1);
    this.updateCameraPosition();
  }

  updateCameraPosition() {
    const sunY = this.sunDirection.y;
    const cover = this.atmosphere.material.uniforms.climateSky.value.y;
    const transmission = 1 - 0.96 * cover * cover;
    const moonOpacity = this.enabled && this.fraction>.001
      ? THREE.MathUtils.smoothstep(this.moon.direction.y,-.015,.038)*(1-.68*THREE.MathUtils.smoothstep(sunY,-.05,.22))*transmission
      : 0;

    this.atmosphere.visible = this.useShaderSky || this.enabled;
    this.atmosphere.position.copy(this.camera.position);
    const uniforms = this.atmosphere.material.uniforms;
    uniforms.fullSky.value = this.useShaderSky;
    uniforms.solarEnabled.value = this.enabled;
    uniforms.sunPosition.value.copy(this.sunDirection);
    uniforms.solarRadius.value = 0.075 * (38 / 256) * this.sunSize;
    uniforms.solarColor.value.copy(this.sunColor);
    uniforms.solarStrength.value = THREE.MathUtils.clamp(0.8 + this.sunIntensity * 0.4, 0.8, 1.6);
    const aerosol = Math.min(3, Math.sqrt(uniforms.mieCoefficient.value / 0.005) * (0.5 + uniforms.turbidity.value * 0.125));
    const concentration = 1.8 - uniforms.mieDirectionalG.value * 1.5;
    const glowSpread = this.sunGlowSize * concentration * (0.65 + aerosol * 0.35);
    uniforms.solarEdgeSoftness.value = 0.025 + Math.min(0.35, this.sunGlowIntensity * glowSpread * 0.12);
    this.moon.material.uniforms.visibility.value=moonOpacity;
    this.moon.material.uniforms.tint.value.copy(this.moonColor);
    this.moon.visible=moonOpacity>.01;

    const cameraFar = Number.isFinite(this.camera.far) ? this.camera.far : 1000;
    const distance = Math.max(20, Math.min(cameraFar * 0.72, 620));
    const moonPos=this.moon.position.copy(this.camera.position).addScaledVector(this.moon.direction,distance);
    this.moon.scale.setScalar(distance*.024*this.moonSize);

    // Match the atmospheric disk's wavelength-dependent extinction at the horizon.
    const elevation = Math.max(0, sunY);
    const zenithDegrees = THREE.MathUtils.radToDeg(Math.acos(elevation));
    const airMass = 1 / (elevation + 0.15 * Math.pow(93.885 - zenithDegrees, -1.253));
    const rayleigh = uniforms.rayleigh.value * 8400 * airMass;
    const mie = uniforms.turbidity.value * uniforms.mieCoefficient.value * 0.434 * 2e-18 * 1250 * airMass;
    // Normalize by red transmission, as in SolarAtmosphere, avoiding horizon underflow.
    this.glowColor.setRGB(1,
      Math.exp(-(1.3562911419845635e-5 - 5.804542996261093e-6) * rayleigh - (2.7798023919660528e14 - 1.8399918514433978e14) * mie),
      Math.exp(-(3.0265902468824876e-5 - 5.804542996261093e-6) * rayleigh - (4.0790479543861094e14 - 1.8399918514433978e14) * mie)
    ).multiply(uniforms.solarColor.value);
    const sunVisibility = this.enabled ? THREE.MathUtils.smoothstep(sunY, -0.04, 0.01) : 0;
    this.sunGlow.position.copy(this.camera.position).addScaledVector(this.sunDirection, distance);
    this.sunGlow.quaternion.copy(this.camera.quaternion);
    this.polySun.visible=uniforms.solarDetail.value.x===1&&sunVisibility>.01;
    if(this.polySun.visible){
      this.polySun.position.copy(this.sunGlow.position);
      this.polySun.scale.setScalar(distance*uniforms.solarRadius.value);
      this.polySun.material.color.copy(this.glowColor);
      this.polySun.material.opacity=sunVisibility*transmission;
    }
    this.sunGlow.setGlow(distance * uniforms.solarRadius.value,
      sunVisibility * transmission * this.sunGlowIntensity * (0.55 + aerosol * 0.45) * uniforms.solarStrength.value,
      glowSpread, this.glowColor);
    this.moonGlow.position.copy(moonPos);
    this.moonGlow.quaternion.copy(this.camera.quaternion);
    this.glowSide.copy(this.sunDirection).applyQuaternion(this.inverse.copy(this.camera.quaternion).invert());
    this.moonGlow.material.uniforms.litSide.value.set(this.glowSide.x,this.glowSide.y,this.fraction);
    this.moonGlow.setGlow(this.moon.scale.x,
      moonOpacity * this.moonGlowIntensity * Math.sqrt(this.fraction), this.moonGlowSize, this.moonColor);
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.clear();
    this.atmosphere.material.dispose();
    this.atmosphere.geometry.dispose();
    this.moon.dispose();
    this.polySun.geometry.dispose();
    this.polySun.material.dispose();
    this.sunGlow.dispose();
    this.moonGlow.dispose();
  }

  private clampScale(value: number, min: number, max: number, fallback: number) {
    const n = Number(value);
    return Number.isFinite(n) ? THREE.MathUtils.clamp(n, min, max) : fallback;
  }

}
