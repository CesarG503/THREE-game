import { zoneResource } from "../map/MapVisualZones";
import * as THREE from "three";
import CustomShaderMaterial from "three-custom-shader-material/vanilla";

export interface GrassSettings {
  colorA: string;
  colorB: string;
  windSpeed: number;
  windSize: number;
  windDisplacement: number;
  upBias: number;
  bladesPerPoint: number;
  clusterRadius: number;
  heightMin: number;
  heightMax: number;
  widthMin: number;
  widthMax: number;
  baseDarkness: number;
  colorSamples: number;
  pointSpacing: number;
}

export const DEFAULT_GRASS_SETTINGS: GrassSettings = {
  colorA: "#44aa00",
  colorB: "#118800",
  windSpeed: 0.8,
  windSize: 1.5,
  windDisplacement: 0.4,
  upBias: 1.5,
  bladesPerPoint: 20,
  clusterRadius: 0.4,
  heightMin: 0.3,
  heightMax: 0.7,
  widthMin: 0.08,
  widthMax: 0.18,
  baseDarkness: 0.6,
  colorSamples: 4,
  pointSpacing: 0.5,
};

export interface GrassControlDef {
  key: keyof GrassSettings;
  label: string;
  type: "color" | "number";
  min?: number;
  max?: number;
  step?: number;
  initial: string | number;
}

export const GRASS_CONTROLS: GrassControlDef[] = [
  { key: "colorA", label: "Color A (Puntas):", type: "color", initial: DEFAULT_GRASS_SETTINGS.colorA },
  { key: "colorB", label: "Color B (Variación):", type: "color", initial: DEFAULT_GRASS_SETTINGS.colorB },
  { key: "windSpeed", label: "Velocidad Viento:", type: "number", min: 0, max: 5, step: 0.05, initial: DEFAULT_GRASS_SETTINGS.windSpeed },
  { key: "windSize", label: "Tamaño Olas Viento:", type: "number", min: 0.2, max: 10, step: 0.1, initial: DEFAULT_GRASS_SETTINGS.windSize },
  { key: "windDisplacement", label: "Fuerza Viento:", type: "number", min: 0, max: 2, step: 0.05, initial: DEFAULT_GRASS_SETTINGS.windDisplacement },
  { key: "upBias", label: "Inclinación Vertical:", type: "number", min: 0, max: 5, step: 0.1, initial: DEFAULT_GRASS_SETTINGS.upBias },
  { key: "bladesPerPoint", label: "Hojas por Punto:", type: "number", min: 1, max: 60, step: 1, initial: DEFAULT_GRASS_SETTINGS.bladesPerPoint },
  { key: "pointSpacing", label: "Espaciado Puntos (m):", type: "number", min: 0.2, max: 2.5, step: 0.05, initial: DEFAULT_GRASS_SETTINGS.pointSpacing },
  { key: "clusterRadius", label: "Radio de Grupo:", type: "number", min: 0.05, max: 2, step: 0.05, initial: DEFAULT_GRASS_SETTINGS.clusterRadius },
  { key: "heightMin", label: "Altura Mínima:", type: "number", min: 0.05, max: 3, step: 0.05, initial: DEFAULT_GRASS_SETTINGS.heightMin },
  { key: "heightMax", label: "Altura Máxima:", type: "number", min: 0.05, max: 4, step: 0.05, initial: DEFAULT_GRASS_SETTINGS.heightMax },
  { key: "widthMin", label: "Ancho Mínimo:", type: "number", min: 0.01, max: 0.5, step: 0.01, initial: DEFAULT_GRASS_SETTINGS.widthMin },
  { key: "widthMax", label: "Ancho Máximo:", type: "number", min: 0.01, max: 0.8, step: 0.01, initial: DEFAULT_GRASS_SETTINGS.widthMax },
  { key: "baseDarkness", label: "Oscuridad Base:", type: "number", min: 0, max: 1, step: 0.05, initial: DEFAULT_GRASS_SETTINGS.baseDarkness },
  { key: "colorSamples", label: "Muestras de Color:", type: "number", min: 2, max: 12, step: 1, initial: DEFAULT_GRASS_SETTINGS.colorSamples },
];

