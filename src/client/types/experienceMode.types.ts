/**
 * Experience Mode and Death/Respawn System Types
 */

import {
	DEATH_EXPERIENCE_VERSION,
	DEFAULT_DEATH_WORLD,
	normalizeDeathAction,
	normalizeDeathExperience,
	type DeathBasicStat,
	type DeathExperience,
	type DeathExperienceTone,
	type DeathPhase,
} from "./deathExperience.types";

export type DeathCause = "damage" | "fall" | "logic" | "vehicle" | "custom";

export type RespawnPolicy = "start" | "checkpoint" | "spectator" | "none";

export type SpectatorPerspective = "first_person" | "third_person" | "switchable";

export interface SpectatorTransitionConfig {
	enabled?: boolean;
	duration?: number; // ms
	style?: "smooth" | "cinematic" | "instant";
}

export interface SpectatorConfig {
	enabled?: boolean;
	allowFollow?: boolean;
	perspective?: SpectatorPerspective;
	allowedRoleIds?: string[];
	quality?: "full" | "balanced" | "low";
	transition?: SpectatorTransitionConfig;
}

export type RespawnProtectionType = "invulnerability" | "shield" | "damage_reduction";

export type RespawnDelayBehavior = "auto" | "button";

/** Temporary protection granted after the player has respawned. */
export interface RespawnProtectionConfig {
	enabled?: boolean;
	duration?: number; // seconds
	type?: RespawnProtectionType;
	shieldPoints?: number;
	damageMultiplier?: number; // fraction of incoming damage that reaches health
	showVisual?: boolean;
	cancelOnAttack?: boolean;
}

export type DeathActionButtonType =
	| "respawn"
	| "spectate"
	| "restart"
	| "lobby"
	/** Spectate the verified killer when they are still in the match; otherwise normal spectate. */
	| "spectate_killer"
	/** Emits the "death_switch_loadout" logic signal; the map decides what it does. */
	| "switch_loadout"
	/** Placeholder: emits "death_report". No report flow exists yet. */
	| "report";

export const DEATH_ACTION_TYPES: readonly DeathActionButtonType[] = [
	"respawn", "spectate", "restart", "lobby", "spectate_killer", "switch_loadout", "report",
];

export interface DeathScreenActionButton {
	id: string;
	label: string;
	action: DeathActionButtonType;
	isPrimary?: boolean;
}

export type DeathScreenElementType =
	| "title"
	| "subtitle"
	| "panel"
	| "divider"
	| "image"
	| "respawn_countdown"
	| "remaining_lives"
	| "killer_info"
	| "stats"
	| "action_button"
	| "text"
	| "shape"
	| "badge"
	| "container"
	| "progress_bar"
	| "killfeed"
	| "effect_overlay"
	| "vector"
	| "spatial"
	/** Ring that fills until respawn, seconds in the middle (content = label template, default "{countdown}"). */
	| "radial_timer"
	/** Who killed you: initials avatar, clan, name, weapon, headshot/distance. Hidden without a killer. */
	| "killer_card"
	/** Final placement "#4" (content = caption). Hidden when the mode gives no placement. */
	| "placement";

export type DeathScreenShapeType =
	| "rectangle"
	| "circle"
	| "pill"
	| "triangle"
	| "line"
	| "hexagon"
	| "star"
	| "arrow"
	| "corner";

export type DeathScreenAnchor =
	| "top-left"
	| "top-center"
	| "top-right"
	| "center-left"
	| "center"
	| "center-right"
	| "bottom-left"
	| "bottom-center"
	| "bottom-right";

/** CSS translate that puts an element's anchor point on its (x, y). Shared by the game HUD and the editor canvas. */
export function anchorTranslate(anchor: DeathScreenAnchor | undefined): string {
	switch (anchor) {
		case "top-left": return "translate(0, 0)";
		case "top-center": return "translate(-50%, 0)";
		case "top-right": return "translate(-100%, 0)";
		case "center-left": return "translate(0, -50%)";
		case "center-right": return "translate(-100%, -50%)";
		case "bottom-left": return "translate(0, -100%)";
		case "bottom-center": return "translate(-50%, -100%)";
		case "bottom-right": return "translate(-100%, -100%)";
		default: return "translate(-50%, -50%)";
	}
}

export type DeathScreenAnimationType =
	| "none"
	| "fade"
	| "slide_up"
	| "slide_down"
	| "slide_left"
	| "slide_right"
	| "scale_up"
	| "blur_in"
	| "pop"
	| "rotate_in"
	| "fade_out";

export type DeathScreenEasing =
	| "linear"
	| "easeInQuad"
	| "easeOutQuad"
	| "easeInOutQuad"
	| "easeOutCubic"
	| "easeOutBack"
	| "easeOutElastic"
	| "cubicBezier";

export interface DeathScreenKeyframe {
	time: number; // ms offset
	property?: string; // e.g. "x", "y", "scale", "opacity", "rotation", "color"
	value?: number | string;
	easing?: DeathScreenEasing | string;
	bezierCurve?: [number, number, number, number]; // [x1, y1, x2, y2]
	// Optional multi-property keyframe support
	opacity?: number;
	x?: number;
	y?: number;
	scale?: number;
	rotation?: number;
}

export interface DeathScreenElementAnimation {
	type?: DeathScreenAnimationType;
	duration?: number; // ms
	delay?: number; // ms
	intensity?: number; // 0 - 1.5, controls simple motion presets without changing keyframes
	easing?: DeathScreenEasing;
	keyframes?: DeathScreenKeyframe[];
}

export interface DeathScreenElementStyle {
	fontSize?: number;
	fontWeight?: string | number;
	fontFamily?: string;
	color?: string;
	textAlign?: "left" | "center" | "right";
	textTransform?: "none" | "uppercase" | "lowercase" | "capitalize";
	letterSpacing?: string | number;
	lineHeight?: number;
	whiteSpace?: "normal" | "nowrap" | "pre" | "pre-line" | "pre-wrap";
	textStroke?: string;
	backgroundColor?: string;
	borderColor?: string;
	borderWidth?: number;
	borderStyle?: "none" | "solid" | "dashed" | "dotted";
	borderRadius?: number;
	opacity?: number;
	backdropBlur?: number;
	padding?: number | string;
	boxShadow?: string;
	textShadow?: string;
	rotation?: number; // degrees (-360 to 360)
	scaleX?: number;
	scaleY?: number;
	gradient?: string; // linear/radial CSS gradient
	shapeType?: DeathScreenShapeType;
	filter?: string;
	clipPath?: string;
	transformOrigin?: string;
	blendMode?: string;
}

export interface DeathScreenCustomComponent {
	id: string;
	name: string;
	category: string;
	icon: string;
	description?: string;
	elements: DeathScreenElement[];
}

export interface DeathScreenElementConditions {
	causes?: DeathCause[];
	roles?: string[];
	states?: Array<"respawn" | "last_life" | "game_over" | "spectator">;
	requireData?: Array<"killer" | "stats" | "countdown">;
	hideWhenMissingData?: boolean;
}

/** Looping light / motion effect on a HUD element (see deathScreen/DeathAmbientFx.ts). */
export type DeathAmbientType = "none" | "glow_pulse" | "breathe" | "float" | "light_sweep" | "flicker" | "glitch" | "spin" | "halo";
export const DEATH_AMBIENT_TYPES: readonly DeathAmbientType[] = ["none", "glow_pulse", "breathe", "float", "light_sweep", "flicker", "glitch", "spin", "halo"];

export interface DeathScreenElementAmbient {
	type: DeathAmbientType;
	/** 0.25 – 4, multiplies the loop speed. */
	speed?: number;
	/** 0 – 1.5. */
	intensity?: number;
	/** Light color; defaults to the screen accent. */
	color?: string;
}

export function normalizeDeathAmbient(raw: any): DeathScreenElementAmbient | undefined {
	if (!raw || typeof raw !== "object" || !DEATH_AMBIENT_TYPES.includes(raw.type) || raw.type === "none") return undefined;
	const n = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined);
	const speed = n(raw.speed, 0.25, 4);
	const intensity = n(raw.intensity, 0, 1.5);
	const color = typeof raw.color === "string" && /^#[0-9a-f]{3,8}$/i.test(raw.color) ? raw.color : undefined;
	return { type: raw.type, ...(speed !== undefined ? { speed } : {}), ...(intensity !== undefined ? { intensity } : {}), ...(color ? { color } : {}) };
}

export interface DeathScreenElement {
	id: string;
	name: string;
	type: DeathScreenElementType;
	visible?: boolean;
	x: number; // 0 - 100 percentage
	y: number; // 0 - 100 percentage
	width: number; // 0 - 100 percentage
	height: number; // 0 - 100 percentage
	anchor?: DeathScreenAnchor;
	zIndex?: number;
	style?: DeathScreenElementStyle;
	content?: string;
	/** Legacy authoring alias; normalized to content for runtime rendering. */
	text?: string;
	fallbackContent?: string;
	imageUrl?: string;
	icon?: string;
	action?: DeathActionButtonType;
	isPrimary?: boolean;
	locked?: boolean;
	groupId?: string;
	childrenIds?: string[];
	keyframes?: DeathScreenKeyframe[];
	sfx?: { onEnter?: string; onAction?: string; volume?: number };
	conditions?: DeathScreenElementConditions;
	causeOverrides?: Record<string, { content?: string; color?: string; style?: DeathScreenElementStyle }>;
	animation?: DeathScreenElementAnimation;
	/** Looping light / motion after the entrance. */
	ambient?: DeathScreenElementAmbient;
}

export interface DeathScreenTransitions {
	duration?: number;
	fadeIn?: boolean;
	blur?: number;
	slowMotion?: boolean;
	freezeDuration?: number;
}

export interface DeathScreenAccessibility {
	reduceMotion?: boolean;
	highContrast?: boolean;
	ariaLive?: "polite" | "assertive";
}

export type DeathScreenBackgroundType = "color" | "gradient" | "image" | "animated" | "viper_cubes";

export type DeathScreenTemplateId =
	| "cinematic_defeat"
	| "viper_neon"
	| "minimal_competitive"
	| "glitch_terminal"
	| "dark_soul"
	| "holographic"
	| "viper_overdrive"
	| "blackout_protocol"
	| "holo_reconstruction"
	| "street_down"
	| "fallen_champion"
	| "last_stand"
	| "redline_wreck"
	| "freefall_flow"
	| "killcam_elite"
	| "confetti_ko"
	| "last_breath"
	| "killer_trace"
	| "supernova_lluvia_estelar"
	| "fuegos_artificiales";

export type DeathScreenBgAnimationType = "none" | "ken_burns" | "pulse_glow" | "scanlines" | "pan" | "voxel_cubes";

