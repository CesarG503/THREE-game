import * as THREE from "three";
import { getSkyboxPresetDefaults } from "./skyboxPresets";
import { normalizeCameraLayers, type CameraLayer } from "../fx/CameraShaderSettings";

export interface StateSignal {
  time: number; // seconds on the simulated clock
  signal: string;
  mode?: string;
}

export interface TimelineKeyframe {
  /** Absent inherits the map mix. An empty array explicitly disables it. */
  cameraLayers?: CameraLayer[];
  cameraFadeMinutes?: number;
  signalStart?: string;
  signalEnd?: string;
  intervalSignals?: StateSignal[];
  id: string;
  time: number; // 0.0 a 24.0 (ej. 0 = 00:00, 6 = 06:00, 12 = 12:00, 18 = 18:00)
  label: string;
  icon: string;
  skyType?: string;
  lightMode?: string;
  shadowQuality?: string;
  sunColor: string;
  sunIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
  enableSunLight?: boolean;
  enableAmbientLight?: boolean;
  sunElevation: number;
  sunAzimuth: number;
  environmentIntensity: number;
  backgroundIntensity: number;
  backgroundBlurriness?: number;
  skyboxRotation?: number;
  enableSkyboxFog: boolean;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  enableStars: boolean;
  showSunMoon?: boolean;
  enableVisibleSun?: boolean;
  visibleSunSize?: number;
  visibleSunIntensity?: number;
  transitionMode?: "procedural" | "instant";
  skyTurbidity?: number;
  skyRayleigh?: number;
  skyMieCoefficient?: number;
  skyMieDirectionalG?: number;
}

const DEFAULT_STATE_SKY_TYPE = "shader";

export interface SolarCycleSettings {
  solarPathEnabled?: boolean;
  solarPathSunriseTime?: number;
  solarPathSunsetTime?: number;
  solarPathMaxElevation?: number;
  solarPathNightDepth?: number;
  solarPathAzimuthStart?: number;
  solarPathAzimuthEnd?: number;
}

export const DEFAULT_SOLAR_CYCLE_SETTINGS: Required<SolarCycleSettings> = {
  solarPathEnabled: true,
  solarPathSunriseTime: 6,
  solarPathSunsetTime: 18,
  solarPathMaxElevation: 75,
  solarPathNightDepth: 35,
  solarPathAzimuthStart: 90,
  solarPathAzimuthEnd: 270
};

export interface SolarVisualSettings {
  enableSolarVisual?: boolean;
  solarVisualSunriseSize?: number;
  solarVisualNoonSize?: number;
  solarVisualSunsetSize?: number;
  solarVisualMoonSize?: number;
  solarVisualSunGlowIntensity?: number;
  solarVisualSunGlowSize?: number;
  solarVisualMoonGlowIntensity?: number;
  solarVisualMoonGlowSize?: number;
  solarVisualSunriseColor?: string;
  solarVisualNoonColor?: string;
  solarVisualSunsetColor?: string;
  solarVisualMoonColor?: string;
}

export const DEFAULT_SOLAR_VISUAL_SETTINGS: Required<SolarVisualSettings> = {
  enableSolarVisual: true,
  solarVisualSunriseSize: 0.9,
  solarVisualNoonSize: 0.72,
  solarVisualSunsetSize: 1.0,
  solarVisualMoonSize: 0.85,
  solarVisualSunGlowIntensity: 1,
  solarVisualSunGlowSize: 1,
  solarVisualMoonGlowIntensity: 0.45,
  solarVisualMoonGlowSize: 1,
  solarVisualSunriseColor: "#ffd08a",
  solarVisualNoonColor: "#ffffff",
  solarVisualSunsetColor: "#ff9a5c",
  solarVisualMoonColor: "#dbeafe"
};

function normalizeHour(value: number) {
  return ((value % 24) + 24) % 24;
}

function elapsedHours(from: number, to: number) {
  return normalizeHour(to - from);
}