export function normalizeGrassSettings(raw?: Partial<GrassSettings> | null): GrassSettings {
  const s = { ...DEFAULT_GRASS_SETTINGS, ...(raw || {}) };
  s.windSpeed = THREE.MathUtils.clamp(Number(s.windSpeed) || 0, 0, 5);
  s.windSize = THREE.MathUtils.clamp(Number(s.windSize) || 1.5, 0.2, 10);
  s.windDisplacement = THREE.MathUtils.clamp(Number(s.windDisplacement) || 0, 0, 2);
  s.upBias = THREE.MathUtils.clamp(Number(s.upBias) ?? 1.5, 0, 5);
  s.bladesPerPoint = THREE.MathUtils.clamp(Math.round(Number(s.bladesPerPoint) || 20), 1, 60);
  s.pointSpacing = THREE.MathUtils.clamp(Number(s.pointSpacing) || 0.5, 0.2, 2.5);
  s.clusterRadius = THREE.MathUtils.clamp(Number(s.clusterRadius) || 0.4, 0.05, 2);
  s.heightMin = THREE.MathUtils.clamp(Number(s.heightMin) || 0.3, 0.05, 3);
  s.heightMax = Math.max(s.heightMin, THREE.MathUtils.clamp(Number(s.heightMax) || 0.7, 0.05, 4));
  s.widthMin = THREE.MathUtils.clamp(Number(s.widthMin) || 0.08, 0.01, 0.5);
  s.widthMax = Math.max(s.widthMin, THREE.MathUtils.clamp(Number(s.widthMax) || 0.18, 0.01, 0.8));
  s.baseDarkness = THREE.MathUtils.clamp(Number(s.baseDarkness) ?? 0.6, 0, 1);
  s.colorSamples = THREE.MathUtils.clamp(Math.round(Number(s.colorSamples) || 4), 2, 12);
  if (typeof s.colorA !== "string" || !s.colorA.startsWith("#")) s.colorA = DEFAULT_GRASS_SETTINGS.colorA;
  if (typeof s.colorB !== "string" || !s.colorB.startsWith("#")) s.colorB = DEFAULT_GRASS_SETTINGS.colorB;
  return s;
}

/**
 * Deterministic PRNG so grass looks consistent across reloads and peers.
 */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Port of createFullGrassGeometry from verekia/tslfx (src/shaders/grass/grass.ts)
 * supporting per-point density scaling for natural shoreline/slope/patch thinning.
 */