export interface DeathScreenBgAnimationConfig {
	enabled?: boolean;
	type?: DeathScreenBgAnimationType;
	duration?: number; // ms
	speed?: number; // multiplier
	intensity?: number; // 0 - 1
}

export type DeathCubeLayout = "single" | "cluster" | "arena" | "corridor" | "orbit" | "image";
export interface DeathCubeLayer {
	id: string;
	name: string;
	layout: DeathCubeLayout;
	position: [number, number, number];
	rotation: [number, number, number];
	scale: [number, number, number];
	visible?: boolean;
	count?: number;
	spacing?: number;
	color?: string;
	secondaryColor?: string;
	emissive?: string;
	metalness?: number;
	roughness?: number;
	opacity?: number;
	imageUrl?: string;
	animation?: "none" | "float" | "rotate" | "orbit" | "pulse";
	animationSpeed?: number;
}
export interface DeathCubeEnvironmentConfig {
	composition: "standalone" | "hybrid";
	backgroundColor: string;
	camera: { position: [number, number, number]; target: [number, number, number]; fov: number };
	lighting: { ambient: number; key: string; keyIntensity: number; rim: string; rimIntensity: number };
	density: number;
	cubeSize: number;
	depth: number;
	layers: DeathCubeLayer[];
}

export interface DeathScreenBackgroundConfig {
	type?: DeathScreenBackgroundType;
	/** Palette and motion controls for the shared-renderer VIPER cube backdrop. */
	cubePrimaryColor?: string;
	cubeSecondaryColor?: string;
	cubeIntensity?: number;
	cubeSpeed?: number;
	cubeScale?: number;
	cubeEnvironment?: DeathCubeEnvironmentConfig;
	color?: string;
	gradient?: string;
	imageUrl?: string;
	imageFit?: "cover" | "contain" | "fill";
	imagePosition?: string;
	overlayColor?: string;
	overlayOpacity?: number; // 0 - 1
	animation?: DeathScreenBgAnimationConfig;
	filter?: string;
	backdropBlur?: number;
	vignette?: boolean | number;
	desaturation?: number; // 0 - 100 percentage
	pattern?: "none" | "scanlines" | "grid" | "dots" | "vignette" | "voronoi";
	gradientAngle?: number;
	gradientColor1?: string;
	gradientColor2?: string;
}

export interface DeathScreenEnvironmentConfig {
	/** Reuse the active map scene and its landscape behind the death UI. Defaults to false for legacy configs. */
	inheritMapLandscape?: boolean;
	/** Keep the map lighting on the inherited landscape; per-screen cube lights remain configurable. */
	inheritMapLighting?: boolean;
}

export const ALLOWED_DEATH_STAT_KEYS = [
	"xpGained",
	"score",
	"killCount",
	"placement",
	"timeAlive",
	"damageDealt",
	"damageTaken",
] as const;

export type DeathRewardDataKey = (typeof ALLOWED_DEATH_STAT_KEYS)[number];

export const ALLOWED_DEATH_STAT_KEY_SET: ReadonlySet<string> = new Set<string>(ALLOWED_DEATH_STAT_KEYS);

export interface DeathRewardRowResolved {
	row: DeathRewardRow;
	value: string | number;
	icon: string;
	label: string;
}

export interface DeathRewardRow {
	id: string;
	type: "stat" | "reward";
	claimId?: string;
	label: string;
	dataKey?: DeathRewardDataKey;
	value?: string;
	icon?: string;
	color?: string;
	visible?: boolean;
	condition?: "always" | "respawn" | "game_over" | "has_killer";
}
export interface DeathRewardClaim { id: string; label: string; value: number | string; icon?: string; }
export interface DeathRewardsPanelConfig {
	enabled?: boolean;
	title?: string;
	copy?: string;
	layout?: "row" | "column";
	backgroundColor?: string;
	accentColor?: string;
	rows?: DeathRewardRow[];
}

/** Cinematic vignette used by the default in-world death-screen composition. */
export const DEFAULT_DEATH_SCREEN_VIGNETTE =
	"linear-gradient(90deg, rgba(5, 7, 11, 0.94) 0%, rgba(5, 7, 11, 0.76) 26%, rgba(5, 7, 11, 0.38) 52%, rgba(5, 7, 11, 0.06) 78%), linear-gradient(0deg, rgba(5, 7, 11, 0.58) 0%, transparent 34%, transparent 72%, rgba(5, 7, 11, 0.2) 100%)";

export type DeathScreenAnimationPreset =
	| "none"
	| "subtle"
	| "dramatic"
	| "arcade"
	| "cinematic"
	| "tactical"
	| "speed"
	| "minimalist";

export interface DeathScreenAnimationConfig {
	enabled?: boolean;
	preset?: DeathScreenAnimationPreset;
	stagger?: number; // ms between elements
	duration?: number; // ms
	easing?: DeathScreenEasing;
	exitAnimation?: "none" | "fade" | "scale_down" | "slide_down";
	spectatorTransition?: SpectatorTransitionConfig;
}

export interface DeathScreenConfig {
	version?: number;
	/** Optional Viper Motion source. Validated before rendering. */
	customCss?: string;
	motion?: unknown;
	templateId?: DeathScreenTemplateId;
	enabled: boolean;
	title: string;
	message: string;
	subtitle?: string;
	backgroundColor: string;
	accentColor: string;
	backgroundImage?: string;
	background?: DeathScreenBackgroundConfig;
	environment?: DeathScreenEnvironmentConfig;
	rewards?: DeathRewardsPanelConfig;
	screenBlur?: number;
	buttons: DeathScreenActionButton[];
	transitions?: DeathScreenTransitions;
	accessibility?: DeathScreenAccessibility;
	elements?: DeathScreenElement[];
	animations?: DeathScreenAnimationConfig;
	/** v3 model (phases, tracks, world, actions). Derived from the fields above for older configs. */
	experience?: DeathExperience;
}

export interface ExperienceModeProfile {
	id: string;
	name: string;
	description?: string;
	enabledCauses: {
		damage: boolean;
		fall: boolean;
		logic: boolean;
	};
	respawnPolicy: RespawnPolicy;
	respawnDelay?: number | null; // in seconds (null/undefined = inherit from player profile)
	respawnDelayBehavior?: RespawnDelayBehavior; // "auto" (default) or "button" (wait for click after delay)
	allowSkipRespawnDelay?: boolean; // whether player can skip delay and respawn immediately
	respawns?: number | null; // null/undefined = inherit from player profile (-1 for infinite, 0 for permadeath, N for extra lives)
	respawnProtection?: RespawnProtectionConfig;
	explodeOnDeath?: boolean | null; // null/undefined = inherit from player profile (true/false = explicit override)
	/** Optional per-role route to another death profile in the same experience. */
	roleModeAssignments?: Record<string, string>;
	spectator?: SpectatorConfig;
	deathScreen: DeathScreenConfig;
}

export interface ExperienceModesData {
	modes: ExperienceModeProfile[];
	activeModeId: string;
}

export interface DeathContext {
	cause: DeathCause;
	details?: string;
	killerName?: string;
	killerWeapon?: string;
	/** Network id of the killer. Only trusted when `verified` is true (set from a server playerKilled event). */
	killerId?: string;
	/** Server-issued id of the projectile that dealt the killing blow (reported to the server, never displayed). */
	projectileId?: string;
	weaponId?: string;
	assistIds?: string[];
	assistNames?: string[];
	isHeadshot?: boolean;
	distance?: number;
	/** True when the killer/assist/damage fields come from a server-verified playerKilled event. */
	verified?: boolean;
	/** Display fields for {victim_name}, {killer_clan}, {match_time}, {role} tokens. */
	victimName?: string;
	killerClan?: string;
	matchTime?: string;
	playerRole?: string;
	position?: { x: number; y: number; z: number };
	checkpoint?: { x: number; y: number; z: number };
	/** Supplied by the game/server when earned; the death screen never grants rewards. */
	xpGained?: number;
	score?: number;
	killCount?: number;
	placement?: string | number;
	timeAlive?: string;
	damageDealt?: number;
	damageTaken?: number;
	rewards?: DeathRewardClaim[];
}

export interface DeathState {
	cause: DeathCause;
	willRespawn: boolean;
	respawnDelay: number;
	respawnDelayBehavior?: RespawnDelayBehavior;
	allowSkipRespawnDelay?: boolean;
	remainingRespawns: number;
	activeMode: ExperienceModeProfile;
	context?: DeathContext;
	/** Role of the local player, used by element role conditions. */
	playerRoleId?: string;
}

/**
 * Safely sanitizes image URLs, ensuring only safe web protocols or relative assets are used.
 */
export function sanitizeImageUrl(url: any): string | undefined {
	if (typeof url !== "string") return undefined;
	const trimmed = url.trim();
	if (!trimmed) return undefined;
	if (
		/^https?:\/\//i.test(trimmed) ||
		/^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,/i.test(trimmed) ||
		/^\/?assets\//i.test(trimmed) ||
		/^\//.test(trimmed) ||
		/^\.\//.test(trimmed)
	) {
		return trimmed;
	}
	return undefined;
}

/**
 * Creates default visual death screen elements for specified starter templates.
 */
