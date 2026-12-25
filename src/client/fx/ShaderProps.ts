import {LightShaft,shaftControls} from "./LightShaft";
import * as THREE from "three";
import CustomShaderMaterial from "three-custom-shader-material/vanilla";
import { receiverFragment, receiverVertex, waterSurfaceFragment, waterSurfaceVertex } from "./WaterCaustics";

type Size = { x: number; y: number; z: number };
export const shaderProps = {
  shader_light_shaft: {name:"Haz de luz · Light shafts",color:0xffe2a1,size:{x:12,y:18,z:12},icon:"☄"},
  shader_beacon: { name: "Baliza de luz", color: 0xffc369, size: { x: 1, y: 2, z: 1 }, icon: "☀" },
  shader_hologram: { name: "Proyector holográfico", color: 0x40eadf, size: { x: 2, y: 2.4, z: 2 }, icon: "◇" },
  shader_shield: { name: "Escudo de energía", color: 0x729bff, size: { x: 3, y: 3, z: 3 }, icon: "⬡" },
  shader_fire: { name: "Llama de plasma", color: 0xff652a, size: { x: 1.2, y: 2.2, z: 1.2 }, icon: "♨" },
  shader_dissolve: { name: "Cristal en disolución", color: 0xc891ff, size: { x: 1.5, y: 2, z: 1.5 }, icon: "✧" },
  shader_pool: { name: "Piscina de cáusticas", color: 0x469bb9, size: { x: 6, y: 2, z: 5 }, icon: "≈" }
};

type Kind = keyof typeof shaderProps;
export function isShaderProp(type: string): type is Kind { return Object.hasOwn(shaderProps, type); }

const basicControls = [
  { key: "shaderStrength", label: "Intensidad del shader", min: 0, max: 8, initial: 1 },
  { key: "shaderSpeed", label: "Velocidad de animación", min: 0, max: 8, initial: 1 }
];
const poolControls = [...basicControls,
  { key: "waveScale", label: "Frecuencia de las olas", min: 0.4, max: 3, initial: 1.35 },
  { key: "dispersion", label: "Dispersión cromática", min: 0, max: 1, initial: 0 }
];
export function shaderControls(type: string) { return type === "shader_light_shaft" ? shaftControls : type === "shader_pool" ? poolControls : basicControls; }

const flameDisplacement = `
    float height = smoothstep(-1.1, 1.1, position.y);
    csm_Position.x += height * 0.22 * sin(5.0 * height - uTime * 3.0);
    csm_Position.z += height * 0.16 * cos(7.0 * height - uTime * 2.4);
    csm_Position.xz *= 0.7 + 0.34 * sin(height * 4.0 + 0.4 * sin(uTime * 2.0));
`;

const propVertex = (kind: Kind) => `
  uniform float uTime;
  varying vec3 vLocal;
  varying vec3 vView;
  varying vec3 vNormalView;
  void main() {
    ${kind === "shader_fire" ? flameDisplacement : ""}
    vLocal = position;
    vView = -(modelViewMatrix * vec4(position, 1.0)).xyz;
    vNormalView = normalMatrix * normal;
  }
`;

