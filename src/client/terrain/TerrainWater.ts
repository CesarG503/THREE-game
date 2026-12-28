import { surfaceWeather } from '../weather/SurfaceWeather';
import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water2.js';
import { caveSection, FALL_Z, hasRiver, RIVER_PERIOD, riverWidth, riverX } from './BiomeProfiles';
import { grassHash } from './GrassTileData';
import type { TerrainField } from './TerrainField';
import type { TerrainBounds, TerrainSettings } from './TerrainSettings';

const SIZE = 128;
const TAU = Math.PI * 2;

function mapTexture(sample: (u: number, v: number) => number[]) {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let j = 0; j < SIZE; j++)
    for (let i = 0; i < SIZE; i++) {
      const [x, y, z] = sample((i + 0.5) / SIZE, (j + 0.5) / SIZE);
      data.set([Math.round((1 + x!) * 127.5), Math.round((1 + y!) * 127.5), Math.round(z! * 255), 255], 4 * (j * SIZE + i));
    }
  const texture = new THREE.DataTexture(data, SIZE, SIZE);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function flowMap(s: TerrainSettings) {
  return mapTexture((u, v) => {
    if (hasRiver(s)) {
      const z = -v * RIVER_PERIOD,
        tangent = riverX(s, z + 0.5) - riverX(s, z - 0.5);
      const x = u * RIVER_PERIOD - riverX(s, z);
      const dist = Math.abs(x - RIVER_PERIOD * Math.round(x / RIVER_PERIOD));
      const speed = (0.31 + 0.69 * Math.max(0, 1 - dist / riverWidth(s))) / Math.hypot(tangent, 1);
      return [tangent * speed, speed, 0];
    }
    if (s.biome === 'coast') return [-0.85, Math.sin(v * TAU * 3) * 0.22, 0];
    return [Math.cos(v * TAU * 2) * 0.14, Math.sin(u * TAU * 2) * 0.14, 0];
  });
}

function ripples(offset: number) {
  return mapTexture((u, v) => {
    const a = u * TAU,
      b = v * TAU;
    const x = 0.14 * Math.cos(3 * a + 2 * b + offset) + 0.09 * Math.sin(7 * a - 4 * b) + 0.04 * Math.sin(17 * a + 9 * b);
    const y = 0.18 * Math.sin(2 * a - 5 * b + offset) + 0.07 * Math.cos(9 * b + 4 * a) + 0.04 * Math.cos(15 * b - 11 * a);
    return [x, y, Math.sqrt(1 - x * x - y * y)];
  });
}

function createSurface(s: TerrainSettings) {
  const surface = new Water(new THREE.BufferGeometry(), {
    color: s.waterColor,
    flowMap: flowMap(s),
    normalMap0: ripples(0),
    normalMap1: ripples(2.64),
    textureWidth: 384,
    textureHeight: 384,
    flowSpeed: 0.068 * s.waveSpeed,
    clipBias: 0.002,
    reflectivity: s.biome === 'wetlands' ? 0.22 : 0.085,
    scale: RIVER_PERIOD / (s.biome === 'coast' ? 7 : 4.5),
  });
  const m = surface.material;
  m.depthWrite = false;
  m.uniforms.level = { value: s.waterLevel };
  m.uniforms.opacityWater = { value: s.waterOpacity };
  m.uniforms.coast = { value: s.biome === 'coast' ? 1 : 0 };
  m.vertexShader =
    'attribute vec2 terrainWater; varying vec2 shore;\n' +
    m.vertexShader.replace('vUv = uv;', 'vUv = uv; shore = terrainWater;');
  m.fragmentShader = surfaceWeather +
    'varying vec2 shore; uniform float level, opacityWater, coast;\n' +
    m.fragmentShader
      .replace(
        'float flowMapOffset0 =',
        `
      float depth = level - shore.x;
      if (depth <= 0.0 || shore.y < 0.05) discard;
      float flowMapOffset0 =`,
      )
      .replace(
        'gl_FragColor = vec4( color, 1.0 ) * mix( refractColor, reflectColor, reflectance );',
        `
      vec3 submerged = mix(refractColor.rgb, color, clamp(0.24+depth*0.4,0.0,0.91));
      vec3 result = mix(submerged,reflectColor.rgb,reflectance);
      vec2 wx=vUv*vec2(96.,-96.);
      if(precipitation.x>0.0) result+=vec3(.31,.39,.42)*precipitation.x*dropRing(wx);
      float chop=precipitation.z*sin(dot(wx,vec2(2.1,1.7))+precipitation.w*3.+normal.y*4.);
      result*=1.+.11*chop;
      float edge = 1.0-smoothstep(0.015,0.12+coast*0.30,depth+normal.x*0.21);
      result = mix(result, vec3(0.76,0.92,0.88), edge*min(1.,0.10+coast*0.68+precipitation.z*0.42));
      gl_FragColor = vec4(result, opacityWater*smoothstep(0.05,0.5,shore.y)*smoothstep(0.0,0.10,depth));`,
      );
  return surface;
}