export function createDefaultDeathScreenElements(
	templateType: "classic" | "tactical" | "racing" | "minimal" | "arcade" | "cinematic" | "speed" = "classic",
	accentColor = "#ff3b47",
	backgroundColor = "rgba(13, 15, 23, 0.94)",
	titleText = "HAS MUERTO",
	messageText = "Volviendo al punto de inicio..."
): DeathScreenElement[] {
	if (templateType === "tactical") {
		return [
			{
				id: "elem_panel_bg",
				name: "Tarjeta Táctica",
				type: "panel",
				visible: true,
				x: 50,
				y: 50,
				width: 100,
				height: 100,
				anchor: "center",
				zIndex: 1,
				style: {
					backgroundColor: "rgba(5, 8, 14, 0.28)",
					gradient: "linear-gradient(90deg, rgba(5,8,14,0.95) 0%, rgba(5,8,14,0.78) 42%, rgba(5,8,14,0.05) 82%)",
					borderRadius: 0,
				},
			},
			{
				id: "elem_title",
				name: "Encabezado de Alerta",
				type: "title",
				visible: true,
				x: 27,
				y: 30,
				width: 44,
				height: 10,
				anchor: "center",
				zIndex: 2,
				content: titleText || "ELIMINADO DE LA PARTIDA",
				style: {
					fontSize: 42,
					fontWeight: "800",
					color: accentColor,
					textAlign: "left",
					textTransform: "uppercase",
					letterSpacing: "0.08em",
					textShadow: `0 0 16px ${accentColor}66`,
				},
			},
			{
				id: "elem_divider",
				name: "Línea Separadora",
				type: "divider",
				visible: true,
				x: 27,
				y: 39,
				width: 44,
				height: 1,
				anchor: "center",
				zIndex: 2,
				style: {
					backgroundColor: `${accentColor}88`,
				},
			},
			{
				id: "elem_killer_info",
				name: "Ficha del Atacante",
				type: "killer_info",
				visible: true,
				x: 27,
				y: 53,
				width: 44,
				height: 10,
				anchor: "center",
				zIndex: 2,
				content: "Eliminado por: {killer_name}  ·  Arma: {killer_weapon}",
				fallbackContent: "Eliminado por fuerzas del entorno",
				conditions: {
					requireData: ["killer"],
				},
				style: {
					fontSize: 18,
					fontWeight: "600",
					color: "#ffffff",
					textAlign: "left",
					backgroundColor: "rgba(255, 255, 255, 0.04)",
					borderRadius: 2,
					padding: 12,
				},
			},
			{
				id: "elem_stats",
				name: "Detalles y Causa",
				type: "stats",
				visible: true,
				x: 27,
				y: 64,
				width: 44,
				height: 8,
				anchor: "center",
				zIndex: 2,
				content: "Causa: {cause}",
				style: {
					fontSize: 13,
					fontWeight: "normal",
					color: "rgba(255, 255, 255, 0.75)",
					textAlign: "left",
				},
			},
			{
				id: "elem_remaining_lives",
				name: "Vidas Restantes",
				type: "remaining_lives",
				visible: true,
				x: 27,
				y: 72,
				width: 44,
				height: 7,
				anchor: "center",
				zIndex: 2,
				content: "Vidas restantes: {remaining_lives}",
				fallbackContent: "Vidas: 0",
				style: {
					fontSize: 13,
					fontWeight: "600",
					color: "#ff6b6b",
					textAlign: "left",
				},
			},
			{
				id: "elem_btn_spectate",
				name: "Botón Observar",
				type: "action_button",
				visible: true,
				x: 15,
				y: 84,
				width: 22,
				height: 8,
				anchor: "center",
				zIndex: 3,
				content: "Observar",
				action: "spectate",
				isPrimary: true,
				style: {
					backgroundColor: accentColor,
					color: "#ffffff",
					fontSize: 14,
					fontWeight: "bold",
					borderRadius: 8,
				},
			},
			{
				id: "elem_btn_lobby",
				name: "Botón Salir",
				type: "action_button",
				visible: true,
				x: 37,
				y: 84,
				width: 16,
				height: 8,
				anchor: "center",
				zIndex: 3,
				content: "Salir",
				action: "lobby",
				isPrimary: false,
				style: {
					backgroundColor: "rgba(255, 255, 255, 0.12)",
					color: "#dddddd",
					fontSize: 14,
					fontWeight: "600",
					borderRadius: 8,
				},
			},
		];
	}

	if (templateType === "racing") {
		return [
			{
				id: "elem_panel_banner",
				name: "Franja de Carrera",
				type: "panel",
				visible: true,
				x: 50,
				y: 28,
				width: 70,
				height: 18,
				anchor: "center",
				zIndex: 1,
				style: {
					backgroundColor: "rgba(10, 24, 38, 0.95)",
					borderColor: accentColor,
					borderWidth: 2,
					borderStyle: "solid",
					borderRadius: 12,
					boxShadow: `0 12px 40px rgba(0,0,0,0.7), 0 0 30px ${accentColor}44`,
				},
			},
			{
				id: "elem_title",
				name: "Título de Pista",
				type: "title",
				visible: true,
				x: 50,
				y: 28,
				width: 60,
				height: 10,
				anchor: "center",
				zIndex: 2,
				content: titleText || "FUERA DE PISTA",
				style: {
					fontSize: 32,
					fontWeight: "800",
					color: accentColor,
					textAlign: "center",
					textTransform: "uppercase",
					letterSpacing: "0.1em",
					textShadow: `0 0 20px ${accentColor}80`,
				},
			},
			{
				id: "elem_subtitle",
				name: "Mensaje de Reintento",
				type: "subtitle",
				visible: true,
				x: 50,
				y: 46,
				width: 64,
				height: 8,
				anchor: "center",
				zIndex: 2,
				content: messageText || "Regresando al último punto de control...",
				style: {
					fontSize: 15,
					fontWeight: "600",
					color: "#ffffff",
					textAlign: "center",
				},
			},
			{
				id: "elem_countdown",
				name: "Cuenta Regresiva",
				type: "respawn_countdown",
				visible: true,
				x: 50,
				y: 56,
				width: 50,
				height: 8,
				anchor: "center",
				zIndex: 2,
				content: "Reapareciendo en {countdown} s",
				fallbackContent: "Reanudando...",
				style: {
					fontSize: 18,
					fontWeight: "bold",
					color: accentColor,
					textAlign: "center",
				},
			},
			{
				id: "elem_btn_retry",
				name: "Botón Reintentar",
				type: "action_button",
				visible: true,
				x: 50,
				y: 68,
				width: 28,
				height: 9,
				anchor: "center",
				zIndex: 3,
				content: "Reintentar Ya",
				action: "respawn",
				isPrimary: true,
				style: {
					backgroundColor: accentColor,
					color: "#0a1826",
					fontSize: 15,
					fontWeight: "800",
					borderRadius: 10,
				},
			},
		];
	}

	if (templateType === "minimal") {
		return [
			{
				id: "elem_title",
				name: "Título Minimalista",
				type: "title",
				visible: true,
				x: 50,
				y: 36,
				width: 70,
				height: 12,
				anchor: "center",
				zIndex: 2,
				content: titleText || "ELIMINADO",
				style: {
					fontSize: 42,
					fontWeight: "800",
					color: "#ffffff",
					textAlign: "center",
					letterSpacing: "0.12em",
					textTransform: "uppercase",
				},
			},
			{
				id: "elem_subtitle",
				name: "Subtítulo Minimalista",
				type: "subtitle",
				visible: true,
				x: 50,
				y: 47,
				width: 60,
				height: 8,
				anchor: "center",
				zIndex: 2,
				content: messageText || "Has caído en combate.",
				style: {
					fontSize: 15,
					fontWeight: "normal",
					color: "rgba(255, 255, 255, 0.7)",
					textAlign: "center",
				},
			},
			{
				id: "elem_remaining_lives",
				name: "Vidas Restantes",
				type: "remaining_lives",
				visible: true,
				x: 50,
				y: 55,
				width: 40,
				height: 7,
				anchor: "center",
				zIndex: 2,
				content: "{remaining_lives} vidas restantes",
				fallbackContent: "Vidas infinitas",
				style: {
					fontSize: 13,
					fontWeight: "600",
					color: "#ffd166",
					textAlign: "center",
				},
			},
			{
				id: "elem_btn_continue",
				name: "Botón Continuar",
				type: "action_button",
				visible: true,
				x: 50,
				y: 66,
				width: 24,
				height: 8,
				anchor: "center",
				zIndex: 3,
				content: "Continuar",
				action: "respawn",
				isPrimary: true,
				style: {
					backgroundColor: "rgba(255, 255, 255, 0.15)",
					borderColor: "rgba(255, 255, 255, 0.4)",
					borderWidth: 1,
					borderStyle: "solid",
					color: "#ffffff",
					fontSize: 14,
					fontWeight: "bold",
					borderRadius: 20,
				},
			},
		];
	}

	if (templateType === "arcade") {
		return [
			{
				id: "elem_title",
				name: "Título Arcade",
				type: "title",
				visible: true,
				x: 50,
				y: 32,
				width: 70,
				height: 14,
				anchor: "center",
				zIndex: 2,
				content: titleText || "GAME OVER",
				animation: { type: "scale_up", duration: 450, easing: "easeOutBack" },
				style: {
					fontSize: 48,
					fontWeight: "800",
					color: "#ffd166",
					textAlign: "center",
					letterSpacing: "0.15em",
					textTransform: "uppercase",
					textShadow: `0 0 25px ${accentColor}, 0 0 10px #ff0055`,
				},
			},
			{
				id: "elem_subtitle",
				name: "Subtítulo Arcade",
				type: "subtitle",
				visible: true,
				x: 50,
				y: 47,
				width: 60,
				height: 8,
				anchor: "center",
				zIndex: 2,
				content: messageText || "CONTINUE? INSERTA MONEDA O REINTENTA",
				animation: { type: "fade", duration: 350, delay: 100 },
				style: {
					fontSize: 16,
					fontWeight: "bold",
					color: "#00d2ff",
					textAlign: "center",
					textTransform: "uppercase",
					letterSpacing: "0.08em",
				},
			},
			{
				id: "elem_countdown",
				name: "Tiempo Límite",
				type: "respawn_countdown",
				visible: true,
				x: 50,
				y: 57,
				width: 50,
				height: 8,
				anchor: "center",
				zIndex: 2,
				content: "CUENTA REGRESIVA: {countdown}",
				fallbackContent: "LISTO PARA REJUGAR",
				animation: { type: "scale_up", duration: 300, delay: 200 },
				style: {
					fontSize: 22,
					fontWeight: "800",
					color: "#ffffff",
					textAlign: "center",
					textShadow: "0 0 12px rgba(255, 255, 255, 0.8)",
				},
			},
			{
				id: "elem_btn_retry",
				name: "Botón Reintentar Arcade",
				type: "action_button",
				visible: true,
				x: 50,
				y: 69,
				width: 28,
				height: 9,
				anchor: "center",
				zIndex: 3,
				content: "REINTENTAR YA",
				action: "respawn",
				isPrimary: true,
				animation: { type: "scale_up", duration: 400, delay: 250, easing: "easeOutBack" },
				style: {
					backgroundColor: accentColor,
					color: "#0d0f17",
					fontSize: 16,
					fontWeight: "800",
					borderRadius: 6,
					borderColor: "#ffffff",
					borderWidth: 2,
					borderStyle: "solid",
					boxShadow: `0 0 20px ${accentColor}aa`,
				},
			},
		];
	}

	if (templateType === "cinematic") {
		return [
			{
				id: "elem_title",
				name: "Título Cinemático",
				type: "title",
				visible: true,
				x: 50,
				y: 38,
				width: 80,
				height: 12,
				anchor: "center",
				zIndex: 2,
				content: titleText || "CAÍDO EN COMBATE",
				animation: { type: "blur_in", duration: 800, easing: "easeOutCubic" },
				style: {
					fontSize: 34,
					fontWeight: "bold",
					color: "#ffffff",
					textAlign: "center",
					letterSpacing: "0.22em",
					textTransform: "uppercase",
					fontFamily: "Georgia, serif",
				},
			},
			{
				id: "elem_divider",
				name: "Separador Cinemático",
				type: "divider",
				visible: true,
				x: 50,
				y: 46,
				width: 20,
				height: 1,
				anchor: "center",
				zIndex: 2,
				animation: { type: "fade", duration: 600, delay: 200 },
				style: {
					backgroundColor: `${accentColor}88`,
				},
			},
			{
				id: "elem_subtitle",
				name: "Mensaje Cinemático",
				type: "subtitle",
				visible: true,
				x: 50,
				y: 53,
				width: 60,
				height: 8,
				anchor: "center",
				zIndex: 2,
				content: messageText || "Tu señal táctica ha sido interrumpida.",
				animation: { type: "fade", duration: 600, delay: 300 },
				style: {
					fontSize: 15,
					fontWeight: "normal",
					color: "rgba(255, 255, 255, 0.75)",
					textAlign: "center",
					letterSpacing: "0.05em",
				},
			},
			{
				id: "elem_btn_continue",
				name: "Botón Cinemático",
				type: "action_button",
				visible: true,
				x: 50,
				y: 66,
				width: 22,
				height: 8,
				anchor: "center",
				zIndex: 3,
				content: "Reanudar Misión",
				action: "respawn",
				isPrimary: true,
				animation: { type: "fade", duration: 500, delay: 400 },
				style: {
					backgroundColor: "rgba(255, 255, 255, 0.12)",
					borderColor: "rgba(255, 255, 255, 0.35)",
					borderWidth: 1,
					borderStyle: "solid",
					borderRadius: 24,
					color: "#ffffff",
					fontSize: 13,
					fontWeight: "600",
					letterSpacing: "0.08em",
				},
			},
		];
	}

	if (templateType === "speed") {
		return [
			{
				id: "elem_title",
				name: "Título Velocidad",
				type: "title",
				visible: true,
				x: 50,
				y: 35,
				width: 70,
				height: 12,
				anchor: "center",
				zIndex: 2,
				content: titleText || "COLISIÓN CRÍTICA",
				animation: { type: "slide_left", duration: 350, easing: "easeOutCubic" },
				style: {
					fontSize: 38,
					fontWeight: "800",
					color: accentColor,
					textAlign: "center",
					letterSpacing: "0.1em",
					textTransform: "uppercase",
					textShadow: `0 0 20px ${accentColor}88`,
				},
			},
			{
				id: "elem_subtitle",
				name: "Subtítulo Velocidad",
				type: "subtitle",
				visible: true,
				x: 50,
				y: 47,
				width: 60,
				height: 8,
				anchor: "center",
				zIndex: 2,
				content: messageText || "Pérdida de control del vehículo.",
				animation: { type: "slide_right", duration: 350, delay: 80 },
				style: {
					fontSize: 15,
					fontWeight: "600",
					color: "#ffffff",
					textAlign: "center",
				},
			},
			{
				id: "elem_btn_reenter",
				name: "Botón Volver a la Pista",
				type: "action_button",
				visible: true,
				x: 50,
				y: 62,
				width: 26,
				height: 9,
				anchor: "center",
				zIndex: 3,
				content: "VOLVER A LA PISTA",
				action: "respawn",
				isPrimary: true,
				animation: { type: "scale_up", duration: 300, delay: 150 },
				style: {
					backgroundColor: accentColor,
					color: "#05070c",
					fontSize: 14,
					fontWeight: "800",
					borderRadius: 4,
				},
			},
		];
	}

	// Cinematic in-world template (default)
	return [
		{
			id: "elem_title",
			name: "Título Principal",
			type: "title",
			visible: true,
			x: 7,
			y: 43,
			width: 76,
			height: 11,
			anchor: "center-left",
			zIndex: 3,
			content: titleText || "HAS MUERTO",
			animation: { type: "slide_left", duration: 520, easing: "easeOutCubic" },
			style: {
				fontSize: 32,
				fontWeight: "800",
				color: "#ffffff",
				textAlign: "left",
				textTransform: "uppercase",
				letterSpacing: "0.12em",
				textShadow: "0 3px 24px rgba(0, 0, 0, 0.75)",
			},
		},
		{
			id: "elem_divider",
			name: "Acento Cinemático",
			type: "divider",
			visible: true,
			x: 7,
			y: 51,
			width: 8,
			height: 0.45,
			anchor: "center-left",
			zIndex: 3,
			animation: { type: "slide_right", duration: 420, delay: 100 },
			style: {
				backgroundColor: accentColor,
			},
		},
		{
			id: "elem_subtitle",
			name: "Mensaje / Subtítulo",
			type: "subtitle",
			visible: true,
			x: 7,
			y: 56,
			width: 52,
			height: 6,
			anchor: "center-left",
			zIndex: 3,
			content: messageText || "Has sido eliminado de la partida.",
			animation: { type: "fade", duration: 450, delay: 120 },
			style: {
				fontSize: 16,
				fontWeight: "600",
				color: "rgba(239, 243, 250, 0.88)",
				textAlign: "left",
				textShadow: "0 2px 12px rgba(0, 0, 0, 0.8)",
			},
		},
		{
			id: "elem_killer_info",
			name: "Información de Eliminación",
			type: "killer_info",
			visible: true,
			x: 7,
			y: 65,
			width: 48,
			height: 5,
			anchor: "center-left",
			zIndex: 3,
			content: "ELIMINADO POR  /  {killer_name}",
			fallbackContent: "ELIMINADO EN COMBATE",
			conditions: { requireData: ["killer"] },
			style: {
				fontSize: 12,
				fontWeight: "bold",
				color: "rgba(238, 242, 247, 0.78)",
				textAlign: "left",
				letterSpacing: "0.08em",
			},
		},
		{
			id: "elem_remaining_lives",
			name: "Vidas Restantes",
			type: "remaining_lives",
			visible: true,
			x: 7,
			y: 71,
			width: 36,
			height: 5,
			anchor: "center-left",
			zIndex: 3,
			content: "VIDAS RESTANTES  /  {remaining_lives}",
			fallbackContent: "Vidas: Infinitas",
			style: {
				fontSize: 12,
				fontWeight: "600",
				color: "rgba(238, 242, 247, 0.72)",
				textAlign: "left",
				letterSpacing: "0.06em",
			},
		},
		{
			id: "elem_countdown",
			name: "Cuenta Regresiva",
			type: "respawn_countdown",
			visible: true,
			x: 7,
			y: 79,
			width: 42,
			height: 7,
			anchor: "center-left",
			zIndex: 3,
			content: "REGRESO EN  {countdown}s",
			fallbackContent: "Reaparición disponible",
			conditions: { states: ["respawn"] },
			animation: { type: "fade", duration: 350, delay: 180 },
			style: {
				fontSize: 19,
				fontWeight: "bold",
				color: accentColor,
				textAlign: "left",
				letterSpacing: "0.08em",
				textShadow: `0 2px 16px ${accentColor}55`,
			},
		},
		{
			id: "elem_btn_respawn",
			name: "Botón Reaparecer",
			type: "action_button",
			visible: true,
			x: 7,
			y: 89,
			width: 22,
			height: 7,
			anchor: "center-left",
			zIndex: 4,
			content: "REVIVIR",
			action: "respawn",
			isPrimary: true,
			animation: { type: "slide_up", duration: 420, delay: 220 },
			style: {
				backgroundColor: accentColor,
				color: "#ffffff",
				fontSize: 12,
				fontWeight: "800",
				letterSpacing: "0.08em",
				borderRadius: 3,
				boxShadow: `0 8px 28px ${accentColor}44`,
			},
		},
		{
			id: "elem_btn_lobby",
			name: "Botón Lobby",
			type: "action_button",
			visible: true,
			x: 31,
			y: 89,
			width: 16,
			height: 7,
			anchor: "center-left",
			zIndex: 4,
			content: "SALIR",
			action: "lobby",
			isPrimary: false,
			style: {
				backgroundColor: "rgba(10, 14, 22, 0.56)",
				borderColor: "rgba(255, 255, 255, 0.32)",
				borderWidth: 1,
				borderStyle: "solid",
				color: "rgba(255, 255, 255, 0.9)",
				fontSize: 12,
				fontWeight: "600",
				letterSpacing: "0.06em",
				borderRadius: 3,
			},
		},
	];
}