export function normalizeSolarCycleSettings(source: Partial<SolarCycleSettings> | undefined = {}) {
  const sunrise = THREE.MathUtils.clamp(
    Number(source.solarPathSunriseTime ?? DEFAULT_SOLAR_CYCLE_SETTINGS.solarPathSunriseTime),
    0,
    23.5
  );
  const sunset = THREE.MathUtils.clamp(
    Number(source.solarPathSunsetTime ?? DEFAULT_SOLAR_CYCLE_SETTINGS.solarPathSunsetTime),
    sunrise + 0.5,
    24
  );

  return {
    solarPathEnabled: source.solarPathEnabled !== false,
    solarPathSunriseTime: Math.round(sunrise * 10) / 10,
    solarPathSunsetTime: Math.round(sunset * 10) / 10,
    solarPathMaxElevation: THREE.MathUtils.clamp(
      Number(source.solarPathMaxElevation ?? DEFAULT_SOLAR_CYCLE_SETTINGS.solarPathMaxElevation),
      5,
      90
    ),
    solarPathNightDepth: THREE.MathUtils.clamp(
      Number(source.solarPathNightDepth ?? DEFAULT_SOLAR_CYCLE_SETTINGS.solarPathNightDepth),
      5,
      80
    ),
    solarPathAzimuthStart: normalizeHour(
      Number(source.solarPathAzimuthStart ?? DEFAULT_SOLAR_CYCLE_SETTINGS.solarPathAzimuthStart) / 15
    ) * 15,
    solarPathAzimuthEnd: normalizeHour(
      Number(source.solarPathAzimuthEnd ?? DEFAULT_SOLAR_CYCLE_SETTINGS.solarPathAzimuthEnd) / 15
    ) * 15
  };
}

export function calculateSolarCyclePosition(
  source: Partial<SolarCycleSettings> | undefined,
  timeOfDay: number
) {
  const settings = normalizeSolarCycleSettings(source);
  const time = normalizeHour(timeOfDay);
  const sunrise = settings.solarPathSunriseTime;
  const sunset = settings.solarPathSunsetTime;
  const dayLength = Math.max(0.5, sunset - sunrise);
  const dayElapsed = time - sunrise;
  const isDay = dayElapsed >= 0 && dayElapsed <= dayLength;

  if (isDay) {
    const dayProgress = THREE.MathUtils.clamp(dayElapsed / dayLength, 0, 1);
    const sunElevation = Math.sin(dayProgress * Math.PI) * settings.solarPathMaxElevation;
    const sunAzimuth = THREE.MathUtils.lerp(settings.solarPathAzimuthStart, settings.solarPathAzimuthEnd, dayProgress);
    return {
      sunElevation,
      sunAzimuth: normalizeHour(sunAzimuth / 15) * 15,
      dayProgress,
      nightProgress: 0,
      isDay: true,
      settings
    };
  }

  const nightStart = sunset;
  const nightLength = Math.max(0.5, 24 - dayLength);
  const nightElapsed = elapsedHours(nightStart, time);
  const nightProgress = THREE.MathUtils.clamp(nightElapsed / nightLength, 0, 1);
  const sunElevation = -Math.sin(nightProgress * Math.PI) * settings.solarPathNightDepth;
  const endToStart = settings.solarPathAzimuthStart + 360 - settings.solarPathAzimuthEnd;
  const sunAzimuth = settings.solarPathAzimuthEnd + endToStart * nightProgress;

  return {
    sunElevation,
    sunAzimuth: normalizeHour(sunAzimuth / 15) * 15,
    dayProgress: 0,
    nightProgress,
    isDay: false,
    settings
  };
}