function fallCurtain(x: number, z: number, high: number, low: number, reach: number) {
  const geo = new THREE.PlaneGeometry(1.56, high - low, 12, 18);
  const position = geo.getAttribute('position'),
    uv = geo.getAttribute('uv');
  for (let i = 0; i < position.count; i++) {
    const t = 1 - uv.getY(i),
      side = uv.getX(i) - 0.5;
    position.setXYZ(
      i,
      x - reach * Math.sqrt(t) + 0.038 * Math.cos(side * 23),
      high - (high - low) * t,
      z + side * (1.56 + t * 0.46),
    );
  }
  geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    vertexShader: `
      varying vec2 v;
      void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `
      varying vec2 v; uniform float time;
      void main() {
        float t=v.y*9.0+time*5.0;
        float a=v.x*47.0+0.47*sin(t*1.6+v.x*7.0);
        float streak=0.5+0.24*sin(a)+0.13*sin(3.3*a+t)+0.13*cos(2.4*a-t*0.65);
        float mist=1.0-smoothstep(0.0,0.27,v.y);
        float edge=smoothstep(0.0,0.12,min(v.x,1.0-v.x)+0.025*sin(t));
        gl_FragColor=vec4(mix(vec3(0.08,0.39,0.44),vec3(0.91,1.0,1.0),min(1.0,streak+mist)),edge*(0.36+0.58*streak));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'Cascada';
  mesh.renderOrder = 2;
  mesh.userData.ignorePlacementRaycast = true;
  mesh.raycast = () => {};
  return mesh;
}

// All coplanar sector meshes share one Water2 pair of render targets.
// Only the first visible sector captures the scene, hiding all sibling water during both passes.
export class TerrainWater {
  readonly group = new THREE.Group();
  private water?: Water;
  private captured = new WeakSet<THREE.Camera>();
  private field!: TerrainField;
  private bounds: TerrainBounds | null = null;
  private fall?: ReturnType<typeof fallCurtain>;
  private current?: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private time = 0;
  private fallKey = '';
  private signature = '';
  private splash = new THREE.Vector3();
  constructor(parent: THREE.Group,private precipitation={value:new THREE.Vector4()}) {
    parent.add(this.group);
    this.group.name = 'Agua y corrientes';
    this.group.userData.ignorePlacementRaycast = true;
  }
  configure(field: TerrainField, bounds: TerrainBounds | null) {
    this.field = field;
    this.bounds = bounds;
    const s = field.settings;
    const signature =
      s.enabled && s.waterEnabled && s.water2 ? JSON.stringify([s.biome, s.waterLevel, s.waveSpeed, s.seed]) : '';
    if (signature !== this.signature) {
      this.release();
      this.signature = signature;
      if (signature) this.water = createSurface(s);
    }
    if (!this.water) return;
    this.water.material.uniforms.precipitation=this.precipitation;
    this.water.material.uniforms.color!.value.set(s.waterColor);
    this.water.material.uniforms.opacityWater!.value = s.waterOpacity;
    if (!hasRiver(s)) return;
    if (!this.current) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(140 * 3), 3).setUsage(THREE.DynamicDrawUsage));
      this.current = new THREE.Points(
        geo,
        new THREE.PointsMaterial({ color: 0xd9fff5, size: 0.082, transparent: true, opacity: 0.74, depthWrite: false }),
      );
      this.current.name = 'Espuma de corriente';
      this.current.userData.ignorePlacementRaycast = true;
      this.current.raycast = () => {};
      this.current.frustumCulled = false;
      this.current.renderOrder = 3;
      this.group.add(this.current);
    }
    // Avoid recreating the curtain for cosmetic changes, including tree style edits.
    const key = JSON.stringify([s.baseHeight, s.height, s.scale, s.waterMode, s.strokes, bounds]);
    if (key === this.fallKey) return;
    this.fallKey = key;
    if (this.fall) {
      this.fall.removeFromParent();
      this.fall.material.dispose();
      this.fall.geometry.dispose();
      this.fall = undefined;
    }
    const lip = riverX(s, FALL_Z) + riverWidth(s) + 0.33;
    const y = Math.min(field.height(lip, FALL_Z), caveSection(s, lip, FALL_Z)?.floor ?? Infinity);
    const end = lip - 2.26;
    if (
      y > s.waterLevel + 1 &&
      this.inside(lip, FALL_Z) &&
      this.inside(end, FALL_Z) &&
      field.density(lip, y - 0.27, FALL_Z) > 0 &&
      this.submerged(end, FALL_Z)
    ) {
      this.fall = fallCurtain(lip, FALL_Z, y + 0.03, s.waterLevel, lip - end);
      this.splash.set(end, s.waterLevel, FALL_Z);
      this.group.add(this.fall);
    }
  }
  private inside(x: number, z: number) {
    const b = this.bounds;
    return !b || (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ);
  }
  private submerged(x: number, z: number) {
    const p = this.field.sample(x, z),
      s = this.field.settings;
    return p.water > 0.1 && this.field.density(x, s.waterLevel, z, p.height) < 0;
  }
  sector(geo: THREE.BufferGeometry, standard: THREE.Material) {
    const water = this.water;
    const mesh = new THREE.Mesh(geo, water?.material ?? standard);
    mesh.name = 'Agua del terreno';
    mesh.userData.ignorePlacementRaycast = true;
    mesh.raycast = () => {};
    mesh.visible = !!geo.index?.count;
    if (water && mesh.visible) {
      const position = geo.getAttribute('position');
      const uv = new Float32Array(position.count * 2);
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i),
          z = position.getZ(i);
        position.setXYZ(i, x, -z, 0);
        uv[i * 2] = x / RIVER_PERIOD;
        uv[i * 2 + 1] = -z / RIVER_PERIOD;
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = this.field.settings.waterLevel;
      mesh.onBeforeRender = (renderer, scene, camera, geometry, material, group) => {
        if (this.captured.has(camera)) return;
        this.captured.add(camera);
        water.matrixWorld.copy(mesh.matrixWorld);
        this.group.visible = false;
        try {
          water.onBeforeRender(renderer, scene, camera, geometry, material, group);
        } finally {
          this.group.visible = true;
        }
      };
    }
    if (mesh.visible) {
      if (!water) geo.computeVertexNormals();
      geo.computeBoundingSphere();
    }
    this.group.add(mesh);
    return mesh;
  }
  update(dt: number, focus: { x: number; z: number }, loaded: (x: number, z: number) => boolean) {
    if (!this.water) return;
    this.captured = new WeakSet();
    if (!this.current) return;
    const s = this.field.settings;
    this.time += Math.min(0.1, dt) * s.waveSpeed;
    const fall = this.fall,
      pos = this.current.geometry.getAttribute('position');
    let count = 0;
    if (fall) {
      fall.visible =
        loaded(this.splash.x, this.splash.z) && Math.hypot(focus.x - this.splash.x, focus.z - this.splash.z) < 95;
      fall.material.uniforms.time!.value = this.time;
      if (fall.visible)
        for (let i = 0; i < 44; i++) {
          const t = (this.time * 1.7 + i * 0.39) % 1;
          pos.setXYZ(
            count++,
            this.splash.x - t * (0.3 + grassHash(i, 1, s.seed)),
            this.splash.y + 0.09 + 1.6 * t * (1 - t),
            FALL_Z + 2.1 * (grassHash(i, 2, s.seed) - 0.5),
          );
        }
    }
    // Wrap a moving pool around the observer. Never draw foam on dry strokes or unloaded land.
    for (let i = 0; i < 96; i++) {
      const phase = i * 1.01 + this.time * (0.58 + 0.55 * grassHash(i, 4, s.seed));
      const z = phase - RIVER_PERIOD * Math.floor((phase - focus.z) / RIVER_PERIOD + 0.5);
      const x = riverX(s, z) + (grassHash(i, 6, s.seed) - 0.5) * riverWidth(s) * 1.54;
      if (Math.abs(x - focus.x) > 52 || !this.inside(x, z) || !loaded(x, z) || !this.submerged(x, z)) continue;
      pos.setXYZ(count++, x, s.waterLevel + 0.041, z);
    }
    pos.needsUpdate = true;
    this.current.geometry.setDrawRange(0, count);
  }
  private release() {
    if (this.water) {
      const uniforms = this.water.material.uniforms;
      for (const name of ['tReflectionMap', 'tRefractionMap']) uniforms[name]!.value.renderTarget?.dispose();
      for (const name of ['tNormalMap0', 'tNormalMap1', 'tFlowMap']) uniforms[name]!.value.dispose();
      this.water.geometry.dispose();
      this.water.material.dispose();
      this.water = undefined;
    }
    for (const effect of [this.fall, this.current])
      if (effect) {
        effect.removeFromParent();
        effect.geometry.dispose();
        effect.material.dispose();
      }
    this.fall = undefined;
    this.current = undefined;
    this.fallKey = '';
  }
  dispose() {
    this.release();
    this.group.removeFromParent();
  }
}
