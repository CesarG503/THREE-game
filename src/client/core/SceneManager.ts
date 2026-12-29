import {celestialSettings,moonPhase} from '../platform/CelestialSettings';
import type { WeatherManager } from '../weather/WeatherManager';
import { shadowCentre, StillShadow } from "../map/StillShadow";
import { DEFAULT_MAP_DISTANCE, mapViewDistance, MapVisualZones } from "../map/MapVisualZones";
import { trackEngine } from "../platform/telemetry";
import {updateSubsurface} from "../fx/SubsurfaceMaterial";
import { AnimatedTextureRuntime } from "../fx/AnimatedTextureRuntime";
import * as THREE from "three";
import { CameraShaderPipeline } from "../fx/CameraShaderPipeline";
import { readPlayerGraphics, savePlayerGraphics, shadowsFor, type PlayerGraphics } from "./playerGraphics";
import { Sky } from "three/addons/objects/Sky.js";
import { SunMoonVisual } from "./SunMoonVisual";
import { normalizeSolarVisualTimeline, sampleSolarVisualPoints } from "../platform/solarVisualTimeline";
import { getSkyboxPresetDefaults } from "../platform/skyboxPresets";
import { sampleCameraLayers } from "../fx/DayCameraLayers";
import { calculateSolarCyclePosition, interpolateTimelineState, type TimelineKeyframe } from "../platform/timelineDefaults";
import type { DeathCubeEnvironmentConfig } from "../types/experienceMode.types";
import { DeathCubeEnvironment } from "../ui/deathScreen/DeathCubeEnvironment";
import { MapLandscapeLayer } from "../procedural/landscapes/MapLandscape";

const SKYBOX_PREFIX = "skybox:";
const SKYBOX_FACE_LAYOUT = {
  px: { x: 2, y: 1 },
  nx: { x: 0, y: 1 },
  py: { x: 1, y: 0 },
  ny: { x: 1, y: 2 },
  pz: { x: 1, y: 1 },
  nz: { x: 3, y: 1 }
};

export class SceneManager {
  container: HTMLElement | null;
  scene: THREE.Scene;
  mapZones: MapVisualZones;
  /** The player's own setting, or what the map asks for, or the usual. */
  get mapDistance() { return this.currentRenderDistance ?? this.savedDistance ?? DEFAULT_MAP_DISTANCE; }
  private savedDistance: number | undefined;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  animatedTextures: AnimatedTextureRuntime;
  cameraShaders: CameraShaderPipeline;
  private lastCameraLayers?: ReturnType<typeof sampleCameraLayers>;
  get activeCameraLayers() { return this.lastCameraLayers; }
  graphics: PlayerGraphics = readPlayerGraphics();
  ambientLight: THREE.AmbientLight;
  dirLight: THREE.DirectionalLight;
  stars: THREE.Points | null;
  currentRenderDistance: number | undefined;
  skyMesh: Sky | null = null;
  sunMoonVisual: SunMoonVisual;
  sunVec: THREE.Vector3;
  lastShadowQuality: string | null = null;
  lastFrustumRenderDistance: number | null = null;
  private boundResize: () => void;
  private skyboxCache: Map<string, Promise<THREE.CubeTexture>>;
  private skyboxTextureByUrl: Map<string, THREE.CubeTexture>;
  private loadedSkyboxTextures: Set<THREE.CubeTexture>;
  private activeSkyboxTexture: THREE.CubeTexture | null;
  private skyboxTransitionMesh: THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial> | null;
  private skyboxTransitionMaterial: THREE.ShaderMaterial | null;
  private skyboxTransitionKey: string | null;
  private skyboxTransitionRequestId: number;
  private activeVisualSkyType: string | null;
  /** Landscape atlas a death experience shows instead of the map's sky (null = the map's sky). */
  private deathSkyOverride: string | null = null;
  private skyboxRequestId: number;
  private renderUpdaters = new Set<(timeSeconds: number) => void>();
  /** 3D layers drawn over the world, under the DOM HUD (death-experience emblems). */
  private overlayPasses = new Set<{ render(renderer: THREE.WebGLRenderer, aspect: number): void }>();
  private deathScene: DeathCubeEnvironment | null = null;
  private mapLandscape: MapLandscapeLayer | null = null;
  /** Editor preview of `landscape3d`; wins over the map config until cleared (undefined). */
  private landscapePreview: unknown = undefined;
  private savedLandscape: unknown = null;
  private deathSceneSignature = "";
  private removeDeathSceneUpdater: (() => void) | null = null;
  private pendingDeathScene: { config: DeathCubeEnvironmentConfig; reducedMotion: boolean; signature: string } | null = null;
  private deathSceneRefreshTimer: number | null = null;
  private renderScale = 1;
  private shadowCentre = new THREE.Vector3();
  private stillShadow: StillShadow | null = null;
  private frameMsAverage = 16.7;
  private lastRenderScaleChange = 0;
  /** A larger image that turned out too heavy is not tried again at once: every change stops the game for a moment. */
  private lastRaise = -Infinity;
  private raiseWait = 1200;

  constructor(containerId: any) {
    this.container = document.getElementById(containerId);
    this.scene = new THREE.Scene();
    this.mapZones = new MapVisualZones(this.scene);
    this.scene.onAfterRender = (renderer, _scene, camera) => { if (camera === this.camera) this.mapZones.drew(renderer as THREE.WebGLRenderer, camera); };
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0x87ceeb, 10, 50);
    this.scene.environment = null;
    this.skyboxCache = new Map();
    this.skyboxTextureByUrl = new Map();
    this.loadedSkyboxTextures = new Set();
    this.activeSkyboxTexture = null;
    this.skyboxTransitionMesh = null;
    this.skyboxTransitionMaterial = null;
    this.skyboxTransitionKey = null;
    this.skyboxTransitionRequestId = 0;
    this.activeVisualSkyType = null;
    this.skyboxRequestId = 0;
    this.sunVec = new THREE.Vector3();

