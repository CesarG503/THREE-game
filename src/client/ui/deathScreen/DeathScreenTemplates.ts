/**
 * Death recipes — the template gallery of the death studio.
 *
 * Every recipe is plain v3 data: HUD elements + phases with tracks + world +
 * actions. Picking one copies that data into the mode and everything stays
 * editable in the basic and pro editors. No code outside this file looks at
 * `templateId` / `recipeId`: they are only a "based on" label.
 *
 * Together the recipes show the whole engine: every module, every advance
 * rule, every action and every live widget (see tests/deathRecipes.test.mjs).
 * HUD texts use tokens ({killer_name}, {game_mode}…), never invented stats.
 */

import type {
	DeathScreenBackgroundConfig,
	DeathScreenConfig,
	DeathScreenElement,
	DeathScreenTemplateId,
} from "../../types/experienceMode.types";
import {
	DEATH_EXPERIENCE_VERSION,
	normalizeDeathAction,
	type DeathBasicStat,
	type DeathExperience,
	type DeathExperienceAction,
	type DeathExperienceTone,
	type DeathPhase,
	type DeathPhaseAdvance,
	type DeathTrack,
	type DeathTrackLane,
	type DeathWorldConfig,
} from "../../types/deathExperience.types";

export interface DeathScreenTemplateDefinition {
	id: DeathScreenTemplateId;
	name: string;
	shortName: string;
	description: string;
	thumbnail: string;
	accent: string;
	backgroundLabel: string;
	showcase?: boolean;
}

export const DEATH_SCREEN_TEMPLATES: DeathScreenTemplateDefinition[] = [
	{
		id: "viper_overdrive",
		name: "VIPER Overdrive",
		shortName: "VIPER / OVERDRIVE",
		description: "Impacto congelado, onda expansiva y órbita completa sobre el punto de caída, con puesto final y arena de cubos.",
		thumbnail: "url('/assets/death-screens/viper-overdrive.png') center / cover",
		accent: "#ff5a6e",
		backgroundLabel: "Arena · caída del piloto",
		showcase: true,
	},
	{
		id: "blackout_protocol",
		name: "Blackout Protocol",
		shortName: "BLACKOUT / PROTOCOL",
		description: "Espera la baja verificada por el servidor y luego deja mirar alrededor con cámara libre mientras reconecta.",
		thumbnail: "url('/assets/death-screens/blackout-protocol.png') center / cover",
		accent: "#55f0bb",
		backgroundLabel: "Blackout · expediente orbital",
		showcase: true,
	},
	{
		id: "holo_reconstruction",
		name: "Holo Reconstruction",
		shortName: "HOLO / REBOOT",
		description: "El cuerpo se disuelve en vóxeles y pierde energía mientras órbitas de cubos reconstruyen al operador.",
		thumbnail: "url('/assets/death-screens/holo-reconstruction.png') center / cover",
		accent: "#72e6ff",
		backgroundLabel: "Cámara cuántica · reconstrucción",
		showcase: true,
	},
	{
		id: "street_down",
		name: "Street Down",
		shortName: "STREET / DOWN",
		description: "Urbano: el mundo se vuelve gris y lento, la cámara baja al suelo y una sola palabra sella la caída.",
		thumbnail: "linear-gradient(160deg, #3a3a3a, #121212 55%, #2a0c0c)",
		accent: "#e8e8e8",
		backgroundLabel: "Mundo en gris",
	},
	{
		id: "fallen_champion",
		name: "Fallen Champion",
		shortName: "FALLEN / CHAMPION",
		description: "Héroes: tarjeta de quien te venció, repetición orbital, temporizador radial y cambiar de equipamiento.",
		thumbnail: "linear-gradient(135deg, #2b1747, #11152e 55%, #3b2410)",
		accent: "#ffb347",
		backgroundLabel: "Mundo con viñeta cálida",
	},
	{
		id: "last_stand",
		name: "Last Stand",
		shortName: "LAST / STAND",
		description: "Supervivencia: grúa sobre tu caída, puesto final y espectar a quien te eliminó hasta que acabe la ronda.",
		thumbnail: "linear-gradient(180deg, #1c2a1a, #0b0f0b 60%, #2a2311)",
		accent: "#c6f35a",
		backgroundLabel: "Mundo táctico",
	},
	{
		id: "cinematic_defeat",
		name: "Cinematic Defeat",
		shortName: "CINEMATIC",
		description: "Travelling a ras de suelo, caída lenta y arma que rueda; jerarquía amplia y entrada pausada.",
		thumbnail: "radial-gradient(ellipse at 50% 36%, #47321d 0%, #15151b 38%, #06080d 100%)",
		accent: "#f1c978",
		backgroundLabel: "Viñeta cinematográfica",
	},
	{
		id: "viper_neon",
		name: "VIPER Neon",
		shortName: "VIPER / NEON",
		description: "Divertido: el personaje sale despedido entre vóxeles y confeti sonoro, con temporizador radial.",
		thumbnail: "radial-gradient(ellipse at 70% 20%, #48267a 0%, transparent 42%), linear-gradient(135deg, #071526, #071019 54%, #130b26)",
		accent: "#55eaff",
		backgroundLabel: "Cubos 3D VIPER",
	},
	{
		id: "minimal_competitive",
		name: "Minimal Competitive",
		shortName: "COMPETITIVE",
		description: "Retícula del rival hasta confirmar la baja, registro de eliminación y lectura instantánea.",
		thumbnail: "linear-gradient(115deg, #111821, #080c12 60%, #111d25)",
		accent: "#d7f5ff",
		backgroundLabel: "Negro táctico",
	},
	{
		id: "glitch_terminal",
		name: "Glitch Terminal",
		shortName: "GLITCH / OS",
		description: "Cámara desincronizada y fantasmas digitales hasta que el mapa envía una señal; terminal y botón de reportar.",
		thumbnail: "repeating-linear-gradient(0deg, rgba(0,220,255,.12) 0 1px, transparent 1px 4px), linear-gradient(125deg, #07131b, #160b21 70%, #080a12)",
		accent: "#ff4fc8",
		backgroundLabel: "Terminal con scanlines",
	},
	{
		id: "dark_soul",
		name: "Dark Soul",
		shortName: "DARK / SOUL",
		description: "Terror: grúa lenta, el cuerpo se apaga y el mundo pierde el color; espera a que decidas volver.",
		thumbnail: "radial-gradient(ellipse at 50% 60%, #541b22 0%, #180c11 42%, #050609 100%)",
		accent: "#e76e68",
		backgroundLabel: "Viñeta carmesí",
	},
	{
		id: "holographic",
		name: "Holographic",
		shortName: "HOLOGRAPHIC",
		description: "Visor holográfico y onda de escaneo sobre el mundo, con barra de progreso real.",
		thumbnail: "radial-gradient(ellipse at 25% 15%, rgba(74,220,255,.55), transparent 43%), linear-gradient(135deg, #06152a, #0b2437 48%, #10102c)",
		accent: "#7cecff",
		backgroundLabel: "Holograma 3D",
	},
	// 3D showcase: landscapes, map props, HUD emblems and particles generated by code.
	{
		id: "redline_wreck",
		name: "Línea Roja",
		shortName: "LÍNEA / ROJA",
		description: "Carreras: pasada a toda velocidad junto al choque, ciudad neón que se levanta, chispas, conos volando y bandera a cuadros 3D.",
		thumbnail: "linear-gradient(120deg, #2a0710, #0b0f1e 45%, #2b1d05), repeating-linear-gradient(90deg, rgba(255,59,59,.25) 0 2px, transparent 2px 14px)",
		accent: "#ff3b3b",
		backgroundLabel: "Ciudad neón · paisaje 3D",
		showcase: true,
	},
	{
		id: "freefall_flow",
		name: "Caída Libre",
		shortName: "CAÍDA / LIBRE",
		description: "Parkour: sales despedido entre islas flotantes y montañas, barrido de luz, chevron 3D y reintentar el salto al instante.",
		thumbnail: "radial-gradient(ellipse at 30% 30%, rgba(34,211,238,.45), transparent 45%), linear-gradient(160deg, #3a1c3a, #0b1e2e 55%, #12301b)",
		accent: "#22d3ee",
		backgroundLabel: "Islas flotantes · paisaje 3D",
		showcase: true,
	},
	{
		id: "killcam_elite",
		name: "Killcam Élite",
		shortName: "KILLCAM / ÉLITE",
		description: "Shooter: retícula hasta confirmar la baja, cámara a ras de suelo, cañón que se levanta, cajas que caen y medalla 3D del tirador.",
		thumbnail: "repeating-linear-gradient(0deg, rgba(249,115,22,.12) 0 1px, transparent 1px 5px), linear-gradient(135deg, #2a1608, #0d0d10 60%, #2b2410)",
		accent: "#f97316",
		backgroundLabel: "Cañón · paisaje 3D",
		showcase: true,
	},
	{
		id: "confetti_ko",
		name: "K.O. Confeti",
		shortName: "K.O. / CONFETI",
		description: "Fiesta arcade: K.O. con confeti, monedas, globos, estadio que aparece, trofeo y corona 3D girando.",
		thumbnail: "radial-gradient(circle at 70% 25%, rgba(250,204,21,.5), transparent 35%), linear-gradient(135deg, #3b0a2c, #14102e 55%, #0a2333)",
		accent: "#ec4899",
		backgroundLabel: "Estadio · paisaje 3D",
		showcase: true,
	},
	{
		id: "last_breath",
		name: "Último Aliento",
		shortName: "ÚLTIMO / ALIENTO",
		description: "Terror: cámara en mano temblorosa, bosque muerto, niebla y ceniza, lápidas que emergen y calavera 3D; la noche cae hasta que llega la señal.",
		thumbnail: "radial-gradient(ellipse at 50% 70%, rgba(155,225,93,.22), transparent 45%), linear-gradient(180deg, #170a0c, #0a0d0a 60%, #050506)",
		accent: "#e5484d",
		backgroundLabel: "Bosque muerto · paisaje 3D",
		showcase: true,
	},
	{
		id: "killer_trace",
		name: "Rastro del Tirador",
		shortName: "RASTRO / TIRADOR",
		description: "Battle royale: en tu mapa real, la cámara gira hacia quien te eliminó, dibuja la línea del disparo y le sigue con su nombre, arma y distancia en directo.",
		thumbnail: "linear-gradient(115deg, transparent 46%, rgba(8,217,255,.75) 49%, #fff 50%, rgba(8,217,255,.75) 51%, transparent 54%), linear-gradient(160deg, #0a1626, #06090f 60%, #10202a)",
		accent: "#08d9ff",
		backgroundLabel: "Tu mapa real",
	},
	{
		id: "supernova_lluvia_estelar",
		name: "Supernova · Lluvia estelar",
		shortName: "SUPERNOVA / ESTELAR",
		description: "Colisión de mundos, expansión de fragmentos 3D, anillos de luz y caída de estrellas durante el respawn.",
		thumbnail: "radial-gradient(circle at 50% 52%,rgba(255,205,114,.62),transparent 25%),radial-gradient(ellipse at 50% 50%,#17233d,#060914 66%,#03050b)",
		accent: "#ffcd72",
		backgroundLabel: "Supernova · fragmentos orbitales",
	},
	{
		id: "fuegos_artificiales",
		name: "Fuegos artificiales",
		shortName: "CIELO / EN LLAMAS",
		description: "Tres estallidos cromáticos escalonados, lluvia de estrellas y cubos 3D que se dispersan sobre el cielo nocturno.",
		thumbnail: "radial-gradient(circle at 25% 32%,#ff4d6d88,transparent 23%),radial-gradient(circle at 72% 24%,#70e1ff88,transparent 23%),linear-gradient(180deg,#080d20,#03050b)",
		accent: "#ff8c42",
		backgroundLabel: "Cielo nocturno · pirotecnia 3D",
	},
];

// ---------------------------------------------------------------------------
// Kit: small builders shared by every recipe (data helpers, no behaviour)
// ---------------------------------------------------------------------------

type ElementOptions = Pick<DeathScreenElement, "action" | "isPrimary" | "conditions" | "fallbackContent" | "anchor" | "ambient">;
type Ambient = NonNullable<DeathScreenElement["ambient"]>;
type OverlayKind = "light_streaks" | "grid" | "flash" | "heartbeat" | "scanlines" | "vignette";
type Anim = DeathScreenElement["animation"];

interface RecipeKit {
	id: string;
	accent: string;
	make(suffix: string, name: string, type: DeathScreenElement["type"], x: number, y: number, width: number, height: number, content: string, style?: DeathScreenElement["style"], animation?: Anim, options?: ElementOptions): DeathScreenElement;
	track(moduleId: string, lane: DeathTrackLane, name: string, startTime: number, duration: number, params?: Record<string, unknown>, enabled?: boolean): DeathTrack;
	phase(id: string, name: string, advance: DeathPhaseAdvance, tracks: DeathTrack[], world?: Partial<DeathWorldConfig>): DeathPhase;
	/** Full-screen viper light layer (streaks, grid, impact flash, heartbeat…). */
	overlay(kind: OverlayKind, opacity?: number, delay?: number): DeathScreenElement;
}

/** Adds looping light to elements by id suffix (e.g. { title: { type: "glow_pulse" } }). Plain data: editable afterwards. */
function withLight(elements: DeathScreenElement[], lights: Record<string, Ambient>): DeathScreenElement[] {
	for (const e of elements) {
		const key = Object.keys(lights).find((suffix) => e.id.endsWith(`_${suffix}`));
		if (key) e.ambient = { ...lights[key]! };
	}
	return elements;
}

/** What a recipe defines. Everything else (version, ids, actions, legacy mirrors) is derived. */
interface RecipeOutput {
	title: string;
	message: string;
	tone: DeathExperienceTone;
	background: DeathScreenBackgroundConfig;
	backgroundColor?: string;
	elements: DeathScreenElement[];
	phases: DeathPhase[];
	world: DeathWorldConfig;
	stats?: DeathBasicStat[];
	animations?: DeathScreenConfig["animations"];
	transitionSeconds?: number;
}

const TONE_ANIMATION: Record<DeathExperienceTone, NonNullable<DeathScreenConfig["animations"]>["preset"]> = {
	neutral: "subtle",
	dramatic: "cinematic",
	playful: "arcade",
	tactical: "tactical",
	horror: "dramatic",
};

const OVERLAY_NAMES: Record<OverlayKind, string> = {
	light_streaks: "Haces de luz",
	grid: "Rejilla de luz",
	flash: "Destello de impacto",
	heartbeat: "Latido",
	scanlines: "Scanlines",
	vignette: "Viñeta",
};