/**
 * Validates and clamps visual elements into normalized ranges (0-100%).
 */
const DEATH_SCREEN_ANIMATION_TYPES: readonly DeathScreenAnimationType[] = [
	"none", "fade", "slide_up", "slide_down", "slide_left", "slide_right", "scale_up", "blur_in", "pop", "rotate_in", "fade_out",
];
const DEATH_SCREEN_EASINGS: readonly DeathScreenEasing[] = [
	"linear", "easeInQuad", "easeOutQuad", "easeInOutQuad", "easeOutCubic", "easeOutBack", "easeOutElastic", "cubicBezier",
];
const KEYFRAME_NUMERIC_FIELDS = ["opacity", "x", "y", "scale", "rotation"] as const;
const KEYFRAME_PROPERTY_RE = /^[a-zA-Z][a-zA-Z0-9_.]{0,47}$/;

/** Keeps only the declared keyframe fields, with finite numbers and bounded strings. */
export function normalizeDeathScreenKeyframes(raw: unknown[]): DeathScreenKeyframe[] {
	const finite = (v: unknown) => typeof v === "number" && Number.isFinite(v);
	return raw.slice(0, 128).flatMap((k: any) => {
		if (!k || typeof k !== "object" || !finite(k.time)) return [];
		const out: DeathScreenKeyframe = { time: Math.max(0, Math.min(60_000, k.time)) };
		if (typeof k.property === "string" && KEYFRAME_PROPERTY_RE.test(k.property)) out.property = k.property;
		if (finite(k.value)) out.value = k.value;
		else if (typeof k.value === "string") out.value = k.value.slice(0, 64);
		if (typeof k.easing === "string" && k.easing.length <= 48) out.easing = k.easing;
		if (Array.isArray(k.bezierCurve) && k.bezierCurve.length === 4 && k.bezierCurve.every(finite)) {
			out.bezierCurve = [k.bezierCurve[0], k.bezierCurve[1], k.bezierCurve[2], k.bezierCurve[3]];
		}
		for (const field of KEYFRAME_NUMERIC_FIELDS) if (finite(k[field])) out[field] = k[field];
		return [out];
	});
}