    const viewportWidth = window.visualViewport?.width || window.innerWidth;
    const viewportHeight = window.visualViewport?.height || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(75, viewportWidth / viewportHeight, 0.1, 1000);
    this.camera.position.set(0, 5, 10);
    this.sunMoonVisual = new SunMoonVisual(this.scene, this.camera);
    this.skyMesh = this.sunMoonVisual.atmosphere;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(viewportWidth, viewportHeight);
    // Replaces Three's own message, so it is written here too.
    this.renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
      trackEngine("shaders", "compile_failed");
      console.error("[Shader]", gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment));
    };
    this.animatedTextures = new AnimatedTextureRuntime(this.renderer);
    this.cameraShaders = new CameraShaderPipeline(this.renderer, this.scene, this.camera);
    this.cameraShaders.allow(this.graphics.effects);
    this.renderer.shadowMap.enabled = true;
    if (this.container) {
      this.container.appendChild(this.renderer.domElement);
    }

    this.initLights();
    this.initFloor();

    this.boundResize = this.onWindowResize.bind(this);
    window.addEventListener("resize", this.boundResize);
    window.visualViewport?.addEventListener("resize", this.boundResize);
  }

  initLights() {
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    this.scene.add(this.ambientLight);

    this.dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
    this.dirLight.position.set(10, 20, 10);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.camera.top = 20;
    this.dirLight.shadow.camera.bottom = -20;
    this.dirLight.shadow.camera.left = -20;
    this.dirLight.shadow.camera.right = 20;
    this.dirLight.shadow.mapSize.width = 2048;
    this.dirLight.shadow.mapSize.height = 2048;
    this.scene.add(this.dirLight);
  }

  initFloor() {
    // Floor plane is now managed by Game (main_rapier.js) dynamically

    // Initialize stars (hidden by default)
    this.createStars();
  }

  private stellarClock={value:new THREE.Vector2()};
  createStars() {
    const starGeometry = new THREE.BufferGeometry();
    const starMaterial = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.25,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      fog: false
    });

    // Keep stars on the far plane even on small maps with short draw distances.
    // Point diameter is in screen pixels and the same sky is seen by all peers.
    starMaterial.onBeforeCompile = shader => {
      shader.uniforms.stellarClock=this.stellarClock;
      shader.vertexShader = "uniform vec2 stellarClock; varying float stellar;\n" + shader.vertexShader.replace(
        "#include <project_vertex>", `
          #include <project_vertex>
          gl_Position.z = gl_Position.w;
          stellar = smoothstep(300., 630., length(position));
          stellar *= 1.-stellarClock.y*(.5+.5*sin(position.x+stellarClock.x*(1.2+stellar)));
        `).replace("gl_PointSize = size;", "gl_PointSize = 1.35 + 2.25 * stellar * stellar;");
      shader.fragmentShader = "varying float stellar;\n"+shader.fragmentShader.replace(
        "#include <color_fragment>", `
          vec2 d = gl_PointCoord - 0.5;
          diffuseColor.a *= (0.35 + 0.65 * stellar) * (1. - smoothstep(.03,.27,dot(d,d)));
          diffuseColor.rgb *= mix(vec3(.65,.8,1.),vec3(1.,.94,.79),stellar);
        `);
    };
    starMaterial.sizeAttenuation=false;
    const starVertices = [];
    let seed=49201;
    const starRandom=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    for (let i = 0; i < 2500; i++) {
      const u = starRandom();
      const v = starRandom();
      const theta = u * 2.0 * Math.PI;
      const phi = Math.acos(2.0 * v - 1.0);
      const radius = 300 + starRandom() * 300;
      const x = radius * Math.sin(phi) * Math.cos(theta);
      let y = Math.abs(radius * Math.cos(phi)) + 30; // High elevated dome above player
      const z = radius * Math.sin(phi) * Math.sin(theta);
      starVertices.push(x, y, z);
    }

    starGeometry.setAttribute("position", new THREE.Float32BufferAttribute(starVertices, 3));
    this.stars = new THREE.Points(starGeometry, starMaterial);
    this.stars.visible = false;
    this.stars.renderOrder = -930;
    this.stars.frustumCulled=false;
    this.scene.add(this.stars);
  }

  private isSkyboxType(value: any): value is string {
    return typeof value === "string" && value.startsWith(SKYBOX_PREFIX);
  }

  private createSkyboxTransitionMesh() {
    if (this.skyboxTransitionMesh && this.skyboxTransitionMaterial) return;

    this.skyboxTransitionMaterial = new THREE.ShaderMaterial({
      uniforms: {
        mapA: { value: null },
        mapB: { value: null },
        blend: { value: 0 }
      },
      vertexShader: `
        varying vec3 vDirection;
        void main() {
          vDirection = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform samplerCube mapA;
        uniform samplerCube mapB;
        uniform float blend;
        varying vec3 vDirection;
        void main() {
          vec3 dir = normalize(vDirection);
          vec4 colorA = textureCube(mapA, dir);
          vec4 colorB = textureCube(mapB, dir);
          gl_FragColor = vec4(mix(colorA.rgb, colorB.rgb, clamp(blend, 0.0, 1.0)), 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false
    });

    const geometry = new THREE.BoxGeometry(2, 2, 2);
    this.skyboxTransitionMesh = new THREE.Mesh(geometry, this.skyboxTransitionMaterial);
    this.skyboxTransitionMesh.name = "skyboxTransitionMesh";
    this.skyboxTransitionMesh.userData.ignorePlacementRaycast = true;
    this.skyboxTransitionMesh.raycast = () => {};
    this.skyboxTransitionMesh.visible = false;
    this.skyboxTransitionMesh.frustumCulled = false;
    this.skyboxTransitionMesh.renderOrder = -1000;
    this.scene.add(this.skyboxTransitionMesh);
  }

  private hideSkyboxTransition() {
    if (this.skyboxTransitionMesh) this.skyboxTransitionMesh.visible = false;
    this.skyboxTransitionKey = null;
  }

  private updateSkyboxTransition(fromType: any, toType: any, blend: number, rotationRad: number) {
    if (!this.isSkyboxType(fromType) || !this.isSkyboxType(toType) || fromType === toType) {
      this.hideSkyboxTransition();
      return false;
    }

    const clampedBlend = THREE.MathUtils.clamp(blend, 0, 1);
    const fromUrl = fromType.slice(SKYBOX_PREFIX.length);
    const toUrl = toType.slice(SKYBOX_PREFIX.length);
    const key = `${fromUrl}|${toUrl}`;
    this.createSkyboxTransitionMesh();

    if (!this.skyboxTransitionMesh || !this.skyboxTransitionMaterial) return false;

    this.skyboxTransitionMesh.position.copy(this.camera.position);
    this.skyboxTransitionMesh.rotation.set(0, rotationRad, 0);

    if (this.skyboxTransitionKey !== key) {
      this.skyboxTransitionKey = key;
      const fallbackTexture = this.skyboxTextureByUrl.get(fromUrl);
      if (fallbackTexture) {
        this.skyboxTransitionMaterial.uniforms.mapA.value = fallbackTexture;
        this.skyboxTransitionMaterial.uniforms.mapB.value = fallbackTexture;
        this.skyboxTransitionMaterial.uniforms.blend.value = 0;
        this.skyboxTransitionMesh.visible = true;
        this.scene.background = null;
        this.scene.environment = fallbackTexture;
        this.activeSkyboxTexture = fallbackTexture;
      } else {
        this.skyboxTransitionMesh.visible = false;
      }
      const requestId = ++this.skyboxTransitionRequestId;

      Promise.all([
        this.loadSkyboxFromAtlas(fromUrl),
        this.loadSkyboxFromAtlas(toUrl)
      ]).then(([textureA, textureB]) => {
        if (requestId !== this.skyboxTransitionRequestId || this.skyboxTransitionKey !== key) return;
        if (!this.skyboxTransitionMaterial || !this.skyboxTransitionMesh) return;
        this.skyboxTransitionMaterial.uniforms.mapA.value = textureA;
        this.skyboxTransitionMaterial.uniforms.mapB.value = textureB;
        this.skyboxTransitionMaterial.needsUpdate = true;
        this.skyboxTransitionMesh.visible = true;
      }).catch((error) => {
        console.warn("Failed to prepare skybox transition", error);
      });
    }

    const textureA = this.skyboxTransitionMaterial.uniforms.mapA.value as THREE.CubeTexture | null;
    const textureB = this.skyboxTransitionMaterial.uniforms.mapB.value as THREE.CubeTexture | null;
    if (!textureA || !textureB) {
      if (this.activeVisualSkyType !== fromType) this.setSky(fromType);
      return true;
    }

    this.scene.background = null;
    this.skyboxTransitionMaterial.uniforms.blend.value = clampedBlend;
    this.scene.environment = clampedBlend < 0.5 ? textureA : textureB;
    this.activeSkyboxTexture = clampedBlend < 0.5 ? textureA : textureB;
    this.activeVisualSkyType = `transition:${key}`;
    this.skyboxTransitionMesh.visible = true;
    return true;
  }

  setSky(type: any) {
    const skyType = type || "day";
    this.activeVisualSkyType = skyType;
    const requestId = ++this.skyboxRequestId;

    if (typeof skyType === "string" && skyType.startsWith(SKYBOX_PREFIX)) {
      const atlasUrl = skyType.slice(SKYBOX_PREFIX.length);
      this.loadSkyboxFromAtlas(atlasUrl)
        .then((texture) => {
          if (requestId !== this.skyboxRequestId) return;
          this.setActiveSkybox(texture);
        })
        .catch((error) => {
          console.warn("Failed to load skybox cubemap", atlasUrl, error);
          if (requestId === this.skyboxRequestId) this.applyColorSky("day");
        });
      return;
    }

    this.applyColorSky(skyType);
  }

  private applyDefaultLighting() {
    // ALWAYS use Day/Default lighting to preserve object colors
    if (this.ambientLight) {
      this.ambientLight.intensity = 0.6;
      this.ambientLight.color.setHex(0xffffff);
    }
    if (this.dirLight) {
      this.dirLight.intensity = 0.8;
      this.dirLight.color.setHex(0xffffff);
      this.dirLight.position.set(10, 20, 10);
    }
  }

  private applyColorSky(type: any) {
    this.clearActiveSkybox();

    if (type === "night") {
      this.scene.background = new THREE.Color(0x020210);
      this.scene.fog = new THREE.FogExp2(0x020210, 0.015);
    } else if (type === "sunset") {
      const sunsetColor = 0xffae88;
      this.scene.background = new THREE.Color(sunsetColor);
      this.scene.fog = new THREE.Fog(sunsetColor, 10, 60);
    } else {
      this.scene.background = new THREE.Color(0x87ceeb);
      this.scene.fog = new THREE.Fog(0x87ceeb, 10, 50);
    }

    if (this.currentRenderDistance !== undefined) {
      this.setRenderDistance(this.currentRenderDistance);
    }
  }

  private setActiveSkybox(texture: THREE.CubeTexture) {
    this.activeSkyboxTexture = texture;
    this.scene.background = texture;
    this.scene.environment = texture;
    this.scene.fog = null;
  }

  private clearActiveSkybox() {
    this.scene.environment = null;
    if (this.activeSkyboxTexture) {
      this.activeSkyboxTexture = null;
    }
  }

  private loadSkyboxFromAtlas(atlasUrl: string): Promise<THREE.CubeTexture> {
    const cached = this.skyboxCache.get(atlasUrl);
    if (cached) return cached;

    const promise = new Promise<THREE.CubeTexture>((resolve, reject) => {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.onload = () => {
        try {
          const faceSize = Math.min(image.width / 4, image.height / 3);
          const faces = [
            this.extractSkyboxFace(image, faceSize, SKYBOX_FACE_LAYOUT.px),
            this.extractSkyboxFace(image, faceSize, SKYBOX_FACE_LAYOUT.nx),
            this.extractSkyboxFace(image, faceSize, SKYBOX_FACE_LAYOUT.py),
            this.extractSkyboxFace(image, faceSize, SKYBOX_FACE_LAYOUT.ny),
            this.extractSkyboxFace(image, faceSize, SKYBOX_FACE_LAYOUT.pz),
            this.extractSkyboxFace(image, faceSize, SKYBOX_FACE_LAYOUT.nz)
          ];
          const texture = new THREE.CubeTexture(faces);
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.needsUpdate = true;
          this.skyboxTextureByUrl.set(atlasUrl, texture);
          this.loadedSkyboxTextures.add(texture);
          resolve(texture);
        } catch (error) {
          reject(error);
        }
      };
      image.onerror = () => reject(new Error(`Could not load ${atlasUrl}`));
      image.src = atlasUrl;
    });

    this.skyboxCache.set(atlasUrl, promise);
    return promise;
  }

  private extractSkyboxFace(image: HTMLImageElement, faceSize: number, face: { x: number; y: number }) {
    const canvas = document.createElement("canvas");
    canvas.width = faceSize;
    canvas.height = faceSize;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not create canvas context for skybox");
    ctx.drawImage(
      image,
      face.x * faceSize,
      face.y * faceSize,
      faceSize,
      faceSize,
      0,
      0,
      faceSize,
      faceSize
    );
    return canvas;
  }

  private viewportInsets: { left: number; top: number; right: number; bottom: number } | null = null;
  private canvasStyle: { position: string; left: string; top: string; width: string; height: string } | null = null;
  private viewportSize() {
    const insets = this.viewportInsets;
    return { width: Math.max(1, (window.visualViewport?.width || window.innerWidth) - (insets?.left || 0) - (insets?.right || 0)), height: Math.max(1, (window.visualViewport?.height || window.innerHeight) - (insets?.top || 0) - (insets?.bottom || 0)) };
  }
  setViewportInsets(insets: { left: number; top: number; right: number; bottom: number } | null) {
    const style = this.renderer.domElement.style;
    if (insets && !this.canvasStyle) this.canvasStyle = { position: style.position, left: style.left, top: style.top, width: style.width, height: style.height };
    this.viewportInsets = insets;
    if (insets) { style.position = "fixed"; style.left = `${insets.left}px`; style.top = `${insets.top}px`; }
    this.onWindowResize();
    if (!insets && this.canvasStyle) { Object.assign(style, this.canvasStyle); this.canvasStyle = null; }
  }
  onWindowResize() {
    const { width, height } = this.viewportSize();
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.deathScene) {
      this.deathScene.camera.aspect = width / height;
      this.deathScene.camera.updateProjectionMatrix();
    }
    this.renderer.setSize(width, height);
    this.cameraShaders.resize(width, height);
  }

  /** Adjust only the 3D drawing buffer; DOM controls and HUD keep full resolution. */
  updateAdaptiveRenderScale(frameSeconds: number) {
    if (!Number.isFinite(frameSeconds) || frameSeconds <= 0) return;
    const frameMs = Math.min(500, frameSeconds * 1000);
    this.frameMsAverage += (frameMs - this.frameMsAverage) * 0.18;
    const now = performance.now();
    if (now - this.lastRenderScaleChange < 1200) return;
    let next = this.renderScale;
    if (this.frameMsAverage > 100) next = 0.5;
    else if (this.frameMsAverage > 32) next = Math.max(0.65, Math.round((next - 0.1) * 100) / 100);
    else if (this.frameMsAverage < 20) next = Math.min(1, Math.round((next + 0.1) * 100) / 100);
    if (next === this.renderScale) return;
    if (next > this.renderScale) {
      if (now - this.lastRenderScaleChange < this.raiseWait) return;
      this.lastRaise = now;
    } else this.raiseWait = now - this.lastRaise < 10000 ? Math.min(60000, Math.max(5000, this.raiseWait * 2)) : 1200;
    this.renderScale = next;
    this.lastRenderScaleChange = now;
    this.renderer.setPixelRatio(next);
    const { width, height } = this.viewportSize();
    this.cameraShaders.resize(width, height);
  }

  setRenderDistance(distance: any) {
    this.currentRenderDistance = distance;
    if (this.camera) {
      this.camera.far = distance;
      this.camera.updateProjectionMatrix();
    }
    const fog = this.scene.fog;
    if (fog instanceof THREE.Fog) {
      fog.far = distance;
    } else if (fog instanceof THREE.FogExp2) {
      fog.density = 1.5 / distance;
    }
  }

  /** The player's own limits; `config` is the map's lighting, applied again under them. */
  setPlayerGraphics(change: Partial<PlayerGraphics>, config: any) {
    this.graphics = { ...this.graphics, ...change };
    savePlayerGraphics(this.graphics);
    this.cameraShaders.allow(this.graphics.effects);
    this.updateLightingAndSky(config);
  }

  updateLightingAndSky(config: any, nextMidnight?: TimelineKeyframe, weather?: WeatherManager, seconds=0, day=0) {
    if (!config) return;
    this.savedDistance = mapViewDistance(config.viewDistance);
    this.savedLandscape = config.landscape3d ?? null;
    this.refreshLandscape();

    const isDynamicCycle = config.timeOfDay !== undefined || !!config.enableDayNightCycle || !!config.isCycleSimulating;
    const interpolated = isDynamicCycle
      ? interpolateTimelineState(config.dayNightTimeline, config.timeOfDay ?? 12, nextMidnight, true) : null;
    const visualConfig = interpolated ? { ...config, ...interpolated } : config;
    const layers = sampleCameraLayers(config.cameraLayers ?? [], interpolated);
    if (layers !== this.lastCameraLayers) {
      this.cameraShaders.configure(layers);
      this.lastCameraLayers = layers;
    }

    // 1. Shadow Quality configuration (High Performance default)
    const shadowQuality = shadowsFor(visualConfig.shadowQuality || "medium", this.graphics.shadows);
    const renderDistance = this.currentRenderDistance || 100;
    
    if (shadowQuality !== this.lastShadowQuality || renderDistance !== this.lastFrustumRenderDistance) {
      this.lastShadowQuality = shadowQuality;
      this.lastFrustumRenderDistance = renderDistance;
      
      if (shadowQuality === "off") {
        this.dirLight.castShadow = false;
        this.renderer.shadowMap.enabled = false;
      } else {
        this.renderer.shadowMap.enabled = true;
        this.dirLight.castShadow = true;
        
        let mapSize = 1024;
        let frustumSizeMultiplier = 0.8;
        
        if (shadowQuality === "low") {
          mapSize = 512;
          frustumSizeMultiplier = 0.5;
        } else if (shadowQuality === "medium") {
          mapSize = 1024;
          frustumSizeMultiplier = 0.8;
        } else if (shadowQuality === "high") {
          mapSize = 2048;
          frustumSizeMultiplier = 1.2;
        }
        
        const frustumSize = renderDistance * frustumSizeMultiplier;
        
        this.dirLight.shadow.mapSize.width = mapSize;
        this.dirLight.shadow.mapSize.height = mapSize;
        
        const cam = this.dirLight.shadow.camera;
        cam.left = -frustumSize;
        cam.right = frustumSize;
        cam.top = frustumSize;
        cam.bottom = -frustumSize;
        
        // Large offset and far plane to ensure tall walls, ceilings, and far objects always cast shadows
        const offsetDistance = Math.max(120, renderDistance * 1.5);
        cam.near = 0.1;
        cam.far = offsetDistance * 2.5;
        
        if (this.dirLight.shadow.map) {
          this.dirLight.shadow.map.dispose();
          this.dirLight.shadow.map = null;
        }
        cam.updateProjectionMatrix();
      }
    }

    // 2. Light Mode & Preset Setup
    const lightMode = visualConfig.lightMode || config.lightMode || "day";
    const skyOverride = this.deathSkyOverride;
    const skyType = skyOverride ? `${SKYBOX_PREFIX}${skyOverride}` : (visualConfig.skyType || config.skyType || "day");
    const isSkyboxActive = typeof skyType === "string" && skyType.startsWith(SKYBOX_PREFIX);
    
    // Apply Scene Environment & Background Parameters (IBL, Brightness, Blur & Rotation)
    (this.scene as any).environmentIntensity = visualConfig.environmentIntensity !== undefined ? Number(visualConfig.environmentIntensity) : 1.0;
    (this.scene as any).backgroundIntensity = visualConfig.backgroundIntensity !== undefined ? Number(visualConfig.backgroundIntensity) : 1.0;
    (this.scene as any).backgroundBlurriness = visualConfig.backgroundBlurriness !== undefined ? Number(visualConfig.backgroundBlurriness) : 0.0;
    
    const skyRotRad = THREE.MathUtils.degToRad(visualConfig.skyboxRotation !== undefined ? Number(visualConfig.skyboxRotation) : 0);
    if ((this.scene as any).backgroundRotation) {
      (this.scene as any).backgroundRotation.y = skyRotRad;
    }
    if ((this.scene as any).environmentRotation) {
      (this.scene as any).environmentRotation.y = skyRotRad;
    }

    // Check if we need to enable Sky Shader
    const weatherSky = weather?.profile?.atmosphere && ["day","night","sunset"].includes(skyType);
    const isShaderSky = !skyOverride && (skyType === "shader" || lightMode === "cycle" || weatherSky);
    const isSkyboxTransitionManaged = !skyOverride && isDynamicCycle && interpolated && interpolated.transitionMode !== "instant"
      ? this.updateSkyboxTransition(interpolated.skyTypeFrom, interpolated.skyTypeTo, interpolated.transitionFactor ?? interpolated.factor ?? 0, skyRotRad)
      : false;
    
    if (isSkyboxTransitionManaged) {
      if (this.skyMesh) {
        this.skyMesh.visible = false;
      }
    } else if (isShaderSky) {
      this.hideSkyboxTransition();
      this.activeVisualSkyType = skyType;
      this.clearActiveSkybox();
      this.skyMesh.visible = true;
      this.scene.background = null;
      this.scene.environment = null;
      
    } else {
      this.hideSkyboxTransition();
      if (this.skyMesh) {
        this.skyMesh.visible = false;
      }
      if (this.activeVisualSkyType !== skyType) {
        this.hideSkyboxTransition();
        this.setSky(skyType);
      }
      // Apply background color/texture
      if (skyOverride) {
        // Death landscape: the skybox texture is applied by setSky.
      } else if (skyType === "night" || lightMode === "night") {
        this.scene.background = new THREE.Color(0x020210);
      } else if (skyType === "sunset" || lightMode === "sunset") {
        const sunsetColor = 0xffae88;
        this.scene.background = new THREE.Color(sunsetColor);
      } else if (isSkyboxActive) {
        // Skybox texture loading is handled asynchronously by setSky
      } else {
        this.scene.background = new THREE.Color(0x87ceeb);
      }
    }

    // Unified Fog Application for ALL Sky Types (day, night, sunset, shader, and cubemaps)
    if (skyOverride) {
      // The map's fog is tinted for its own sky; a different landscape reads cleaner without it.
      this.scene.fog = null;
    } else if (isDynamicCycle && interpolated) {
      const isFogEnabled = visualConfig.enableSkyboxFog !== undefined ? !!visualConfig.enableSkyboxFog : !!interpolated.enableSkyboxFog;
      if (isFogEnabled) {
        const fogColor = visualConfig.fogColor || interpolated.fogColor || "#87ceeb";
        const fogNear = visualConfig.fogNear !== undefined ? Number(visualConfig.fogNear) : (interpolated.fogNear ?? 10);
        const fogFar = visualConfig.fogFar !== undefined ? Number(visualConfig.fogFar) : (interpolated.fogFar ?? 50);
        this.scene.fog = new THREE.Fog(fogColor, fogNear, fogFar);
      } else {
        this.scene.fog = null;
      }
    } else {
      const presetDefaults = getSkyboxPresetDefaults(skyType);
      const isFogEnabled = config.enableSkyboxFog !== undefined ? !!config.enableSkyboxFog : !!presetDefaults.enableSkyboxFog;
      
      if (isFogEnabled) {
        const fogColor = config.fogColor || presetDefaults.fogColor || "#87ceeb";
        const fogNear = config.fogNear !== undefined ? Number(config.fogNear) : (presetDefaults.fogNear ?? 10);
        const fogFar = config.fogFar !== undefined ? Number(config.fogFar) : (presetDefaults.fogFar ?? 50);
        this.scene.fog = new THREE.Fog(fogColor, fogNear, fogFar);
      } else {
        this.scene.fog = null;
      }
    }

    // 3. Dynamic Ciclo Día/Noche o presets de luces
    let sunIntensity = visualConfig.sunIntensity !== undefined ? Number(visualConfig.sunIntensity) : 0.8;
    let sunColor = visualConfig.sunColor || "#ffffff";
    let ambientIntensity = visualConfig.ambientIntensity !== undefined ? Number(visualConfig.ambientIntensity) : 0.6;
    let ambientColor = visualConfig.ambientColor || "#ffffff";
    let sunElevation = visualConfig.sunElevation !== undefined ? Number(visualConfig.sunElevation) : 45; // Degrees
    let sunAzimuth = visualConfig.sunAzimuth !== undefined ? Number(visualConfig.sunAzimuth) : 180;
    const solarPathActive = config.solarPathEnabled !== false;
    const solarTime = config.timeOfDay !== undefined ? Number(config.timeOfDay) : 12;

    if (isDynamicCycle && interpolated) {
      sunIntensity = visualConfig.sunIntensity;
      sunColor = visualConfig.sunColor;
      ambientIntensity = visualConfig.ambientIntensity;
      ambientColor = visualConfig.ambientColor;
      sunElevation = visualConfig.sunElevation;
      sunAzimuth = visualConfig.sunAzimuth;
      this.scene.environmentIntensity = visualConfig.environmentIntensity;
      this.scene.backgroundIntensity = visualConfig.backgroundIntensity;
    } else if (lightMode === "cycle") {
      const solarPosition = calculateSolarCyclePosition(config, solarTime);
      sunElevation = solarPosition.sunElevation;
      sunAzimuth = solarPosition.sunAzimuth;
      
      const isNight = sunElevation < -5;
      const isGoldenHour = sunElevation >= -5 && sunElevation <= 15;
      
      if (isNight) {
        sunIntensity = 0.05;
        sunColor = "#8899bb";
        ambientIntensity = 0.05;
        ambientColor = "#111122";
      } else if (isGoldenHour) {
        const factor = (sunElevation + 5) / 20;
        sunIntensity = 0.1 + factor * 0.5;
        const cSun = new THREE.Color("#ff5722").lerp(new THREE.Color("#ffffff"), factor);
        sunColor = "#" + cSun.getHexString();
        const cAmbient = new THREE.Color("#33235f").lerp(new THREE.Color("#8899bb"), factor);
        ambientIntensity = 0.1 + factor * 0.4;
        ambientColor = "#" + cAmbient.getHexString();
      } else {
        const factor = (sunElevation - 15) / 75;
        sunIntensity = 0.6 + factor * 0.4;
        sunColor = "#ffffff";
        ambientIntensity = 0.5 + factor * 0.2;
        ambientColor = "#ffffff";
      }
    } else if (lightMode === "night" && !isSkyboxActive) {
      sunIntensity = 0.05;
      sunColor = "#8899bb";
      ambientIntensity = 0.05;
      ambientColor = "#111122";
      sunElevation = -30;
    } else if (lightMode === "sunset" && !isSkyboxActive) {
      sunIntensity = 0.5;
      sunColor = "#ff8f70";
      ambientIntensity = 0.3;
      ambientColor = "#33235f";
      sunElevation = 8;
    } else {
      // Skybox mode, custom mode or standard mode: ALWAYS respect user/preset config
      sunIntensity = visualConfig.sunIntensity !== undefined ? Number(visualConfig.sunIntensity) : 0.8;
      sunColor = visualConfig.sunColor || "#ffffff";
      ambientIntensity = visualConfig.ambientIntensity !== undefined ? Number(visualConfig.ambientIntensity) : 0.6;
      ambientColor = visualConfig.ambientColor || "#ffffff";
      sunElevation = visualConfig.sunElevation !== undefined ? Number(visualConfig.sunElevation) : 45;
      sunAzimuth = visualConfig.sunAzimuth !== undefined ? Number(visualConfig.sunAzimuth) : 180;
    }

    if (solarPathActive && (isDynamicCycle || config.timeOfDay !== undefined || lightMode === "cycle")) {
      const solarPosition = calculateSolarCyclePosition(config, solarTime);
      sunElevation = solarPosition.sunElevation;
      sunAzimuth = solarPosition.sunAzimuth;
    }

    // Star Visibility Evaluation
    if (this.stars) {
      if (isDynamicCycle && interpolated) {
        this.stars.visible = !!visualConfig.enableStars;
      } else if (isSkyboxActive) {
        // Skybox mode: controlled by enableStarsSkybox flag
        this.stars.visible = !!config.enableStarsSkybox;
      } else if (lightMode === "cycle") {
        // Dynamic cycle mode: stars enabled at night unless enableStarsCycle is false
        const isNightTime = sunElevation < 0;
        this.stars.visible = isNightTime && (config.enableStarsCycle !== false);
      } else if (lightMode === "night" || skyType === "night") {
        // Night mode: stars enabled unless enableStarsNight is false
        this.stars.visible = config.enableStarsNight !== false;
      } else if (lightMode === "custom") {
        const isNightTime = sunElevation < 0;
        this.stars.visible = isNightTime && (config.enableStarsNight !== false);
      } else {
        // Day / Sunset default
        this.stars.visible = false;
      }
    }

    // Apply values to Lights
    if (this.ambientLight) {
      const isAmbientEnabled = visualConfig.enableAmbientLight !== false;
      this.ambientLight.visible = isAmbientEnabled;
      this.ambientLight.intensity = isAmbientEnabled ? ambientIntensity : 0;
      this.ambientLight.color.set(ambientColor);
    }
    if (this.dirLight) {
      const isSunEnabled = visualConfig.enableSunLight !== false;
      this.dirLight.visible = isSunEnabled;
      this.dirLight.intensity = isSunEnabled ? sunIntensity : 0;
      this.dirLight.color.set(sunColor);
    }

    // Update Sun Position Vector for Sky shader & light direction
    const phi = THREE.MathUtils.degToRad(90 - sunElevation);
    const theta = THREE.MathUtils.degToRad(sunAzimuth);
    this.sunVec.setFromSphericalCoords(1, phi, theta);
    
    const visualTimeline = normalizeSolarVisualTimeline(config);
    const sunVisual = sampleSolarVisualPoints(visualTimeline.sun, solarTime);
    const moonVisual = sampleSolarVisualPoints(visualTimeline.moon, solarTime);
    // Apply the transient layer after the timeline resets the lights, never to its saved keyframes.
    const skyUniforms=this.sunMoonVisual.atmosphere.material.uniforms;
    skyUniforms.climateSky.value.set(0,0,0,0);
    skyUniforms.aridity.value=0;
    if (this.stars) (this.stars.material as THREE.PointsMaterial).opacity=0.85;
    weather?.update(this,seconds,!!skyOverride);
    const celestial=celestialSettings(config.celestial);
    this.stellarClock.value.set(seconds%3600,celestial.twinkle*.01);
    if(this.stars){
      (this.stars.material as THREE.PointsMaterial).opacity*=celestial.stars*.01;
      this.stars.rotation.y=((day+solarTime/24)*.0172+solarTime*Math.PI/12)%(Math.PI*2);
    }
    this.sunMoonVisual.setState(this.sunVec, {
      celestial,phase:moonPhase(celestial,day,solarTime),seconds,
      azimuth:THREE.MathUtils.degToRad(Number(config.solarPathAzimuthStart??90)),
      enabled: config.enableSolarVisual !== false && visualConfig.showSunMoon !== false,
      useShaderSky: isShaderSky && !isSkyboxTransitionManaged,
      skyTurbidity: visualConfig.skyTurbidity ?? 10,
      skyRayleigh: visualConfig.skyRayleigh ?? 2,
      skyMieCoefficient: visualConfig.skyMieCoefficient ?? 0.005,
      skyMieDirectionalG: visualConfig.skyMieDirectionalG ?? 0.8,
      sunIntensity,
      sunSize: sunVisual.size,
      moonSize: moonVisual.size,
      sunGlowIntensity: sunVisual.glowIntensity,
      sunGlowSize: sunVisual.glowSize,
      moonGlowIntensity: moonVisual.glowIntensity,
      moonGlowSize: moonVisual.glowSize,
      sunColor: sunVisual.color,
      moonColor: moonVisual.color
    });
  }

  updateShadowFollow(playerPos: any) {
    if (!playerPos) return;

    if (!this.dirLight) return;

    const renderDistance = this.currentRenderDistance || 100;
    const offsetDistance = Math.max(120, renderDistance * 1.5);
    
    let lightDirection = this.sunVec;
    if (this.sunVec.y < 0) {
      // The authored nocturnal light stays available below the lunar horizon.
      const lunar=this.sunMoonVisual.moon;
      lightDirection=lunar.visible&&lunar.direction.y>.06?lunar.direction:this.sunVec.clone().negate();
    }
    
    const { shadow } = this.dirLight, centre = !this.dirLight.castShadow ? playerPos : shadowCentre(playerPos, lightDirection, shadow.camera.right - shadow.camera.left, shadow.mapSize.x, this.shadowCentre);
    this.dirLight.position.copy(lightDirection).multiplyScalar(offsetDistance).add(centre);
    this.dirLight.target.position.copy(centre);
    this.dirLight.target.updateMatrixWorld();
  }

  update(skipWorldRender = false) {
    if (this.skyboxTransitionMesh && this.skyboxTransitionMesh.visible) {
      this.skyboxTransitionMesh.position.copy(this.camera.position);
    }
    if (this.renderUpdaters.size > 0) {
      const timeSeconds = performance.now() / 1000;
      this.renderUpdaters.forEach((updater) => {
        try {
          updater(timeSeconds);
        } catch (error) {
          console.warn("Scene render updater failed", error);
        }
      });
    }
    this.sunMoonVisual.updateCameraPosition();
    if(this.stars?.visible)this.stars.position.copy(this.camera.position);
    if (!this.stillShadow && this.dirLight) {
      const { still } = this.mapZones, kept = this.stillShadow = new StillShadow(this.renderer, this.dirLight, this.camera, () => still);
      still.skips = (camera) => kept.skips(camera);
    }
    this.mapZones.render(this.camera, this.mapDistance, () => this.renderWorld(skipWorldRender));
    this.overlayPasses.forEach((pass) => pass.render(this.renderer, this.camera.aspect));
  }

  worldEffect?:(renderer:THREE.WebGLRenderer,scene:THREE.Scene,camera:THREE.Camera)=>boolean;
  private renderWorld(skipWorldRender = false) {
    this.animatedTextures.update(this.scene);
    updateSubsurface(this.scene);
    this.mapLandscape?.update(this.camera, this.deathSkyOverride !== null);
    if (skipWorldRender) {
      // Camera Studio draws the same live map through its preview camera in a
      // DOM canvas. The game canvas is fully covered by the studio overlay, so
      // running the normal world post-processing pass here only doubles the
      // work on large maps while the editor is open.
      if (this.deathScene) {
        this.deathScene.syncToGameCamera(this.camera);
      }
    } else if (this.deathScene?.config.composition === "standalone") {
      this.renderer.clear(true, true, true);
      this.renderer.render(this.deathScene.scene, this.deathScene.camera);
    } else {
      if(!this.worldEffect?.(this.renderer,this.scene,this.camera))this.cameraShaders.render();
      if (this.deathScene) {
        this.deathScene.syncToGameCamera(this.camera);
        this.renderer.clearDepth();
        this.renderer.render(this.deathScene.scene, this.deathScene.camera);
      }
    }
  }

  /**
   * Editor preview of a map's 3D landscape: shown instead of the saved one
   * until `clearLandscapePreview()`. `null` previews "no landscape".
   */
  previewLandscape(config: unknown) {
    this.landscapePreview = config ?? null;
    this.refreshLandscape();
  }

  clearLandscapePreview() {
    this.landscapePreview = undefined;
    this.refreshLandscape();
  }

  private refreshLandscape() {
    const wanted = this.landscapePreview !== undefined ? this.landscapePreview : this.savedLandscape;
    if (!wanted && !this.mapLandscape) return;
    this.mapLandscape ??= new MapLandscapeLayer(this.scene);
    this.mapLandscape.apply(wanted); // no-op while the config is unchanged
  }

  /** Adds a 3D layer drawn after the world (depth cleared); returns its removal. */
  addOverlayPass(pass: { render(renderer: THREE.WebGLRenderer, aspect: number): void }): () => void {
    this.overlayPasses.add(pass);
    return () => this.overlayPasses.delete(pass);
  }

  /**
   * Shows a viper.io landscape (skybox atlas URL) as the sky while a death
   * experience plays; null gives the map its own sky back on the next frame.
   */
  setDeathSkyOverride(atlasUrl: string | null) {
    this.deathSkyOverride = atlasUrl || null;
  }

  /** Decodes a skybox atlas ahead of time (cached; failures are ignored until it is really used). */
  preloadSkybox(atlasUrl: string) {
    if (this.skyboxCache.has(atlasUrl)) return;
    this.loadSkyboxFromAtlas(atlasUrl)
      .then((texture) => this.renderer.initTexture?.(texture)) // upload to the GPU now, not on the first death frame
      .catch(() => this.skyboxCache.delete(atlasUrl));
  }

  /** Display an editable death environment using the existing WebGL context. */
  setDeathScreenScene(config: DeathCubeEnvironmentConfig | null | undefined, reducedMotion = false, inheritMapLighting = true) {
    let resolvedConfig = config || null;
    if (resolvedConfig && inheritMapLighting) {
      const ambient: THREE.AmbientLight[] = [];
      const directional: THREE.DirectionalLight[] = [];
      this.scene.traverse((object) => {
        if ((object as THREE.AmbientLight).isAmbientLight) ambient.push(object as THREE.AmbientLight);
        if ((object as THREE.DirectionalLight).isDirectionalLight) directional.push(object as THREE.DirectionalLight);
      });
      const key = directional[0];
      const rim = directional[1];
      resolvedConfig = {
        ...resolvedConfig,
        lighting: {
          ...resolvedConfig.lighting,
          ...(ambient.length ? { ambient: ambient.reduce((sum, light) => sum + light.intensity, 0) } : {}),
          ...(key ? { key: `#${key.color.getHexString()}`, keyIntensity: key.intensity } : {}),
          ...(rim ? { rim: `#${rim.color.getHexString()}`, rimIntensity: rim.intensity } : {}),
        },
      };
    }
    const signature = resolvedConfig ? `${JSON.stringify(resolvedConfig)}:${reducedMotion ? "reduced" : "motion"}` : "";
    if (signature === this.deathSceneSignature || signature === this.pendingDeathScene?.signature) return;
    if (!config) {
      if (this.deathSceneRefreshTimer !== null) window.clearTimeout(this.deathSceneRefreshTimer);
      this.deathSceneRefreshTimer = null;
      this.pendingDeathScene = null;
      this.disposeDeathScreenScene();
      return;
    }
    this.pendingDeathScene = { config: resolvedConfig!, reducedMotion, signature };
    // Range controls emit many input events; coalesce scene rebuilds while keeping the preview responsive.
    if (this.deathSceneRefreshTimer !== null) return;
    if (!this.deathScene) {
      this.flushPendingDeathScene();
      return;
    }
    this.deathSceneRefreshTimer = window.setTimeout(() => this.flushPendingDeathScene(), 80);
  }

  private disposeDeathScreenScene() {
    this.removeDeathSceneUpdater?.();
    this.removeDeathSceneUpdater = null;
    this.deathScene?.dispose();
    this.deathScene = null;
    this.deathSceneSignature = "";
  }

  private flushPendingDeathScene() {
    this.deathSceneRefreshTimer = null;
    const pending = this.pendingDeathScene;
    this.pendingDeathScene = null;
    if (!pending || pending.signature === this.deathSceneSignature) return;
    this.disposeDeathScreenScene();
    try {
      this.deathScene = new DeathCubeEnvironment(pending.config, pending.reducedMotion, this.camera);
      this.deathSceneSignature = pending.signature;
      this.deathScene.camera.aspect = this.camera.aspect;
      this.deathScene.camera.updateProjectionMatrix();
      this.removeDeathSceneUpdater = this.addRenderUpdater((time) => this.deathScene?.update(time));
    } catch (error) {
      this.deathSceneSignature = "";
      console.warn("[SceneManager] Could not initialize death scene", error);
    }
  }

  hasDeathScreenScene(): boolean {
    return this.deathScene !== null;
  }

  /** Register lightweight scene animation work into the existing render loop. */
  addRenderUpdater(updater: (timeSeconds: number) => void): () => void {
    this.renderUpdaters.add(updater);
    return () => this.renderUpdaters.delete(updater);
  }

  dispose() {
    this.renderUpdaters.clear();
    this.overlayPasses.clear();
    if (this.deathSceneRefreshTimer !== null) window.clearTimeout(this.deathSceneRefreshTimer);
    this.pendingDeathScene = null;
    this.deathSceneRefreshTimer = null;
    this.removeDeathSceneUpdater = null;
    this.deathScene?.dispose();
    this.deathScene = null;
    this.mapLandscape?.dispose();
    this.mapLandscape = null;
    window.removeEventListener("resize", this.boundResize);
    window.visualViewport?.removeEventListener("resize", this.boundResize);
    this.mapZones.dispose(); this.stillShadow?.dispose();
    this.animatedTextures.dispose();
    this.cameraShaders.dispose();
    this.sunMoonVisual.dispose();

    this.scene.traverse((object: any) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) {
        if (Array.isArray(object.material)) {
          object.material.forEach((material: any) => material.dispose());
        } else {
          object.material.dispose();
        }
      }
    });

    this.loadedSkyboxTextures.forEach((texture) => texture.dispose());
    this.loadedSkyboxTextures.clear();
    this.skyboxCache.clear();
    if (this.skyboxTransitionMesh) {
      this.skyboxTransitionMesh.geometry.dispose();
      this.skyboxTransitionMesh.material.dispose();
      this.skyboxTransitionMesh = null;
      this.skyboxTransitionMaterial = null;
    }

    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