export const DEFAULT_DAY_NIGHT_TIMELINE: TimelineKeyframe[] = [
  {
    id: "night",
    time: 0, // 00:00 Medianoche
    label: "Noche",
    icon: "🌙",
    sunColor: "#8899bb",
    sunIntensity: 0.15,
    ambientColor: "#111122",
    ambientIntensity: 0.2,
    sunElevation: -35,
    sunAzimuth: 360,
    environmentIntensity: 0.6,
    backgroundIntensity: 0.8,
    enableSkyboxFog: true,
    fogColor: "#020210",
    fogNear: 10,
    fogFar: 40,
    enableStars: true,
    enableVisibleSun: false,
    visibleSunSize: 6,
    visibleSunIntensity: 0,
    transitionMode: "procedural",
    skyTurbidity: 3,
    skyRayleigh: 0.8,
    skyMieCoefficient: 0.003,
    skyMieDirectionalG: 0.82
  },
  {
    id: "sunrise",
    time: 6, // 06:00 Amanecer
    label: "Amanecer",
    icon: "🌅",
    sunColor: "#ff5722",
    sunIntensity: 0.65,
    ambientColor: "#33235f",
    ambientIntensity: 0.45,
    sunElevation: 5,
    sunAzimuth: 90,
    environmentIntensity: 0.85,
    backgroundIntensity: 1.0,
    enableSkyboxFog: true,
    fogColor: "#ffaa77",
    fogNear: 15,
    fogFar: 65,
    enableStars: false,
    enableVisibleSun: false,
    visibleSunSize: 6,
    visibleSunIntensity: 0,
    transitionMode: "procedural",
    skyTurbidity: 7.5,
    skyRayleigh: 1.4,
    skyMieCoefficient: 0.018,
    skyMieDirectionalG: 0.92
  },
  {
    id: "noon",
    time: 12, // 12:00 Mediodía
    label: "Mediodía",
    icon: "☀️",
    skyType: "shader",
    lightMode: "day",
    shadowQuality: "medium",
    sunColor: "#ffffff",
    sunIntensity: 0.95,
    ambientColor: "#ffffff",
    ambientIntensity: 0.65,
    enableSunLight: true,
    enableAmbientLight: true,
    sunElevation: 75,
    sunAzimuth: 180,
    environmentIntensity: 1.0,
    backgroundIntensity: 1.0,
    backgroundBlurriness: 0,
    skyboxRotation: 0,
    enableSkyboxFog: false,
    fogColor: "#87ceeb",
    fogNear: 20,
    fogFar: 80,
    enableStars: false,
    enableVisibleSun: false,
    visibleSunSize: 6,
    visibleSunIntensity: 0,
    transitionMode: "procedural",
    skyTurbidity: 1,
    skyRayleigh: 0.4,
    skyMieCoefficient: 0.001,
    skyMieDirectionalG: 0.95
  },
  {
    id: "sunset",
    time: 18, // 18:00 Atardecer
    label: "Atardecer",
    icon: "🌇",
    sunColor: "#ff8f70",
    sunIntensity: 0.65,
    ambientColor: "#33235f",
    ambientIntensity: 0.45,
    sunElevation: 5,
    sunAzimuth: 270,
    environmentIntensity: 0.9,
    backgroundIntensity: 1.0,
    enableSkyboxFog: true,
    fogColor: "#ffae88",
    fogNear: 15,
    fogFar: 65,
    enableStars: false,
    enableVisibleSun: false,
    visibleSunSize: 6,
    visibleSunIntensity: 0,
    transitionMode: "procedural",
    skyTurbidity: 9,
    skyRayleigh: 1.1,
    skyMieCoefficient: 0.022,
    skyMieDirectionalG: 0.94
  }
];

function minuteHour(time: number) {
  return Number.isFinite(time) ? Math.round(normalizeHour(time) * 60) % 1440 / 60 : 0;
}

export function normalizeStateSignals(state: Partial<TimelineKeyframe>) {
  const intervals = Array.isArray(state.intervalSignals) ? state.intervalSignals
    .filter(item => Number.isFinite(item?.time) && item.time >= 0 && typeof item.signal === "string" && item.signal.trim())
    .map(item => ({ time: Math.round(item.time), signal: item.signal.trim(), mode: item.mode }))
    .sort((a, b) => a.time - b.time) : [];
  return {
    ...(typeof state.signalStart === "string" && state.signalStart.trim() ? { signalStart: state.signalStart.trim() } : {}),
    ...(typeof state.signalEnd === "string" && state.signalEnd.trim() ? { signalEnd: state.signalEnd.trim() } : {}),
    ...(intervals.length ? { intervalSignals: intervals } : {})
  };
}