function createKit(templateId: DeathScreenTemplateId, accent: string): RecipeKit {
	const id = `${templateId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
	let trackCount = 0;
	return {
		id,
		accent,
		make: (suffix, name, type, x, y, width, height, content, style = {}, animation = { type: "fade", duration: 460, delay: 80, easing: "easeOutCubic" }, options = {}) => ({
			id: `${id}_${suffix}`,
			name,
			type,
			x,
			y,
			width,
			height,
			zIndex: 12,
			content,
			style,
			animation,
			...options,
		}),
		track: (moduleId, lane, name, startTime, duration, params = {}, enabled = true) => ({
			id: `t${++trackCount}_${moduleId}`.slice(0, 48),
			name,
			moduleId,
			lane,
			enabled,
			startTime,
			duration,
			params,
			keyframes: [],
		}),
		phase: (phaseId, name, advance, tracks, world) => ({ id: phaseId, name, advance, tracks, ...(world ? { world } : {}) }),
		overlay: (kind, opacity = 1, delay = 0) => ({
			id: `${id}_fx-${kind}`,
			name: OVERLAY_NAMES[kind],
			type: "effect_overlay",
			x: 50, y: 50, width: 100, height: 100,
			zIndex: 2,
			content: kind,
			style: { opacity },
			animation: { type: "fade", duration: 300, delay, easing: "easeOutCubic" },
		}),
	};
}

/** Shared look for the simple recipes: one place for fonts and button styling. */
function buttonStyle(accent: string, primary: boolean, extra: DeathScreenElement["style"] = {}): DeathScreenElement["style"] {
	return {
		fontFamily: "var(--viper-font-display)",
		fontSize: primary ? 14 : 12,
		fontWeight: 800,
		color: primary ? "#06101c" : "#eef6ff",
		textAlign: "center",
		letterSpacing: 1.4,
		backgroundColor: primary ? accent : "rgba(8,12,20,.72)",
		borderColor: primary ? `${accent}cc` : `${accent}66`,
		borderStyle: "solid",
		borderWidth: 1,
		borderRadius: 4,
		boxShadow: primary ? `0 0 24px ${accent}44` : "none",
		...extra,
	};
}

/** See-through world backdrop: the death camera, slow motion and grey stay visible behind the HUD. */
function worldBackdrop(overlayColor: string, overlayOpacity: number, extra: DeathScreenBackgroundConfig = {}): DeathScreenBackgroundConfig {
	return { type: "gradient", color: "#05070c", overlayColor, overlayOpacity, backdropBlur: 0, ...extra };
}

// ---------------------------------------------------------------------------
// Recipes
// ---------------------------------------------------------------------------

type Recipe = (k: RecipeKit, def: DeathScreenTemplateDefinition) => RecipeOutput;

const quiet = (extra: DeathScreenElement["style"] = {}): DeathScreenElement["style"] => ({
	fontFamily: "var(--viper-font-display)", fontSize: 12, fontWeight: 700,
	color: "rgba(224,238,250,.8)", textAlign: "left", letterSpacing: 1.3, textShadow: "0 1px 4px rgba(0,0,0,.85)", ...extra,
});

const bigTitle = (accent: string, extra: DeathScreenElement["style"] = {}): DeathScreenElement["style"] => ({
	fontFamily: "var(--viper-font-display)", fontSize: 44, fontWeight: 950, color: "#f5fbff",
	textAlign: "left", textTransform: "uppercase", letterSpacing: 3.6,
	textShadow: `0 2px 10px rgba(0,0,0,.7), 0 0 14px ${accent}88, 0 0 48px ${accent}33`, ...extra,
});

/** Overdrive / Blackout / Holo share the arena composition kit. */
function showcase(k: RecipeKit, variant: "overdrive" | "blackout" | "holo"): Pick<RecipeOutput, "elements" | "background"> {
	const { make, accent, id } = k;
	const isOverdrive = variant === "overdrive";
	const isBlackout = variant === "blackout";
	const secondary = isOverdrive ? "#a66cff" : isBlackout ? "#b5ff5c" : "#c99cff";
	const badgeStyle: DeathScreenElement["style"] = {
		backgroundColor: isBlackout ? "rgba(5, 17, 15, .82)" : "rgba(7, 15, 28, .72)",
		borderColor: `${accent}88`, borderWidth: 1, borderStyle: "solid", borderRadius: 999,
		fontFamily: "var(--viper-font-display)", fontSize: 11, fontWeight: 800, color: accent,
		textAlign: "center", letterSpacing: 2.6, padding: "7px 14px", backdropBlur: 12, boxShadow: `0 0 24px ${accent}22`,
	};
	const glassPanel: DeathScreenElement["style"] = {
		backgroundColor: isBlackout ? "rgba(4, 16, 15, .76)" : "rgba(9, 18, 34, .56)",
		borderColor: `${accent}55`, borderWidth: 1, borderStyle: "solid", borderRadius: 10, backdropBlur: 14,
		boxShadow: `0 14px 45px rgba(0,0,0,.28), 0 0 28px ${accent}12`,
		fontFamily: "var(--viper-font-display)", fontSize: 13, fontWeight: 650, color: "rgba(235,245,255,.88)",
		textAlign: "center", letterSpacing: 1, padding: 12,
	};
	const btn = buttonStyle(accent, true, { fontSize: 15, fontWeight: 900, color: isBlackout ? "#07100e" : "#06101c", borderRadius: 6, padding: "12px 16px", boxShadow: `0 0 32px ${accent}44` });
	const titleStyle = bigTitle(accent);
	const quietText = quiet();
	const respawn = (label: string, x: number, y: number, width: number) => make("respawn-action", "Acción principal de reaparición", "action_button", x, y, width, 7, label,
		btn, { type: "slide_up", duration: 500, delay: 760, easing: "easeOutCubic" }, { action: "respawn", isPrimary: true });
	const spectate = make("spectate-action", "Acción de espectador", "action_button", 88, 91, 15, 7, "OBSERVAR",
		{ ...btn, backgroundColor: "rgba(8,18,32,.76)", borderColor: `${secondary}99`, color: "#eaf7ff", fontSize: 12 },
		{ type: "fade", duration: 400, delay: 850, easing: "easeOutCubic" }, { action: "spectate", isPrimary: false, conditions: { states: ["spectator"] } });

	const elements: DeathScreenElement[] = isOverdrive ? [
		make("brand", "Señal VIPER", "badge", 7, 8, 27, 5, "VIPER.IO  /  {game_mode}", badgeStyle, { type: "fade", duration: 420, delay: 50 }, { anchor: "top-left" }),
		make("round-tag", "Operador", "badge", 88, 8, 18, 5, "OPERADOR · {victim_name}", { ...badgeStyle, fontSize: 10, letterSpacing: 2 }, { type: "fade", duration: 420, delay: 100 }, { anchor: "top-right" }),
		make("title", "Mensaje de eliminación", "title", 9, 30, 68, 17, "FIN DE\nTRANSMISIÓN", { ...titleStyle, fontSize: 56, lineHeight: .88, letterSpacing: 2.6, whiteSpace: "pre-line" }, { type: "blur_in", duration: 900, delay: 140, easing: "easeOutCubic", intensity: .65 }, { anchor: "center-left" }),
		make("subtitle", "Mensaje de ronda", "subtitle", 10, 46, 53, 5, "TU LEYENDA TERMINA AQUÍ. LA SIGUIENTE RONDA, NO.", quietText, { type: "fade", duration: 480, delay: 280 }, { anchor: "center-left" }),
		make("hero-slash", "Cicatriz de impacto", "shape", 83, 45, 24, 68, "", { backgroundColor: `${accent}1c`, clipPath: "polygon(76% 0,100% 0,24% 100%,0 100%)", boxShadow: `0 0 55px ${accent}33`, opacity: .75 }, { type: "fade", duration: 500, delay: 100 }),
		make("hero-line", "Línea de impacto", "shape", 77, 45, 1, 62, "", { backgroundColor: accent, boxShadow: `0 0 24px ${accent}cc`, opacity: .8, rotation: 18 }, { type: "slide_up", duration: 760, delay: 180 }),
		make("killer-label", "Etiqueta de atacante", "text", 10, 57, 36, 4, "ELIMINADO POR", { ...quietText, color: accent, fontSize: 10, letterSpacing: 2.8 }, { type: "fade", duration: 400, delay: 340 }, { anchor: "center-left" }),
		make("kill-report", "Informe del atacante", "killer_info", 28, 63, 48, 8, "{killer_name}  /  {killer_weapon}", { ...glassPanel, backgroundColor: "rgba(7,10,18,.78)", borderRadius: 2, textAlign: "left", fontSize: 16, letterSpacing: 1.3, padding: 14 }, { type: "slide_up", duration: 560, delay: 390 }, { fallbackContent: "ELIMINADO EN COMBATE", anchor: "center-left" }),
		make("damage-label", "Daño recibido", "text", 10, 73, 18, 4, "DAÑO", { ...quietText, color: "#aab3c4", fontSize: 9, letterSpacing: 2.2 }, { type: "fade", duration: 400, delay: 440 }, { anchor: "center-left" }),
		make("damage", "Valor de daño", "stats", 13, 79, 24, 8, "{damage_taken}", { ...titleStyle, fontSize: 29, color: "#fff", textAlign: "left", letterSpacing: 1 }, { type: "fade", duration: 500, delay: 490 }, { anchor: "center-left" }),
		make("kills-label", "Eliminaciones", "text", 39, 73, 21, 4, "ELIMINACIONES", { ...quietText, color: "#aab3c4", fontSize: 9, letterSpacing: 2 }, { type: "fade", duration: 400, delay: 500 }, { anchor: "center-left" }),
		make("kills", "Cuenta de eliminaciones", "stats", 42, 79, 20, 8, "{kill_count}", { ...titleStyle, fontSize: 29, color: accent, textAlign: "left", letterSpacing: 1 }, { type: "fade", duration: 500, delay: 550 }, { anchor: "center-left" }),
		make("placement", "Puesto final", "placement", 66, 78, 16, 12, "PUESTO", { ...titleStyle, fontSize: 18, color: secondary, textAlign: "center", letterSpacing: 1 }, { type: "pop", duration: 440, delay: 600 }),
		make("telemetry-card", "Tarjeta de telemetría", "shape", 88, 73, 21, 26, "", { ...glassPanel, backgroundColor: "rgba(7,10,18,.66)", borderColor: `${secondary}44`, borderRadius: 4, padding: 0 }, { type: "fade", duration: 420, delay: 480 }),
		make("lives", "Vidas disponibles", "remaining_lives", 89, 64, 19, 6, "{remaining_lives}  VIDAS", { ...quietText, color: "#d9ccff", textAlign: "center", fontSize: 12, letterSpacing: 1.8 }, { type: "fade", duration: 380, delay: 530 }),
		make("countdown", "Cuenta regresiva de reaparición", "respawn_countdown", 86, 75, 26, 10, "{countdown}", { ...titleStyle, color: accent, textAlign: "center", fontSize: 28, letterSpacing: 0, whiteSpace: "pre-line", textShadow: `0 0 22px ${accent}bb` }, { type: "pop", duration: 480, delay: 620 }, { conditions: { states: ["respawn", "last_life"], requireData: ["countdown"] }, fallbackContent: "LISTO" }),
		make("countdown-label", "Etiqueta de reaparición", "text", 88, 82, 22, 4, "SEGUNDOS PARA VOLVER", { ...quietText, color: "rgba(235,245,255,.82)", textAlign: "center", fontSize: 9, letterSpacing: 2 }, { type: "fade", duration: 360, delay: 680 }),
		make("lives-rail", "Separador de telemetría", "shape", 76, 58, .5, 31, "", { backgroundColor: `${secondary}88`, boxShadow: `0 0 16px ${secondary}66` }, { type: "slide_up", duration: 580, delay: 300 }),
		respawn("VOLVER A LA ARENA", 87, 92, 24), spectate,
	] : isBlackout ? [
		make("terminal-frame", "Marco terminal", "shape", 50, 50, 94, 90, "", { backgroundColor: "rgba(2,9,9,.28)", borderColor: `${accent}66`, borderWidth: 1, borderStyle: "solid", borderRadius: 0, boxShadow: `inset 0 0 80px rgba(0,0,0,.65), 0 0 28px ${accent}12` }, { type: "fade", duration: 350, delay: 0 }),
		make("scanlines", "Scanlines tácticas", "effect_overlay", 50, 50, 100, 100, "scanlines", { opacity: 0.13 }, { type: "fade", duration: 300, delay: 0 }),
		make("rail", "Canal de alerta", "shape", 6, 50, .6, 79, "", { backgroundColor: accent, boxShadow: `0 0 18px ${accent}`, opacity: .75 }, { type: "fade", duration: 400, delay: 50 }),
		make("terminal-id", "Identificador de terminal", "text", 11, 10, 45, 4, "BLACKBOX / {victim_name} / EN VIVO", { ...quietText, color: accent, fontFamily: "var(--viper-font-mono)", fontSize: 11, letterSpacing: 2 }, { type: "fade", duration: 350, delay: 50 }, { anchor: "center-left" }),
		make("signal", "Estado de señal", "badge", 88, 10, 19, 5, "SEÑAL PERDIDA", { ...badgeStyle, borderRadius: 0, fontFamily: "var(--viper-font-mono)", fontSize: 10, letterSpacing: 1.4, color: secondary, borderColor: `${secondary}88` }, { type: "fade", duration: 350, delay: 100 }),
		make("title", "Estado del operador", "title", 8, 29, 40, 20, "KIA", { ...titleStyle, fontFamily: "var(--viper-font-mono)", fontSize: 88, color: accent, textAlign: "left", letterSpacing: -5, textShadow: `0 0 12px ${accent}88` }, { type: "slide_left", duration: 480, delay: 120 }, { anchor: "center-left" }),
		make("subtitle", "Código de estado", "subtitle", 10, 42, 42, 5, "OPERADOR CAÍDO  //  RECUPERACIÓN EN CURSO", { ...quietText, fontFamily: "var(--viper-font-mono)", color: secondary, fontSize: 10, letterSpacing: 1.3 }, { type: "fade", duration: 400, delay: 180 }, { anchor: "center-left" }),
		make("incident", "Causa", "text", 10, 52, 40, 4, "CAUSA: {cause}", { ...quietText, fontFamily: "var(--viper-font-mono)", fontSize: 9, color: "rgba(215,230,221,.58)" }, { type: "fade", duration: 350, delay: 250 }, { anchor: "center-left" }),
		make("threat-panel", "Panel de amenaza", "shape", 69, 33, 39, 25, "", { backgroundColor: "rgba(8,24,20,.62)", borderColor: `${accent}55`, borderWidth: 1, borderStyle: "solid", borderRadius: 0, boxShadow: `inset 4px 0 ${accent}55` }, { type: "fade", duration: 350, delay: 120 }),
		make("threat-label", "Etiqueta de amenaza", "text", 72, 25, 27, 4, "ORIGEN DE LA AMENAZA", { ...quietText, fontFamily: "var(--viper-font-mono)", color: accent, fontSize: 10, letterSpacing: 2 }, { type: "fade", duration: 300, delay: 180 }, { anchor: "center-left" }),
		make("kill-report", "Registro del atacante", "killer_info", 71, 35, 35, 7, "{killer_name}", { ...quietText, fontFamily: "var(--viper-font-mono)", color: "#eafff5", fontSize: 17, fontWeight: 800 }, { type: "slide_up", duration: 420, delay: 260 }, { fallbackContent: "HOSTIL DESCONOCIDO", anchor: "center-left" }),
		make("weapon", "Arma del atacante", "text", 72, 43, 32, 5, "ARMA  /  {killer_weapon}", { ...quietText, fontFamily: "var(--viper-font-mono)", color: secondary, fontSize: 10 }, { type: "fade", duration: 350, delay: 320 }, { anchor: "center-left" }),
		make("time-card", "Tiempo de supervivencia", "shape", 20, 66, 24, 14, "", { backgroundColor: "rgba(4,18,15,.72)", borderColor: `${accent}44`, borderWidth: 1, borderStyle: "solid", borderRadius: 0 }, { type: "fade", duration: 300, delay: 300 }),
		make("time-label", "Etiqueta tiempo", "text", 20, 62, 20, 3, "TIEMPO VIVO", { ...quietText, fontFamily: "var(--viper-font-mono)", color: accent, fontSize: 9, textAlign: "center", letterSpacing: 2 }, { type: "fade", duration: 300, delay: 350 }),
		make("time", "Tiempo", "stats", 20, 69, 20, 7, "{time_alive}", { ...titleStyle, fontFamily: "var(--viper-font-mono)", color: "#eafff5", textAlign: "center", fontSize: 22, letterSpacing: 0 }, { type: "pop", duration: 420, delay: 380 }),
		make("distance-card", "Distancia de combate", "shape", 50, 66, 24, 14, "", { backgroundColor: "rgba(4,18,15,.72)", borderColor: `${secondary}44`, borderWidth: 1, borderStyle: "solid", borderRadius: 0 }, { type: "fade", duration: 300, delay: 360 }),
		make("distance-label", "Etiqueta distancia", "text", 50, 62, 20, 3, "DISTANCIA", { ...quietText, fontFamily: "var(--viper-font-mono)", color: secondary, fontSize: 9, textAlign: "center", letterSpacing: 2 }, { type: "fade", duration: 300, delay: 410 }),
		make("distance", "Distancia", "stats", 50, 69, 20, 7, "{distance}", { ...titleStyle, fontFamily: "var(--viper-font-mono)", color: "#eafff5", textAlign: "center", fontSize: 22, letterSpacing: 0 }, { type: "pop", duration: 420, delay: 440 }),
		make("hit-card", "Precisión del impacto", "shape", 80, 66, 24, 14, "", { backgroundColor: "rgba(4,18,15,.72)", borderColor: `${accent}44`, borderWidth: 1, borderStyle: "solid", borderRadius: 0 }, { type: "fade", duration: 300, delay: 420 }),
		make("hit-label", "Etiqueta de impacto", "text", 80, 62, 20, 3, "A LA CABEZA", { ...quietText, fontFamily: "var(--viper-font-mono)", color: accent, fontSize: 9, textAlign: "center", letterSpacing: 2 }, { type: "fade", duration: 300, delay: 470 }),
		make("hit", "Impacto crítico", "stats", 80, 69, 20, 7, "{headshot}", { ...titleStyle, fontFamily: "var(--viper-font-mono)", color: "#eafff5", textAlign: "center", fontSize: 18, letterSpacing: 0 }, { type: "pop", duration: 420, delay: 500 }),
		make("lives", "Reservas restantes", "remaining_lives", 20, 83, 25, 5, "RESERVA  //  {remaining_lives}", { ...quietText, fontFamily: "var(--viper-font-mono)", color: secondary, fontSize: 10 }, { type: "fade", duration: 360, delay: 540 }, { anchor: "center-left" }),
		make("countdown", "Reingreso en", "respawn_countdown", 62, 83, 26, 6, "RECONEXIÓN EN {countdown}", { ...quietText, fontFamily: "var(--viper-font-mono)", color: accent, textAlign: "right", fontSize: 12, letterSpacing: 1.5 }, { type: "pop", duration: 420, delay: 580 }, { conditions: { states: ["respawn", "last_life"], requireData: ["countdown"] }, anchor: "center-right" }),
		make("progress", "Progreso de reconexión", "progress_bar", 50, 89, 76, 1.4, "", { backgroundColor: "rgba(85,240,187,.08)", borderColor: `${accent}66`, borderWidth: 1, borderStyle: "solid", borderRadius: 0, color: accent, boxShadow: `0 0 14px ${accent}44` }, { type: "scale_up", duration: 700, delay: 650 }),
		respawn("REINTENTAR CONEXIÓN", 85, 95, 24), spectate,
	] : [
		make("holo-ring-outer", "Anillo de reconstrucción exterior", "shape", 50, 56, 37, 37, "", { shapeType: "circle", backgroundColor: "rgba(45,203,255,.035)", borderColor: `${accent}55`, borderWidth: 1, borderStyle: "solid", boxShadow: `0 0 34px ${accent}22, inset 0 0 30px ${accent}12` }, { type: "rotate_in", duration: 1000, delay: 100 }),
		make("holo-ring-inner", "Anillo de reconstrucción interior", "shape", 50, 56, 27, 27, "", { shapeType: "circle", backgroundColor: "transparent", borderColor: `${secondary}66`, borderWidth: 1, borderStyle: "dashed", boxShadow: `0 0 24px ${secondary}22` }, { type: "rotate_in", duration: 1300, delay: 200 }),
		make("holo-axis", "Eje de reconstrucción", "shape", 50, 56, .4, 37, "", { backgroundColor: `${accent}55`, boxShadow: `0 0 18px ${accent}88` }, { type: "fade", duration: 600, delay: 200 }),
		make("holo-cross", "Eje holográfico horizontal", "shape", 50, 56, 37, .4, "", { backgroundColor: `${accent}55`, boxShadow: `0 0 18px ${accent}88` }, { type: "fade", duration: 600, delay: 240 }),
		make("brand", "Firma cuántica", "badge", 50, 9, 32, 5, "VIPER QUANTUM  /  REINICIO", { ...badgeStyle, color: accent, borderColor: `${accent}88` }, { type: "fade", duration: 440, delay: 50 }),
		make("title", "Estado de reconstrucción", "title", 50, 23, 76, 12, "RECONSTRUCCIÓN\nINTERRUMPIDA", { ...titleStyle, textAlign: "center", fontSize: 38, lineHeight: .94, letterSpacing: 2.4, whiteSpace: "pre-line", textShadow: `0 0 20px ${accent}88, 0 0 48px ${accent}33` }, { type: "blur_in", duration: 680, delay: 120 }),
		make("subtitle", "Estado de la firma de combate", "subtitle", 50, 33, 60, 4, "TU FIRMA SIGUE ACTIVA EN LA ARENA", { ...quietText, textAlign: "center", color: "rgba(205,236,255,.78)", letterSpacing: 2 }, { type: "fade", duration: 460, delay: 230 }),
		make("score-panel", "Panel de puntuación", "shape", 17, 56, 22, 22, "", { backgroundColor: "rgba(9,25,45,.62)", borderColor: `${accent}55`, borderWidth: 1, borderStyle: "solid", borderRadius: 4, backdropBlur: 12, boxShadow: `0 0 26px ${accent}18` }, { type: "fade", duration: 380, delay: 260 }),
		make("score-label", "Etiqueta de puntuación", "text", 17, 49, 20, 4, "DATOS DE COMBATE", { ...quietText, textAlign: "center", color: accent, fontSize: 9, letterSpacing: 2.2 }, { type: "fade", duration: 360, delay: 300 }),
		make("score", "Puntuación", "stats", 17, 55, 20, 7, "{score}", { ...titleStyle, textAlign: "center", color: "#eafaff", fontSize: 24, letterSpacing: 0 }, { type: "pop", duration: 420, delay: 340 }),
		make("xp", "Experiencia ganada", "stats", 17, 63, 20, 4, "XP  +{xp_gained}", { ...quietText, textAlign: "center", color: secondary, fontSize: 11, letterSpacing: 1.5 }, { type: "fade", duration: 400, delay: 400 }),
		make("kill-report", "Origen del daño", "killer_info", 83, 56, 22, 22, "{killer_name}\n{killer_weapon}", { ...quietText, textAlign: "center", fontSize: 12, color: "#f1fbff", backgroundColor: "rgba(9,25,45,.62)", borderColor: `${secondary}55`, borderWidth: 1, borderStyle: "solid", borderRadius: 4, padding: "44px 12px 12px", backdropBlur: 12, whiteSpace: "pre-line" }, { type: "slide_up", duration: 480, delay: 340 }, { fallbackContent: "SEÑAL DESCONOCIDA" }),
		make("source-label", "Etiqueta de origen", "text", 83, 49, 20, 4, "RASTRO DEL ORIGEN", { ...quietText, textAlign: "center", color: secondary, fontSize: 9, letterSpacing: 2.2 }, { type: "fade", duration: 360, delay: 300 }),
		make("core-countdown", "Cuenta de reconstrucción", "respawn_countdown", 50, 55, 28, 8, "{countdown}", { ...titleStyle, textAlign: "center", color: accent, fontSize: 34, letterSpacing: 0, textShadow: `0 0 18px ${accent}bb, 0 0 40px ${accent}55` }, { type: "pop", duration: 520, delay: 420 }, { conditions: { states: ["respawn", "last_life"], requireData: ["countdown"] } }),
		make("core-label", "Etiqueta de reconstrucción", "text", 50, 63, 22, 4, "SINCRONIZANDO", { ...quietText, textAlign: "center", color: "rgba(214,245,255,.66)", fontSize: 9, letterSpacing: 2 }, { type: "fade", duration: 360, delay: 500 }),
		make("progress", "Barra de reconstrucción", "progress_bar", 50, 68, 22, 1.4, "", { backgroundColor: "rgba(114,230,255,.1)", borderColor: `${accent}77`, borderWidth: 1, borderStyle: "solid", borderRadius: 999, color: accent, boxShadow: `0 0 16px ${accent}66` }, { type: "scale_up", duration: 720, delay: 540 }),
		make("lives", "Reservas holográficas", "remaining_lives", 50, 77, 30, 5, "RESERVA  /  {remaining_lives} VIDAS", { ...quietText, textAlign: "center", color: secondary, fontSize: 11, letterSpacing: 2 }, { type: "fade", duration: 400, delay: 580 }),
		make("holo-shard-left", "Fragmento holográfico izquierdo", "shape", 3, 55, 5, 10, "", { shapeType: "triangle", backgroundColor: `${accent}22`, borderColor: `${accent}88`, borderWidth: 1, borderStyle: "solid", rotation: -20, boxShadow: `0 0 24px ${accent}33` }, { type: "rotate_in", duration: 900, delay: 250 }),
		make("holo-shard-right", "Fragmento holográfico derecho", "shape", 97, 55, 5, 10, "", { shapeType: "triangle", backgroundColor: `${secondary}22`, borderColor: `${secondary}88`, borderWidth: 1, borderStyle: "solid", rotation: 160, boxShadow: `0 0 24px ${secondary}33` }, { type: "rotate_in", duration: 900, delay: 350 }),
		make("holo-footer", "Estado de enlace", "text", 50, 87, 44, 4, "ENLACE CUÁNTICO  /  {game_mode}", { ...quietText, textAlign: "center", color: "rgba(205,236,255,.48)", fontSize: 9, letterSpacing: 1.8 }, { type: "fade", duration: 400, delay: 620 }),
		respawn("REINICIAR OPERADOR", 50, 94, 28), spectate,
	];

	// Cube backdrops are combined with the map ("hybrid") so the world camera stays visible behind them.
	const background: DeathScreenBackgroundConfig = {
		type: isBlackout ? "gradient" : "viper_cubes",
		color: isBlackout ? "#050a0a" : "#050812",
		gradient: isBlackout ? "linear-gradient(135deg, #07110f, #090d14 64%, #17101e)" : undefined,
		overlayColor: "rgba(2, 5, 11, .92)",
		overlayOpacity: isBlackout ? 0.3 : isOverdrive ? 0.32 : 0.34,
		pattern: isBlackout ? "scanlines" : "none",
		backdropBlur: 0,
		...(isBlackout ? {} : {
			cubeEnvironment: {
				composition: "hybrid" as const,
				backgroundColor: isOverdrive ? "#100b16" : "#06121c",
				camera: { position: isOverdrive ? [0, 1.5, 11] as [number, number, number] : [0, 0.4, 10] as [number, number, number], target: [0, 0, -4] as [number, number, number], fov: 50 },
				lighting: isOverdrive
					? { ambient: 0.55, key: "#ff5a6e", keyIntensity: 4, rim: "#8b58ff", rimIntensity: 4.2 }
					: { ambient: 0.78, key: "#72e6ff", keyIntensity: 4.2, rim: "#a866ff", rimIntensity: 4.6 },
				density: isOverdrive ? 0.7 : 0.8,
				cubeSize: isOverdrive ? 0.36 : 0.28,
				depth: isOverdrive ? 42 : 48,
				layers: isOverdrive ? [
					{ id: `${id}_ring`, name: "Anillo de arena", layout: "orbit" as const, position: [0, 4, -14] as [number, number, number], rotation: [0.2, 0, 0] as [number, number, number], scale: [2.2, 2.2, 2.2] as [number, number, number], count: 64, spacing: 1.2, color: "#4a2c38", secondaryColor: accent, emissive: "#240913", metalness: 0.72, roughness: 0.24, animation: "orbit" as const, animationSpeed: 0.2 },
				] : [
					{ id: `${id}_orbit_a`, name: "Órbita cercana", layout: "orbit" as const, position: [0, 3, -10] as [number, number, number], rotation: [0.15, 0, 0.2] as [number, number, number], scale: [1.6, 1.6, 1.6] as [number, number, number], count: 54, spacing: 0.82, color: "#164355", secondaryColor: accent, emissive: "#092331", metalness: 0.38, roughness: 0.18, animation: "orbit" as const, animationSpeed: 0.18 },
					{ id: `${id}_deep_cluster`, name: "Cúmulo distante", layout: "cluster" as const, position: [0, 6, -22] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [1.6, 1.6, 1.6] as [number, number, number], count: 48, spacing: 1.5, color: "#163246", secondaryColor: "#55dfff", emissive: "#082032", metalness: 0.3, roughness: 0.22, animation: "pulse" as const, animationSpeed: 0.32 },
				],
			},
		}),
	};
	// viper light: every showcase gets its own loop set and light layers.
	const lights: Record<string, Ambient> = isOverdrive ? {
		"brand": { type: "light_sweep", speed: 0.8 },
		"title": { type: "glow_pulse", intensity: 1.1 },
		"hero-line": { type: "glow_pulse", speed: 1.6, intensity: 1.4 },
		"hero-slash": { type: "breathe", speed: 0.6, intensity: 0.8 },
		"kill-report": { type: "light_sweep", speed: 0.6, intensity: 0.7 },
		"kills": { type: "glow_pulse", speed: 1.2 },
		"countdown": { type: "breathe", speed: 1.8 },
		"lives-rail": { type: "glow_pulse", speed: 1.4, color: secondary },
		"respawn-action": { type: "light_sweep", speed: 1.2 },
	} : isBlackout ? {
		"title": { type: "flicker", speed: 0.7 },
		"signal": { type: "flicker", speed: 1.3 },
		"rail": { type: "glow_pulse", speed: 1.5, intensity: 1.3 },
		"threat-panel": { type: "halo", speed: 0.7, intensity: 0.6 },
		"kill-report": { type: "glitch", speed: 0.7, intensity: 0.6 },
		"progress": { type: "glow_pulse", speed: 1.2 },
		"respawn-action": { type: "light_sweep", speed: 1.1 },
	} : {
		"holo-ring-outer": { type: "spin", speed: 0.7 },
		"holo-ring-inner": { type: "spin", speed: 1.6 },
		"holo-axis": { type: "glow_pulse", speed: 1.4 },
		"holo-cross": { type: "glow_pulse", speed: 1.1 },
		"brand": { type: "light_sweep", speed: 0.8 },
		"title": { type: "float", speed: 0.8, intensity: 0.6 },
		"core-countdown": { type: "breathe", speed: 1.6, intensity: 1.2 },
		"progress": { type: "glow_pulse", speed: 1.3 },
		"holo-shard-left": { type: "float", speed: 1.1 },
		"holo-shard-right": { type: "float", speed: 0.9 },
		"kill-report": { type: "halo", speed: 0.7, intensity: 0.5, color: secondary },
		"respawn-action": { type: "light_sweep", speed: 1 },
	};
	const layers = isOverdrive
		? [k.overlay("flash"), k.overlay("light_streaks", 0.9, 200)]
		: isBlackout
			? [k.overlay("grid", 0.55, 100)]
			: [k.overlay("light_streaks", 0.7, 300), k.overlay("grid", 0.35, 200)];
	return { elements: withLight([...layers, ...elements], lights), background };
}

/** The six "classic" recipes share one layout: badge, title, divider, context line and buttons. */
function classic(k: RecipeKit, opts: {
	eyebrow: string;
	title: string;
	context: string;
	titleAnim: NonNullable<Anim>["type"];
	duration: number;
	textColor?: string;
	contextColor?: string;
	titleShadow?: string;
	buttons: Array<{ action: NonNullable<DeathScreenElement["action"]>; label: string; conditions?: DeathScreenElement["conditions"] }>;
	extras?: DeathScreenElement[];
	/** Loop on the title; the badge, divider and main button get matching viper light. */
	titleLight: Ambient;
	overlays?: DeathScreenElement[];
}): DeathScreenElement[] {
	const { make, accent } = k;
	const font = "var(--viper-font-display)";
	const elements = [
		make("eyebrow", "Estado de la partida", "badge", 50, 30, 26, 4, opts.eyebrow, {
			backgroundColor: "rgba(7, 10, 16, 0.58)", borderColor: `${accent}66`, borderWidth: 1, borderStyle: "solid", borderRadius: 3,
			fontFamily: font, fontSize: 12, fontWeight: 700, color: accent, textAlign: "center", letterSpacing: 3, padding: 8,
		}, { type: "fade", duration: Math.max(220, opts.duration - 180), delay: 20, easing: "easeOutCubic" }),
		make("title", "Título principal", "title", 50, 41, 76, 13, opts.title, {
			fontFamily: font, fontSize: 40, fontWeight: 900, color: opts.textColor ?? "#f5f8ff", textAlign: "center",
			textTransform: "uppercase", letterSpacing: 4, textShadow: opts.titleShadow ?? `0 2px 12px rgba(0,0,0,.75), 0 0 22px ${accent}77`,
		}, { type: opts.titleAnim, duration: opts.duration, delay: 120, easing: "easeOutBack", intensity: 0.75 }),
		make("divider", "Línea de acento", "divider", 50, 51, 35, 1, "", { gradient: `linear-gradient(90deg, transparent, ${accent}, transparent)` }, { type: "fade", duration: 360, delay: 220, easing: "easeOutCubic" }),
		make("context", "Causa de muerte", "text", 50, 57, 56, 6, opts.context, {
			fontFamily: font, fontSize: 15, fontWeight: 700, color: opts.contextColor ?? "rgba(236, 244, 250, 0.95)", textAlign: "center", letterSpacing: 1, textShadow: "0 1px 6px rgba(0,0,0,.9)",
		}, { type: "fade", duration: 440, delay: 320, easing: "easeOutCubic" }),
		...(opts.extras ?? []),
	];
	// Buttons shown in every state share the main row, centered; buttons that
	// only appear in some states (e.g. spectator) get a smaller row below, so
	// the main row never looks off-center when they are hidden.
	const always = opts.buttons.filter((b) => !b.conditions);
	const sometimes = opts.buttons.filter((b) => b.conditions);
	const place = (row: typeof opts.buttons, y: number, height: number, wide: number, narrow: number) => row.forEach((b, i) => {
		const primary = b === opts.buttons[0];
		const width = row.length > 1 ? narrow : wide;
		const x = row.length > 1 ? 50 + (i - (row.length - 1) / 2) * (narrow + 2) : 50;
		elements.push(make(`action-${b.action}`, primary ? "Botón principal" : `Botón ${b.label.toLowerCase()}`, "action_button", x, y, width, height, b.label,
			buttonStyle(accent, primary), { type: "slide_up", duration: 430, delay: 440 + opts.buttons.indexOf(b) * 60, easing: "easeOutCubic" },
			{ action: b.action, isPrimary: primary, ...(b.conditions ? { conditions: b.conditions } : {}) }));
	});
	place(always, 84, 7, 27, 22);
	place(sometimes, 92, 5, 18, 16);
	withLight(elements, {
		"eyebrow": { type: "light_sweep", speed: 0.7 },
		"title": opts.titleLight,
		"divider": { type: "glow_pulse", speed: 1.3, intensity: 1.2 },
		[`action-${opts.buttons[0]?.action}`]: { type: "light_sweep", speed: 1.1 },
	});
	return [...(opts.overlays ?? []), ...elements];
}

const RECIPES: Record<DeathScreenTemplateId, Recipe> = {
	viper_overdrive: (k) => ({
		title: "FIN DE TRANSMISIÓN",
		message: "La arena te espera. Reconfigura tu estrategia y vuelve al combate.",
		tone: "dramatic",
		...showcase(k, "overdrive"),
		backgroundColor: "#050812",
		world: { timeScale: 0.35, desaturate: 0.1, freezeMs: 300, sky: "17" },
		stats: ["damageTaken", "killCount", "placement"],
		phases: [
			k.phase("impact", "Impacto", { kind: "time", durationMs: 700 }, [
				k.track("char_bullet_freeze", "character", "Pose congelada", 0, 700),
				k.track("fx_shockwave", "world", "Onda expansiva", 0, 700, { color: 0xff5a6e, maxScale: 12 }),
			], { timeScale: 0.1 }),
			k.phase("orbit", "Órbita", { kind: "time", durationMs: 3200 }, [
				k.track("cam_orbit_360", "camera", "Órbita completa", 0, 3200, { sweepAngle: 300, radius: 3.4 }),
			]),
			k.phase("recap", "Resumen", { kind: "time", durationMs: "respawn_delay" }, []),
		],
		animations: { enabled: true, preset: "cinematic", stagger: 72, duration: 920, easing: "easeOutCubic", exitAnimation: "fade" },
		transitionSeconds: 0.55,
	}),

	blackout_protocol: (k) => ({
		title: "ELIMINACIÓN CONFIRMADA",
		message: "Operador desconectado. Protocolo de recuperación iniciado.",
		tone: "tactical",
		...showcase(k, "blackout"),
		backgroundColor: "#050a0a",
		world: { timeScale: 0.6, desaturate: 0.2, freezeMs: 0, sky: "14" },
		stats: ["timeAlive"],
		phases: [
			// Waits for the server-verified kill (killer, weapon, distance) before the recon phase.
			k.phase("confirm", "Confirmación", { kind: "data", field: "verified_kill", timeoutMs: 1200 }, [
				k.track("hud_tactical_ribbon", "hud", "Cintas tácticas", 0, 1200, { accentColor: "#55f0bb" }),
				k.track("audio_tactical_pulse", "audio", "Pulso táctico", 0, 600),
			]),
			k.phase("recon", "Reconocimiento", { kind: "time", durationMs: "respawn_delay" }, [
				k.track("cam_free_look", "camera", "Cámara libre", 0, 15000, { radius: 5, autoRotate: 0.15 }),
			]),
		],
		animations: { enabled: true, preset: "tactical", stagger: 72, duration: 620, easing: "easeOutCubic", exitAnimation: "fade" },
		transitionSeconds: 0.4,
	}),

	holo_reconstruction: (k) => ({
		title: "RECONSTRUCCIÓN INTERRUMPIDA",
		message: "La arena te espera. Reconfigura tu estrategia y vuelve al combate.",
		tone: "neutral",
		...showcase(k, "holo"),
		backgroundColor: "#050812",
		world: { timeScale: 0.5, desaturate: 0, freezeMs: 0, sky: "11" },
		stats: ["score", "xpGained"],
		phases: [
			k.phase("dissolve", "Disolución", { kind: "time", durationMs: 2000 }, [
				k.track("fx_power_drain", "world", "Pérdida de energía", 0, 2000),
				k.track("char_kinematic_collapse", "character", "Desplome", 0, 1350),
				k.track("cam_crane_overhead", "camera", "Grúa", 0, 1650),
				k.track("fx_voxel_burst", "world", "Estallido de vóxeles", 600, 800, { voxelCount: 24, burstRadius: 3.5 }),
			]),
			k.phase("rebuild", "Reconstrucción", { kind: "time", durationMs: "respawn_delay" }, []),
		],
		animations: { enabled: true, preset: "cinematic", stagger: 72, duration: 620, easing: "easeOutCubic", exitAnimation: "fade" },
		transitionSeconds: 0.5,
	}),

	street_down: (k) => {
		const { make, accent } = k;
		return {
			title: "ABATIDO",
			message: "{cause}",
			tone: "dramatic",
			background: worldBackdrop("rgba(0,0,0,.92)", 0.38, { pattern: "vignette", vignette: 70 }),
			world: { timeScale: 0.25, desaturate: 1, freezeMs: 0, sky: "01" },
			elements: withLight([
				k.overlay("flash", 1),
				make("vignette", "Viñeta", "effect_overlay", 50, 50, 100, 100, "vignette", { opacity: 0.8 }, { type: "fade", duration: 900, delay: 0 }),
				make("cause", "Causa", "subtitle", 50, 66, 60, 5, "{cause}", quiet({ textAlign: "center", fontSize: 14, color: "rgba(240,240,240,.7)", letterSpacing: 3, textTransform: "uppercase" }), { type: "fade", duration: 600, delay: 2600 }),
				make("countdown", "Vuelves en", "respawn_countdown", 50, 86, 30, 5, "VUELVES EN {countdown}", quiet({ textAlign: "center", fontSize: 12, color: "rgba(240,240,240,.6)", letterSpacing: 2 }), { type: "fade", duration: 500, delay: 2800 }, { conditions: { states: ["respawn", "last_life"], requireData: ["countdown"] } }),
				make("action-respawn", "Botón principal", "action_button", 50, 93, 24, 6, "LEVANTARSE", buttonStyle(accent, true, { color: "#111", backgroundColor: "#e8e8e8", borderRadius: 0, letterSpacing: 4 }), { type: "fade", duration: 500, delay: 3000 }, { action: "respawn", isPrimary: true }),
			], { "action-respawn": { type: "light_sweep", speed: 0.9, color: "#ffffff" }, "cause": { type: "flicker", speed: 0.5, intensity: 0.5, color: "#ffffff" }, "countdown": { type: "glow_pulse", speed: 0.8, intensity: 0.5, color: "#ffffff" } }),
			phases: [
				k.phase("fall", "Caída", { kind: "time", durationMs: 2600 }, [
					k.track("cam_ground_dolly", "camera", "Cámara a ras de suelo", 0, 2600, { dollyDuration: 1400, panDuration: 1200, panDelay: 1400, sniperPos: [-1.5, 0.45, 1.9], sniperTarget: [0, 0.3, 0] }),
					k.track("char_kinematic_collapse", "character", "Desplome", 0, 1350),
					k.track("fx_weapon_drop", "world", "Arma al suelo", 250, 650),
				]),
				// One word stamped on screen: the module's text is editable like any other parameter.
				k.phase("stamp", "Sello", { kind: "time", durationMs: "respawn_delay" }, [
					k.track("hud_stamped_rank", "hud", "Palabra sellada", 0, 1500, { rankText: "ABATIDO", subtitle: "LA CALLE NO PERDONA", color: "#f2f2f2", shadowColor: "#7a1010", subtitleColor: "#ff4b4b", size: 120, top: 38 }),
				]),
			],
			animations: { enabled: true, preset: "cinematic", stagger: 40, duration: 600, easing: "easeOutCubic", exitAnimation: "fade" },
			transitionSeconds: 0.6,
		};
	},

	fallen_champion: (k) => {
		const { make, accent } = k;
		return {
			title: "HAS CAÍDO",
			message: "Ajusta tu equipamiento y vuelve a la pelea.",
			tone: "playful",
			background: worldBackdrop("rgba(14,8,28,.92)", 0.36),
			world: { timeScale: 0.5, desaturate: 0.15, freezeMs: 0, sky: "21" },
			stats: ["xpGained", "damageDealt"],
			elements: withLight([
				k.overlay("light_streaks", 0.9, 200), k.overlay("flash", 0.7),
				make("title", "Título principal", "title", 50, 14, 60, 9, "HAS CAÍDO", bigTitle(accent, { textAlign: "center", fontSize: 38 }), { type: "pop", duration: 520, delay: 80, easing: "easeOutBack" }),
				make("killer-card", "Tarjeta del rival", "killer_card", 50, 30, 34, 12, "", { backgroundColor: "rgba(20,12,36,.82)", borderColor: `${accent}88`, borderWidth: 1, borderStyle: "solid", borderRadius: 10, color: "#fff", fontFamily: "var(--viper-font-display)", fontSize: 15, fontWeight: 800 }, { type: "slide_down", duration: 500, delay: 200 }),
				make("timer", "Temporizador radial", "radial_timer", 88, 20, 10, 15, "{countdown}", { color: "#fff", fontFamily: "var(--viper-font-display)", fontSize: 26, fontWeight: 900 }, { type: "scale_up", duration: 500, delay: 360 }, { conditions: { states: ["respawn", "last_life"] } }),
				make("xp", "Experiencia ganada", "stats", 22, 64, 20, 6, "XP +{xp_gained}", quiet({ textAlign: "center", color: accent, fontSize: 16 }), { type: "fade", duration: 400, delay: 420 }),
				make("damage", "Daño causado", "stats", 78, 64, 20, 6, "DAÑO {damage_dealt}", quiet({ textAlign: "center", color: "#fff", fontSize: 16 }), { type: "fade", duration: 400, delay: 460 }),
				make("action-respawn", "Botón principal", "action_button", 38, 86, 22, 7, "REAPARECER", buttonStyle(accent, true, { borderRadius: 999 }), { type: "slide_up", duration: 430, delay: 500 }, { action: "respawn", isPrimary: true }),
				make("action-switch_loadout", "Cambiar equipamiento", "action_button", 62, 86, 22, 7, "CAMBIAR EQUIPO", buttonStyle(accent, false, { borderRadius: 999 }), { type: "slide_up", duration: 430, delay: 560 }, { action: "switch_loadout", isPrimary: false }),
			], { "title": { type: "breathe", speed: 0.8, intensity: 0.9 }, "killer-card": { type: "halo", speed: 0.8, intensity: 0.9 }, "timer": { type: "glow_pulse", speed: 1.4 }, "xp": { type: "glow_pulse", speed: 1 }, "action-respawn": { type: "light_sweep", speed: 1.1 }, "action-switch_loadout": { type: "halo", speed: 0.9, intensity: 0.6, color: "#8b5cf6" } }),
			phases: [
				k.phase("final-blow", "Golpe final", { kind: "data", field: "verified_kill", timeoutMs: 1000 }, [
					k.track("char_bullet_freeze", "character", "Pose congelada", 0, 1000, { freezePose: 0.35 }),
				], { timeScale: 0.15 }),
				k.phase("replay", "Repetición", { kind: "time", durationMs: 3000 }, [
					k.track("cam_orbit_360", "camera", "Órbita de repetición", 0, 3000, { sweepAngle: 180, radius: 3.8, camHeight: 1.8 }),
				]),
				k.phase("loadout", "Equipamiento", { kind: "time", durationMs: "respawn_delay" }, [
					// Off by default: decorative key prompts. Turn it on to see how HUD modules layer over the screen.
					k.track("hud_action_buttons", "hud", "Indicaciones de teclado", 0, 1000, { respawnText: "REAPARECER" }, false),
				]),
			],
			animations: { enabled: true, preset: "arcade", stagger: 45, duration: 520, easing: "easeOutBack", exitAnimation: "fade" },
			transitionSeconds: 0.35,
		};
	},

	last_stand: (k) => {
		const { make, accent } = k;
		return {
			title: "FUERA DE LA PARTIDA",
			message: "Mira quién sigue en pie.",
			tone: "tactical",
			background: worldBackdrop("rgba(4,8,4,.92)", 0.34),
			world: { timeScale: 0.7, desaturate: 0.3, freezeMs: 0, sky: "09" },
			stats: ["placement", "killCount", "damageDealt"],
			elements: withLight([
				k.overlay("grid", 0.45, 200),
				make("placement", "Puesto final", "placement", 14, 18, 18, 16, "PUESTO FINAL", { color: accent, fontFamily: "var(--viper-font-display)", fontSize: 26, fontWeight: 900 }, { type: "pop", duration: 520, delay: 200 }, { anchor: "top-left" }),
				make("title", "Título principal", "title", 50, 12, 50, 7, "FUERA DE LA PARTIDA", bigTitle(accent, { textAlign: "center", fontSize: 30, letterSpacing: 5 }), { type: "fade", duration: 500, delay: 80 }),
				make("killer", "Eliminado por", "killer_info", 50, 20, 50, 5, "ELIMINADO POR {killer_name} · {killer_weapon}", quiet({ textAlign: "center", fontSize: 14, color: "#f4f7fb", textShadow: "0 1px 3px rgba(0,0,0,.95), 0 0 14px rgba(0,0,0,.75)" }), { type: "fade", duration: 500, delay: 260 }, { fallbackContent: "{cause}" }),
				make("kills", "Eliminaciones", "stats", 86, 14, 20, 5, "BAJAS {kill_count}", quiet({ textAlign: "right", fontSize: 14, color: "#fff" }), { type: "fade", duration: 400, delay: 320 }, { anchor: "top-right" }),
				make("damage", "Daño causado", "stats", 86, 20, 20, 5, "DAÑO {damage_dealt}", quiet({ textAlign: "right", fontSize: 14, color: "#fff" }), { type: "fade", duration: 400, delay: 360 }, { anchor: "top-right" }),
				make("action-spectate_killer", "Espectar al rival", "action_button", 34, 90, 22, 7, "ESPECTAR AL RIVAL", buttonStyle(accent, true, { color: "#0b1206" }), { type: "slide_up", duration: 430, delay: 480 }, { action: "spectate_killer", isPrimary: true }),
				make("action-lobby", "Volver al lobby", "action_button", 58, 90, 18, 7, "SALIR", buttonStyle(accent, false), { type: "slide_up", duration: 430, delay: 540 }, { action: "lobby", isPrimary: false }),
				make("action-respawn", "Reaparecer (si el modo lo permite)", "action_button", 78, 90, 18, 7, "REAPARECER", buttonStyle(accent, false), { type: "slide_up", duration: 430, delay: 600 }, { action: "respawn", isPrimary: false, conditions: { states: ["respawn", "last_life"] } }),
			], { "placement": { type: "breathe", speed: 0.9, intensity: 1.1 }, "title": { type: "glow_pulse", speed: 0.7, intensity: 0.8 }, "action-spectate_killer": { type: "light_sweep", speed: 1.1 } }),
			phases: [
				k.phase("overview", "Vista aérea", { kind: "time", durationMs: 1700 }, [
					k.track("cam_crane_overhead", "camera", "Grúa sobre la caída", 0, 1650),
				]),
				// Ends when the map logic emits "round_over" (or after 20 s).
				k.phase("watch", "Espectar", { kind: "signal", signal: "round_over", timeoutMs: 20000 }, [
					k.track("cam_free_look", "camera", "Cámara libre", 0, 20000, { radius: 6, startPitch: 30 }),
				], { sky: "15" }), // the sky turns to night while you watch
			],
			animations: { enabled: true, preset: "tactical", stagger: 40, duration: 500, easing: "easeOutCubic", exitAnimation: "fade" },
			transitionSeconds: 0.35,
		};
	},

	cinematic_defeat: (k) => ({
		title: "HAS CAÍDO EN COMBATE",
		message: "Tu siguiente ronda empieza cuando vuelvas.",
		tone: "dramatic",
		background: worldBackdrop("rgba(5,7,11,.92)", 0.36, { pattern: "vignette", vignette: 68 }),
		world: { timeScale: 0.35, desaturate: 0.35, freezeMs: 0, sky: "03" },
		elements: classic(k, {
			eyebrow: "ESTADO  /  ELIMINADO", title: "HAS CAÍDO EN COMBATE", context: "{cause}  /  {killer_name}",
			titleAnim: "fade", duration: 780,
			buttons: [{ action: "respawn", label: "VOLVER A LA PARTIDA" }, { action: "lobby", label: "SALIR AL LOBBY" }],
			titleLight: { type: "glow_pulse", speed: 0.6, intensity: 0.9 },
			overlays: [k.overlay("flash", 0.8), k.overlay("light_streaks", 0.5, 400)],
		}),
		phases: [
			k.phase("fall", "Caída", { kind: "time", durationMs: 3400 }, [
				// Ends rising over the body (lower third, under the title) instead of panning to the sky.
				k.track("cam_ground_dolly", "camera", "Travelling a ras de suelo", 0, 3400, { sniperPos: [1.6, 2.4, 3.6], sniperTarget: [0, 0.8, 0] }),
				k.track("char_kinematic_collapse", "character", "Desplome", 0, 1350),
				k.track("fx_weapon_drop", "world", "Arma que rueda", 200, 650),
			], { timeScale: 0.25 }),
			k.phase("recap", "Resumen", { kind: "time", durationMs: "respawn_delay" }, []),
		],
		animations: { enabled: true, preset: "cinematic", stagger: 45, duration: 780, easing: "easeOutCubic", exitAnimation: "fade" },
	}),

	viper_neon: (k) => ({
		title: "SEÑAL PERDIDA",
		message: "Tu siguiente ronda empieza cuando vuelvas.",
		tone: "playful",
		background: {
			type: "viper_cubes", color: "#050812", overlayColor: "rgba(3, 8, 18, 0.92)", overlayOpacity: 0.36, backdropBlur: 0,
			cubePrimaryColor: "#16d9ff", cubeSecondaryColor: "#a34dff", cubeIntensity: 0.66, cubeSpeed: 0.62, cubeScale: 1,
		},
		world: { timeScale: 0.6, desaturate: 0, freezeMs: 0, sky: "99" },
		elements: classic(k, {
			eyebrow: "VIPER.IO  /  ELIMINADO", title: "SEÑAL PERDIDA", context: "{cause}  /  {killer_name}",
			titleAnim: "scale_up", duration: 520,
			buttons: [{ action: "respawn", label: "VOLVER A LA PARTIDA" }, { action: "restart", label: "REINICIAR" }],
			titleLight: { type: "flicker", speed: 0.9, intensity: 1.2 },
			overlays: [k.overlay("light_streaks", 1, 100), k.overlay("grid", 0.6, 150)],
			extras: [
				k.make("timer", "Temporizador radial", "radial_timer", 50, 70, 10, 15, "", { color: "#fff", fontFamily: "var(--viper-font-display)", fontSize: 22, fontWeight: 900 }, { type: "pop", duration: 460, delay: 380 }, { conditions: { states: ["respawn", "last_life"] }, ambient: { type: "halo", speed: 1.2 } }),
			],
		}),
		phases: [
			k.phase("launch", "Salto", { kind: "time", durationMs: 1400 }, [
				k.track("cam_crane_overhead", "camera", "Grúa", 0, 1400, { craneHeight: 6, craneDistance: 5.5 }),
				k.track("char_comedic_launch", "character", "Salida despedida", 0, 900),
				k.track("fx_voxel_burst", "world", "Vóxeles", 0, 800, { voxelCount: 20 }),
				k.track("audio_pop_celebration", "audio", "Confeti sonoro", 0, 800),
			]),
			k.phase("recap", "Resumen", { kind: "time", durationMs: "respawn_delay" }, []),
		],
		animations: { enabled: true, preset: "arcade", stagger: 45, duration: 520, easing: "easeOutCubic", exitAnimation: "fade" },
	}),

	minimal_competitive: (k) => ({
		title: "ELIMINADO",
		message: "El combate continúa.",
		tone: "tactical",
		background: worldBackdrop("rgba(3,6,11,.92)", 0.36),
		world: { timeScale: 1, desaturate: 0.2, freezeMs: 0, sky: "20" },
		elements: classic(k, {
			eyebrow: "ESTADO  /  ELIMINADO", title: "ELIMINADO", context: "{cause} · POR {killer_name}",
			titleAnim: "fade", duration: 260, textColor: "#f5f8fb",
			buttons: [{ action: "respawn", label: "REAPARECER" }, { action: "spectate", label: "OBSERVAR", conditions: { states: ["spectator"] } }],
			titleLight: { type: "glow_pulse", speed: 1.2, intensity: 0.5 },
			overlays: [k.overlay("flash", 0.5)],
			extras: [
				k.make("killfeed", "Registro de eliminación", "killfeed", 84, 12, 28, 5, "", { fontFamily: "var(--viper-font-display)", fontSize: 13, fontWeight: 700, color: "#fff", backgroundColor: "rgba(8,13,18,.68)", borderRadius: 3, padding: 8 }, { type: "slide_left", duration: 300, delay: 60 }, { anchor: "top-right", ambient: { type: "light_sweep", speed: 0.6, intensity: 0.6 } }),
				k.make("killer", "Atacante", "killer_info", 50, 66, 40, 5, "{killer_weapon}", quiet({ textAlign: "center", fontSize: 12 }), { type: "fade", duration: 260, delay: 200 }, { fallbackContent: "" }),
			],
		}),
		phases: [
			// Holds the reticle on the killer until the server confirms who it was (max 0.8 s).
			k.phase("confirm", "Confirmación", { kind: "data", field: "verified_kill", timeoutMs: 800 }, [
				k.track("hud_sniper_reticle", "hud", "Retícula del rival", 0, 800, { color: "#d7f5ff", x: 80, y: 44, label: "RIVAL" }),
				k.track("char_kinematic_collapse", "character", "Desplome rápido", 0, 900),
				k.track("audio_tactical_pulse", "audio", "Pulso", 0, 500),
			]),
			k.phase("recap", "Resumen", { kind: "time", durationMs: "respawn_delay" }, [
				k.track("cam_orbit_360", "camera", "Giro rápido", 0, 1800, { sweepAngle: 90, radius: 3.2, camHeight: 1.6 }),
			]),
		],
		animations: { enabled: true, preset: "speed", stagger: 18, duration: 260, easing: "easeOutCubic", exitAnimation: "fade" },
		transitionSeconds: 0.2,
	}),

	glitch_terminal: (k) => ({
		title: "CONEXIÓN TERMINADA",
		message: "Tu siguiente ronda empieza cuando vuelvas.",
		tone: "tactical",
		background: worldBackdrop("rgba(8,4,16,.92)", 0.4, { pattern: "scanlines" }),
		world: { timeScale: 0.8, desaturate: 0.3, freezeMs: 0, sky: "23" },
		elements: classic(k, {
			eyebrow: "// SEÑAL_PERDIDA", title: "CONEXIÓN TERMINADA", context: "{cause}  /  {killer_name}",
			titleAnim: "slide_left", duration: 340, titleShadow: "2px 0 #ff4fc8, -2px 0 #4cecff, 0 2px 12px rgba(0,0,0,.75)",
			buttons: [{ action: "respawn", label: "RECONECTAR" }, { action: "report", label: "REPORTAR" }],
			titleLight: { type: "glitch", speed: 1.2, intensity: 1.3 },
			overlays: [k.overlay("grid", 0.5, 100)],
			extras: [k.make("scanlines", "Scanlines", "effect_overlay", 50, 50, 100, 100, "scanlines", { opacity: 0.18 }, { type: "fade", duration: 200, delay: 0 })],
		}),
		phases: [
			// Advances when the map logic emits "death_glitch_end", or after 1.6 s.
			k.phase("desync", "Desincronía", { kind: "signal", signal: "death_glitch_end", timeoutMs: 1600 }, [
				k.track("cam_glitch_desync", "camera", "Cámara desincronizada", 0, 1500),
				k.track("fx_glitch_ghosts", "world", "Fantasmas digitales", 0, 900),
				k.track("char_kinematic_collapse", "character", "Desplome", 0, 1350),
				k.track("audio_cyber_glitch", "audio", "Interferencia", 0, 800),
				k.track("hud_cyber_terminal", "hud", "Terminal", 200, 1400, { terminalHeader: "// CONEXIÓN PERDIDA" }),
			]),
			k.phase("recap", "Terminal", { kind: "time", durationMs: "respawn_delay" }, [
				k.track("cam_orbit_360", "camera", "Órbita lenta", 0, 4000, { sweepAngle: 160, radius: 3.6 }),
			]),
		],
		animations: { enabled: true, preset: "arcade", stagger: 45, duration: 340, easing: "easeOutCubic", exitAnimation: "fade" },
	}),

	dark_soul: (k) => ({
		title: "HAS PERECIDO",
		message: "Levántate cuando estés listo.",
		tone: "horror",
		background: worldBackdrop("rgba(9,2,5,.92)", 0.4, { pattern: "vignette", vignette: 80 }),
		world: { timeScale: 0.4, desaturate: 0.4, freezeMs: 0, sky: "22" },
		elements: classic(k, {
			eyebrow: "FIN DE LA PARTIDA", title: "HAS PERECIDO", context: "{cause}",
			titleAnim: "blur_in", duration: 1050, textColor: "#f0dedb", contextColor: "#c8a8a5",
			buttons: [{ action: "respawn", label: "LEVANTARSE" }, { action: "lobby", label: "ABANDONAR" }],
			titleLight: { type: "breathe", speed: 0.45, intensity: 0.8, color: "#b3261e" },
			overlays: [k.overlay("heartbeat", 0.9, 600)],
		}),
		phases: [
			k.phase("dusk", "Ocaso", { kind: "time", durationMs: 2000 }, [
				k.track("cam_crane_overhead", "camera", "Grúa lenta", 0, 1650, { craneHeight: 5.5, fov: 60 }),
				k.track("char_kinematic_collapse", "character", "Desplome", 0, 1350),
				k.track("fx_power_drain", "world", "El cuerpo se apaga", 0, 2000),
			]),
			// Holds until the player presses "Levantarse" (or 15 s).
			k.phase("wait", "Espera", { kind: "input", action: "respawn", timeoutMs: 15000 }, [], { desaturate: 1 }),
		],
		animations: { enabled: true, preset: "dramatic", stagger: 90, duration: 1050, easing: "easeOutCubic", exitAnimation: "fade" },
		transitionSeconds: 0.8,
	}),

	holographic: (k) => ({
		title: "OPERADOR FUERA DE LÍNEA",
		message: "Tu siguiente ronda empieza cuando vuelvas.",
		tone: "neutral",
		background: {
			type: "viper_cubes", color: "#050812", overlayColor: "rgba(3, 12, 28, 0.92)", overlayOpacity: 0.36, backdropBlur: 0,
			cubePrimaryColor: "#73e8ff", cubeSecondaryColor: "#bd8cff", cubeIntensity: 0.52, cubeSpeed: 0.45, cubeScale: 1.05,
		},
		world: { timeScale: 0.7, desaturate: 0.1, freezeMs: 0, sky: "12" },
		elements: classic(k, {
			eyebrow: "ESTADO  /  ELIMINADO", title: "OPERADOR FUERA DE LÍNEA", context: "{cause}  /  {killer_name}",
			titleAnim: "fade", duration: 780,
			buttons: [{ action: "respawn", label: "VOLVER A LA PARTIDA" }, { action: "spectate", label: "OBSERVAR", conditions: { states: ["spectator"] } }],
			titleLight: { type: "float", speed: 0.8, intensity: 0.7 },
			overlays: [k.overlay("grid", 0.7, 100), k.overlay("light_streaks", 0.6, 300)],
			extras: [
				k.make("progress", "Progreso de reaparición", "progress_bar", 50, 70, 30, 1.2, "", { backgroundColor: "rgba(124,236,255,.1)", borderColor: "#7cecff77", borderWidth: 1, borderStyle: "solid", borderRadius: 999, color: "#7cecff" }, { type: "scale_up", duration: 600, delay: 400 }, { ambient: { type: "glow_pulse", speed: 1.3 } }),
			],
		}),
		phases: [
			k.phase("scan", "Escaneo", { kind: "time", durationMs: 1300 }, [
				k.track("fx_shockwave", "world", "Onda de escaneo", 0, 1250, { color: 0x7cecff }),
				k.track("char_kinematic_collapse", "character", "Desplome", 0, 1350),
				k.track("cam_orbit_360", "camera", "Órbita de escaneo", 0, 4000, { sweepAngle: 140, radius: 3.6, camHeight: 2 }),
				k.track("hud_visor_frame", "hud", "Visor", 0, 1300, { color: "#7cecff" }),
			]),
			k.phase("recap", "Resumen", { kind: "time", durationMs: "respawn_delay" }, []),
		],
		animations: { enabled: true, preset: "cinematic", stagger: 45, duration: 780, easing: "easeOutCubic", exitAnimation: "fade" },
	}),
	// -------------------------------------------------------------------------
	// 3D showcase: every element below is plain data, edit or remove any of it.
	// -------------------------------------------------------------------------

	redline_wreck: (k) => {
		const { make, accent } = k;
		const gold = "#ffd400";
		return {
			title: "FUERA DE PISTA",
			message: "{cause}",
			tone: "dramatic",
			background: worldBackdrop("rgba(20,2,6,.92)", 0.3),
			world: { timeScale: 0.6, desaturate: 0, freezeMs: 0, sky: "21" },
			stats: ["placement", "score"],
			elements: withLight([
				k.overlay("flash", 1, 1300),
				k.overlay("light_streaks", 0.8, 2400),
				make("title", "Título principal", "title", 50, 12, 70, 9, "FUERA DE PISTA", bigTitle(accent, { textAlign: "center", fontSize: 42, letterSpacing: 5 }), { type: "slide_left", duration: 520, delay: 2500, easing: "easeOutBack" }),
				make("killer", "Quién te sacó", "killer_info", 50, 20, 60, 5, "{killer_name} TE SACÓ DE PISTA", quiet({ textAlign: "center", fontSize: 14, color: "#ffe9e9" }), { type: "fade", duration: 420, delay: 2700 }, { fallbackContent: "{cause}" }),
				make("placement", "Posición final", "placement", 13, 18, 18, 16, "POSICIÓN FINAL", { color: gold, fontFamily: "var(--viper-font-display)", fontSize: 26, fontWeight: 900 }, { type: "pop", duration: 520, delay: 2800 }, { anchor: "top-left" }),
				make("score", "Puntos", "stats", 87, 14, 20, 5, "PUNTOS {score}", quiet({ textAlign: "right", fontSize: 16, color: "#fff" }), { type: "fade", duration: 400, delay: 2900 }, { anchor: "top-right" }),
				make("progress", "Vuelta a pista", "progress_bar", 50, 79, 34, 1.2, "", { backgroundColor: "rgba(255,59,59,.12)", borderColor: `${accent}77`, borderWidth: 1, borderStyle: "solid", borderRadius: 999, color: accent }, { type: "scale_up", duration: 500, delay: 3000 }),
				make("action-respawn", "Botón principal", "action_button", 40, 88, 22, 7, "VOLVER A PISTA", buttonStyle(accent, true, { borderRadius: 2 }), { type: "slide_up", duration: 430, delay: 3100 }, { action: "respawn", isPrimary: true }),
				make("action-lobby", "Salir", "action_button", 62, 88, 18, 7, "SALIR", buttonStyle(accent, false, { borderRadius: 2 }), { type: "slide_up", duration: 430, delay: 3160 }, { action: "lobby", isPrimary: false }),
			], { "title": { type: "glow_pulse", speed: 1.4, intensity: 1.2 }, "placement": { type: "breathe", speed: 1, intensity: 1 }, "score": { type: "light_sweep", speed: 0.8, color: gold }, "progress": { type: "glow_pulse", speed: 1.6 }, "action-respawn": { type: "light_sweep", speed: 1.3 } }),
			phases: [
				// The camera rushes past the wreck and brakes into a hero shot while the city rises.
				k.phase("crash", "Choque", { kind: "time", durationMs: 2600 }, [
					k.track("cam_flyby", "camera", "Pasada rápida", 0, 2600, { startDistance: 26, lateral: 1.8, height: 0.8, endPosition: [2.8, 1.3, 3.4], brakeAt: 0.5 }),
					k.track("fx_landscape_3d", "world", "Ciudad neón", 0, 1800, { kind: "neon_city", seed: 11, radius: 95, innerRadius: 22, color: "#141a2e", accent, glow: 1.4, riseMs: 1100, stagger: 70 }),
					k.track("fx_particles_3d", "world", "Líneas de velocidad", 0, 1500, { kind: "speed_lines", attach: "camera", cameraDistance: 30, radius: 6, color: "#ffffff", accent }),
					k.track("char_comedic_launch", "character", "Salida despedida", 1250, 900, { launchHeight: 1.6, rotations: 1 }),
					k.track("fx_shockwave", "world", "Impacto", 1300, 700, { color: 0xff3b3b, maxScale: 10 }),
					k.track("fx_particles_3d", "world", "Chispas", 1300, 900, { kind: "sparks", count: 260, offset: [0, 0.6, 0], color: gold, accent }),
					k.track("fx_prop_scatter", "world", "Conos volando", 1250, 1300, { kind: "traffic_cone", count: 7, radius: 5, minRadius: 1.8, entrance: "drop", stagger: 60 }),
					k.track("audio_tactical_pulse", "audio", "Golpe", 1300, 600),
				], { timeScale: 0.2 }),
				k.phase("results", "Resultados", { kind: "time", durationMs: "respawn_delay" }, [
					k.track("tr_light_wipe", "camera", "Barrido de luz", 0, 700, { color: accent, accent: gold, angle: -14 }),
					k.track("cam_orbit_360", "camera", "Órbita al coche", 0, 6000, { sweepAngle: 120, radius: 5, camHeight: 1.6 }),
					k.track("hud_3d_emblem", "hud", "Bandera a cuadros 3D", 250, 3000, { kind: "checkered_flag", x: 50, y: 33, size: 19, spinSpeed: 90, tilt: 8, entrance: "drop", glow: 1.4 }),
					k.track("fx_prop_scatter", "world", "Barreras", 300, 1200, { kind: "race_barrier", count: 5, radius: 7, minRadius: 5, entrance: "rise", accent }),
				], { desaturate: 0.25 }),
			],
			animations: { enabled: true, preset: "speed", stagger: 30, duration: 420, easing: "easeOutCubic", exitAnimation: "fade" },
			transitionSeconds: 0.3,
		};
	},

	freefall_flow: (k) => {
		const { make, accent } = k;
		const lime = "#a3e635";
		return {
			title: "¡CASI LO TIENES!",
			message: "Reintenta el salto.",
			tone: "playful",
			background: worldBackdrop("rgba(4,16,24,.92)", 0.28),
			world: { timeScale: 0.7, desaturate: 0, freezeMs: 0, sky: "07" },
			stats: ["timeAlive"],
			elements: withLight([
				k.overlay("grid", 0.5, 300),
				make("title", "Título principal", "title", 50, 13, 64, 9, "¡CASI LO TIENES!", bigTitle(accent, { textAlign: "center", fontSize: 38 }), { type: "pop", duration: 520, delay: 1700, easing: "easeOutBack" }),
				make("cause", "Causa", "subtitle", 50, 21, 50, 5, "{cause}", quiet({ textAlign: "center", fontSize: 14, color: "#e8fbff", letterSpacing: 2, textTransform: "uppercase" }), { type: "fade", duration: 420, delay: 1900 }),
				make("lives", "Vidas", "remaining_lives", 13, 18, 20, 5, "VIDAS {remaining_lives}", quiet({ textAlign: "left", fontSize: 15, color: lime }), { type: "fade", duration: 400, delay: 2000 }, { anchor: "top-left" }),
				make("countdown", "Vuelves en", "respawn_countdown", 50, 78, 36, 5, "CHECKPOINT EN {countdown}", quiet({ textAlign: "center", fontSize: 13, color: "#e8fbff", letterSpacing: 2 }), { type: "fade", duration: 400, delay: 2100 }, { conditions: { states: ["respawn", "last_life"], requireData: ["countdown"] } }),
				make("action-restart", "Botón principal", "action_button", 40, 88, 22, 7, "REINTENTAR SALTO", buttonStyle(accent, true, { borderRadius: 999 }), { type: "slide_up", duration: 430, delay: 2200 }, { action: "restart", isPrimary: true }),
				make("action-respawn", "Volver al checkpoint", "action_button", 62, 88, 20, 7, "CHECKPOINT", buttonStyle(accent, false, { borderRadius: 999 }), { type: "slide_up", duration: 430, delay: 2260 }, { action: "respawn", isPrimary: false }),
			], { "title": { type: "float", speed: 0.9, intensity: 1 }, "lives": { type: "halo", speed: 0.8, intensity: 0.7, color: lime }, "countdown": { type: "glow_pulse", speed: 1.1 }, "action-restart": { type: "light_sweep", speed: 1.2 } }),
			phases: [
				k.phase("fall", "Caída", { kind: "time", durationMs: 1800 }, [
					k.track("char_comedic_launch", "character", "Salida despedida", 0, 900),
					k.track("cam_crane_overhead", "camera", "Grúa", 0, 1700, { craneHeight: 3.2, craneDistance: 7.5, fov: 72 }),
					k.track("fx_landscape_3d", "world", "Islas flotantes", 0, 2000, { kind: "floating_islands", seed: 5, radius: 120, innerRadius: 26, height: 1.2, riseMs: 1200, stagger: 80 }),
					k.track("fx_landscape_3d", "world", "Montañas al fondo", 0, 2400, { kind: "mountains", seed: 12, radius: 300, innerRadius: 140, height: 2.2, riseMs: 1600, stagger: 60 }),
					k.track("fx_particles_3d", "world", "Nubes bajo los pies", 0, 1800, { kind: "fog_wisps", radius: 14, offset: [0, -2, 0], color: "#ffffff", accent: "#bae6fd", stopAtEnd: false }),
				], { timeScale: 0.45 }),
				// Waits for "Reintentar" (or 10 s) with a new sky.
				k.phase("retry", "Reintentar", { kind: "input", action: "restart", timeoutMs: 10000 }, [
					k.track("tr_light_wipe", "camera", "Barrido de luz", 0, 650, { color: accent, accent: lime, direction: "right_to_left", angle: 20 }),
					k.track("cam_orbit_360", "camera", "Órbita lenta", 0, 10000, { sweepAngle: 140, radius: 4.6, camHeight: 2.4 }),
					k.track("hud_3d_emblem", "hud", "Chevron 3D", 250, 3000, { kind: "rank_chevron", x: 50, y: 33, size: 13, entrance: "spin_in", color: accent, accent: lime }),
					k.track("fx_prop_scatter", "world", "Checkpoint", 200, 900, { kind: "finish_gate", count: 1, radius: 3.5, minRadius: 3, entrance: "pop", accent }),
				], { sky: "05", timeScale: 1 }),
				k.phase("back", "Vuelta", { kind: "time", durationMs: "respawn_delay" }, []),
			],
			animations: { enabled: true, preset: "arcade", stagger: 40, duration: 480, easing: "easeOutBack", exitAnimation: "fade" },
			transitionSeconds: 0.3,
		};
	},

	killcam_elite: (k) => {
		const { make, accent } = k;
		const amber = "#fde047";
		return {
			title: "TE HAN ABATIDO",
			message: "{killer_name} · {killer_weapon}",
			tone: "tactical",
			background: worldBackdrop("rgba(14,8,2,.92)", 0.32),
			world: { timeScale: 0.5, desaturate: 0.15, freezeMs: 0, sky: "13" },
			stats: ["killCount", "damageTaken"],
			elements: withLight([
				k.overlay("flash", 0.8),
				make("scanlines", "Scanlines", "effect_overlay", 50, 50, 100, 100, "scanlines", { opacity: 0.16 }, { type: "fade", duration: 200, delay: 0 }),
				make("title", "Título principal", "title", 50, 11, 60, 8, "TE HAN ABATIDO", bigTitle(accent, { textAlign: "center", fontSize: 34, letterSpacing: 6 }), { type: "fade", duration: 320, delay: 1200 }),
				make("killer-card", "Tarjeta del tirador", "killer_card", 50, 26, 34, 12, "", { backgroundColor: "rgba(26,14,6,.82)", borderColor: `${accent}88`, borderWidth: 1, borderStyle: "solid", borderRadius: 6, color: "#fff", fontFamily: "var(--viper-font-display)", fontSize: 15, fontWeight: 800 }, { type: "slide_down", duration: 420, delay: 1300 }),
				make("killfeed", "Registro de eliminación", "killfeed", 85, 72, 28, 5, "", { fontFamily: "var(--viper-font-display)", fontSize: 13, fontWeight: 700, color: "#fff", backgroundColor: "rgba(20,12,6,.7)", borderRadius: 3, padding: 8 }, { type: "slide_left", duration: 300, delay: 1500 }, { anchor: "center-right" }),
				make("distance", "Distancia", "stats", 15, 70, 22, 5, "DISTANCIA {distance} M", quiet({ textAlign: "left", fontSize: 14, color: amber }), { type: "fade", duration: 400, delay: 1500 }, { anchor: "center-left" }),
				make("damage", "Daño recibido", "stats", 15, 76, 22, 5, "DAÑO RECIBIDO {damage_taken}", quiet({ textAlign: "left", fontSize: 14, color: "#fff" }), { type: "fade", duration: 400, delay: 1560 }, { anchor: "center-left" }),
				make("action-respawn", "Botón principal", "action_button", 30, 88, 20, 7, "REAPARECER", buttonStyle(accent, true, { borderRadius: 2 }), { type: "slide_up", duration: 380, delay: 1600 }, { action: "respawn", isPrimary: true }),
				make("action-spectate_killer", "Ver al tirador", "action_button", 52, 88, 20, 7, "VER AL TIRADOR", buttonStyle(accent, false, { borderRadius: 2 }), { type: "slide_up", duration: 380, delay: 1650 }, { action: "spectate_killer", isPrimary: false }),
				make("action-report", "Reportar", "action_button", 70, 88, 13, 7, "REPORTAR", buttonStyle(accent, false, { borderRadius: 2, color: "#ffb4b4" }), { type: "slide_up", duration: 380, delay: 1700 }, { action: "report", isPrimary: false }),
				make("action-spectate", "Observar (espectador)", "action_button", 50, 95, 16, 5, "OBSERVAR", buttonStyle(accent, false, { borderRadius: 2 }), { type: "slide_up", duration: 380, delay: 1750 }, { action: "spectate", isPrimary: false, conditions: { states: ["spectator"] } }),
			], { "title": { type: "glow_pulse", speed: 1.2, intensity: 0.8 }, "killer-card": { type: "halo", speed: 0.9, intensity: 0.9 }, "killfeed": { type: "glitch", speed: 0.7, intensity: 0.6 }, "distance": { type: "light_sweep", speed: 0.7, color: amber }, "action-respawn": { type: "light_sweep", speed: 1.1 } }),
			phases: [
				// Holds the shot until the server confirms who fired (max 1.2 s).
				k.phase("verify", "Confirmación", { kind: "data", field: "verified_kill", timeoutMs: 1200 }, [
					k.track("hud_sniper_reticle", "hud", "Retícula del tirador", 0, 1200, { color: accent, x: 62, y: 42, label: "TIRADOR" }),
					k.track("char_bullet_freeze", "character", "Impacto congelado", 0, 1200, { freezePose: 0.4 }),
					k.track("fx_particles_3d", "world", "Chispas del impacto", 0, 500, { kind: "sparks", count: 200, offset: [0, 1.3, 0], color: amber, accent }),
					k.track("audio_tactical_pulse", "audio", "Disparo", 0, 600),
				], { timeScale: 0.08, freezeMs: 250 }),
				k.phase("killcam", "Killcam", { kind: "time", durationMs: 3200 }, [
					k.track("cam_ground_dolly", "camera", "Cámara a ras de suelo", 0, 3200, { sniperPos: [-1.8, 0.5, 2.2], sniperTarget: [0, 0.4, 0] }),
					k.track("char_kinematic_collapse", "character", "Desplome", 0, 1350),
					k.track("fx_weapon_drop", "world", "Arma al suelo", 200, 650),
					k.track("fx_landscape_3d", "world", "Cañón", 0, 1600, { kind: "canyon", seed: 9, radius: 95, innerRadius: 24, riseMs: 1200 }),
					k.track("fx_prop_scatter", "world", "Cajas", 300, 1000, { kind: "crate_stack", count: 4, radius: 6, minRadius: 3.5, entrance: "drop" }),
					k.track("hud_tactical_ribbon", "hud", "Cintas tácticas", 0, 1600, { accentColor: accent }),
					k.track("hud_3d_emblem", "hud", "Medalla 3D", 1400, 1800, { kind: "medal", x: 82, y: 38, size: 16, entrance: "drop", color: accent, accent: amber, glow: 1.6 }),
				], { timeScale: 0.35 }),
				k.phase("recap", "Resumen", { kind: "time", durationMs: "respawn_delay" }, [
					k.track("cam_free_look", "camera", "Cámara libre", 0, 15000, { radius: 5.5, startPitch: 32, autoRotate: 0.12 }),
				]),
			],
			animations: { enabled: true, preset: "tactical", stagger: 30, duration: 380, easing: "easeOutCubic", exitAnimation: "fade" },
			transitionSeconds: 0.25,
		};
	},

	confetti_ko: (k) => {
		const { make, accent } = k;
		const yellow = "#facc15";
		return {
			title: "¡K.O.!",
			message: "¡Otra ronda!",
			tone: "playful",
			background: worldBackdrop("rgba(24,4,24,.92)", 0.26),
			world: { timeScale: 0.8, desaturate: 0, freezeMs: 200, sky: "25" },
			stats: ["score", "xpGained"],
			elements: withLight([
				k.overlay("light_streaks", 0.9, 100),
				make("title", "Título principal", "title", 50, 13, 40, 13, "¡K.O.!", bigTitle(accent, { textAlign: "center", fontSize: 72, color: "#fff7fb", letterSpacing: 6 }), { type: "pop", duration: 560, delay: 300, easing: "easeOutBack" }),
				make("timer", "Temporizador radial", "radial_timer", 87, 18, 10, 15, "{countdown}", { color: "#fff", fontFamily: "var(--viper-font-display)", fontSize: 24, fontWeight: 900 }, { type: "pop", duration: 460, delay: 600 }, { anchor: "top-right", conditions: { states: ["respawn", "last_life"] } }),
				make("score", "Puntos", "stats", 13, 16, 20, 5, "PUNTOS +{score}", quiet({ textAlign: "left", fontSize: 18, color: yellow }), { type: "slide_right", duration: 420, delay: 700 }, { anchor: "top-left" }),
				make("star", "Estrella", "text", 71, 9, 6, 6, "★", { fontSize: 34, color: yellow, textAlign: "center", textShadow: `0 0 14px ${yellow}` }, { type: "pop", duration: 420, delay: 500 }),
				make("xp", "Experiencia", "stats", 13, 22, 20, 5, "XP +{xp_gained}", quiet({ textAlign: "left", fontSize: 15, color: "#fff" }), { type: "slide_right", duration: 420, delay: 760 }, { anchor: "top-left" }),
				make("action-respawn", "Botón principal", "action_button", 40, 88, 22, 8, "¡OTRA VEZ!", buttonStyle(accent, true, { borderRadius: 999, fontSize: 16 }), { type: "pop", duration: 460, delay: 900, easing: "easeOutBack" }, { action: "respawn", isPrimary: true }),
				make("action-switch_loadout", "Cambiar personaje", "action_button", 62, 88, 22, 8, "CAMBIAR PERSONAJE", buttonStyle(accent, false, { borderRadius: 999 }), { type: "pop", duration: 460, delay: 960, easing: "easeOutBack" }, { action: "switch_loadout", isPrimary: false }),
			], { "title": { type: "glow_pulse", speed: 1.6, intensity: 1.2 }, "star": { type: "spin", speed: 0.8 }, "timer": { type: "halo", speed: 1.2, color: yellow }, "score": { type: "glow_pulse", speed: 1.4, color: yellow }, "action-respawn": { type: "light_sweep", speed: 1.3 }, "action-switch_loadout": { type: "breathe", speed: 0.9, intensity: 0.6 } }),
			phases: [
				k.phase("ko", "K.O.", { kind: "time", durationMs: 1600 }, [
					k.track("char_comedic_launch", "character", "Salida despedida", 0, 900),
					k.track("cam_crane_overhead", "camera", "Grúa", 0, 1500, { craneHeight: 5, craneDistance: 5.5 }),
					k.track("fx_shockwave", "world", "Onda", 0, 600, { color: 0xec4899, maxScale: 9 }),
					k.track("fx_voxel_burst", "world", "Vóxeles", 0, 800, { voxelCount: 22 }),
					k.track("audio_pop_celebration", "audio", "Confeti sonoro", 0, 800),
					k.track("fx_particles_3d", "world", "Confeti", 150, 1500, { kind: "confetti", count: 340, offset: [0, 3.2, 0], color: accent, accent: yellow }),
				], { timeScale: 0.4 }),
				k.phase("party", "Fiesta", { kind: "time", durationMs: "respawn_delay" }, [
					k.track("tr_light_wipe", "camera", "Barrido de luz", 0, 700, { direction: "top_to_bottom", color: accent, accent: yellow, bands: 4 }),
					k.track("cam_frame_character", "camera", "Presentación del personaje", 0, 8000, { shot: "full", angle: 25, orbit: 200, pushIn: 0.1, height: 0.2, fov: 42 }),
					k.track("fx_character_light", "world", "Luz de presentación", 0, 8000, { look: "hero", intensity: 1.1, side: 40 }),
					k.track("fx_landscape_3d", "world", "Estadio", 0, 1600, { kind: "arena_ring", seed: 2, radius: 70, innerRadius: 22, accent, glow: 1.3 }),
					k.track("fx_prop_scatter", "world", "Globos", 300, 1400, { kind: "balloon_cluster", count: 6, radius: 7, minRadius: 4, scale: 0.75, entrance: "pop", accent }),
					// Off by default: turn it on to drop a 1-2-3 podium next to you.
					k.track("fx_prop_scatter", "world", "Podio", 400, 900, { kind: "podium", count: 1, radius: 3, minRadius: 2.5, entrance: "rise" }, false),
					k.track("fx_particles_3d", "world", "Lluvia de monedas", 500, 1800, { kind: "coins", offset: [0, 1, 0] }),
					k.track("hud_3d_emblem", "hud", "Trofeo 3D", 300, 4000, { kind: "trophy", x: 20, y: 52, size: 18, entrance: "spin_in" }),
					k.track("hud_3d_emblem", "hud", "Corona 3D", 700, 4000, { kind: "crown", x: 20, y: 36, size: 8, entrance: "pop", spinSpeed: -40 }),
				], { timeScale: 1 }),
			],
			animations: { enabled: true, preset: "arcade", stagger: 40, duration: 480, easing: "easeOutBack", exitAnimation: "fade" },
			transitionSeconds: 0.3,
		};
	},

	last_breath: (k) => {
		const { make, accent } = k;
		return {
			title: "ÚLTIMO ALIENTO",
			message: "{cause}",
			tone: "horror",
			background: worldBackdrop("rgba(8,2,4,.92)", 0.36, { pattern: "vignette", vignette: 78 }),
			world: { timeScale: 0.5, desaturate: 0.5, freezeMs: 0, sky: "19" },
			stats: ["timeAlive"],
			elements: withLight([
				k.overlay("heartbeat", 0.9, 500),
				make("vignette", "Viñeta", "effect_overlay", 50, 50, 100, 100, "vignette", { opacity: 0.85 }, { type: "fade", duration: 1200, delay: 0 }),
				make("title", "Título principal", "title", 50, 42, 70, 10, "ÚLTIMO ALIENTO", bigTitle(accent, { textAlign: "center", fontSize: 40, color: "#f0dedb", letterSpacing: 8 }), { type: "blur_in", duration: 1100, delay: 1800 }),
				make("cause", "Causa", "subtitle", 50, 50, 50, 5, "{cause}", quiet({ textAlign: "center", fontSize: 14, color: "#c8a8a5", letterSpacing: 3, textTransform: "uppercase" }), { type: "fade", duration: 800, delay: 2300 }),
				make("countdown", "Vuelves en", "respawn_countdown", 50, 79, 36, 5, "TE LEVANTAS EN {countdown}", quiet({ textAlign: "center", fontSize: 13, color: "#e8cfcd", letterSpacing: 2 }), { type: "fade", duration: 600, delay: 2600 }, { conditions: { states: ["respawn", "last_life"], requireData: ["countdown"] } }),
				make("action-respawn", "Botón principal", "action_button", 40, 88, 22, 7, "LEVANTARSE", buttonStyle(accent, true, { color: "#140405", borderRadius: 0, letterSpacing: 4 }), { type: "fade", duration: 600, delay: 2800 }, { action: "respawn", isPrimary: true }),
				make("action-lobby", "Huir", "action_button", 62, 88, 18, 7, "HUIR", buttonStyle(accent, false, { borderRadius: 0, letterSpacing: 4 }), { type: "fade", duration: 600, delay: 2900 }, { action: "lobby", isPrimary: false }),
			], { "title": { type: "flicker", speed: 0.6, intensity: 1, color: accent }, "cause": { type: "breathe", speed: 0.4, intensity: 0.8, color: accent }, "countdown": { type: "glow_pulse", speed: 0.7, intensity: 0.6, color: accent }, "action-respawn": { type: "light_sweep", speed: 0.7, color: "#ffffff" } }),
			phases: [
				k.phase("dusk", "Ocaso", { kind: "time", durationMs: 2600 }, [
					k.track("cam_handheld", "camera", "Cámara en mano", 0, 2600, { position: [1.6, 1.3, 2.4], dutch: 10, shake: 0.45 }),
					k.track("char_kinematic_collapse", "character", "Desplome", 0, 1350),
					k.track("fx_power_drain", "world", "El cuerpo se apaga", 0, 2000),
					k.track("fx_landscape_3d", "world", "Bosque muerto", 0, 2400, { kind: "dead_forest", seed: 4, radius: 70, innerRadius: 13, accent: "#9be15d", riseMs: 2000, stagger: 140 }),
					k.track("fx_particles_3d", "world", "Niebla", 0, 30000, { kind: "fog_wisps", radius: 9, offset: [0, 0.2, 0], stopAtEnd: false }),
					k.track("fx_particles_3d", "world", "Ceniza", 300, 30000, { kind: "ash", radius: 10, offset: [0, 6, 0], stopAtEnd: false }),
					k.track("fx_prop_scatter", "world", "Lápidas", 700, 1600, { kind: "tombstone", count: 6, radius: 6, minRadius: 2.6, entrance: "rise", stagger: 160 }),
					k.track("hud_3d_emblem", "hud", "Calavera 3D", 1500, 30000, { kind: "skull", x: 50, y: 24, size: 15, entrance: "drop", spinSpeed: 20, tilt: -6 }),
				], { timeScale: 0.35, desaturate: 0.6 }),
				// The night falls until the map logic emits "dawn" (or 12 s).
				k.phase("night", "Noche", { kind: "signal", signal: "dawn", timeoutMs: 12000 }, [
					k.track("cam_handheld", "camera", "Cámara en mano (noche)", 0, 12000, { position: [-1.4, 1.1, 2.2], lookAt: [0, 0.5, 0], shake: 0.3, dutch: -12, pushIn: 1.2, frequency: 1.1 }),
				], { sky: "99", desaturate: 1 }),
				k.phase("rise", "Levantarse", { kind: "time", durationMs: "respawn_delay" }, []),
			],
			animations: { enabled: true, preset: "dramatic", stagger: 90, duration: 900, easing: "easeOutCubic", exitAnimation: "fade" },
			transitionSeconds: 0.8,
		};
	},

	// Battle royale: everything 3D points at the real shooter in the real map (no sky override, no set dressing).
	killer_trace: (k) => {
		const { make, accent } = k;
		const gold = "#facc15";
		const panel = { backgroundColor: "rgba(6,10,18,.78)", borderColor: `${accent}55`, borderWidth: 1, borderStyle: "solid" as const, borderRadius: 6 };
		return {
			title: "ELIMINADO",
			message: "{killer_name} · {killer_weapon}",
			tone: "tactical",
			background: worldBackdrop("rgba(4,8,16,.9)", 0.12),
			world: { timeScale: 0.6, desaturate: 0.1, freezeMs: 0, sky: "map" },
			stats: ["damageTaken"],
			elements: withLight([
				k.overlay("flash", 0.7),
				k.overlay("vignette", 0.55),
				make("title", "Título principal", "title", 50, 12, 60, 9, "ELIMINADO", bigTitle(accent, { textAlign: "center", fontSize: 44, letterSpacing: 10 }), { type: "slide_down", duration: 420, delay: 150, easing: "easeOutBack" }),
				make("killer", "Quién te eliminó", "killer_info", 50, 25, 60, 5, "POR {killer_name} · {killer_weapon}", quiet({ textAlign: "center", fontSize: 15, color: "#e2e8f0", letterSpacing: 2 }), { type: "fade", duration: 380, delay: 450 }, { fallbackContent: "{cause}" }),
				make("placement", "Puesto final", "placement", 10, 16, 16, 14, "PUESTO", { color: gold, fontFamily: "var(--viper-font-display)", fontSize: 26, fontWeight: 900 }, { type: "pop", duration: 460, delay: 600 }, { anchor: "top-left" }),
				make("killer-card", "Tarjeta del tirador", "killer_card", 18, 72, 28, 11, "", { ...panel, color: "#fff", fontFamily: "var(--viper-font-display)", fontSize: 15, fontWeight: 800 }, { type: "slide_right", duration: 420, delay: 1100 }, { anchor: "center-left" }),
				make("damage", "Daño recibido", "stats", 18, 80, 28, 4, "DAÑO RECIBIDO {damage_taken}", quiet({ textAlign: "left", fontSize: 13, color: "#cbd5e1", letterSpacing: 1 }), { type: "fade", duration: 380, delay: 1250 }, { anchor: "center-left" }),
				make("timer", "Vuelves en", "radial_timer", 90, 76, 8, 13, "{countdown}", { color: "#fff", fontFamily: "var(--viper-font-display)", fontSize: 22, fontWeight: 900 }, { type: "pop", duration: 420, delay: 1200 }, { anchor: "center-right", conditions: { states: ["respawn", "last_life"], requireData: ["countdown"] } }),
				make("action-respawn", "Reaparecer", "action_button", 30, 91, 18, 6, "REAPARECER", buttonStyle(accent, true), { type: "slide_up", duration: 380, delay: 1400 }, { action: "respawn", isPrimary: true }),
				make("action-spectate_killer", "Ver al tirador", "action_button", 49, 91, 18, 6, "VER AL TIRADOR", buttonStyle(accent, false), { type: "slide_up", duration: 380, delay: 1450 }, { action: "spectate_killer", isPrimary: false }),
				make("action-report", "Reportar", "action_button", 64.5, 91, 11, 6, "REPORTAR", buttonStyle(accent, false, { color: "#fecaca" }), { type: "slide_up", duration: 380, delay: 1500 }, { action: "report", isPrimary: false }),
				make("action-lobby", "Salir", "action_button", 77, 91, 11, 6, "SALIR", buttonStyle(accent, false), { type: "slide_up", duration: 380, delay: 1550 }, { action: "lobby", isPrimary: false }),
			], { "title": { type: "light_sweep", speed: 0.8, color: "#ffffff" }, "killer-card": { type: "halo", speed: 0.8, intensity: 0.7 }, "action-respawn": { type: "light_sweep", speed: 1.1 } }),
			phases: [
				// Short hit, held until the server says who fired (max 1 s): the next phase needs the shooter's position.
				k.phase("hit", "Impacto", { kind: "data", field: "verified_kill", timeoutMs: 1000 }, [
					k.track("char_bullet_freeze", "character", "Impacto", 0, 1000, { freezePose: 0.3 }),
					k.track("audio_tactical_pulse", "audio", "Disparo", 0, 600),
				], { timeScale: 0.2, freezeMs: 120, desaturate: 0.25 }),
				// Until respawn: the camera turns to the shooter, the shot is drawn and the marker follows them.
				k.phase("trace", "Rastro", { kind: "time", durationMs: "respawn_delay" }, [
					k.track("cam_face_killer", "camera", "Cámara al tirador", 0, 30000, { back: 2.6, height: 1.7, side: 0.8, turnMs: 900, push: 0.6, pushMs: 2600, stopShort: 7, fovStart: 60, fovEnd: 32 }),
					k.track("char_kinematic_collapse", "character", "Desplome", 0, 1300),
					k.track("fx_shot_trace", "world", "Línea del disparo", 150, 2600, { color: accent, width: 0.05, drawMs: 380 }),
					k.track("hud_killer_marker", "hud", "Marca del tirador", 700, 30000, { color: accent, label: "TE ELIMINÓ" }),
				], { timeScale: 0.6, desaturate: 0.1 }),
			],
			animations: { enabled: true, preset: "tactical", stagger: 40, duration: 400, easing: "easeOutCubic", exitAnimation: "fade" },
			transitionSeconds: 0.25,
		};
	},

	supernova_lluvia_estelar: (k) => {
		const { make, accent } = k;
		return {
			title: "FUERA DE ÓRBITA",
			message: "El impacto sacude la arena. La señal de regreso ya está en camino.",
			tone: "dramatic",
			background: worldBackdrop("rgba(4,8,20,.7)", 0.2),
			world: { timeScale: 0.55, desaturate: 0.16, freezeMs: 260, sky: "map" },
			stats: ["damageTaken", "placement"],
			elements: withLight([
				k.overlay("flash", 0.45),
				k.overlay("vignette", 0.62),
				make("title", "Fuera de órbita", "title", 50, 20, 80, 9, "FUERA DE ÓRBITA", bigTitle(accent, { textAlign: "center", fontSize: 42, letterSpacing: 4 }), { type: "blur_in", duration: 760, delay: 620 }),
				make("cause", "Causa", "subtitle", 50, 30, 72, 5, "{cause}", quiet({ textAlign: "center", color: "#d9e6f4", letterSpacing: 2 }), { type: "fade", duration: 420, delay: 920 }),
				make("countdown", "Cuenta atrás", "respawn_countdown", 50, 82, 30, 6, "{countdown}", quiet({ textAlign: "center", color: accent, fontSize: 22 }), { type: "pop", duration: 480, delay: 1250 }, { conditions: { states: ["respawn", "last_life"], requireData: ["countdown"] } }),
				make("action-respawn", "Reaparecer", "action_button", 50, 91, 24, 7, "VOLVER A LA ARENA", buttonStyle(accent, true, { borderRadius: 999 }), { type: "pop", duration: 480, delay: 1500, easing: "easeOutBack" }, { action: "respawn", isPrimary: true }),
			], { title: { type: "glow_pulse", speed: 0.7, color: accent }, cause: { type: "breathe", speed: 0.5, color: "#70ddff" }, countdown: { type: "halo", speed: 0.8, color: accent }, "action-respawn": { type: "light_sweep", speed: 0.8 } }),
			phases: [
				k.phase("impact", "Impacto estelar", { kind: "time", durationMs: 720 }, [
					k.track("char_bullet_freeze", "character", "Pausa de impacto", 0, 500, { freezePose: 0.35 }),
					k.track("fx_shockwave", "world", "Onda de choque", 80, 900, { color: 0xffcd72, maxScale: 12 }),
				]),
				k.phase("orbit", "Lluvia estelar", { kind: "time", durationMs: "respawn_delay" }, [
					k.track("fx_particles_3d", "world", "Lluvia de estrellas", 0, 30000, { kind: "sparks", count: 80, radius: 7, offset: [0, 3, 0], stopAtEnd: false, color: accent, accent: "#70ddff" }),
					k.track("cam_orbit_360", "camera", "Deriva orbital", 0, 30000, { sweepAngle: 55, radius: 3.8, camHeight: 1.8 }),
				]),
			],
			animations: { enabled: true, preset: "cinematic", stagger: 65, duration: 720, easing: "easeOutCubic", exitAnimation: "fade" },
			transitionSeconds: 0.38,
		};
	},

	fuegos_artificiales: (k) => {
		const { make, accent } = k;
		return {
			title: "CIELO EN LLAMAS",
			message: "La última ronda merece un gran final.",
			tone: "playful",
			background: worldBackdrop("rgba(4,7,18,.68)", 0.18),
			world: { timeScale: 0.65, desaturate: 0.05, freezeMs: 180, sky: "map" },
			stats: ["killCount", "placement"],
			elements: withLight([
				k.overlay("vignette", 0.48),
				make("title", "Cielo en llamas", "title", 50, 16, 84, 10, "CIELO EN LLAMAS", bigTitle(accent, { textAlign: "center", fontSize: 42, letterSpacing: 4 }), { type: "pop", duration: 640, delay: 850, easing: "easeOutBack" }),
				make("countdown", "Cuenta atrás", "respawn_countdown", 50, 82, 30, 6, "REAPARECES EN {countdown}", quiet({ textAlign: "center", color: "#ffe5bd", letterSpacing: 2 }), { type: "fade", duration: 440, delay: 1200 }, { conditions: { states: ["respawn", "last_life"], requireData: ["countdown"] } }),
				make("action-respawn", "Reaparecer", "action_button", 50, 91, 24, 7, "VOLVER A LA ARENA", buttonStyle(accent, true, { borderRadius: 999 }), { type: "pop", duration: 480, delay: 1450, easing: "easeOutBack" }, { action: "respawn", isPrimary: true }),
			], { title: { type: "glow_pulse", speed: 0.9, color: accent }, countdown: { type: "breathe", speed: 0.75, color: "#70e1ff" }, "action-respawn": { type: "light_sweep", speed: 1.1 } }),
			phases: [
				k.phase("launch", "Estallido", { kind: "time", durationMs: 900 }, [
					k.track("char_bullet_freeze", "character", "Pausa de impacto", 0, 500, { freezePose: 0.2 }),
					k.track("fx_shockwave", "world", "Primera onda", 80, 800, { color: 0xff8c42, maxScale: 10 }),
				]),
				k.phase("final", "Gran final", { kind: "time", durationMs: "respawn_delay" }, [
					k.track("char_bullet_freeze", "character", "Pose de impacto", 0, 420, { freezePose: 0.25 }),
					k.track("fx_particles_3d", "world", "Lluvia festiva", 0, 30000, { kind: "confetti", count: 160, radius: 8, stopAtEnd: false, color: accent, accent: "#70e1ff" }),
					k.track("cam_orbit_360", "camera", "Órbita lenta", 0, 30000, { sweepAngle: 85, radius: 4.2, camHeight: 2 }),
				]),
			],
			animations: { enabled: true, preset: "arcade", stagger: 55, duration: 580, easing: "easeOutCubic", exitAnimation: "fade" },
			transitionSeconds: 0.32,
		};
	},
};

/** Buttons and v3 actions come from the visible action_button elements (same rule as the store). */
function actionsFrom(elements: DeathScreenElement[]): DeathExperienceAction[] {
	return elements
		.filter((e) => e.type === "action_button" && e.action && e.visible !== false)
		.map((e, i) => normalizeDeathAction({ id: `action_${e.action}`, label: e.content, action: e.action, isPrimary: e.isPrimary === true }, i))
		.filter((a): a is DeathExperienceAction => a !== null);
}

export function createDeathScreenTemplate(
	templateId: DeathScreenTemplateId,
	current?: Partial<DeathScreenConfig>,
): DeathScreenConfig {
	const definition = DEATH_SCREEN_TEMPLATES.find((t) => t.id === templateId) ?? DEATH_SCREEN_TEMPLATES[0]!;
	const recipe = RECIPES[definition.id];
	const k = createKit(definition.id, definition.accent);
	const out = recipe(k, definition);
	const actions = actionsFrom(out.elements);
	const backgroundColor = out.backgroundColor ?? "#080a0f";
	const experience: DeathExperience = {
		version: DEATH_EXPERIENCE_VERSION,
		basic: {
			recipeId: definition.id,
			tone: out.tone,
			palette: { accent: definition.accent, background: backgroundColor },
			title: out.title,
			message: out.message,
			showKiller: out.elements.some((e) => (e.type === "killer_info" || e.type === "killer_card" || e.type === "killfeed") && e.visible !== false),
			stats: out.stats ?? [],
		},
		phases: out.phases,
		world: out.world,
		actions,
	};
	return {
		...(current || {} as DeathScreenConfig),
		version: DEATH_EXPERIENCE_VERSION,
		templateId: definition.id,
		enabled: current?.enabled !== false,
		title: out.title,
		message: out.message,
		subtitle: definition.name,
		backgroundColor,
		accentColor: definition.accent,
		backgroundImage: undefined,
		background: out.background,
		// See-through: the world (death camera, slow motion, grey) stays visible behind the HUD.
		environment: { inheritMapLandscape: true, inheritMapLighting: true },
		screenBlur: 0,
		buttons: actions.map((a) => ({ id: `${k.id}_${a.action}`, label: a.label, action: a.action, isPrimary: a.isPrimary === true })),
		// Legacy mirrors of `world`, kept in sync by the store's setWorld.
		transitions: { duration: out.transitionSeconds ?? 0.3, fadeIn: true, blur: 0, slowMotion: out.world.timeScale < 1, freezeDuration: out.world.freezeMs / 1000 },
		accessibility: current?.accessibility || { reduceMotion: false, highContrast: false, ariaLive: "polite" },
		animations: out.animations ?? { enabled: true, preset: TONE_ANIMATION[out.tone], stagger: 45, duration: 520, easing: "easeOutCubic", exitAnimation: "fade" },
		elements: out.elements,
		experience,
	};
}
