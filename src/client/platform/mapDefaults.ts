import { normalizeSolarVisualTimeline } from "./solarVisualTimeline";
import { createDefaultExperienceModes } from "../types/experienceMode.types";
import type { MapScreensConfig } from "../types/screenExperience.types";
import { createStandardCameraProfile } from "../../../server/shared/standardCameraProfile";

export interface SavedMapData {
	gameVersion: string;
	timestamp: number;
	objects: unknown[];
	hierarchy?: unknown[];
	lobby?: Pick<SavedMapData,"objects"|"hierarchy"|"gameConfig"|"environmentConfig">;
	gameConfig: {
		sequences: unknown[];
		environmentCycle?: { enabled: boolean; startHour: number };
		experienceModes?: unknown[];
		activeExperienceModeId?: string;
		screens?: MapScreensConfig;
		[key: string]: unknown;
	};
	environmentConfig: {
		proceduralTerrain?: import("../terrain/TerrainSettings").TerrainSettings;
		mapSizeX: number;
		mapSizeZ: number;
		invisibleWalls: boolean;
		fallDeath: boolean;
		fallDeathY: number;
		skyType?: string;
		/** Generated 3D landscape around the map (null = none). */
		landscape3d?: import("../procedural/landscapes/MapLandscape").MapLandscapeConfig | null;
		groundTexturePath?: string | null;
		groundTextureAssetId?: string | null;
		groundTextureSettings?: {
			fitMode?: "auto" | "stretch";
			tileSize?: number;
			repeatX?: number;
			repeatY?: number;
			offsetX?: number;
			offsetY?: number;
			rotation?: number;
			patternVariation?: boolean;
		};
		shapeType?: "rect" | "circle" | "custom";
		customGrid?: string[];
		customCellSize?: number;
		groundGroups?: any[];
		customGridGroups?: Record<string, string>;
		customGridShapes?: Record<string, string>;
		invisibleWallsAdvanced?: boolean;
		invisibleWallsGroups?: any[];
		customGridWallGroups?: Record<string, string>;
		ceilingsEnabled?: boolean;
		ceilingsAdvanced?: boolean;
		ceilingGroups?: any[];
		customGridCeilingGroups?: Record<string, string>;
		customGridCeilingShapes?: Record<string, string>;
		cameraLayers?: import("../fx/CameraShaderSettings").CameraLayer[];
		blockLabPbr?: import("../blocks/LabSettings").LabSettings;
		dayCycleMode?: import("../types/game.types").DayCycleMode;
		dayNightTimeline?: import("./timelineDefaults").TimelineKeyframe[];
		dayNightProfiles?: import("../types/game.types").DayNightProfile[];
		activeTimelineProfileId?: string;
		selectedEnvironmentStateId?: string | null;
		solarPathEnabled?: boolean;
		solarPathSunriseTime?: number;
		solarPathSunsetTime?: number;
		solarPathMaxElevation?: number;
		solarPathNightDepth?: number;
		solarPathAzimuthStart?: number;
		solarPathAzimuthEnd?: number;
		enableSolarVisual?: boolean;
		solarVisualSunriseSize?: number;
		solarVisualNoonSize?: number;
		solarVisualSunsetSize?: number;
		solarVisualMoonSize?: number;
		celestial?: import("./CelestialSettings").CelestialSettings;
		solarVisualTimeline?: import("./solarVisualTimeline").SolarVisualTimeline;
		solarVisualSunGlowIntensity?: number;
		solarVisualSunGlowSize?: number;
		solarVisualMoonGlowIntensity?: number;
		solarVisualMoonGlowSize?: number;
		solarVisualSunriseColor?: string;
		solarVisualNoonColor?: string;
		solarVisualSunsetColor?: string;
		solarVisualMoonColor?: string;
		enableVisibleSun?: boolean;
		visibleSunSize?: number;
		visibleSunIntensity?: number;
		transitionMode?: "procedural" | "instant";
	};
	playerConfig: {
		roles: unknown[];
		assignments: Record<string, unknown>;
	};
}

export const DEFAULT_SKYBOX_TYPE = "skybox:/assets/skybox/Cubemap/Cubemap_Sky_04-512x512.png";

export function createEmptyMapData(): SavedMapData {
	const defaultModes = createDefaultExperienceModes();
	return {
		gameVersion: "1.0",
		timestamp: Date.now(),
		// Give new maps an explicit, editable player start. The runtime player is
		// spawned here in both editor and play; the marker itself stays editor-only.
		objects: [{
			type: "spawn_point",
			customName: "Inicio",
			color: 0x00ff00,
			originalScale: { x: 2, y: 0.05, z: 2, shapeType: "circle" },
			pos: { x: 0, y: 1.5, z: 0 },
			rot: { x: 0, y: 0, z: 0 },
			logicProperties: { team: 1, capacity: 1, order: 1 },
			invisible: true,
		}],
		gameConfig: {
			sequences: [],
			cameraProfiles: [createStandardCameraProfile()],
			experienceModes: defaultModes.modes,
			activeExperienceModeId: defaultModes.activeModeId,
		},
		environmentConfig: {
			mapSizeX: 100,
			mapSizeZ: 100,
			invisibleWalls: false,
			ceilingsEnabled: false,
			ceilingsAdvanced: false,
			fallDeath: true,
			fallDeathY: -20,
			skyType: DEFAULT_SKYBOX_TYPE,
			landscape3d: null,
			solarPathEnabled: true,
			solarPathSunriseTime: 6,
			solarPathSunsetTime: 18,
			solarPathMaxElevation: 75,
			solarPathNightDepth: 35,
			solarPathAzimuthStart: 90,
			solarPathAzimuthEnd: 270,
			enableSolarVisual: true,
			solarVisualTimeline: normalizeSolarVisualTimeline(),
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
			solarVisualMoonColor: "#dbeafe",
			groundTexturePath: null,
			groundTextureAssetId: null,
			groundTextureSettings: { fitMode: "auto", tileSize: 5, repeatX: 1, repeatY: 1, offsetX: 0, offsetY: 0, rotation: 0, patternVariation: false },
			groundGroups: [
				{
					id: "default",
					name: "Suelo 1",
					color: "#FF9800",
					color3D: "#FF9800",
					texturePath: null,
					textureAssetId: null,
					textureSettings: { fitMode: "auto", tileSize: 5, repeatX: 1, repeatY: 1, offsetX: 0, offsetY: 0, rotation: 0, patternVariation: false }
				}
			],
			customGridGroups: {},
			customGridShapes: {},
			invisibleWallsAdvanced: false,
			invisibleWallsGroups: [
				{
					id: "default",
					name: "Pared 1",
					color: "#FF5722",
					color3D: "#FF5722",
					texturePath: null,
					textureAssetId: null,
					textureSettings: { fitMode: "auto", tileSize: 5, repeatX: 1, repeatY: 1, offsetX: 0, offsetY: 0, rotation: 0, patternVariation: false },
					height: 10,
					opacity: 1.0,
					transparent: false
				}
			],
			customGridWallGroups: {},
			ceilingGroups: [
				{
					id: "default",
					name: "Techo 1",
					color: "#E040FB",
					color3D: "#E040FB",
					texturePath: null,
					textureAssetId: null,
					textureSettings: { fitMode: "auto", tileSize: 5, repeatX: 1, repeatY: 1, offsetX: 0, offsetY: 0, rotation: 0, patternVariation: false }
				}
			],
			customGridCeilingGroups: {},
			customGridCeilingShapes: {},
		},
		playerConfig: {
			roles: [],
			assignments: {},
		},
	};
}