export function normalizeTimelineKeyframe(
  keyframe: Partial<TimelineKeyframe>,
  index = 0
): TimelineKeyframe {
  const skyType = keyframe.skyType || DEFAULT_STATE_SKY_TYPE;
  const defaults = getSkyboxPresetDefaults(skyType);
  return {
    id: keyframe.id || `kf_${index}`,
    time: minuteHour(keyframe.time ?? 12),
    ...(Array.isArray(keyframe.cameraLayers) ? { cameraLayers: normalizeCameraLayers(keyframe.cameraLayers) } : {}),
    ...(Number.isFinite(keyframe.cameraFadeMinutes) && keyframe.cameraFadeMinutes > 0
      ? { cameraFadeMinutes: Math.min(1440, keyframe.cameraFadeMinutes) } : {}),
    ...normalizeStateSignals(keyframe),
    label: keyframe.label || "Estado",
    icon: keyframe.icon || "",
    skyType,
    lightMode: keyframe.lightMode || "day",
    shadowQuality: keyframe.shadowQuality || "medium",
    sunColor: keyframe.sunColor || defaults.sunColor,
    sunIntensity: keyframe.sunIntensity ?? defaults.sunIntensity,
    ambientColor: keyframe.ambientColor || defaults.ambientColor,
    ambientIntensity: keyframe.ambientIntensity ?? defaults.ambientIntensity,
    enableSunLight: keyframe.enableSunLight ?? defaults.enableSunLight ?? true,
    enableAmbientLight: keyframe.enableAmbientLight ?? defaults.enableAmbientLight ?? true,
    sunElevation: keyframe.sunElevation ?? defaults.sunElevation,
    sunAzimuth: keyframe.sunAzimuth ?? defaults.sunAzimuth,
    environmentIntensity: keyframe.environmentIntensity ?? defaults.environmentIntensity,
    backgroundIntensity: keyframe.backgroundIntensity ?? defaults.backgroundIntensity,
    backgroundBlurriness: keyframe.backgroundBlurriness ?? defaults.backgroundBlurriness,
    skyboxRotation: keyframe.skyboxRotation ?? defaults.skyboxRotation,
    enableSkyboxFog: keyframe.enableSkyboxFog ?? defaults.enableSkyboxFog,
    fogColor: keyframe.fogColor || defaults.fogColor,
    fogNear: keyframe.fogNear ?? defaults.fogNear,
    fogFar: keyframe.fogFar ?? defaults.fogFar,
    enableStars: keyframe.enableStars ?? false,
    showSunMoon: keyframe.showSunMoon !== false,
    enableVisibleSun: keyframe.enableVisibleSun ?? false,
    visibleSunSize: keyframe.visibleSunSize ?? 6,
    visibleSunIntensity: keyframe.visibleSunIntensity ?? 0,
    transitionMode: keyframe.transitionMode === "instant" ? "instant" : "procedural",
    skyTurbidity: keyframe.skyTurbidity ?? defaults.skyTurbidity ?? 10,
    skyRayleigh: keyframe.skyRayleigh ?? defaults.skyRayleigh ?? 2,
    skyMieCoefficient: keyframe.skyMieCoefficient ?? defaults.skyMieCoefficient ?? 0.005,
    skyMieDirectionalG: keyframe.skyMieDirectionalG ?? defaults.skyMieDirectionalG ?? 0.8
  };
}

export function normalizeTimeline(timeline: TimelineKeyframe[] | undefined): TimelineKeyframe[] {
  const list = Array.isArray(timeline) && timeline.length ? timeline : DEFAULT_DAY_NIGHT_TIMELINE;
  const states = list.slice(0, 1440).map((keyframe, index) => normalizeTimelineKeyframe(keyframe ?? {}, index));
  // Older presets could create two states at the same hour. Keep both reachable.
  const reserved = new Set(states.map(k => Math.round(k.time * 60)));
  const seen = new Set<number>();
  for (const state of states) {
    let minute = Math.round(state.time * 60);
    if (seen.has(minute)) {
      while (reserved.has(minute)) minute = (minute + 1) % 1440;
      reserved.add(minute);
      state.time = minute / 60;
    }
    seen.add(minute);
  }
  return states.sort((a, b) => a.time - b.time);
}

