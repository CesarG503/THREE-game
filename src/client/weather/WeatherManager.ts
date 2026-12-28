import * as THREE from 'three';
import type { SceneManager } from '../core/SceneManager';
import type { TerrainSettings } from '../terrain/TerrainSettings';
import { activeClimate } from './BiomeManager';
import type { BiomeClimateProfile } from './BiomeManager';
import { sampleWeather } from './DynamicWeather';
import type { Weather } from './DynamicWeather';
import { WeatherParticles } from './WeatherParticles';
import { WindManager } from './WindManager';

const moon = new THREE.Color(0x92b9ff),
  twilight = new THREE.Color(0xffb06d);
const haze = new THREE.Color(0xb6cdda),
  nightMist = new THREE.Color(0x27385f);
const overcast = new THREE.Color(0x657e98);
const sand = new THREE.Color(0xe2ad6b),
  smoke = new THREE.Color(0x857174);
export class WeatherManager {
  readonly wind = new WindManager();
  readonly surface = { value: new THREE.Vector4() };
  private fog = new THREE.Fog(0xffffff);
  private color = new THREE.Color();
  private particles?: WeatherParticles;
  private seed = 0;
  private coverTick = -1;
  private indoors = false;
  profile?: BiomeClimateProfile;
  current?: Weather;
  constructor(
    private group: THREE.Group,
    private ground: (x: number, z: number) => number | null,
    private sheltered: (pos: THREE.Vector3) => boolean,
  ) {}
  configure(s: TerrainSettings) {
    const p = activeClimate(s);
    this.seed = s.seed;
    this.profile = s.enabled && p?.enabled ? p : undefined;
    if (!this.profile) this.dispose();
  }

  // Called after the day/night timeline has set this frame's base light values.
  update(scene: SceneManager, seconds: number, override = false) {
    const p = this.profile;
    if (!p) return;
    const sun = scene.sunVec.y;
    const w = (this.current = sampleWeather(p, this.seed, seconds, sun));
    this.wind.sample(p.direction, w.speed, p.gust / 100, seconds, this.seed);
    this.surface.value.set(w.wet, p.wetSurfaces ? w.snow : 0, Math.min(1, w.speed / 15), seconds % 3600);
    const effects = scene.graphics.effects && !override;
    if (effects && Math.floor(seconds * 8) !== this.coverTick) {
      this.coverTick = Math.floor(seconds * 8);
      this.indoors = this.sheltered(scene.camera.position);
    }
    if (effects && ((p.particles && (w.rain || w.snow || w.ash || w.sand || p.leaves)) || w.flash))
      this.particles ??= new WeatherParticles(this.group, this.wind.uniform.value, this.ground);
    this.particles?.update(scene.camera, w, p, this.seed, seconds, effects && !this.indoors);
    if (override) return;
    const flash = effects ? w.flash * (this.indoors ? 0.2 : 1) : 0;
    const shade = Math.min(
      1,
      w.cloudCover * 0.42 + w.storm * 0.51 + w.rain * 0.22 + w.gale * 0.35 + w.ash * 0.51 + w.sand * 0.37,
    );
    const dusk = 1 - THREE.MathUtils.smoothstep(Math.abs(sun), 0.02, 0.32);
    if (p.atmosphere && scene.skyMesh) {
      const u = scene.skyMesh.material.uniforms;
      u.climateSky.value.set(1, w.cloudCover, shade, flash);
      const a = (p.direction * Math.PI) / 180,
        shift = (seconds % 86400) * p.wind * 0.0027;
      u.climateAir.value.set(Math.cos(a) * shift, Math.sin(a) * shift, w.sand, w.ash);
      if (scene.stars)
        (scene.stars.material as THREE.PointsMaterial).opacity = 0.85 * (1 - w.cloudCover * w.cloudCover);
    }
    if (p.lighting) {
      const { dirLight, ambientLight, scene: world } = scene;
      dirLight.color.lerp(twilight, dusk * 0.52).lerp(moon, (1 - w.daylight) * 0.81);
      dirLight.intensity *= 1 - 0.81 * shade;
      ambientLight.color.lerp(moon, 0.32 * (1 - w.daylight) + shade * 0.27).lerp(sand, w.heat * 0.22);
      ambientLight.intensity *= 1 - 0.24 * shade;
      // Preserve deliberately disabled lights and dark gameplay presets.
      if (ambientLight.intensity > 0) {
        ambientLight.color.lerp(moon, (1 - w.daylight) * 0.33 + flash * 0.45);
        const twilightLift = dusk * 0.21;
        ambientLight.color.lerp(twilight, dusk * 0.21);
        ambientLight.intensity += flash * 1.68 + 0.26 * (1 - w.daylight) + twilightLift;
      }
      world.environmentIntensity *= 1 - 0.52 * shade;
    }
    if (w.fog > 0.001) {
      const base = scene.scene.fog;
      const mist = this.color
        .copy(nightMist)
        .lerp(haze, w.daylight)
        .lerp(overcast, shade * w.daylight)
        .lerp(twilight, dusk * 0.49)
        .lerp(sand, w.sand)
        .lerp(smoke, w.ash);
      const reach = 19 + 8 / Math.max(0.004, w.fog * w.fog);
      this.fog.color.copy(mist);
      this.fog.near = Math.min(24, reach * 0.064);
      this.fog.far = reach;
      if (base instanceof THREE.Fog && base !== this.fog) {
        this.fog.color.copy(base.color).lerp(mist, Math.min(1, w.fog * 1.47));
        this.fog.near = Math.min(base.near, this.fog.near);
        this.fog.far = Math.min(base.far, reach);
      }
      scene.scene.fog = this.fog;
    }
  }
  dispose() {
    this.particles?.dispose();
    this.particles = undefined;
    this.coverTick = -1;
    this.indoors = false;
    this.profile = this.current = undefined;
    this.wind.reset();
    this.surface.value.set(0, 0, 0, 0);
  }
}