export function createPointGrassGeometry(options: {
  points: [number, number, number][];
  normals: [number, number, number][];
  densities?: number[];
  seed?: number;
  colorA: string;
  colorB: string;
  bladesPerPoint: number;
  clusterRadius: number;
  heightVariation: { min: number; max: number };
  widthVariation: { min: number; max: number };
  baseDarkness: number;
  colorSamples: number;
}): THREE.BufferGeometry {
  const { points, normals, densities } = options;
  const bladeCounts = points.map((_, idx) => {
    const d = densities ? Math.max(0, Math.min(1, densities[idx] ?? 1)) : 1;
    if (d <= 0.02) return 0;
    return Math.max(1, Math.round(options.bladesPerPoint * d));
  });
  const totalBladeCount = bladeCounts.reduce((acc, c) => acc + c, 0);
  const vertexCount = totalBladeCount * 3;

  const vertices = new Float32Array(vertexCount * 3);
  const normalArray = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const heights = new Float32Array(vertexCount);
  const bladeWidths = new Float32Array(vertexCount);
  const bladeVertIndices = new Float32Array(vertexCount);
  const indices = new Uint32Array(totalBladeCount * 3);

  const colorAVec = new THREE.Color(options.colorA);
  const colorBVec = new THREE.Color(options.colorB);

  const colorSamples: THREE.Color[] = [];
  const sampleCount = Math.max(2, options.colorSamples);
  for (let i = 0; i < sampleCount; i++) {
    const lerpValue = i / (sampleCount - 1);
    colorSamples.push(colorAVec.clone().lerp(colorBVec, lerpValue));
  }

  const tmpTerrainNormal = new THREE.Vector3();
  const tmpReference = new THREE.Vector3();
  const tmpTangent1 = new THREE.Vector3();
  const tmpTangent2 = new THREE.Vector3();
  const tmpOffset = new THREE.Vector3();
  const tmpOffsetComponent1 = new THREE.Vector3();
  const tmpOffsetComponent2 = new THREE.Vector3();

  const { min: minHeight, max: maxHeight } = options.heightVariation;
  const { min: minWidth, max: maxWidth } = options.widthVariation;
  const heightRange = maxHeight - minHeight;
  const widthRange = maxWidth - minWidth;
  const twoPi = 2 * Math.PI;
  const rand = mulberry32(options.seed ?? 1337);

  let bladeIndex = 0;

  for (let i = 0; i < points.length; i++) {
    const countForPoint = bladeCounts[i];
    if (countForPoint <= 0) continue;
    const d = densities ? Math.max(0, Math.min(1, densities[i] ?? 1)) : 1;
    const sizeScale = 0.55 + 0.45 * d;
    const [centerX, centerY, centerZ] = points[i];
    const normal = normals[i];
    tmpTerrainNormal.set(normal[0], normal[1], normal[2]).normalize();

    for (let j = 0; j < countForPoint; j++) {
      const vertexOffset = bladeIndex * 9;
      const colorOffset = bladeIndex * 9;
      const indexOffset = bladeIndex * 3;
      const heightOffset = bladeIndex * 3;

      const randomHeight = (minHeight + rand() * heightRange) * sizeScale;
      const randomWidth = (minWidth + rand() * widthRange) * (0.7 + 0.3 * d);

      const colorSampleIndex = Math.floor(rand() * sampleCount);
      const bladeColor = colorSamples[colorSampleIndex];
      const bladeColorR = bladeColor.r;
      const bladeColorG = bladeColor.g;
      const bladeColorB = bladeColor.b;

      let worldX: number;
      let worldY: number;
      let worldZ: number;

      if (j === 0) {
        worldX = centerX;
        worldY = centerY;
        worldZ = centerZ;
      } else {
        const angle = rand() * twoPi;
        const distance = Math.sqrt(rand()) * options.clusterRadius;

        const terrainUp = tmpTerrainNormal;
        tmpReference.set(
          Math.abs(terrainUp.y) < 0.9 ? 0 : 1,
          Math.abs(terrainUp.y) < 0.9 ? 1 : 0,
          0
        );
        tmpTangent1.crossVectors(terrainUp, tmpReference).normalize();
        tmpTangent2.crossVectors(terrainUp, tmpTangent1).normalize();

        const offsetX = Math.cos(angle) * distance;
        const offsetZ = Math.sin(angle) * distance;

        tmpOffsetComponent1.copy(tmpTangent1).multiplyScalar(offsetX);
        tmpOffsetComponent2.copy(tmpTangent2).multiplyScalar(offsetZ);
        tmpOffset.copy(tmpOffsetComponent1).add(tmpOffsetComponent2);

        worldX = centerX + tmpOffset.x;
        worldY = centerY + tmpOffset.y;
        worldZ = centerZ + tmpOffset.z;
      }

      for (let k = 0; k < 3; k++) {
        vertices[vertexOffset + k * 3 + 0] = worldX;
        vertices[vertexOffset + k * 3 + 1] = worldY;
        vertices[vertexOffset + k * 3 + 2] = worldZ;

        normalArray[vertexOffset + k * 3 + 0] = tmpTerrainNormal.x;
        normalArray[vertexOffset + k * 3 + 1] = tmpTerrainNormal.y;
        normalArray[vertexOffset + k * 3 + 2] = tmpTerrainNormal.z;

        heights[heightOffset + k] = randomHeight;
        bladeWidths[heightOffset + k] = randomWidth;
        bladeVertIndices[heightOffset + k] = k;
      }

      const tipBrightness =
        1 - options.baseDarkness + (randomHeight / Math.max(maxHeight, 0.001)) * options.baseDarkness;
      const baseBrightness = 1 - options.baseDarkness;

      for (let k = 0; k < 3; k++) {
        const brightness = k === 1 ? tipBrightness : baseBrightness;
        colors[colorOffset + k * 3 + 0] = bladeColorR * brightness;
        colors[colorOffset + k * 3 + 1] = bladeColorG * brightness;
        colors[colorOffset + k * 3 + 2] = bladeColorB * brightness;
      }

      indices[indexOffset + 0] = indexOffset + 0;
      indices[indexOffset + 1] = indexOffset + 2;
      indices[indexOffset + 2] = indexOffset + 1;

      bladeIndex++;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normalArray, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("bladeHeight", new THREE.BufferAttribute(heights, 1));
  geometry.setAttribute("bladeWidth", new THREE.BufferAttribute(bladeWidths, 1));
  geometry.setAttribute("bladeVertIdx", new THREE.BufferAttribute(bladeVertIndices, 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));

  geometry.computeBoundingBox();
  if (geometry.boundingBox) {
    const padXZ = options.clusterRadius + maxWidth;
    geometry.boundingBox.min.x -= padXZ;
    geometry.boundingBox.min.z -= padXZ;
    geometry.boundingBox.max.x += padXZ;
    geometry.boundingBox.max.z += padXZ;
    geometry.boundingBox.max.y += maxHeight;
    geometry.boundingSphere = new THREE.Sphere();
    geometry.boundingBox.getBoundingSphere(geometry.boundingSphere);
  }

  return geometry;
}

export function createFullGrassGeometry(options: {
  gridGeometry: THREE.BufferGeometry;
  colorA: string;
  colorB: string;
  bladesPerPoint: number;
  clusterRadius: number;
  heightVariation: { min: number; max: number };
  widthVariation: { min: number; max: number };
  baseDarkness: number;
  colorSamples: number;
}): THREE.BufferGeometry {
  const positionAttribute = options.gridGeometry.getAttribute("position");
  const normalAttribute = options.gridGeometry.getAttribute("normal");
  const points: [number, number, number][] = [];
  const normals: [number, number, number][] = [];

  for (let i = 0; i < positionAttribute.count; i++) {
    points.push([positionAttribute.getX(i), positionAttribute.getY(i), positionAttribute.getZ(i)]);
    normals.push(normalAttribute ? [normalAttribute.getX(i), normalAttribute.getY(i), normalAttribute.getZ(i)] : [0, 1, 0]);
  }
  return createPointGrassGeometry({ ...options, points, normals });
}

const grassVertexShader = `
  attribute float bladeHeight;
  attribute float bladeWidth;
  attribute float bladeVertIdx;

  uniform float uTime;
  uniform float uWindSpeed;
  uniform float uWindSize;
  uniform float uWindDisplacement;
  uniform float uUpBias;

  // Ashima 3D Simplex Noise (equivalent to MaterialX mx_noise_vec3)
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
    vec3 i  = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;
    i = mod289(i);
    vec4 p = permute(permute(permute(
              i.z + vec4(0.0, i1.z, i2.z, 1.0))
            + i.y + vec4(0.0, i1.y, i2.y, 1.0))
            + i.x + vec4(0.0, i1.x, i2.x, 1.0));
    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;
    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);
    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;
    vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }

  vec3 mxNoiseVec3(vec3 p) {
    return vec3(
      snoise(p),
      snoise(p + vec3(31.416, 47.853, 12.793)),
      snoise(p + vec3(93.137, 19.472, 65.284))
    );
  }

  void main() {
    vec3 worldPos = (modelMatrix * vec4(position, 1.0)).xyz;
    vec3 toCameraDir = normalize(cameraPosition - worldPos);

    vec3 up = vec3(0.0, 1.0, 0.0);
    vec3 rawRight = cross(up, toCameraDir);
    vec3 right = length(rawRight) > 0.0001 ? normalize(rawRight) : vec3(1.0, 0.0, 0.0);

    vec3 billboardUp = normalize(cross(toCameraDir, right));
    vec3 biasedUp = normalize(billboardUp + up * uUpBias);
    vec3 topCenter = biasedUp * bladeHeight;

    vec3 leftBase = right * (bladeWidth * -0.5);
    vec3 rightBase = right * (bladeWidth * 0.5);

    vec3 windNoise = mxNoiseVec3(worldPos / max(uWindSize, 0.001) + uTime * uWindSpeed);
    vec3 finalWindOffset = windNoise * vec3(uWindDisplacement, 0.0, uWindDisplacement);

    vec3 worldOffset;
    if (bladeVertIdx < 0.5) {
      worldOffset = leftBase;
    } else if (bladeVertIdx < 1.5) {
      worldOffset = topCenter + finalWindOffset;
    } else {
      worldOffset = rightBase;
    }

    vec3 localOffset = inverse(mat3(modelMatrix)) * worldOffset;
    csm_Position = position + localOffset;
  }
`;

export function createGrassShaderMaterial(options: {
  windSpeed: number;
  windSize: number;
  windDisplacement: number;
  upBias: number;
  opacity?: number;
}) {
  const opacity = options.opacity ?? 1;
  return new CustomShaderMaterial({
    baseMaterial: THREE.MeshLambertMaterial,
    vertexShader: grassVertexShader,
    uniforms: {
      uTime: { value: 0 },
      uWindSpeed: { value: options.windSpeed },
      uWindSize: { value: options.windSize },
      uWindDisplacement: { value: options.windDisplacement },
      uUpBias: { value: options.upBias },
    },
    vertexColors: true,
    side: THREE.DoubleSide,
    transparent: opacity < 1,
    opacity,
  });
}

export class GrassPatch extends THREE.Group {
  private grassMesh: THREE.Mesh;
  private hitMesh: THREE.Mesh;
  private material: CustomShaderMaterial<typeof THREE.MeshLambertMaterial>;
  private settings: GrassSettings;
  private size: { x: number; y: number; z: number };
  private startedAt = performance.now();
  private lastGeoKey = "";
  private resident = false;

  constructor(
    size: { x: number; y: number; z: number },
    props?: Partial<GrassSettings> | null,
    opacity = 1,
    scene?: THREE.Scene
  ) {
    super();
    this.size = {
      x: Math.max(0.5, size?.x || 5),
      y: Math.max(0.1, size?.y || 0.5),
      z: Math.max(0.5, size?.z || 5),
    };
    this.settings = normalizeGrassSettings(props);

    this.material = new CustomShaderMaterial({
      baseMaterial: THREE.MeshLambertMaterial,
      vertexShader: grassVertexShader,
      uniforms: {
        uTime: { value: 0 },
        uWindSpeed: { value: this.settings.windSpeed },
        uWindSize: { value: this.settings.windSize },
        uWindDisplacement: { value: this.settings.windDisplacement },
        uUpBias: { value: this.settings.upBias },
      },
      vertexColors: true,
      side: THREE.DoubleSide,
      transparent: opacity < 1,
      opacity,
    });

    this.material.onBeforeRender = () => {
      this.material.uniforms.uTime.value = (performance.now() - this.startedAt) * 0.001;
    };

    this.grassMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.grassMesh.receiveShadow = true;
    this.grassMesh.castShadow = false;
    this.add(this.grassMesh);

    // Invisible raycast/bounding-box helper so the editor can select and gizmo-frame the patch
    const hitGeo = new THREE.BoxGeometry(this.size.x, this.size.y, this.size.z);
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });
    this.hitMesh = new THREE.Mesh(hitGeo, hitMat);
    this.hitMesh.position.y = this.size.y * 0.5;
    this.add(this.hitMesh);

    zoneResource(scene, this, "grass", signal => {
      this.resident = true;
      this.rebuildGeometry();
      signal.addEventListener("abort", () => {
        this.resident = false;
        this.lastGeoKey = "";
        this.grassMesh.geometry.dispose();
        this.grassMesh.geometry = new THREE.BufferGeometry();
      }, { once: true });
    });
    this.setOpacity(opacity);

    this.addEventListener("removed", () => {
      this.dispose();
    });
  }

  private getGeometryKey(): string {
    const s = this.settings;
    return [
      this.size.x.toFixed(2),
      this.size.z.toFixed(2),
      s.colorA,
      s.colorB,
      s.bladesPerPoint,
      s.pointSpacing,
      s.clusterRadius,
      s.heightMin,
      s.heightMax,
      s.widthMin,
      s.widthMax,
      s.baseDarkness,
      s.colorSamples,
    ].join("|");
  }

  private rebuildGeometry() {
    if (!this.resident) return;
    const key = this.getGeometryKey();
    if (key === this.lastGeoKey) return;
    this.lastGeoKey = key;

    const segX = Math.max(1, Math.min(40, Math.round(this.size.x / this.settings.pointSpacing)));
    const segZ = Math.max(1, Math.min(40, Math.round(this.size.z / this.settings.pointSpacing)));

    const gridGeo = new THREE.PlaneGeometry(this.size.x, this.size.z, segX, segZ);
    gridGeo.rotateX(-Math.PI / 2);

    const newGeo = createFullGrassGeometry({
      gridGeometry: gridGeo,
      colorA: this.settings.colorA,
      colorB: this.settings.colorB,
      bladesPerPoint: this.settings.bladesPerPoint,
      clusterRadius: this.settings.clusterRadius,
      heightVariation: { min: this.settings.heightMin, max: this.settings.heightMax },
      widthVariation: { min: this.settings.widthMin, max: this.settings.widthMax },
      baseDarkness: this.settings.baseDarkness,
      colorSamples: this.settings.colorSamples,
    });
    gridGeo.dispose();

    const oldGeo = this.grassMesh.geometry;
    this.grassMesh.geometry = newGeo;
    oldGeo?.dispose();
  }

  resize(size: { x: number; y: number; z: number }) {
    this.size = {
      x: Math.max(0.5, size?.x || 5),
      y: Math.max(0.1, size?.y || 0.5),
      z: Math.max(0.5, size?.z || 5),
    };
    const oldHit = this.hitMesh.geometry;
    this.hitMesh.geometry = new THREE.BoxGeometry(this.size.x, this.size.y, this.size.z);
    this.hitMesh.position.y = this.size.y * 0.5;
    oldHit.dispose();
    this.rebuildGeometry();
  }

  updateSettings(props?: Partial<GrassSettings> | null) {
    this.settings = normalizeGrassSettings({ ...this.settings, ...(props || {}) });
    this.material.uniforms.uWindSpeed.value = this.settings.windSpeed;
    this.material.uniforms.uWindSize.value = this.settings.windSize;
    this.material.uniforms.uWindDisplacement.value = this.settings.windDisplacement;
    this.material.uniforms.uUpBias.value = this.settings.upBias;
    this.rebuildGeometry();
  }

  setOpacity(opacity: number) {
    const clamped = THREE.MathUtils.clamp(opacity ?? 1, 0, 1);
    this.material.transparent = clamped < 1;
    this.material.opacity = clamped;
    this.material.needsUpdate = true;
  }

  dispose() {
    this.grassMesh.geometry?.dispose();
    this.hitMesh.geometry?.dispose();
    this.material.dispose();
    (this.hitMesh.material as THREE.Material).dispose();
  }
}