export function formatTimeOfDayHHMM(timeOfDay: number): string {
  const total = Math.floor(normalizeHour(timeOfDay) * 60 + 1e-7) % 1440;
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function currentStateIndex(sorted: TimelineKeyframe[], hour: number) {
  const next = sorted.findIndex(k => k.time > hour + 1e-9);
  return next <= 0 ? sorted.length - 1 : next - 1;
}

export function interpolateTimelineState(
  timeline: TimelineKeyframe[] | undefined,
  timeOfDay: number,
  nextMidnight?: TimelineKeyframe,
  normalized = false
) {
  const sorted = normalized && timeline?.length ? timeline : normalizeTimeline(timeline);
  const normTime = normalizeHour(timeOfDay);
  const index = currentStateIndex(sorted, normTime);
  const k1 = sorted[index];
  const k2 = sorted[index + 1] ?? (normTime >= k1.time && nextMidnight ? nextMidnight : sorted[0]);
  const t1 = k1.time;
  let t2 = k2.time;
  let currentT = normTime;

  if (t2 <= t1) {
    t2 += 24;
    if (currentT < t1) currentT += 24;
  }

  const dt = t2 - t1;
  const factor = dt > 0.0001 ? Math.max(0, Math.min(1, (currentT - t1) / dt)) : 0;
  const transitionMode = k1.transitionMode || "procedural";
  const blendFactor = transitionMode === "instant" ? 0 : THREE.MathUtils.smoothstep(factor, 0, 1);

  const cSun1 = new THREE.Color(k1.sunColor);
  const cSun2 = new THREE.Color(k2.sunColor);
  const lerpSunCol = cSun1.lerp(cSun2, blendFactor);

  const cAmb1 = new THREE.Color(k1.ambientColor);
  const cAmb2 = new THREE.Color(k2.ambientColor);
  const lerpAmbCol = cAmb1.lerp(cAmb2, blendFactor);

  const cFog1 = new THREE.Color(k1.fogColor);
  const cFog2 = new THREE.Color(k2.fogColor);
  const lerpFogCol = cFog1.lerp(cFog2, blendFactor);

  const lerpSunInt = THREE.MathUtils.lerp(k1.sunIntensity, k2.sunIntensity, blendFactor);
  const lerpAmbInt = THREE.MathUtils.lerp(k1.ambientIntensity, k2.ambientIntensity, blendFactor);
  const lerpSunElev = THREE.MathUtils.lerp(k1.sunElevation, k2.sunElevation, blendFactor);
  const lerpSunAzim = THREE.MathUtils.lerp(k1.sunAzimuth, k2.sunAzimuth, blendFactor);
  const lerpEnvInt = THREE.MathUtils.lerp(k1.environmentIntensity, k2.environmentIntensity, blendFactor);
  const lerpBgInt = THREE.MathUtils.lerp(k1.backgroundIntensity, k2.backgroundIntensity, blendFactor);
  const lerpFogNear = THREE.MathUtils.lerp(k1.fogNear, k2.fogNear, blendFactor);
  const lerpFogFar = THREE.MathUtils.lerp(k1.fogFar, k2.fogFar, blendFactor);
  const lerpBackgroundBlur = THREE.MathUtils.lerp(k1.backgroundBlurriness ?? 0, k2.backgroundBlurriness ?? 0, blendFactor);
  const lerpSkyboxRotation = THREE.MathUtils.lerp(k1.skyboxRotation ?? 0, k2.skyboxRotation ?? 0, blendFactor);
  const lerpSkyTurbidity = THREE.MathUtils.lerp(k1.skyTurbidity ?? 10, k2.skyTurbidity ?? 10, blendFactor);
  const lerpSkyRayleigh = THREE.MathUtils.lerp(k1.skyRayleigh ?? 2, k2.skyRayleigh ?? 2, blendFactor);
  const lerpSkyMieCoefficient = THREE.MathUtils.lerp(k1.skyMieCoefficient ?? 0.005, k2.skyMieCoefficient ?? 0.005, blendFactor);
  const lerpSkyMieDirectionalG = THREE.MathUtils.lerp(k1.skyMieDirectionalG ?? 0.8, k2.skyMieDirectionalG ?? 0.8, blendFactor);
  const lerpVisibleSunSize = THREE.MathUtils.lerp(k1.visibleSunSize ?? 6, k2.visibleSunSize ?? 6, blendFactor);
  const lerpVisibleSunIntensity = THREE.MathUtils.lerp(k1.visibleSunIntensity ?? 0, k2.visibleSunIntensity ?? 0, blendFactor);

  const enableStars = k1.enableStars;
  const enableSkyboxFog = k1.enableSkyboxFog;
  const pickFromNearest = <K extends keyof TimelineKeyframe>(key: K): TimelineKeyframe[K] => {
    return blendFactor < 0.5 ? k1[key] : k2[key];
  };

  return {
    skyType: transitionMode === "instant" ? pickFromNearest("skyType") : k1.skyType,
    lightMode: pickFromNearest("lightMode"),
    shadowQuality: k1.shadowQuality,
    sunColor: "#" + lerpSunCol.getHexString(),
    sunIntensity: lerpSunInt,
    ambientColor: "#" + lerpAmbCol.getHexString(),
    ambientIntensity: lerpAmbInt,
    enableSunLight: k1.enableSunLight,
    enableAmbientLight: k1.enableAmbientLight,
    sunElevation: lerpSunElev,
    sunAzimuth: lerpSunAzim,
    environmentIntensity: lerpEnvInt,
    backgroundIntensity: lerpBgInt,
    backgroundBlurriness: lerpBackgroundBlur,
    skyboxRotation: lerpSkyboxRotation,
    enableSkyboxFog,
    fogColor: "#" + lerpFogCol.getHexString(),
    fogNear: lerpFogNear,
    fogFar: lerpFogFar,
    enableStars,
    showSunMoon: k1.showSunMoon,
    enableVisibleSun: pickFromNearest("enableVisibleSun"),
    visibleSunSize: lerpVisibleSunSize,
    visibleSunIntensity: lerpVisibleSunIntensity,
    transitionMode,
    skyTypeFrom: k1.skyType,
    skyTypeTo: k2.skyType,
    skyTurbidity: lerpSkyTurbidity,
    skyRayleigh: lerpSkyRayleigh,
    skyMieCoefficient: lerpSkyMieCoefficient,
    skyMieDirectionalG: lerpSkyMieDirectionalG,
    k1,
    k2,
    factor,
    durationHours: dt,
    transitionFactor: blendFactor
  };
}

export function updateKeyframeInTimeline(
  timeline: TimelineKeyframe[] | undefined,
  timeOfDay: number,
  partialProps: Partial<TimelineKeyframe>
): TimelineKeyframe[] {
  const list = normalizeTimeline(timeline).map(k => ({ ...k }));
  const normTime = ((timeOfDay % 24) + 24) % 24;

  let closestIndex = 0;
  let minDiff = 999;

  list.forEach((k, idx) => {
    const diff = Math.min(
      Math.abs(k.time - normTime),
      Math.abs(k.time - (normTime - 24)),
      Math.abs(k.time - (normTime + 24))
    );
    if (diff < minDiff) {
      minDiff = diff;
      closestIndex = idx;
    }
  });

  list[closestIndex] = normalizeTimelineKeyframe({
    ...list[closestIndex],
    ...partialProps
  }, closestIndex);

  return list;
}

export const DEFAULT_DAY_NIGHT_PROFILES = [
  {
    id: "estandar",
    name: "Estándar",
    isDefault: true,
    timeline: normalizeTimeline(DEFAULT_DAY_NIGHT_TIMELINE)
  },
  {
    id: "personalizado",
    name: "Personalizado",
    isDefault: false,
    timeline: normalizeTimeline(DEFAULT_DAY_NIGHT_TIMELINE)
  }
];

export function getKeyframeDurationRange(timeline: TimelineKeyframe[] | undefined, keyframeId: string): string {
  const info = getKeyframeTimeAndDuration(timeline, keyframeId);
  return info.rangeStr;
}

export function getKeyframeTimeAndDuration(timeline: TimelineKeyframe[] | undefined, keyframeId: string) {
  const sorted = normalizeTimeline(timeline);
  const index = sorted.findIndex(k => k.id === keyframeId);
  if (index === -1) return { startTime: 0, endTime: 24, duration: 24, rangeStr: "00:00 - 24:00" };

  return keyframeRange(sorted, index);
}

export function keyframeRange(sorted: TimelineKeyframe[], index: number) {
  const currentKey = sorted[index];
  const nextKey = sorted[(index + 1) % sorted.length];

  let duration = nextKey.time - currentKey.time;
  if (duration <= 0) duration += 24;

  const startTimeStr = formatTimeOfDayHHMM(currentKey.time);
  const endTimeStr = formatTimeOfDayHHMM(nextKey.time);

  return {
    startTime: currentKey.time,
    endTime: nextKey.time,
    duration: Math.round(duration * 60) / 60,
    rangeStr: `${startTimeStr} - ${endTimeStr}`
  };
}

export function setKeyframeStartTime(timeline: TimelineKeyframe[] | undefined, keyframeId: string, newStartTime: number): TimelineKeyframe[] {
  const list = normalizeTimeline(timeline).map(k => ({ ...k }));
  const kf = list.find(k => k.id === keyframeId);
  const target = minuteHour(newStartTime);
  if (kf && !list.some(k => k !== kf && k.time === target)) kf.time = target;
  list.sort((a, b) => a.time - b.time);
  return list;
}

export function setKeyframeEndTime(timeline: TimelineKeyframe[] | undefined, keyframeId: string, newEndTime: number): TimelineKeyframe[] {
  const list = normalizeTimeline(timeline).map(k => ({ ...k }));
  const index = list.findIndex(k => k.id === keyframeId);
  if (index === -1 || list.length < 2) return list;
  const current = list[index];
  const next = list[(index + 1) % list.length];
  const after = list[(index + 2) % list.length];
  const duration = elapsedHours(current.time, minuteHour(newEndTime));
  const limit = elapsedHours(current.time, after.time) || 24;
  if (duration > 0 && duration < limit) next.time = minuteHour(newEndTime);
  return list.sort((a, b) => a.time - b.time);
}

export function setKeyframeDuration(timeline: TimelineKeyframe[] | undefined, keyframeId: string, newDuration: number): TimelineKeyframe[] {
  const list = normalizeTimeline(timeline);
  const current = list.find(k => k.id === keyframeId);
  if (!current || !(newDuration > 0 && newDuration < 24)) return list;
  return setKeyframeEndTime(list, keyframeId, current.time + newDuration);
}

export function updateKeyframeLabel(timeline: TimelineKeyframe[] | undefined, keyframeId: string, newLabel: string): TimelineKeyframe[] {
  const list = normalizeTimeline(timeline).map(k => ({ ...k }));
  const kf = list.find(k => k.id === keyframeId);
  if (kf && newLabel.trim()) {
    kf.label = newLabel.trim();
  }
  return list;
}

export function addPresetKeyframeToTimeline(
  timeline: TimelineKeyframe[] | undefined,
  presetType: "night" | "sunrise" | "noon" | "sunset" | "custom",
  customTime?: number,
  customLabel?: string,
  copyFromKeyframeId?: string
): TimelineKeyframe[] {
  const list = normalizeTimeline(timeline).map(k => ({ ...k }));

  let baseTemplate: Partial<TimelineKeyframe> = {};
  let defaultTime = 12;
  let defaultLabel = "Nuevo Estado";

  const defaultPresets: Record<string, Partial<TimelineKeyframe>> = {
    night: {
      time: 0,
      label: "Noche",
      icon: "🌙",
      sunColor: "#8899bb",
      sunIntensity: 0.15,
      ambientColor: "#111122",
      ambientIntensity: 0.2,
      sunElevation: -35,
      sunAzimuth: 360,
      environmentIntensity: 0.6,
      backgroundIntensity: 0.8,
      enableSkyboxFog: true,
      fogColor: "#020210",
      fogNear: 10,
      fogFar: 40,
      enableStars: true,
      enableVisibleSun: false,
      visibleSunSize: 6,
      visibleSunIntensity: 0,
      transitionMode: "procedural",
      skyTurbidity: 3,
      skyRayleigh: 0.8,
      skyMieCoefficient: 0.003,
      skyMieDirectionalG: 0.82
    },
    sunrise: {
      time: 6,
      label: "Amanecer",
      icon: "🌅",
      sunColor: "#ff5722",
      sunIntensity: 0.65,
      ambientColor: "#33235f",
      ambientIntensity: 0.45,
      sunElevation: 5,
      sunAzimuth: 90,
      environmentIntensity: 0.85,
      backgroundIntensity: 1.0,
      enableSkyboxFog: true,
      fogColor: "#ffaa77",
      fogNear: 15,
      fogFar: 65,
      enableStars: false,
      enableVisibleSun: false,
      visibleSunSize: 6,
      visibleSunIntensity: 0,
      transitionMode: "procedural",
      skyTurbidity: 7.5,
      skyRayleigh: 1.4,
      skyMieCoefficient: 0.018,
      skyMieDirectionalG: 0.92
    },
    noon: {
      time: 12,
      label: "Mediodía",
      icon: "☀️",
      skyType: "shader",
      lightMode: "day",
      shadowQuality: "medium",
      sunColor: "#ffffff",
      sunIntensity: 0.95,
      ambientColor: "#ffffff",
      ambientIntensity: 0.65,
      enableSunLight: true,
      enableAmbientLight: true,
      sunElevation: 75,
      sunAzimuth: 180,
      environmentIntensity: 1.0,
      backgroundIntensity: 1.0,
      backgroundBlurriness: 0,
      skyboxRotation: 0,
      enableSkyboxFog: false,
      fogColor: "#87ceeb",
      fogNear: 20,
      fogFar: 80,
      enableStars: false,
      enableVisibleSun: false,
      visibleSunSize: 6,
      visibleSunIntensity: 0,
      transitionMode: "procedural",
      skyTurbidity: 1,
      skyRayleigh: 0.4,
      skyMieCoefficient: 0.001,
      skyMieDirectionalG: 0.95
    },
    sunset: {
      time: 18,
      label: "Atardecer",
      icon: "🌇",
      sunColor: "#ff8f70",
      sunIntensity: 0.65,
      ambientColor: "#33235f",
      ambientIntensity: 0.45,
      sunElevation: 5,
      sunAzimuth: 270,
      environmentIntensity: 0.9,
      backgroundIntensity: 1.0,
      enableSkyboxFog: true,
      fogColor: "#ffae88",
      fogNear: 15,
      fogFar: 65,
      enableStars: false,
      enableVisibleSun: false,
      visibleSunSize: 6,
      visibleSunIntensity: 0,
      transitionMode: "procedural",
      skyTurbidity: 9,
      skyRayleigh: 1.1,
      skyMieCoefficient: 0.022,
      skyMieDirectionalG: 0.94
    }
  };

  if (presetType in defaultPresets) {
    baseTemplate = { ...defaultPresets[presetType] };
    defaultTime = baseTemplate.time!;
    defaultLabel = baseTemplate.label!;
  } else if (copyFromKeyframeId) {
    const found = list.find(k => k.id === copyFromKeyframeId);
    if (found) {
      baseTemplate = { ...found };
    }
  }

  let finalTime = minuteHour(customTime ?? defaultTime);
  // Place a preset halfway to the next state when its preferred time is taken.
  if (list.some(k => k.time === finalTime)) {
    const next = list.find(k => k.time > finalTime)?.time ?? list[0].time + 24;
    finalTime = minuteHour((finalTime + next) / 2);
    if (list.some(k => k.time === finalTime)) {
      const taken = new Set(list.map(k => k.time));
      const free = Array.from({ length: 1440 }, (_, i) => i / 60).find(t => !taken.has(t));
      if (free === undefined) return list;
      finalTime = free;
    }
  }
  const finalLabel = customLabel || defaultLabel;

  if (!baseTemplate.sunColor) {
    const interpolated = interpolateTimelineState(list, finalTime);
    baseTemplate = {
      skyType: interpolated.skyType,
      lightMode: interpolated.lightMode,
      shadowQuality: interpolated.shadowQuality,
      sunColor: interpolated.sunColor,
      sunIntensity: interpolated.sunIntensity,
      ambientColor: interpolated.ambientColor,
      ambientIntensity: interpolated.ambientIntensity,
      enableSunLight: interpolated.enableSunLight,
      enableAmbientLight: interpolated.enableAmbientLight,
      sunElevation: interpolated.sunElevation,
      sunAzimuth: interpolated.sunAzimuth,
      environmentIntensity: interpolated.environmentIntensity,
      backgroundIntensity: interpolated.backgroundIntensity,
      backgroundBlurriness: interpolated.backgroundBlurriness,
      skyboxRotation: interpolated.skyboxRotation,
      enableSkyboxFog: interpolated.enableSkyboxFog,
      fogColor: interpolated.fogColor,
      fogNear: interpolated.fogNear,
      fogFar: interpolated.fogFar,
      enableStars: interpolated.enableStars,
      showSunMoon: interpolated.showSunMoon,
      enableVisibleSun: interpolated.enableVisibleSun,
      visibleSunSize: interpolated.visibleSunSize,
      visibleSunIntensity: interpolated.visibleSunIntensity,
      transitionMode: interpolated.transitionMode,
      skyTurbidity: interpolated.skyTurbidity,
      skyRayleigh: interpolated.skyRayleigh,
      skyMieCoefficient: interpolated.skyMieCoefficient,
      skyMieDirectionalG: interpolated.skyMieDirectionalG
    };
  }

  const newId = "kf_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
  const newKf: TimelineKeyframe = normalizeTimelineKeyframe({
    ...baseTemplate,
    id: newId,
    time: finalTime,
    label: finalLabel,
    icon: baseTemplate.icon || ""
  }, list.length);

  list.push(newKf);
  list.sort((a, b) => a.time - b.time);
  return list;
}

export function addKeyframeToTimeline(
  timeline: TimelineKeyframe[] | undefined,
  targetTime?: number
): TimelineKeyframe[] {
  return addPresetKeyframeToTimeline(timeline, "custom", targetTime);
}

export function removeKeyframeFromTimeline(
  timeline: TimelineKeyframe[] | undefined,
  keyframeId: string
): TimelineKeyframe[] {
  const list = normalizeTimeline(timeline).map(k => ({ ...k }));
  if (list.length <= 1) return list;
  return list.filter(k => k.id !== keyframeId);
}