export function normalizeDeathScreenElements(rawElements: any[]): DeathScreenElement[] {
	if (!Array.isArray(rawElements)) return [];
	const allowedTypes: DeathScreenElementType[] = [
		"title",
		"subtitle",
		"panel",
		"divider",
		"image",
		"respawn_countdown",
		"remaining_lives",
		"killer_info",
		"stats",
		"action_button",
		"text",
		"shape",
		"badge",
		"container",
		"progress_bar",
		"killfeed",
		"effect_overlay",
		"vector",
		"spatial",
		"radial_timer",
		"killer_card",
		"placement",
	];

	return rawElements
		.filter((e) => e && typeof e === "object" && allowedTypes.includes(e.type))
		.map((e, idx) => {
			const id = typeof e.id === "string" && e.id ? e.id : `elem_${Date.now()}_${idx}`;
			const name = typeof e.name === "string" ? e.name : `Elemento ${idx + 1}`;
			const x = typeof e.x === "number" ? Math.max(0, Math.min(100, e.x)) : 50;
			const y = typeof e.y === "number" ? Math.max(0, Math.min(100, e.y)) : 50;
			// 0.1% minimum: default dividers and lines are thinner than 1%.
			const width = typeof e.width === "number" ? Math.max(0.1, Math.min(100, e.width)) : 40;
			const height = typeof e.height === "number" ? Math.max(0.1, Math.min(100, e.height)) : 10;
			const anchor: DeathScreenAnchor = [
				"top-left", "top-center", "top-right",
				"center-left", "center", "center-right",
				"bottom-left", "bottom-center", "bottom-right",
			].includes(e.anchor) ? e.anchor : "center";

			const action: DeathActionButtonType = DEATH_ACTION_TYPES.includes(e.action)
				? e.action
				: "respawn";

			const animation = e.animation && typeof e.animation === "object"
				? {
						type: (DEATH_SCREEN_ANIMATION_TYPES.includes(e.animation.type)
							? e.animation.type
							: "slide_up") as DeathScreenAnimationType,
						duration: typeof e.animation.duration === "number" ? Math.max(0, e.animation.duration) : undefined,
						delay: typeof e.animation.delay === "number" ? Math.max(0, e.animation.delay) : undefined,
						...(typeof e.animation.intensity === "number" && Number.isFinite(e.animation.intensity)
							? { intensity: Math.max(0, Math.min(1.5, e.animation.intensity)) }
							: {}),
						easing: (DEATH_SCREEN_EASINGS.includes(e.animation.easing)
							? e.animation.easing
							: undefined) as DeathScreenEasing,
						...(Array.isArray(e.animation.keyframes) ? { keyframes: normalizeDeathScreenKeyframes(e.animation.keyframes) } : {}),
					}
				: undefined;

			const rawStyle = e.style && typeof e.style === "object" ? { ...e.style } : {};
			if (typeof rawStyle.rotation === "number") {
				rawStyle.rotation = Math.max(-360, Math.min(360, rawStyle.rotation));
			}

			return {
				id,
				name,
				type: e.type,
				visible: e.visible !== false,
				x,
				y,
				width,
				height,
				anchor,
				zIndex: typeof e.zIndex === "number" ? e.zIndex : idx + 1,
				style: rawStyle,
				content: typeof e.content === "string" ? e.content : (typeof e.text === "string" ? e.text : ""),
				fallbackContent: typeof e.fallbackContent === "string" ? e.fallbackContent : undefined,
				imageUrl: sanitizeImageUrl(e.imageUrl),
				icon: typeof e.icon === "string" ? e.icon : undefined,
				action,
				isPrimary: Boolean(e.isPrimary),
				locked: Boolean(e.locked),
				groupId: typeof e.groupId === "string" ? e.groupId : undefined,
				childrenIds: Array.isArray(e.childrenIds) ? e.childrenIds : undefined,
				keyframes: Array.isArray(e.keyframes) ? normalizeDeathScreenKeyframes(e.keyframes) : undefined,
				sfx: e.sfx && typeof e.sfx === "object" ? { ...e.sfx } : undefined,
				conditions: e.conditions && typeof e.conditions === "object" ? { ...e.conditions } : undefined,
				causeOverrides: e.causeOverrides && typeof e.causeOverrides === "object" ? { ...e.causeOverrides } : undefined,
				animation,
				...(normalizeDeathAmbient(e.ambient) ? { ambient: normalizeDeathAmbient(e.ambient) } : {}),
			};
		});
}

/**
 * Normalizes background configuration with backwards compatibility for legacy attributes.
 */
const clampDeathSceneValue = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function normalizeDeathScreenBackground(
	rawBg: any,
	legacyBgColor?: string,
	legacyBgImg?: string
): DeathScreenBackgroundConfig {
	const raw = rawBg && typeof rawBg === "object" ? rawBg : {};

	let type: DeathScreenBackgroundType = "gradient";
	if (["color", "gradient", "image", "animated", "viper_cubes"].includes(raw.type)) {
		type = raw.type;
	} else if (raw.imageUrl || legacyBgImg) {
		type = "image";
	} else if (raw.gradient) {
		type = "gradient";
	} else if (raw.color || legacyBgColor) {
		type = "gradient";
	}

	const color = typeof raw.color === "string" ? raw.color : (typeof legacyBgColor === "string" ? legacyBgColor : "rgba(13, 15, 23, 0.94)");
	const gradient = typeof raw.gradient === "string" ? raw.gradient : undefined;
	const imageUrl = sanitizeImageUrl(raw.imageUrl ?? legacyBgImg);
	const imageFit = ["cover", "contain", "fill"].includes(raw.imageFit) ? raw.imageFit : "cover";
	const imagePosition = typeof raw.imagePosition === "string" ? raw.imagePosition : "center";
	const overlayColor = typeof raw.overlayColor === "string" ? raw.overlayColor : "rgba(0, 0, 0, 0.7)";
	const overlayOpacity = typeof raw.overlayOpacity === "number" ? Math.max(0, Math.min(1, raw.overlayOpacity)) : 0.7;

	const animRaw = raw.animation && typeof raw.animation === "object" ? raw.animation : {};
	const animation: DeathScreenBgAnimationConfig = {
		enabled: type === "animated" ? animRaw.enabled !== false : Boolean(animRaw.enabled),
		type: (["none", "ken_burns", "pulse_glow", "scanlines", "pan", "voxel_cubes"].includes(animRaw.type)
			? animRaw.type
			: (type === "animated" ? "ken_burns" : "none")) as DeathScreenBgAnimationType,
		duration: typeof animRaw.duration === "number" ? Math.max(500, animRaw.duration) : 8000,
		speed: typeof animRaw.speed === "number" ? animRaw.speed : 1,
		intensity: typeof animRaw.intensity === "number" ? Math.max(0, Math.min(1, animRaw.intensity)) : 0.5,
	};

	const pattern = ["none", "scanlines", "grid", "dots", "vignette", "voronoi"].includes(raw.pattern) ? raw.pattern : undefined;
	const vignette = typeof raw.vignette === "boolean" ? raw.vignette : (typeof raw.vignette === "number" ? Math.max(0, Math.min(100, raw.vignette)) : undefined);
	const gradientAngle = typeof raw.gradientAngle === "number" ? raw.gradientAngle : undefined;
	const gradientColor1 = typeof raw.gradientColor1 === "string" ? raw.gradientColor1 : undefined;
	const gradientColor2 = typeof raw.gradientColor2 === "string" ? raw.gradientColor2 : undefined;
	const backdropBlur = typeof raw.backdropBlur === "number" ? Math.max(0, Math.min(50, raw.backdropBlur)) : undefined;
	const desaturation = typeof raw.desaturation === "number" ? Math.max(0, Math.min(100, raw.desaturation)) : undefined;
	const sceneRaw = (raw.cubeEnvironment ?? raw.scene3d) && typeof (raw.cubeEnvironment ?? raw.scene3d) === "object"
		? (raw.cubeEnvironment ?? raw.scene3d) : undefined;
	const cubeEnvironment: DeathCubeEnvironmentConfig | undefined = sceneRaw ? {
		composition: sceneRaw.composition === "hybrid" ? "hybrid" : "standalone",
		backgroundColor: typeof sceneRaw.backgroundColor === "string" ? sceneRaw.backgroundColor : "#050812",
		camera: {
			position: Array.isArray(sceneRaw.camera?.position) && sceneRaw.camera.position.length === 3 ? sceneRaw.camera.position.map(Number) as [number, number, number] : [0, 2, 10],
			target: Array.isArray(sceneRaw.camera?.target) && sceneRaw.camera.target.length === 3 ? sceneRaw.camera.target.map(Number) as [number, number, number] : [0, 0, 0],
			fov: typeof sceneRaw.camera?.fov === "number" ? clampDeathSceneValue(sceneRaw.camera.fov, 25, 90) : 48,
		},
		lighting: {
			ambient: typeof sceneRaw.lighting?.ambient === "number" ? clampDeathSceneValue(sceneRaw.lighting.ambient, 0, 3) : 0.7,
			key: typeof sceneRaw.lighting?.key === "string" ? sceneRaw.lighting.key : "#58d9ff",
			keyIntensity: typeof sceneRaw.lighting?.keyIntensity === "number" ? clampDeathSceneValue(sceneRaw.lighting.keyIntensity, 0, 8) : 3,
			rim: typeof sceneRaw.lighting?.rim === "string" ? sceneRaw.lighting.rim : "#c150ff",
			rimIntensity: typeof sceneRaw.lighting?.rimIntensity === "number" ? clampDeathSceneValue(sceneRaw.lighting.rimIntensity, 0, 8) : 3,
		},
		density: typeof sceneRaw.density === "number" ? clampDeathSceneValue(sceneRaw.density, 0.15, 2) : clampDeathSceneValue(raw.cubeIntensity ?? 0.65, 0.15, 1) * 1.5,
		cubeSize: typeof sceneRaw.cubeSize === "number" ? clampDeathSceneValue(sceneRaw.cubeSize, 0.08, 2.5) : 0.42 * clampDeathSceneValue(raw.cubeScale ?? 1, 0.5, 2),
		depth: typeof sceneRaw.depth === "number" ? clampDeathSceneValue(sceneRaw.depth, 8, 120) : 48,
		layers: Array.isArray(sceneRaw.layers) ? sceneRaw.layers.filter((layer: any) => layer && typeof layer === "object").map((layer: any, index: number) => {
			// Migrate the previous draft's prop list to cube clusters; image planes remain optional secondary layers.
			const layout = ["single", "cluster", "arena", "corridor", "orbit", "image"].includes(layer.layout)
				? layer.layout
				: layer.asset === "screen" ? "image" : "cluster";
			return {
				id: typeof layer.id === "string" ? layer.id : `cube_layer_${index}`,
				name: typeof layer.name === "string" ? layer.name : `Formación ${index + 1}`,
				layout,
				position: Array.isArray(layer.position) && layer.position.length === 3 ? layer.position.map(Number) as [number, number, number] : [0, 0, -8],
				rotation: Array.isArray(layer.rotation) && layer.rotation.length === 3 ? layer.rotation.map(Number) as [number, number, number] : [0, 0, 0],
				scale: Array.isArray(layer.scale) && layer.scale.length === 3 ? layer.scale.map((value: any) => Math.max(0.05, Number(value))) as [number, number, number] : [1, 1, 1],
				visible: layer.visible !== false,
				count: typeof layer.count === "number" ? clampDeathSceneValue(layer.count, 1, 400) : layout === "single" ? 1 : 64,
				spacing: typeof layer.spacing === "number" ? clampDeathSceneValue(layer.spacing, 0.25, 4) : 1,
				color: typeof layer.color === "string" ? layer.color : "#354254",
				secondaryColor: typeof layer.secondaryColor === "string" ? layer.secondaryColor : (typeof layer.emissive === "string" ? layer.emissive : "#16d9ff"),
				emissive: typeof layer.emissive === "string" ? layer.emissive : "#000000",
				metalness: typeof layer.metalness === "number" ? clampDeathSceneValue(layer.metalness, 0, 1) : 0.72,
				roughness: typeof layer.roughness === "number" ? clampDeathSceneValue(layer.roughness, 0, 1) : 0.3,
				opacity: typeof layer.opacity === "number" ? clampDeathSceneValue(layer.opacity, 0.05, 1) : 1,
				imageUrl: sanitizeImageUrl(layer.imageUrl),
				animation: ["float", "rotate", "orbit", "pulse"].includes(layer.animation) ? layer.animation : "none",
				animationSpeed: typeof layer.animationSpeed === "number" ? clampDeathSceneValue(layer.animationSpeed, 0, 4) : 1,
			};
		}) : [],
	} : undefined;

	return {
		type,
		cubePrimaryColor: typeof raw.cubePrimaryColor === "string" ? raw.cubePrimaryColor : "#16d9ff",
		cubeSecondaryColor: typeof raw.cubeSecondaryColor === "string" ? raw.cubeSecondaryColor : "#a34dff",
		cubeIntensity: typeof raw.cubeIntensity === "number" ? Math.max(0, Math.min(1, raw.cubeIntensity)) : 0.6,
		cubeSpeed: typeof raw.cubeSpeed === "number" ? Math.max(0, Math.min(1.5, raw.cubeSpeed)) : 0.55,
		cubeScale: typeof raw.cubeScale === "number" ? Math.max(0.5, Math.min(2, raw.cubeScale)) : 1,
		cubeEnvironment,
		color,
		gradient,
		imageUrl,
		imageFit,
		imagePosition,
		overlayColor,
		overlayOpacity,
		animation,
		filter: typeof raw.filter === "string" ? raw.filter : undefined,
		pattern,
		vignette,
		gradientAngle,
		gradientColor1,
		gradientColor2,
		backdropBlur,
		desaturation,
	};
}