const glowPatterns = {
  shader_beacon: "float glow = 1.7 + 0.3 * sin(uTime * 2.0);",
  shader_hologram: `
    float lines = smoothstep(0.35, 0.95, sin(vLocal.y * 58.0 - uTime * 4.0));
    float glow = 0.25 + 1.6 * rim + 0.8 * lines;
    alpha *= 0.18 + 0.55 * rim + 0.25 * lines;`,
  shader_shield: `
    vec3 grid = abs(fract(vLocal * 4.0 + 0.5) - 0.5);
    float edge = 1.0 - smoothstep(0.0, 0.045, min(grid.x, min(grid.y, grid.z)));
    float glow = rim * 2.0 + edge + 0.24 * (1.0 + sin(vLocal.y * 8.0 - uTime * 2.0));
    alpha *= 0.08 + rim * 0.58 + edge * 0.35;`,
  shader_fire: `
    float swirl = sin(vLocal.x * 13.0 + uTime) * cos(vLocal.z * 9.0);
    float plume = 0.5 + 0.5 * sin(vLocal.y * 9.0 - uTime * 5.0 + 3.0 * swirl);
    float glow = 0.35 + 1.7 * plume;
    tint = mix(diffuse, vec3(1.0, 0.86, 0.32), plume * plume);
    alpha *= 0.12 + 0.78 * plume;`,
  shader_dissolve: `
    float field = sin(vLocal.x * 11.0 + sin(vLocal.z * 9.0)) * cos(vLocal.y * 8.0);
    float cut = field - 0.72 * sin(uTime);
    if (cut < 0.0) discard;
    float glow = 0.15 + 2.8 * (1.0 - smoothstep(0.0, 0.22, cut));`
};

export class ShaderProp extends THREE.Group {
  private model = new THREE.Group();
  private materials = new Set<CustomShaderMaterial<typeof THREE.MeshStandardMaterial>>();
  private light?: THREE.PointLight;
  private shaft?: LightShaft;
  private baseSize: Size;
  private speed = 1;
  private phase = 0;
  private startedAt = performance.now();

  private animationTime() {
    return this.phase + (performance.now() - this.startedAt) * 0.001 * this.speed;
  }

