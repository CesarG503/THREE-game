import * as THREE from 'three';
import type { SceneManager } from '../core/SceneManager';
import type { TerrainSettings } from '../terrain/TerrainSettings';
import { activeClimate } from './BiomeManager';
import type { BiomeClimateProfile } from './BiomeManager';
import { Tumbleweeds } from './Tumbleweeds';
import type { TerrainField } from '../terrain/TerrainField';
import { sampleWeather, regionalWeather } from './DynamicWeather';
import type { Weather } from './DynamicWeather';
import { WeatherParticles } from './WeatherParticles';
import { climateWeight, type ClimateArea } from '../../../server/shared/impactEnvironment';
import { impactWeather } from './ImpactWeather';
import { WindManager } from './WindManager';

const sandLight = new THREE.Color(0xffdaaf),
  desertNight = new THREE.Color(0x9cbfff);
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
  private tumbleweeds?: Tumbleweeds;
  private settings?: TerrainSettings;
  private areas?: readonly ClimateArea[];
  private now = 0;
  get atmospheric() {
    if (this.profile?.atmosphere) return true;
    if (!this.areas?.length) return false;
    const focus = this.focus?.();
    return (
      !!focus &&
      this.areas.some((a) => a.profile.atmosphere && climateWeight(a, this.now, focus.x, focus.z) > 0)
    );
  }
  setImpacts(areas: readonly ClimateArea[] | undefined, now: number) {
    this.areas = areas;
    this.now = now;
  }
  private coverTick = -1;
  private indoors = false;
  profile?: BiomeClimateProfile;
  current?: Weather;
  seconds?: number;
  landscape?: string;
  constructor(
    private group: THREE.Group,
    private ground: (x: number, z: number) => number | null,
    private sheltered: (pos: THREE.Vector3) => boolean,
    private terrain?: () => TerrainField,
    private focus?: () => THREE.Vector3,
  ) {}
  configure(s: TerrainSettings) {
    if (this.settings && this.settings.enabled !== s.enabled) this.dispose();
    this.settings = s;
    const p = s.world.enabled
      ? Object.keys(s.world.weights)
          .map((k) => s.climates[k])
          .find((v) => v?.enabled)
      : activeClimate(s);
    this.seed = s.seed;
    this.profile = s.enabled && p?.enabled ? p : undefined;
    if (!this.profile && !this.areas?.length) this.dispose();
  }

  // Called after the day/night timeline has set this frame's base light values.
  update(scene: SceneManager, seconds: number, override = false) {
    const s = this.settings;
    if (!s || (!this.profile && !this.areas?.length && !this.current)) return;
    const sun = scene.sunVec.y;
    const field = s.enabled ? this.terrain?.() : undefined,
      focus = this.focus?.() ?? scene.camera.position;
    const regions = this.profile ? field?.regions(focus.x, focus.z) : undefined;
    const regional = regions ? regionalWeather(regions, s.climates, this.seed, seconds, sun) : undefined;
    const base =
      regional ??
      (this.profile && {
        p: this.profile,
        w: sampleWeather(this.profile, this.seed, seconds, sun),
        lighting: Number(this.profile.lighting),
        sky: Number(this.profile.atmosphere),
      });
    const impact = this.areas?.length
      ? impactWeather(this.areas, this.now, focus.x, focus.z, sun, base)
      : undefined;
    const local = impact ?? base;
    if (!local) {
      if (this.current) this.dispose();
      return;
    }
    const { p, w, lighting: light } = local;
    this.current = w;
    this.seconds = seconds;
    this.landscape =
      regions?.reduce((a, b) => (a.weight > b.weight ? a : b)).profile.landscapeName ?? s.landscapeName;
    const aridity = regions
      ? (regions.find((r) => r.profile.biome === 'desert')?.weight ?? 0)
      : Number(s.enabled && s.biome === 'desert');
    this.wind.sample(p.direction, w.speed, p.gust / 100, seconds, this.seed);
    this.surface.value.set(w.wet, p.wetSurfaces ? w.snow : 0, Math.min(1, w.speed / 15), seconds % 3600);
    const effects = scene.graphics.effects && (!override || !!impact);
    const desert = s.world.enabled ? s.world.weights.Desierto : s.biome === 'desert';
    const arid = s.climates.Desierto;
    if (field && effects && s.foliage && desert && s.world.tumbleweeds && arid?.enabled) {
      const weather = s.world.enabled ? sampleWeather(arid, this.seed, seconds, sun) : w;
      const force = Math.max(THREE.MathUtils.smoothstep(weather.speed, 7, 11), weather.storm, weather.sand);
      if (force > 0) this.tumbleweeds ??= new Tumbleweeds(this.group);
      this.tumbleweeds?.update(scene.camera.position, field, seconds, arid.direction, force, this.ground);
    } else if (this.tumbleweeds) {
      this.tumbleweeds.dispose();
      this.tumbleweeds = undefined;
    }
    if (effects && Math.floor(seconds * 8) !== this.coverTick) {
      this.coverTick = Math.floor(seconds * 8);
      this.indoors = this.sheltered(scene.camera.position);
    }
    if (effects && ((p.particles && (w.rain || w.snow || w.ash || w.sand || p.leaves)) || w.flash))
      this.particles ??= new WeatherParticles(
        s.enabled ? this.group : (this.group.parent ?? this.group),
        this.wind.uniform.value,
        this.ground,
      );
    // Never multiply a changing wind by the entire elapsed world time.
    // Wind gusts are local offsets, while clouds and flakes keep stable drift.
    const drift = base?.p ?? impact?.boundary?.profile ?? p;
    this.particles?.update(
      scene.camera,
      w,
      p,
      this.seed,
      seconds,
      effects && !this.indoors,
      impact?.boundary,
      base?.w,
      drift,
    );
    if (override) return;
    const flash = effects ? w.flash * (this.indoors ? 0.2 : 1) : 0;
    const shade = Math.min(
      1,
      w.cloudCover * 0.42 + w.storm * 0.51 + w.rain * 0.22 + w.gale * 0.35 + w.ash * 0.51 + w.sand * 0.37,
    );
    const dusk = 1 - THREE.MathUtils.smoothstep(Math.abs(sun), 0.02, 0.32);
    if (p.atmosphere && scene.skyMesh) {
      const u = scene.skyMesh.material.uniforms;
      u.aridity.value = aridity;
      u.climateSky.value.set(local.sky, w.cloudCover, shade, flash);
      // Keep the cloud deck in one coordinate system across climate boundaries.
      const a = ((regions ? 55 : drift.direction) * Math.PI) / 180,
        shift = (seconds % 86400) * (regions ? 5 : drift.wind) * 0.0027;
      u.climateAir.value.set(Math.cos(a) * shift, Math.sin(a) * shift, w.sand, w.ash);
      if (scene.stars)
        (scene.stars.material as THREE.PointsMaterial).opacity = 0.85 * (1 - w.cloudCover * w.cloudCover);
    }
    if (p.lighting) {
      const { dirLight, ambientLight, scene: world } = scene;
      dirLight.color.lerp(twilight, light * dusk * 0.52).lerp(moon, (1 - w.daylight) * 0.81 * light);
      dirLight.intensity *= 1 - 0.81 * shade * light;
      ambientLight.color
        .lerp(moon, light * (0.32 * (1 - w.daylight) + shade * 0.27))
        .lerp(sand, w.heat * 0.22 * light);
      ambientLight.intensity *= 1 - 0.24 * shade * light;
      // Preserve deliberately disabled lights and dark gameplay presets.
      if (ambientLight.intensity > 0) {
        ambientLight.color.lerp(moon, (1 - w.daylight) * 0.33 * light + flash * 0.45);
        const twilightLift = dusk * 0.21 * light;
        ambientLight.color.lerp(twilight, dusk * 0.21 * light);
        ambientLight.intensity += flash * 1.68 + 0.26 * (1 - w.daylight) * light + twilightLift;
      }
      if (aridity > 0) {
        const amount = aridity * light;
        const skyLight = 0.35 + 0.65 * w.daylight;
        const direct = amount * (1 - 0.78 * shade);
        if (ambientLight.intensity > 0) {
          ambientLight.color
            .lerp(desertNight, amount * (1 - w.daylight) * 0.72)
            .lerp(sandLight, amount * w.daylight * 0.72);
          ambientLight.intensity += amount * (0.45 * skyLight + 0.46 * w.daylight + 0.28 * dusk);
        }
        if (dirLight.intensity > 0) {
          dirLight.color.lerp(sandLight, amount * (0.15 + 0.54 * dusk));
          dirLight.intensity += direct * (0.51 + 0.94 * w.daylight + 0.6 * dusk);
        }
      }
      world.environmentIntensity *= 1 - 0.52 * shade * light;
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
    this.tumbleweeds?.dispose();
    this.tumbleweeds = undefined;
    this.particles?.dispose();
    this.particles = undefined;
    this.coverTick = -1;
    this.indoors = false;
    this.profile = this.current = undefined;
    this.seconds = undefined;
    this.landscape = undefined;
    this.wind.reset();
    this.surface.value.set(0, 0, 0, 0);
  }
}