/** Resolve only confirmed death stats and reward claims; never manufacture a payout. */
export function resolveDeathScreenRewardRows(
	config: DeathScreenConfig,
	state: DeathState
): DeathRewardRowResolved[] {
	if (config?.rewards?.enabled === false) return [];
	const claims = Array.isArray(state?.context?.rewards) ? state.context.rewards : [];
	const values = (state?.context && typeof state.context === "object")
		? (state.context as unknown as Record<string, unknown>)
		: undefined;

	return (config?.rewards?.rows || []).flatMap((row) => {
		if (!row || typeof row !== "object") return [];
		if (row.visible === false) return [];
		if (row.condition === "respawn" && !state?.willRespawn) return [];
		if (row.condition === "game_over" && state?.willRespawn) return [];
		if (row.condition === "has_killer" && !state?.context?.killerName) return [];

		let value: string | number | undefined;
		let icon = row.icon || "";
		let label = row.label;

		if (row.type === "reward") {
			const targetId = row.claimId || row.id;
			const claim = claims.find((item) => item && typeof item === "object" && item.id === targetId);
			if (!claim || claim.value === undefined || claim.value === null || claim.value === "") {
				return [];
			}
			if (typeof claim.value === "number") {
				if (!Number.isFinite(claim.value) || Number.isNaN(claim.value)) return [];
				value = claim.value;
			} else if (typeof claim.value === "string") {
				if (!claim.value.trim()) return [];
				value = claim.value;
			} else {
				return [];
			}
			if (claim.icon) icon = claim.icon;
			if (claim.label) label = claim.label;
		} else {
			if (!row.dataKey || !ALLOWED_DEATH_STAT_KEY_SET.has(row.dataKey)) {
				return [];
			}
			const rawVal = values?.[row.dataKey];
			if (rawVal === undefined || rawVal === null || rawVal === "") {
				return [];
			}
			if (typeof rawVal === "number") {
				if (!Number.isFinite(rawVal) || Number.isNaN(rawVal)) return [];
				value = row.dataKey === "xpGained" && rawVal < 0 ? 0 : rawVal;
			} else if (typeof rawVal === "string") {
				if (!rawVal.trim()) return [];
				value = rawVal;
			} else {
				return [];
			}
		}

		if (value === undefined || value === null || value === "") return [];
		return [{ row, value, icon, label }];
	});
}

/**
 * Migrates a legacy (v1) death screen configuration into the modern visual layout (v2).
 */
export function migrateDeathScreenConfig(rawScreen: any, mode?: Partial<ExperienceModeProfile>): DeathScreenConfig {
	const defaultTemplate = mode?.id === "mode_racing"
		? "racing"
		: mode?.id === "mode_elimination"
			? "tactical"
			: "classic";

	const title = typeof rawScreen?.title === "string" && rawScreen.title.trim() ? rawScreen.title.trim() : "HAS MUERTO";
	const message = typeof rawScreen?.message === "string" ? rawScreen.message : "Has sido eliminado de la partida.";
	const accentColor = typeof rawScreen?.accentColor === "string" ? rawScreen.accentColor : "#ff3b47";
	const background = normalizeDeathScreenBackground(rawScreen?.background, rawScreen?.backgroundColor, rawScreen?.backgroundImage);
	const backgroundColor = background.color || (typeof rawScreen?.backgroundColor === "string" ? rawScreen.backgroundColor : "rgba(13, 15, 23, 0.92)");
	const backgroundImage = background.imageUrl || sanitizeImageUrl(rawScreen?.backgroundImage);
	const screenBlur = typeof rawScreen?.screenBlur === "number" ? Math.max(0, rawScreen.screenBlur) : 12;

	const buttons: DeathScreenActionButton[] = Array.isArray(rawScreen?.buttons) && rawScreen.buttons.length > 0
		? rawScreen.buttons.map((b: any, idx: number) => ({
				id: typeof b.id === "string" ? b.id : `btn_${idx}`,
				label: typeof b.label === "string" ? b.label : "Aceptar",
				action: (DEATH_ACTION_TYPES.includes(b.action) ? b.action : "respawn") as DeathActionButtonType,
				isPrimary: Boolean(b.isPrimary),
			}))
		: [
				{ id: "btn_respawn", label: "Reaparecer", action: "respawn", isPrimary: true },
			];

	let elements: DeathScreenElement[] = [];
	if (Array.isArray(rawScreen?.elements) && (rawScreen?.version >= 2 || rawScreen.elements.length > 0)) {
		elements = normalizeDeathScreenElements(rawScreen.elements);
	} else {
		// Generate equivalent starter elements from legacy attributes
		// Normalized now so the first load matches every later save/load.
		elements = normalizeDeathScreenElements(createDefaultDeathScreenElements(defaultTemplate, accentColor, backgroundColor, title, message));

		// Synchronize action buttons from legacy buttons array
		const existingButtonElems = elements.filter((e) => e.type === "action_button");
		if (buttons.length > 0) {
			buttons.forEach((btn, bIdx) => {
				if (existingButtonElems[bIdx]) {
					existingButtonElems[bIdx].content = btn.label;
					existingButtonElems[bIdx].action = btn.action;
					existingButtonElems[bIdx].isPrimary = btn.isPrimary;
				}
			});
		}
	}

	const allowedPresets: DeathScreenAnimationPreset[] = [
		"none", "subtle", "dramatic", "arcade", "cinematic", "tactical", "speed", "minimalist"
	];
	const preset: DeathScreenAnimationPreset = allowedPresets.includes(rawScreen?.animations?.preset)
		? rawScreen.animations.preset
		: "subtle";
	const allowedTemplates: DeathScreenTemplateId[] = [
		"cinematic_defeat", "viper_neon", "minimal_competitive", "glitch_terminal", "dark_soul", "holographic",
		"viper_overdrive", "blackout_protocol", "holo_reconstruction",
		"street_down", "fallen_champion", "last_stand",
		"redline_wreck", "freefall_flow", "killcam_elite", "confetti_ko", "last_breath", "killer_trace", "supernova_lluvia_estelar", "fuegos_artificiales",
	];
	const templateId = allowedTemplates.includes(rawScreen?.templateId) ? rawScreen.templateId as DeathScreenTemplateId : undefined;

	const screen: DeathScreenConfig = {
		version: DEATH_EXPERIENCE_VERSION,
		...(templateId ? { templateId } : {}),
		customCss: typeof rawScreen?.customCss === "string" ? rawScreen.customCss : undefined,
		motion: rawScreen?.motion && typeof rawScreen.motion === "object" ? rawScreen.motion : undefined,
		enabled: rawScreen?.enabled !== false,
		title,
		message,
		backgroundColor,
		accentColor,
		backgroundImage,
		background,
		screenBlur,
		buttons,
		transitions: {
			duration: typeof rawScreen?.transitions?.duration === "number" ? rawScreen.transitions.duration : 0.25,
			fadeIn: rawScreen?.transitions?.fadeIn !== false,
			blur: typeof rawScreen?.transitions?.blur === "number" ? rawScreen.transitions.blur : screenBlur,
			slowMotion: Boolean(rawScreen?.transitions?.slowMotion),
			freezeDuration: typeof rawScreen?.transitions?.freezeDuration === "number" ? rawScreen.transitions.freezeDuration : 0,
		},
		accessibility: {
			reduceMotion: Boolean(rawScreen?.accessibility?.reduceMotion),
			highContrast: Boolean(rawScreen?.accessibility?.highContrast),
			ariaLive: rawScreen?.accessibility?.ariaLive === "assertive" ? "assertive" : "polite",
		},
		animations: {
			enabled: rawScreen?.animations?.enabled !== false,
			preset,
			stagger: typeof rawScreen?.animations?.stagger === "number" ? Math.max(0, rawScreen.animations.stagger) : 60,
			duration: typeof rawScreen?.animations?.duration === "number" ? Math.max(50, rawScreen.animations.duration) : 350,
			easing: (["linear", "easeInQuad", "easeOutQuad", "easeInOutQuad", "easeOutCubic", "easeOutBack", "easeOutElastic"].includes(rawScreen?.animations?.easing)
				? rawScreen.animations.easing
				: "easeOutCubic") as DeathScreenEasing,
			exitAnimation: (["none", "fade", "scale_down", "slide_down"].includes(rawScreen?.animations?.exitAnimation)
				? rawScreen.animations.exitAnimation
				: "fade") as "none" | "fade" | "scale_down" | "slide_down",
			spectatorTransition: {
				enabled: rawScreen?.animations?.spectatorTransition?.enabled !== false,
				duration: typeof rawScreen?.animations?.spectatorTransition?.duration === "number" ? Math.max(50, rawScreen.animations.spectatorTransition.duration) : 400,
				style: (["smooth", "cinematic", "instant"].includes(rawScreen?.animations?.spectatorTransition?.style)
					? rawScreen.animations.spectatorTransition.style
					: "smooth") as "smooth" | "cinematic" | "instant",
			},
		},
		elements,
		environment: {
			inheritMapLandscape: rawScreen?.environment?.inheritMapLandscape === true,
			inheritMapLighting: rawScreen?.environment?.inheritMapLighting !== false,
		},
		rewards: {
			enabled: rawScreen?.rewards?.enabled === true,
			title: typeof rawScreen?.rewards?.title === "string" ? rawScreen.rewards.title : "Recompensas de la partida",
			copy: typeof rawScreen?.rewards?.copy === "string" ? rawScreen.rewards.copy : "Resumen de recompensas y estadísticas confirmadas.",
			layout: rawScreen?.rewards?.layout === "column" ? "column" : "row",
			backgroundColor: typeof rawScreen?.rewards?.backgroundColor === "string" ? rawScreen.rewards.backgroundColor : "rgba(8, 13, 22, 0.88)",
			accentColor: typeof rawScreen?.rewards?.accentColor === "string" ? rawScreen.rewards.accentColor : accentColor,
			rows: Array.isArray(rawScreen?.rewards?.rows) ? rawScreen.rewards.rows.filter((row: any) => row && typeof row.id === "string").map((row: any) => ({
				id: row.id, type: row.type === "reward" ? "reward" : "stat",
				...(typeof row.claimId === "string" ? { claimId: row.claimId } : {}),
				label: typeof row.label === "string" ? row.label : "",
				...( (row.dataKey && ALLOWED_DEATH_STAT_KEY_SET.has(row.dataKey)) ? { dataKey: row.dataKey } : {}),
				...(typeof row.value === "string" ? { value: row.value } : {}),
				...(typeof row.icon === "string" ? { icon: row.icon } : {}),
				...(typeof row.color === "string" ? { color: row.color } : {}),
				visible: row.visible !== false,
				condition: ["always", "respawn", "game_over", "has_killer"].includes(row.condition) ? row.condition : "always",
			})) : [],
		},
	};
	const derived = deriveDeathExperience(screen, mode);
	screen.experience = normalizeDeathExperience(rawScreen?.experience, derived) ?? derived;
	return screen;
}