  constructor(kind: Kind, color: number, size: Size, props: any, opacity = 1) {
    super();
    this.baseSize = shaderProps[kind].size;
    const uniforms = { uTime: { value: 0 }, uStrength: { value: 1 },
      uWaveScale: { value: 1.35 }, uDispersion: { value: 0 } };
    const material = (vertexShader: string, fragmentShader: string, translucent = false) => {
      const mat = new CustomShaderMaterial({
        baseMaterial: THREE.MeshStandardMaterial, vertexShader, fragmentShader, uniforms,
        color, roughness: 0.5, transparent: translucent || opacity < 1, opacity,
        depthWrite: !translucent, side: translucent ? THREE.DoubleSide : THREE.FrontSide
      });
      mat.userData.translucent = translucent;
      mat.onBeforeRender = () => { mat.uniforms.uTime.value = this.animationTime(); };
      this.materials.add(mat);
      return mat;
    };

    if(kind === "shader_light_shaft"){this.shaft=new LightShaft(color);this.shaft.position.y=this.baseSize.y/2;this.model.add(this.shaft);}
    else if (kind === "shader_pool") {
      const tile = material(receiverVertex, receiverFragment);
      const box = (w: number, h: number, d: number, x: number, y: number, z: number) => {
        this.model.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(x, y, z), tile));
      };
      box(6, 0.15, 5, 0, -0.925, 0);
      for (const sign of [-1, 1]) {
        box(6, 2, 0.12, 0, 0, sign * 2.44);
        box(0.12, 2, 4.76, sign * 2.94, 0, 0);
      }
      const stone = new THREE.IcosahedronGeometry(0.62, 1).translate(-1, -0.58, 0.4);
      this.model.add(new THREE.Mesh(stone, tile));
      const surface = new THREE.PlaneGeometry(5.76, 4.76, 80, 64).rotateX(-Math.PI / 2).translate(0, 0.68, 0);
      this.model.add(new THREE.Mesh(surface, material(waterSurfaceVertex, waterSurfaceFragment, true)));
    } else {
      const translucent = ["shader_hologram", "shader_shield", "shader_fire"].includes(kind);
      const fragment = `
        varying vec3 vLocal;
        varying vec3 vView;
        varying vec3 vNormalView;
        uniform float uTime;
        uniform float uStrength;
        void main() {
          float rim = pow(1.0 - abs(dot(normalize(vNormalView), normalize(vView))), 2.0);
          float alpha = opacity;
          vec3 tint = diffuse;
          ${glowPatterns[kind]}
          csm_DiffuseColor = vec4(tint, alpha);
          csm_Emissive = tint * glow * uStrength;
        }
      `;
      let geometry: THREE.BufferGeometry;
      switch (kind) {
        case "shader_beacon": geometry = new THREE.SphereGeometry(0.46, 32, 20).translate(0, 0.52, 0); break;
        case "shader_hologram": geometry = new THREE.TorusKnotGeometry(0.6, 0.18, 96, 16).translate(0, 0.15, 0); break;
        case "shader_shield": geometry = new THREE.SphereGeometry(1.5, 48, 32); break;
        case "shader_fire": geometry = new THREE.ConeGeometry(0.6, 2.2, 40, 16); break;
        case "shader_dissolve": geometry = new THREE.OctahedronGeometry(1, 1).scale(0.75, 1, 0.75); break;
      }
      this.model.add(new THREE.Mesh(geometry, material(propVertex(kind), fragment, translucent)));
      if (kind === "shader_hologram" || kind === "shader_beacon") {
        const beacon = kind === "shader_beacon";
        const height = beacon ? 1.2 : 0.22;
        const pedestal = new THREE.CylinderGeometry(beacon ? 0.15 : 0.68, beacon ? 0.45 : 0.94, height, 32);
        pedestal.translate(0, (height - this.baseSize.y) / 2, 0);
        this.model.add(new THREE.Mesh(pedestal, new THREE.MeshStandardMaterial({ color: 0x354450, metalness: 0.55, roughness: 0.4 })));
      }
      if (kind === "shader_beacon" || kind === "shader_fire") {
        this.light = new THREE.PointLight(color, 35, 15);
        this.light.position.y = kind === "shader_beacon" ? 0.52 : 0.2;
        this.model.add(this.light);
      }
    }

    this.add(this.model);
    this.setAnimation(props);
    this.resize(size);
    this.setOpacity(opacity);
    this.addEventListener("removed", () => {
      const materials = new Set<THREE.Material>();
      this.model.traverse(obj => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          materials.add(obj.material);
        }
      });
      materials.forEach(mat => mat.dispose());
      this.light?.dispose();this.shaft?.dispose();
    });
  }

  setAnimation(props: any = {}) {
    this.shaft?.configure(props);
    const speed = THREE.MathUtils.clamp(props?.shaderSpeed ?? 1, 0, 8);
    const strength = THREE.MathUtils.clamp(props?.shaderStrength ?? 1, 0, 8);
    this.phase = this.animationTime();
    this.startedAt = performance.now();
    this.speed = Number.isFinite(speed) ? speed : 1;
    const intensity = Number.isFinite(strength) ? strength : 1;
    for (const mat of this.materials) {
      mat.uniforms.uStrength.value = intensity;
      mat.uniforms.uWaveScale.value = THREE.MathUtils.clamp(props?.waveScale ?? 1.35, 0.4, 3);
      mat.uniforms.uDispersion.value = THREE.MathUtils.clamp(props?.dispersion ?? 0, 0, 1);
    }
    if (this.light) this.light.intensity = intensity * 35;
  }

  resize(size: Size) {
    this.model.scale.set(size.x / this.baseSize.x, size.y / this.baseSize.y, size.z / this.baseSize.z);
  }

  setTint(color: number) {
    this.shaft?.setTint(color);
    this.materials.forEach(mat => (mat as unknown as THREE.MeshStandardMaterial).color.set(color));
    this.light?.color.set(color);
  }

  setOpacity(value: number) {
    if(this.shaft){this.shaft.setOpacity(value);return;}
    this.model.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mat = obj.material;
      const transparent = !!mat.userData.translucent || value < 1;
      if (mat.transparent !== transparent) mat.needsUpdate = true;
      mat.transparent = transparent;
      mat.opacity = value;
    });
  }
}