const TONE_BY_PRESET: Partial<Record<DeathScreenAnimationPreset, DeathExperienceTone>> = {
	dramatic: "dramatic",
	cinematic: "dramatic",
	arcade: "playful",
	tactical: "tactical",
};

/**
 * v2 → v3: builds the phase model from the legacy fields so old maps keep
 * working. Pure and idempotent; the legacy fields stay untouched (the current
 * DeathScreen still reads them until the v3 player replaces it).
 *  - freeze / slow motion → `world` and a short "impact" phase
 *  - respawn delay → "recap" phase that advances by time, or by the respawn button
 *  - buttons → actions
 */
export function deriveDeathExperience(screen: DeathScreenConfig, mode?: Partial<ExperienceModeProfile>): DeathExperience {
	const t = screen.transitions || {};
	const freezeMs = Math.round(Math.max(0, Math.min(5, t.freezeDuration ?? 0)) * 1000);
	const world = {
		...DEFAULT_DEATH_WORLD,
		timeScale: t.slowMotion ? 0.35 : 1,
		desaturate: Math.max(0, Math.min(1, (screen.background?.desaturation ?? 0) / 100)),
		freezeMs,
	};

	const phases: DeathPhase[] = [];
	if (freezeMs > 0 || t.slowMotion) {
		const introMs = Math.round(Math.max(0, t.duration ?? 0.25) * 1000);
		phases.push({ id: "impact", name: "Impacto", advance: { kind: "time", durationMs: Math.max(freezeMs, introMs) }, tracks: [] });
	}
	phases.push({
		id: "recap",
		name: "Resumen",
		advance: mode?.respawnDelayBehavior === "button"
			? { kind: "input", action: "respawn" }
			: { kind: "time", durationMs: "respawn_delay" },
		tracks: [],
	});

	const elements = screen.elements || [];
	const stats = new Set<DeathBasicStat>();
	if (screen.rewards?.enabled) {
		for (const row of screen.rewards.rows || []) {
			if (row.visible !== false && row.type === "stat" && row.dataKey) stats.add(row.dataKey);
		}
	}

	return {
		version: DEATH_EXPERIENCE_VERSION,
		basic: {
			...(screen.templateId ? { recipeId: screen.templateId } : {}),
			tone: TONE_BY_PRESET[screen.animations?.preset ?? "subtle"] ?? "neutral",
			palette: { accent: screen.accentColor, background: screen.backgroundColor },
			title: screen.title,
			message: screen.message,
			showKiller: elements.length === 0 || elements.some((e) => e.type === "killer_info" && e.visible !== false),
			stats: [...stats],
		},
		phases,
		world,
		actions: screen.buttons
			.map((b, i) => normalizeDeathAction(b, i))
			.filter((a): a is NonNullable<typeof a> => a !== null),
	};
}

/**
 * Converts a legacy entry animation preset into keyframes on one timeline
 * (opacity / x / y in % / scale / rotation). Used by the v3 HUD runtime so
 * presets and hand-made keyframes share a single animation model.
 */
export function entryAnimationToKeyframes(
	animation: DeathScreenElementAnimation | undefined,
	defaults: { duration: number; easing?: DeathScreenEasing } = { duration: 350 },
): DeathScreenKeyframe[] {
	const type = animation?.type ?? "none";
	if (type === "none") return [];
	const delay = Math.max(0, animation?.delay ?? 0);
	const duration = Math.max(1, animation?.duration ?? defaults.duration);
	const easing = animation?.easing ?? defaults.easing ?? "easeOutCubic";
	const k = Math.max(0, Math.min(1.5, animation?.intensity ?? 1));
	const end = delay + duration;
	const pair = (from: Partial<DeathScreenKeyframe>, to: Partial<DeathScreenKeyframe>): DeathScreenKeyframe[] => [
		{ time: delay, easing: "linear", ...from },
		{ time: end, easing, ...to },
	];

	switch (type) {
		case "fade": case "blur_in": return pair({ opacity: 0 }, { opacity: 1 });
		case "fade_out": return pair({ opacity: 1 }, { opacity: 0 });
		case "slide_up": return pair({ opacity: 0, y: 4 * k }, { opacity: 1, y: 0 });
		case "slide_down": return pair({ opacity: 0, y: -4 * k }, { opacity: 1, y: 0 });
		case "slide_left": return pair({ opacity: 0, x: 4 * k }, { opacity: 1, x: 0 });
		case "slide_right": return pair({ opacity: 0, x: -4 * k }, { opacity: 1, x: 0 });
		case "scale_up": return pair({ opacity: 0, scale: 1 - 0.2 * k }, { opacity: 1, scale: 1 });
		case "pop": return pair({ opacity: 0, scale: 1 - 0.4 * k }, { opacity: 1, scale: 1 });
		case "rotate_in": return pair({ opacity: 0, rotation: -12 * k }, { opacity: 1, rotation: 0 });
	}
	return [];
}

/**
 * Evaluates dynamic tokens in templates such as {killer_name}, {cause}, {remaining_lives}, {countdown}.
 */
export function evaluateDynamicTokens(template: string, state?: Partial<DeathState>, fallback = ""): string {
	if (!template || typeof template !== "string") return fallback;
	const causeLabels: Record<string, string> = {
		damage: "Daño de combate",
		fall: "Caída al vacío",
		logic: "Trampa / Lógica",
		vehicle: "Impacto de vehículo",
		custom: "Causa personalizada",
	};

	let text = template;
	const cause = state?.cause || "damage";
	const causeLabel = causeLabels[cause] || cause;
	const killerName = state?.context?.killerName || fallback || "Desconocido";
	const killerWeapon = state?.context?.killerWeapon || "Arma";
	const details = state?.context?.details || "";
	const remainingLives = state?.remainingRespawns === -1
		? "Infinitas"
		: (state?.remainingRespawns !== undefined && state?.remainingRespawns !== null
			? String(state.remainingRespawns)
			: "0");
	const countdown = typeof state?.respawnDelay === "number" ? state.respawnDelay.toFixed(1) : "0.0";
	const title = state?.activeMode?.deathScreen?.title || "HAS MUERTO";
	const message = state?.activeMode?.deathScreen?.message || "Has sido eliminado de la partida.";
	const accentColor = state?.activeMode?.deathScreen?.accentColor || "#ff3b47";

	const damageDealt = state?.context?.damageDealt ?? "—";
	const damageTaken = state?.context?.damageTaken ?? "—";
	const distance = state?.context?.distance === undefined ? "—" : String(state.context.distance).replace(/\s*m$/i, "");
	const placement = state?.context?.placement ?? "—";
	const timeAlive = state?.context?.timeAlive ?? "—";
	const role = state?.context?.playerRole || state?.playerRoleId || "—";
	const gameMode = state?.activeMode?.name || "VIPER.IO";
	const score = state?.context?.score ?? "—";

	const victimName = state?.context?.victimName || "Jugador";
	const killerClan = state?.context?.killerClan || "—";
	const headshot = state?.context?.isHeadshot === undefined ? "—" : state.context.isHeadshot ? "SÍ" : "NO";
	const killCount = state?.context?.killCount !== undefined ? String(state.context.killCount) : "—";
	const matchTime = state?.context?.matchTime || "—";
	const xpGained = state?.context?.xpGained !== undefined ? String(state.context.xpGained) : "—";

	text = text.replace(/\{killer_name\}/g, killerName);
	text = text.replace(/\{killer_weapon\}/g, killerWeapon);
	text = text.replace(/\{cause\}/g, causeLabel);
	text = text.replace(/\{details\}/g, details);
	text = text.replace(/\{remaining_lives\}/g, remainingLives);
	text = text.replace(/\{countdown\}/g, countdown);
	text = text.replace(/\{title\}/g, title);
	text = text.replace(/\{message\}/g, message);
	text = text.replace(/\{accentColor\}/g, accentColor);

	text = text.replace(/\{damage_dealt\}/g, String(damageDealt));
	text = text.replace(/\{damage_taken\}/g, String(damageTaken));
	text = text.replace(/\{distance\}/g, String(distance));
	text = text.replace(/\{placement\}/g, String(placement));
	text = text.replace(/\{time_alive\}/g, String(timeAlive));
	text = text.replace(/\{role\}/g, String(role));
	text = text.replace(/\{game_mode\}/g, String(gameMode));
	text = text.replace(/\{score\}/g, String(score));

	text = text.replace(/\{victim_name\}/g, String(victimName));
	text = text.replace(/\{killer_clan\}/g, String(killerClan));
	text = text.replace(/\{headshot\}/g, String(headshot));
	text = text.replace(/\{kill_count\}/g, String(killCount));
	text = text.replace(/\{match_time\}/g, String(matchTime));
	text = text.replace(/\{xp_gained\}/g, String(xpGained));
	if (String(distance) === "—") text = text.replace(/—\s*[mM]\b/g, "—");

	return text;
}

/**
 * Creates default experience modes presets for maps that don't have custom profiles.
 */
export function createDefaultExperienceModes(): ExperienceModesData {
	const survivalMode: ExperienceModeProfile = {
		id: "mode_survival",
		name: "Supervivencia Clásica",
		description: "Modo estándar que utiliza los ajustes de vidas y demora heredados del perfil.",
		enabledCauses: {
			damage: true,
			fall: true,
			logic: true,
		},
		respawnPolicy: "start",
		respawnDelay: undefined, // Inherits from player profile
		respawnDelayBehavior: "auto",
		allowSkipRespawnDelay: true,
		respawns: undefined, // Inherits from player profile
		explodeOnDeath: undefined, // Inherits from player profile
		respawnProtection: {
			enabled: false,
			duration: 3,
			type: "invulnerability",
			showVisual: true,
			cancelOnAttack: false,
		},
		deathScreen: migrateDeathScreenConfig({
			enabled: true,
			title: "HAS MUERTO",
			message: "Volviendo al punto de inicio...",
			backgroundColor: "rgba(13, 15, 23, 0.92)",
			accentColor: "#ff3b47",
			screenBlur: 4,
			buttons: [
				{ id: "btn_respawn", label: "Reaparecer", action: "respawn", isPrimary: true },
			],
		}, { id: "mode_survival" }),
	};

	const racingMode: ExperienceModeProfile = {
		id: "mode_racing",
		name: "Carreras / Parkour",
		description: "Reaparición rápida en el último control tras morir por daño o caída.",
		enabledCauses: {
			damage: true,
			fall: true,
			logic: true,
		},
		respawnPolicy: "checkpoint",
		respawnDelay: 0.8,
		respawnDelayBehavior: "auto",
		allowSkipRespawnDelay: true,
		respawns: -1,
		explodeOnDeath: false,
		respawnProtection: {
			enabled: false,
			duration: 1.5,
			type: "invulnerability",
			showVisual: true,
			cancelOnAttack: false,
		},
		deathScreen: migrateDeathScreenConfig({
			enabled: true,
			title: "FUERA DE PISTA",
			message: "Regresando al último punto de control...",
			backgroundColor: "rgba(16, 24, 38, 0.90)",
			accentColor: "#00d2ff",
			screenBlur: 3,
			buttons: [
				{ id: "btn_retry", label: "Reintentar", action: "respawn", isPrimary: true },
			],
		}, { id: "mode_racing" }),
	};

	const eliminationMode: ExperienceModeProfile = {
		id: "mode_elimination",
		name: "Muerte Permanente / Eliminación",
		description: "Sin vidas extras. Al morir entras en modo espectador.",
		enabledCauses: {
			damage: true,
			fall: true,
			logic: true,
		},
		respawnPolicy: "spectator",
		respawnDelay: 0,
		respawnDelayBehavior: "auto",
		allowSkipRespawnDelay: false,
		respawns: 0,
		explodeOnDeath: true,
		respawnProtection: {
			enabled: false,
		},
		spectator: {
			enabled: true,
			allowFollow: true,
			perspective: "third_person",
			allowedRoleIds: [],
			quality: "balanced",
		},
		deathScreen: migrateDeathScreenConfig({
			enabled: true,
			title: "ELIMINADO",
			message: "Te has quedado sin vidas. Observa la partida.",
			backgroundColor: "rgba(25, 10, 15, 0.95)",
			accentColor: "#e63946",
			screenBlur: 5,
			buttons: [
				{ id: "btn_spectate", label: "Observar", action: "spectate", isPrimary: true },
				{ id: "btn_lobby", label: "Volver", action: "lobby", isPrimary: false },
			],
		}, { id: "mode_elimination" }),
	};

	return {
		modes: [survivalMode, racingMode, eliminationMode],
		activeModeId: "mode_survival",
	};
}

/**
 * Ensures backward compatibility and schema validity of experienceModes within gameConfig.
 */
export function normalizeExperienceModesConfig(rawConfig: any): ExperienceModesData {
	const defaults = createDefaultExperienceModes();

	if (!rawConfig || typeof rawConfig !== "object") {
		return defaults;
	}

	const rawModes = Array.isArray(rawConfig.experienceModes)
		? rawConfig.experienceModes
		: Array.isArray(rawConfig.modes)
			? rawConfig.modes
			: null;

	if (!rawModes || rawModes.length === 0) {
		return defaults;
	}

	const modes: ExperienceModeProfile[] = rawModes.map((m: any, idx: number) => {
		const id = typeof m.id === "string" && m.id.trim() ? m.id.trim() : `mode_${Date.now()}_${idx}`;
		const name = typeof m.name === "string" && m.name.trim() ? m.name.trim() : `Modo ${idx + 1}`;
		// Old maps serialized the non-lethal racing preset, even when the
		// author never edited it. Upgrade only the original rule set. The new
		// description distinguishes subsequent deliberate opt-outs on reload.
		const legacyRace = id === "mode_racing" && name === "Carreras / Parkour" &&
			m.description === "Reaparición rápida en el último marcador o checkpoint al caer." &&
			m.enabledCauses?.damage === false && m.enabledCauses.fall === true && m.enabledCauses.logic === true &&
			m.respawnPolicy === "checkpoint" && m.respawnDelay === 0.8 && m.respawnDelayBehavior === "auto" &&
			m.respawns === -1 && m.explodeOnDeath === false && m.respawnProtection?.enabled === false;
		const enabledCauses = {
			damage: legacyRace || m.enabledCauses?.damage !== false,
			fall: m.enabledCauses?.fall !== false,
			logic: m.enabledCauses?.logic !== false,
		};
		const respawnPolicy: RespawnPolicy = ["start", "checkpoint", "spectator", "none"].includes(m.respawnPolicy)
			? m.respawnPolicy
			: "start";

		// Keep null/undefined if not specified so player profile can provide inherited stats
		const respawnDelay = typeof m.respawnDelay === "number" && !isNaN(m.respawnDelay)
			? Math.max(0, m.respawnDelay)
			: (m.respawnDelay === null ? null : undefined);

		const respawnDelayBehavior: RespawnDelayBehavior = m.respawnDelayBehavior === "button" ? "button" : "auto";
		const allowSkipRespawnDelay: boolean = m.allowSkipRespawnDelay !== false;

		const respawns = typeof m.respawns === "number" && !isNaN(m.respawns)
			? m.respawns
			: (m.respawns === null ? null : undefined);

		const explodeOnDeath = typeof m.explodeOnDeath === "boolean"
			? m.explodeOnDeath
			: (m.explodeOnDeath === null ? null : undefined);
		const protectionType: RespawnProtectionType = ["invulnerability", "shield", "damage_reduction"].includes(m.respawnProtection?.type)
			? m.respawnProtection.type
			: "invulnerability";
		const respawnProtection: RespawnProtectionConfig = {
			enabled: m.respawnProtection?.enabled === true,
			duration: typeof m.respawnProtection?.duration === "number" && Number.isFinite(m.respawnProtection.duration)
				? Math.min(30, Math.max(0, m.respawnProtection.duration))
				: 3,
			type: protectionType,
			shieldPoints: typeof m.respawnProtection?.shieldPoints === "number" && Number.isFinite(m.respawnProtection.shieldPoints)
				? Math.min(10000, Math.max(0, m.respawnProtection.shieldPoints))
				: 50,
			damageMultiplier: typeof m.respawnProtection?.damageMultiplier === "number" && Number.isFinite(m.respawnProtection.damageMultiplier)
				? Math.min(1, Math.max(0, m.respawnProtection.damageMultiplier))
				: 0.25,
			showVisual: m.respawnProtection?.showVisual !== false,
			cancelOnAttack: m.respawnProtection?.cancelOnAttack === true,
		};

		const deathScreen = migrateDeathScreenConfig(m.deathScreen, { id });

		return {
			id,
			name,
			description: legacyRace ? defaults.modes.find(mode => mode.id === id)!.description
				: typeof m.description === "string" ? m.description : "",
			enabledCauses,
			respawnPolicy,
			respawnDelay,
			respawnDelayBehavior,
			allowSkipRespawnDelay,
			respawns,
			explodeOnDeath,
			respawnProtection,
			roleModeAssignments: m.roleModeAssignments && typeof m.roleModeAssignments === "object" ? { ...m.roleModeAssignments } : {},
			spectator: {
				enabled: m.spectator?.enabled !== false,
				allowFollow: m.spectator?.allowFollow !== false,
				perspective: (["first_person", "third_person", "switchable"].includes(m.spectator?.perspective)
					? m.spectator.perspective
					: "third_person") as SpectatorPerspective,
				allowedRoleIds: Array.isArray(m.spectator?.allowedRoleIds) ? m.spectator.allowedRoleIds.filter((id: any) => typeof id === "string") : [],
				quality: (["full", "balanced", "low"].includes(m.spectator?.quality) ? m.spectator.quality : "balanced") as "full" | "balanced" | "low",
				transition: {
					enabled: m.spectator?.transition?.enabled !== false,
					duration: typeof m.spectator?.transition?.duration === "number" ? Math.max(50, m.spectator.transition.duration) : 400,
					style: (["smooth", "cinematic", "instant"].includes(m.spectator?.transition?.style)
						? m.spectator.transition.style
						: "smooth") as "smooth" | "cinematic" | "instant",
				},
			},
			deathScreen,
		};
	});

	let activeModeId = typeof rawConfig.activeExperienceModeId === "string"
		? rawConfig.activeExperienceModeId
		: typeof rawConfig.activeModeId === "string"
			? rawConfig.activeModeId
			: modes[0].id;

	if (!modes.some((m) => m.id === activeModeId)) {
		activeModeId = modes[0].id;
	}

	return {
		modes,
		activeModeId,
	};
}
