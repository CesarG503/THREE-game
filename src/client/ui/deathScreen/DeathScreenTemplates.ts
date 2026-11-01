import type {
	DeathScreenConfig,
	DeathScreenElement,
	DeathScreenTemplateId,
} from "../../types/experienceMode.types";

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
		id: "cinematic_defeat",
		name: "Cinematic Defeat",
		shortName: "CINEMATIC",
		description: "Derrota dramática, jerarquía amplia y entrada pausada.",
		thumbnail: "radial-gradient(ellipse at 50% 36%, #47321d 0%, #15151b 38%, #06080d 100%)",
		accent: "#f1c978",
		backgroundLabel: "Vigneta cinematográfica",
	},
	{
		id: "viper_neon",
		name: "VIPER Neon",
		shortName: "VIPER / NEON",
		description: "Cubos flotantes, cian y violeta con movimiento contenido.",
		thumbnail: "radial-gradient(ellipse at 70% 20%, #48267a 0%, transparent 42%), linear-gradient(135deg, #071526, #071019 54%, #130b26)",
		accent: "#55eaff",
		backgroundLabel: "Cubos 3D VIPER",
	},
	{
		id: "minimal_competitive",
		name: "Minimal Competitive",
		shortName: "COMPETITIVE",
		description: "Lectura instantánea y transiciones rápidas para partidas intensas.",
		thumbnail: "linear-gradient(115deg, #111821, #080c12 60%, #111d25)",
		accent: "#d7f5ff",
		backgroundLabel: "Negro táctico",
	},
	{
		id: "glitch_terminal",
		name: "Glitch Terminal",
		shortName: "GLITCH / OS",
		description: "Terminal de señal perdida con acentos digitales y pulsos breves.",
		thumbnail: "repeating-linear-gradient(0deg, rgba(0,220,255,.12) 0 1px, transparent 1px 4px), linear-gradient(125deg, #07131b, #160b21 70%, #080a12)",
		accent: "#ff4fc8",
		backgroundLabel: "Terminal con scanlines",
	},
	{
		id: "dark_soul",
		name: "Dark Soul",
		shortName: "DARK / SOUL",
		description: "Composición monumental en rojo profundo y negro.",
		thumbnail: "radial-gradient(ellipse at 50% 60%, #541b22 0%, #180c11 42%, #050609 100%)",
		accent: "#e76e68",
		backgroundLabel: "Vigneta carmesí",
	},
	{
		id: "holographic",
		name: "Holographic",
		shortName: "HOLOGRAPHIC",
		description: "Capas translúcidas en azul frío con fondo de cubos 3D.",
		thumbnail: "radial-gradient(ellipse at 25% 15%, rgba(74,220,255,.55), transparent 43%), linear-gradient(135deg, #06152a, #0b2437 48%, #10102c)",
		accent: "#7cecff",
		backgroundLabel: "Holograma 3D",
	},
	{
		id: "viper_overdrive",
		name: "VIPER Overdrive",
		shortName: "VIPER / OVERDRIVE",
		description: "Arena de campeonato construida con gradas, vigas y bloques cúbicos a varias profundidades.",
		thumbnail: "url('/assets/death-screens/viper-overdrive.png') center / cover",
		accent: "#ff5a6e",
		backgroundLabel: "Arena · caída del piloto",
		showcase: true,
	},
	{
		id: "blackout_protocol",
		name: "Blackout Protocol",
		shortName: "BLACKOUT / PROTOCOL",
		description: "Corredor táctico de cubos iluminados, con perspectiva marcada y formaciones suspendidas.",
		thumbnail: "url('/assets/death-screens/blackout-protocol.png') center / cover",
		accent: "#55f0bb",
		backgroundLabel: "Blackout · expediente orbital",
		showcase: true,
	},
	{
		id: "holo_reconstruction",
		name: "Holo Reconstruction",
		shortName: "HOLO / REBOOT",
		description: "Cúmulos orbitales de cubos en distintos planos, con profundidad y movimiento independiente.",
		thumbnail: "url('/assets/death-screens/holo-reconstruction.png') center / cover",
		accent: "#72e6ff",
		backgroundLabel: "Cámara cuántica · reconstrucción",
		showcase: true,
	},
];

const showcaseOrder: DeathScreenTemplateId[] = ["viper_overdrive", "blackout_protocol", "holo_reconstruction"];
DEATH_SCREEN_TEMPLATES.sort((a, b) => {
	const aIndex = showcaseOrder.indexOf(a.id);
	const bIndex = showcaseOrder.indexOf(b.id);
	return (aIndex < 0 ? showcaseOrder.length : aIndex) - (bIndex < 0 ? showcaseOrder.length : bIndex);
});

function createProfessionalShowcaseTemplate(
	templateId: Extract<DeathScreenTemplateId, "viper_overdrive" | "blackout_protocol" | "holo_reconstruction">,
	current?: Partial<DeathScreenConfig>,
): DeathScreenConfig {
	const definition = DEATH_SCREEN_TEMPLATES.find((template) => template.id === templateId)!;
	const id = `${templateId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
	const isOverdrive = templateId === "viper_overdrive";
	const isBlackout = templateId === "blackout_protocol";
	const isHolo = templateId === "holo_reconstruction";
	const screenTitle = isOverdrive ? "FIN DE TRANSMISIÓN" : isBlackout ? "ELIMINACIÓN CONFIRMADA" : "RECONSTRUCCIÓN INTERRUMPIDA";
	const accent = definition.accent;
	const secondary = isOverdrive ? "#a66cff" : isBlackout ? "#b5ff5c" : "#c99cff";
	const make = (
		suffix: string,
		name: string,
		type: DeathScreenElement["type"],
		x: number,
		y: number,
		width: number,
		height: number,
		content: string,
		style: DeathScreenElement["style"] = {},
		animation: DeathScreenElement["animation"] = { type: "fade", duration: 460, delay: 80, easing: "easeOutCubic" },
		options: Pick<DeathScreenElement, "action" | "isPrimary" | "conditions" | "fallbackContent" | "anchor"> = {},
	): DeathScreenElement => ({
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
	});
	const badgeStyle: DeathScreenElement["style"] = {
		backgroundColor: isBlackout ? "rgba(5, 17, 15, .82)" : "rgba(7, 15, 28, .72)",
		borderColor: `${accent}88`,
		borderWidth: 1,
		borderStyle: "solid",
		borderRadius: 999,
		fontFamily: "'Rajdhani', sans-serif",
		fontSize: 11,
		fontWeight: 800,
		color: accent,
		textAlign: "center",
		letterSpacing: 2.6,
		padding: "7px 14px",
		backdropBlur: 12,
		boxShadow: `0 0 24px ${accent}22`,
	};
	const glassPanel: DeathScreenElement["style"] = {
		backgroundColor: isBlackout ? "rgba(4, 16, 15, .76)" : "rgba(9, 18, 34, .56)",
		borderColor: `${accent}55`,
		borderWidth: 1,
		borderStyle: "solid",
		borderRadius: 10,
		backdropBlur: 14,
		boxShadow: `0 14px 45px rgba(0,0,0,.28), 0 0 28px ${accent}12`,
		fontFamily: "'Rajdhani', sans-serif",
		fontSize: 13,
		fontWeight: 650,
		color: "rgba(235,245,255,.88)",
		textAlign: "center",
		letterSpacing: 1,
		padding: 12,
	};
	const buttonStyle: DeathScreenElement["style"] = {
		backgroundColor: accent,
		borderColor: `${accent}cc`,
		borderWidth: 1,
		borderStyle: "solid",
		borderRadius: 6,
		fontFamily: "'Rajdhani', sans-serif",
		fontSize: 15,
		fontWeight: 900,
		color: isBlackout ? "#07100e" : "#06101c",
		textAlign: "center",
		letterSpacing: 1.6,
		padding: "12px 16px",
		boxShadow: `0 0 32px ${accent}44`,
	};
	const titleStyle: DeathScreenElement["style"] = {
		fontFamily: "'Rajdhani', sans-serif", fontSize: 44, fontWeight: 950, color: "#f5fbff",
		textAlign: "left", textTransform: "uppercase", letterSpacing: 3.6,
		textShadow: `0 0 14px ${accent}88, 0 0 48px ${accent}33`,
	};
	const quietText: DeathScreenElement["style"] = {
		fontFamily: "'Rajdhani', sans-serif", fontSize: 12, fontWeight: 700,
		color: "rgba(224,238,250,.72)", textAlign: "left", letterSpacing: 1.3,
	};
	const action = (suffix: string, label: string, x: number, y: number, width: number): DeathScreenElement => make(
		suffix, "Acción principal de reaparición", "action_button", x, y, width, 7, label,
		buttonStyle, { type: "slide_up", duration: 500, delay: 760, easing: "easeOutCubic" }, { action: "respawn", isPrimary: true },
	);
	const spectate = make("spectate-action", "Acción de espectador", "action_button", 88, 91, 15, 7, "OBSERVAR",
		{ ...buttonStyle, backgroundColor: "rgba(8,18,32,.76)", borderColor: `${secondary}99`, color: "#eaf7ff", fontSize: 12 },
		{ type: "fade", duration: 400, delay: 850, easing: "easeOutCubic" }, { action: "spectate", isPrimary: false, conditions: { states: ["spectator"] } });
	const commonElements: DeathScreenElement[] = isOverdrive ? [
		make("brand", "Señal VIPER", "badge", 7, 8, 27, 5, "VIPER.IO  /  LAST STAND", badgeStyle, { type: "fade", duration: 420, delay: 50 }, { anchor: "top-left" }),
		make("round-tag", "Marcador de ronda", "text", 93, 9, 24, 4, "RANKED · ROUND 07", { ...quietText, color: accent, textAlign: "right", fontSize: 10, letterSpacing: 2 }, { type: "fade", duration: 420, delay: 100 }, { anchor: "top-right" }),
		make("title", "Mensaje de eliminación", "title", 9, 30, 68, 17, "FIN DE\nTRANSMISIÓN", { ...titleStyle, fontSize: 56, lineHeight: .88, letterSpacing: 2.6, whiteSpace: "pre-line" }, { type: "blur_in", duration: 900, delay: 140, easing: "easeOutCubic", intensity: .65 }, { anchor: "center-left" }),
		make("subtitle", "Mensaje de ronda", "subtitle", 10, 46, 53, 5, "TU LEYENDA TERMINA AQUÍ. LA SIGUIENTE RONDA, NO.", quietText, { type: "fade", duration: 480, delay: 280 }, { anchor: "center-left" }),
		make("hero-slash", "Cicatriz de impacto", "shape", 83, 45, 24, 68, "", { backgroundColor: `${accent}1c`, clipPath: "polygon(76% 0,100% 0,24% 100%,0 100%)", boxShadow: `0 0 55px ${accent}33`, opacity: .75 }, { type: "fade", duration: 500, delay: 100 }),
		make("hero-line", "Línea de impacto", "shape", 77, 45, 1, 62, "", { backgroundColor: accent, boxShadow: `0 0 24px ${accent}cc`, opacity: .8, rotation: 18 }, { type: "slide_up", duration: 760, delay: 180 }),
		make("killer-label", "Etiqueta de atacante", "text", 10, 57, 36, 4, "ELIMINADO POR", { ...quietText, color: accent, fontSize: 10, letterSpacing: 2.8 }, { type: "fade", duration: 400, delay: 340 }, { anchor: "center-left" }),
		make("kill-report", "Informe del atacante", "killer_info", 28, 63, 48, 8, "{killer_name}  /  {killer_weapon}", { ...glassPanel, backgroundColor: "rgba(7,10,18,.78)", borderRadius: 2, textAlign: "left", fontSize: 16, letterSpacing: 1.3, padding: 14 }, { type: "slide_up", duration: 560, delay: 390 }, { fallbackContent: "ELIMINADO EN COMBATE", anchor: "center-left" }),
		make("damage-label", "Daño infligido", "text", 10, 73, 18, 4, "DAÑO", { ...quietText, color: "#aab3c4", fontSize: 9, letterSpacing: 2.2 }, { type: "fade", duration: 400, delay: 440 }, { anchor: "center-left" }),
		make("damage", "Valor de daño", "stats", 13, 79, 24, 8, "{damage_taken}", { ...titleStyle, fontSize: 29, color: "#fff", textAlign: "left", letterSpacing: 1 }, { type: "fade", duration: 500, delay: 490 }, { anchor: "center-left" }),
		make("kills-label", "Eliminaciones", "text", 39, 73, 21, 4, "ELIMINACIONES", { ...quietText, color: "#aab3c4", fontSize: 9, letterSpacing: 2 }, { type: "fade", duration: 400, delay: 500 }, { anchor: "center-left" }),
		make("kills", "Cuenta de eliminaciones", "stats", 42, 79, 20, 8, "{kill_count}", { ...titleStyle, fontSize: 29, color: accent, textAlign: "left", letterSpacing: 1 }, { type: "fade", duration: 500, delay: 550 }, { anchor: "center-left" }),
		make("placement", "Posición final", "text", 65, 76, 20, 7, "#12 / 24", { ...titleStyle, fontSize: 22, color: secondary, textAlign: "left", letterSpacing: 1 }, { type: "pop", duration: 440, delay: 600 }, { anchor: "center-left" }),
		make("lives", "Vidas disponibles", "remaining_lives", 89, 64, 19, 6, "{remaining_lives}  LIVES", { ...quietText, color: secondary, textAlign: "center", fontSize: 12, letterSpacing: 1.8 }, { type: "fade", duration: 380, delay: 530 }),
		make("countdown", "Cuenta regresiva de reaparición", "respawn_countdown", 86, 75, 26, 10, "{countdown}", { ...titleStyle, color: accent, textAlign: "center", fontSize: 28, letterSpacing: 0, whiteSpace: "pre-line", textShadow: `0 0 22px ${accent}bb` }, { type: "pop", duration: 480, delay: 620 }, { conditions: { states: ["respawn", "last_life"], requireData: ["countdown"] }, fallbackContent: "LISTO" }),
		make("countdown-label", "Etiqueta de reaparición", "text", 88, 82, 22, 4, "SECONDS TO DROP", { ...quietText, color: "rgba(235,245,255,.65)", textAlign: "center", fontSize: 9, letterSpacing: 2 }, { type: "fade", duration: 360, delay: 680 }),
		make("lives-rail", "Separador de telemetría", "shape", 76, 58, .5, 31, "", { backgroundColor: `${secondary}88`, boxShadow: `0 0 16px ${secondary}66` }, { type: "slide_up", duration: 580, delay: 300 }),
		action("respawn-action", "VOLVER A LA ARENA", 87, 92, 24), spectate,
	] : isBlackout ? [
		make("terminal-frame", "Marco terminal", "shape", 3, 5, 94, 90, "", { backgroundColor: "rgba(2,9,9,.56)", borderColor: `${accent}66`, borderWidth: 1, borderStyle: "solid", borderRadius: 0, boxShadow: `inset 0 0 80px rgba(0,0,0,.65), 0 0 28px ${accent}12` }, { type: "fade", duration: 350, delay: 0 }),
		make("scanlines", "Scanlines tácticas", "effect_overlay", 50, 50, 100, 100, "scanlines", { opacity: 0.13 }, { type: "fade", duration: 300, delay: 0 }),
		make("rail", "Canal de alerta", "shape", 6, 10, .6, 79, "", { backgroundColor: accent, boxShadow: `0 0 18px ${accent}`, opacity: .75 }, { type: "fade", duration: 400, delay: 50 }),
		make("terminal-id", "Identificador de terminal", "text", 11, 10, 45, 4, "BLACKBOX / INCIDENT 077 / LIVE", { ...quietText, color: accent, fontFamily: "'Courier New', monospace", fontSize: 11, letterSpacing: 2 }, { type: "fade", duration: 350, delay: 50 }, { anchor: "center-left" }),
		make("signal", "Estado de señal", "badge", 88, 10, 19, 5, "SIGNAL LOST", { ...badgeStyle, borderRadius: 0, fontFamily: "'Courier New', monospace", fontSize: 10, letterSpacing: 1.4, color: secondary, borderColor: `${secondary}88` }, { type: "fade", duration: 350, delay: 100 }),
		make("title", "Estado del operador", "title", 8, 29, 40, 20, "KIA", { ...titleStyle, fontFamily: "'Courier New', monospace", fontSize: 88, color: accent, textAlign: "left", letterSpacing: -5, textShadow: `0 0 12px ${accent}88` }, { type: "slide_left", duration: 480, delay: 120 }, { anchor: "center-left" }),
		make("subtitle", "Código de estado", "subtitle", 10, 42, 42, 5, "OPERATOR DOWN  //  RECOVERY REQUIRED", { ...quietText, fontFamily: "'Courier New', monospace", color: secondary, fontSize: 10, letterSpacing: 1.3 }, { type: "fade", duration: 400, delay: 180 }, { anchor: "center-left" }),
		make("incident", "Código de incidente", "text", 10, 52, 40, 4, "CAUSE: HOSTILE FIRE  /  ZONE: 03-A", { ...quietText, fontFamily: "'Courier New', monospace", fontSize: 9, color: "rgba(215,230,221,.58)" }, { type: "fade", duration: 350, delay: 250 }, { anchor: "center-left" }),
		make("threat-panel", "Panel de amenaza", "shape", 69, 33, 39, 25, "", { backgroundColor: "rgba(8,24,20,.78)", borderColor: `${accent}55`, borderWidth: 1, borderStyle: "solid", borderRadius: 0, boxShadow: `inset 4px 0 ${accent}55` }, { type: "fade", duration: 350, delay: 120 }),
		make("threat-label", "Etiqueta de amenaza", "text", 72, 25, 27, 4, "THREAT SOURCE", { ...quietText, fontFamily: "'Courier New', monospace", color: accent, fontSize: 10, letterSpacing: 2 }, { type: "fade", duration: 300, delay: 180 }, { anchor: "center-left" }),
		make("kill-report", "Registro del atacante", "killer_info", 71, 35, 35, 7, "{killer_name}", { ...quietText, fontFamily: "'Courier New', monospace", color: "#eafff5", fontSize: 17, fontWeight: 800 }, { type: "slide_up", duration: 420, delay: 260 }, { fallbackContent: "UNKNOWN HOSTILE", anchor: "center-left" }),
		make("weapon", "Arma del atacante", "text", 72, 43, 32, 5, "WEAPON  /  {killer_weapon}", { ...quietText, fontFamily: "'Courier New', monospace", color: secondary, fontSize: 10 }, { type: "fade", duration: 350, delay: 320 }, { anchor: "center-left" }),
		make("time-card", "Tiempo de supervivencia", "shape", 20, 66, 24, 14, "", { backgroundColor: "rgba(4,18,15,.82)", borderColor: `${accent}44`, borderWidth: 1, borderStyle: "solid", borderRadius: 0 }, { type: "fade", duration: 300, delay: 300 }),
		make("time-label", "Etiqueta tiempo", "text", 20, 62, 20, 3, "UPTIME", { ...quietText, fontFamily: "'Courier New', monospace", color: accent, fontSize: 9, textAlign: "center", letterSpacing: 2 }, { type: "fade", duration: 300, delay: 350 }),
		make("time", "Tiempo", "stats", 20, 69, 20, 7, "{time_alive}", { ...titleStyle, fontFamily: "'Courier New', monospace", color: "#eafff5", textAlign: "center", fontSize: 22, letterSpacing: 0 }, { type: "pop", duration: 420, delay: 380 }),
		make("distance-card", "Distancia de combate", "shape", 50, 66, 24, 14, "", { backgroundColor: "rgba(4,18,15,.82)", borderColor: `${secondary}44`, borderWidth: 1, borderStyle: "solid", borderRadius: 0 }, { type: "fade", duration: 300, delay: 360 }),
		make("distance-label", "Etiqueta distancia", "text", 50, 62, 20, 3, "RANGE", { ...quietText, fontFamily: "'Courier New', monospace", color: secondary, fontSize: 9, textAlign: "center", letterSpacing: 2 }, { type: "fade", duration: 300, delay: 410 }),
		make("distance", "Distancia", "stats", 50, 69, 20, 7, "{distance}", { ...titleStyle, fontFamily: "'Courier New', monospace", color: "#eafff5", textAlign: "center", fontSize: 22, letterSpacing: 0 }, { type: "pop", duration: 420, delay: 440 }),
		make("hit-card", "Precisión del impacto", "shape", 80, 66, 24, 14, "", { backgroundColor: "rgba(4,18,15,.82)", borderColor: `${accent}44`, borderWidth: 1, borderStyle: "solid", borderRadius: 0 }, { type: "fade", duration: 300, delay: 420 }),
		make("hit-label", "Etiqueta de impacto", "text", 80, 62, 20, 3, "HEADSHOT", { ...quietText, fontFamily: "'Courier New', monospace", color: accent, fontSize: 9, textAlign: "center", letterSpacing: 2 }, { type: "fade", duration: 300, delay: 470 }),
		make("hit", "Impacto crítico", "stats", 80, 69, 20, 7, "{headshot}", { ...titleStyle, fontFamily: "'Courier New', monospace", color: "#eafff5", textAlign: "center", fontSize: 18, letterSpacing: 0 }, { type: "pop", duration: 420, delay: 500 }),
		make("lives", "Reservas restantes", "remaining_lives", 20, 83, 25, 5, "RESERVE  //  {remaining_lives}", { ...quietText, fontFamily: "'Courier New', monospace", color: secondary, fontSize: 10 }, { type: "fade", duration: 360, delay: 540 }, { anchor: "center-left" }),
		make("countdown", "Reingreso en", "respawn_countdown", 62, 83, 26, 6, "RECONNECT IN {countdown}", { ...quietText, fontFamily: "'Courier New', monospace", color: accent, textAlign: "right", fontSize: 12, letterSpacing: 1.5 }, { type: "pop", duration: 420, delay: 580 }, { conditions: { states: ["respawn", "last_life"], requireData: ["countdown"] }, anchor: "center-right" }),
		make("progress", "Progreso de reconexión", "progress_bar", 50, 89, 76, 1.4, "", { backgroundColor: "rgba(85,240,187,.08)", borderColor: `${accent}66`, borderWidth: 1, borderStyle: "solid", borderRadius: 0, color: accent, boxShadow: `0 0 14px ${accent}44` }, { type: "scale_up", duration: 700, delay: 650 }),
		action("respawn-action", "RETRY CONNECTION", 85, 95, 24), spectate,
	] : [
		make("holo-ring-outer", "Anillo de reconstrucción exterior", "shape", 50, 56, 37, 37, "", { shapeType: "circle", backgroundColor: "rgba(45,203,255,.035)", borderColor: `${accent}55`, borderWidth: 1, borderStyle: "solid", boxShadow: `0 0 34px ${accent}22, inset 0 0 30px ${accent}12` }, { type: "rotate_in", duration: 1000, delay: 100 }),
		make("holo-ring-inner", "Anillo de reconstrucción interior", "shape", 50, 56, 27, 27, "", { shapeType: "circle", backgroundColor: "transparent", borderColor: `${secondary}66`, borderWidth: 1, borderStyle: "dashed", boxShadow: `0 0 24px ${secondary}22` }, { type: "rotate_in", duration: 1300, delay: 200 }),
		make("holo-axis", "Eje de reconstrucción", "shape", 50, 56, .4, 37, "", { backgroundColor: `${accent}55`, boxShadow: `0 0 18px ${accent}88` }, { type: "fade", duration: 600, delay: 200 }),
		make("holo-cross", "Eje holográfico horizontal", "shape", 50, 56, 37, .4, "", { backgroundColor: `${accent}55`, boxShadow: `0 0 18px ${accent}88` }, { type: "fade", duration: 600, delay: 240 }),
		make("brand", "Firma cuántica", "badge", 50, 9, 32, 5, "VIPER QUANTUM  /  REBOOT", { ...badgeStyle, color: accent, borderColor: `${accent}88` }, { type: "fade", duration: 440, delay: 50 }),
		make("title", "Estado de reconstrucción", "title", 50, 23, 76, 12, "RECONSTRUCCIÓN\nINTERRUMPIDA", { ...titleStyle, textAlign: "center", fontSize: 38, lineHeight: .94, letterSpacing: 2.4, whiteSpace: "pre-line", textShadow: `0 0 20px ${accent}88, 0 0 48px ${accent}33` }, { type: "blur_in", duration: 680, delay: 120 }),
		make("subtitle", "Estado de la firma de combate", "subtitle", 50, 33, 60, 4, "TU FIRMA SIGUE ACTIVA EN LA ARENA", { ...quietText, textAlign: "center", color: "rgba(205,236,255,.78)", letterSpacing: 2 }, { type: "fade", duration: 460, delay: 230 }),
		make("score-panel", "Panel de puntuación", "shape", 17, 56, 22, 22, "", { backgroundColor: "rgba(9,25,45,.62)", borderColor: `${accent}55`, borderWidth: 1, borderStyle: "solid", borderRadius: 4, backdropBlur: 12, boxShadow: `0 0 26px ${accent}18` }, { type: "fade", duration: 380, delay: 260 }),
		make("score-label", "Etiqueta de puntuación", "text", 17, 49, 20, 4, "COMBAT DATA", { ...quietText, textAlign: "center", color: accent, fontSize: 9, letterSpacing: 2.2 }, { type: "fade", duration: 360, delay: 300 }),
		make("score", "Puntuación", "stats", 17, 55, 20, 7, "{score}", { ...titleStyle, textAlign: "center", color: "#eafaff", fontSize: 24, letterSpacing: 0 }, { type: "pop", duration: 420, delay: 340 }),
		make("xp", "Experiencia ganada", "text", 17, 63, 20, 4, "XP  +{xp_gained}", { ...quietText, textAlign: "center", color: secondary, fontSize: 11, letterSpacing: 1.5 }, { type: "fade", duration: 400, delay: 400 }),
		make("kill-report", "Origen del daño", "killer_info", 83, 56, 22, 22, "{killer_name}\n{killer_weapon}", { ...quietText, textAlign: "center", fontSize: 11, color: "#f1fbff", backgroundColor: "rgba(9,25,45,.62)", borderColor: `${secondary}55`, borderWidth: 1, borderStyle: "solid", borderRadius: 4, padding: 12, backdropBlur: 12, whiteSpace: "pre-line" }, { type: "slide_up", duration: 480, delay: 340 }, { fallbackContent: "SEÑAL DESCONOCIDA" }),
		make("source-label", "Etiqueta de origen", "text", 83, 49, 20, 4, "SOURCE TRACE", { ...quietText, textAlign: "center", color: secondary, fontSize: 9, letterSpacing: 2.2 }, { type: "fade", duration: 360, delay: 300 }),
		make("core-countdown", "Cuenta de reconstrucción", "respawn_countdown", 50, 55, 28, 8, "{countdown}", { ...titleStyle, textAlign: "center", color: accent, fontSize: 34, letterSpacing: 0, textShadow: `0 0 18px ${accent}bb, 0 0 40px ${accent}55` }, { type: "pop", duration: 520, delay: 420 }, { conditions: { states: ["respawn", "last_life"], requireData: ["countdown"] } }),
		make("core-label", "Etiqueta de reconstrucción", "text", 50, 63, 22, 4, "SYNC IN PROGRESS", { ...quietText, textAlign: "center", color: "rgba(214,245,255,.66)", fontSize: 9, letterSpacing: 2 }, { type: "fade", duration: 360, delay: 500 }),
		make("progress", "Barra de reconstrucción", "progress_bar", 50, 68, 22, 1.4, "", { backgroundColor: "rgba(114,230,255,.1)", borderColor: `${accent}77`, borderWidth: 1, borderStyle: "solid", borderRadius: 999, color: accent, boxShadow: `0 0 16px ${accent}66` }, { type: "scale_up", duration: 720, delay: 540 }),
		make("lives", "Reservas holográficas", "remaining_lives", 50, 77, 30, 5, "RESERVA  /  {remaining_lives} VIDAS", { ...quietText, textAlign: "center", color: secondary, fontSize: 11, letterSpacing: 2 }, { type: "fade", duration: 400, delay: 580 }),
		make("holo-shard-left", "Fragmento holográfico izquierdo", "shape", 8, 55, 6, 12, "", { shapeType: "triangle", backgroundColor: `${accent}22`, borderColor: `${accent}88`, borderWidth: 1, borderStyle: "solid", rotation: -20, boxShadow: `0 0 24px ${accent}33` }, { type: "rotate_in", duration: 900, delay: 250 }),
		make("holo-shard-right", "Fragmento holográfico derecho", "shape", 92, 55, 6, 12, "", { shapeType: "triangle", backgroundColor: `${secondary}22`, borderColor: `${secondary}88`, borderWidth: 1, borderStyle: "solid", rotation: 160, boxShadow: `0 0 24px ${secondary}33` }, { type: "rotate_in", duration: 900, delay: 350 }),
		make("holo-footer", "Estado de enlace", "text", 50, 87, 44, 4, "QUANTUM LINK  /  STABLE · SECTOR 03", { ...quietText, textAlign: "center", color: "rgba(205,236,255,.48)", fontSize: 9, letterSpacing: 1.8 }, { type: "fade", duration: 400, delay: 620 }),
		action("respawn-action", "REINICIAR OPERADOR", 50, 94, 28), spectate,
	];
	const background = {
		type: isBlackout ? "gradient" as const : "viper_cubes" as const,
		color: isBlackout ? "#050a0a" : "#050812",
		gradient: isBlackout ? "linear-gradient(135deg, #07110f, #090d14 64%, #17101e)" : definition.thumbnail,
		imageUrl: isOverdrive
			? "/assets/death-screens/viper-overdrive.png"
			: isBlackout
				? "/assets/death-screens/blackout-protocol.png"
				: "/assets/death-screens/holo-reconstruction.png",
		imageFit: "cover" as const,
		imagePosition: "center",
		overlayColor: "rgba(2, 5, 11, .72)",
		overlayOpacity: isBlackout ? 0.24 : isOverdrive ? 0.18 : 0.12,
		pattern: isBlackout ? "scanlines" as const : "none" as const,
		backdropBlur: 0,
		cubeEnvironment: {
			composition: "standalone" as const,
			backgroundColor: isBlackout ? "#07100e" : isOverdrive ? "#100b16" : "#06121c",
			camera: { position: isBlackout ? [0, 0.7, 9] as [number, number, number] : isHolo ? [0, 0.4, 10] as [number, number, number] : [0, 1.5, 11] as [number, number, number], target: isBlackout ? [0, 0, -7] as [number, number, number] : [0, 0, -4] as [number, number, number], fov: isBlackout ? 58 : 50 },
			lighting: isBlackout
				? { ambient: 0.34, key: "#7effc2", keyIntensity: 2.6, rim: "#c8ff4b", rimIntensity: 3.8 }
				: isHolo
					? { ambient: 0.78, key: "#72e6ff", keyIntensity: 4.2, rim: "#a866ff", rimIntensity: 4.6 }
					: { ambient: 0.55, key: "#ff5a6e", keyIntensity: 4, rim: "#8b58ff", rimIntensity: 4.2 },
			density: isBlackout ? 0.82 : isHolo ? 0.95 : 1.08,
			cubeSize: isBlackout ? 0.34 : isHolo ? 0.28 : 0.42,
			depth: isBlackout ? 58 : isHolo ? 48 : 42,
			layers: isOverdrive ? [
				{ id: `${id}_arena`, name: "Arena de campeonato", layout: "arena" as const, position: [0, 0, -3] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [1, 1, 1] as [number, number, number], count: 180, spacing: 0.9, color: "#302832", secondaryColor: accent, emissive: "#200a17", metalness: 0.82, roughness: 0.22, animation: "none" as const },
				{ id: `${id}_near_cubes`, name: "Bloques de primer plano", layout: "cluster" as const, position: [0, 0, 1] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [1, 1, 1] as [number, number, number], count: 42, spacing: 1.2, color: "#4a2c38", secondaryColor: secondary, emissive: "#240913", metalness: 0.72, roughness: 0.24, animation: "float" as const, animationSpeed: 0.28 },
			] : isBlackout ? [
				{ id: `${id}_corridor`, name: "Corredor de contención", layout: "corridor" as const, position: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [1, 1, 1] as [number, number, number], count: 190, spacing: 0.88, color: "#1b2824", secondaryColor: "#97ff68", emissive: "#071810", metalness: 0.88, roughness: 0.36, animation: "none" as const },
				{ id: `${id}_debris`, name: "Cubos suspendidos", layout: "cluster" as const, position: [0, 0, -4] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [1, 1, 1] as [number, number, number], count: 36, spacing: 1.3, color: "#27342c", secondaryColor: "#c8ff4b", emissive: "#102010", metalness: 0.74, roughness: 0.3, animation: "float" as const, animationSpeed: 0.12 },
			] : [
				{ id: `${id}_orbit_a`, name: "Órbita cercana", layout: "orbit" as const, position: [0, 0, -1] as [number, number, number], rotation: [0.15, 0, 0.2] as [number, number, number], scale: [1, 1, 1] as [number, number, number], count: 72, spacing: 0.82, color: "#164355", secondaryColor: accent, emissive: "#092331", metalness: 0.38, roughness: 0.18, animation: "orbit" as const, animationSpeed: 0.18 },
				{ id: `${id}_orbit_b`, name: "Órbita exterior", layout: "orbit" as const, position: [0, 0, -5] as [number, number, number], rotation: [0.7, 0.4, -0.35] as [number, number, number], scale: [1.3, 1.3, 1.3] as [number, number, number], count: 54, spacing: 1.1, color: "#273b64", secondaryColor: "#c99cff", emissive: "#111536", metalness: 0.4, roughness: 0.16, animation: "orbit" as const, animationSpeed: 0.11 },
				{ id: `${id}_deep_cluster`, name: "Cúmulo distante", layout: "cluster" as const, position: [0, 0, -12] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [1.6, 1.6, 1.6] as [number, number, number], count: 90, spacing: 1.5, color: "#163246", secondaryColor: "#55dfff", emissive: "#082032", metalness: 0.3, roughness: 0.22, animation: "pulse" as const, animationSpeed: 0.32 },
			],
		},
	};
	const secondaryActions = [
		{ id: `${id}_respawn`, label: isOverdrive ? "VOLVER A LA ARENA" : "REINTENTAR", action: "respawn" as const, isPrimary: true },
		{ id: `${id}_spectate`, label: "OBSERVAR", action: "spectate" as const, isPrimary: false },
	];
	return {
		...(current || {} as DeathScreenConfig),
		version: 2,
		templateId,
		enabled: current?.enabled !== false,
		title: screenTitle,
		message: isBlackout ? "Operador desconectado. Protocolo de recuperación iniciado." : "La arena te espera. Reconfigura tu estrategia y vuelve al combate.",
		subtitle: definition.name,
		backgroundColor: "#050812",
		accentColor: accent,
		backgroundImage: undefined,
		background,
		screenBlur: 0,
		buttons: secondaryActions,
		transitions: { duration: 0.55, fadeIn: true, blur: 7, slowMotion: isOverdrive, freezeDuration: isOverdrive ? 0.3 : 0 },
		accessibility: current?.accessibility || { reduceMotion: false, highContrast: false, ariaLive: "polite" },
		animations: { enabled: true, preset: isBlackout ? "arcade" : "cinematic", stagger: 72, duration: isOverdrive ? 920 : 620, easing: "easeOutCubic", exitAnimation: "fade" },
		elements: commonElements,
	};
}

export function createDeathScreenTemplate(
	templateId: DeathScreenTemplateId,
	current?: Partial<DeathScreenConfig>,
): DeathScreenConfig {
	if (templateId === "viper_overdrive" || templateId === "blackout_protocol" || templateId === "holo_reconstruction") {
		return createProfessionalShowcaseTemplate(templateId, current);
	}
	const definition = DEATH_SCREEN_TEMPLATES.find((template) => template.id === templateId) || DEATH_SCREEN_TEMPLATES[0]!;
	const accent = definition.accent;
	const id = `${templateId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
	const make = (
		suffix: string,
		name: string,
		type: DeathScreenElement["type"],
		x: number,
		y: number,
		width: number,
		height: number,
		content: string,
		style: DeathScreenElement["style"],
		animation?: DeathScreenElement["animation"],
	): DeathScreenElement => ({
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
			action: type === "action_button" ? "respawn" : undefined,
			isPrimary: type === "action_button",
			animation,
		});

	const isNeon = templateId === "viper_neon";
	const isHolographic = templateId === "holographic";
	const isTerminal = templateId === "glitch_terminal";
	const isMinimal = templateId === "minimal_competitive";
	const isDark = templateId === "dark_soul";
	const background = isNeon || isHolographic
		? {
				type: "viper_cubes" as const,
				color: "#050812",
				gradient: definition.thumbnail,
				overlayColor: isHolographic ? "rgba(3, 12, 28, 0.42)" : "rgba(3, 8, 18, 0.52)",
				overlayOpacity: isHolographic ? 0.52 : 0.58,
				backdropBlur: 0,
				cubePrimaryColor: isHolographic ? "#73e8ff" : "#16d9ff",
				cubeSecondaryColor: isHolographic ? "#bd8cff" : "#a34dff",
				cubeIntensity: isHolographic ? 0.52 : 0.66,
				cubeSpeed: isHolographic ? 0.45 : 0.62,
				cubeScale: isHolographic ? 1.05 : 1,
			}
		: {
				type: "gradient" as const,
				color: "#080a0f",
				gradient: definition.thumbnail,
				overlayColor: isDark ? "rgba(9, 2, 5, 0.5)" : "rgba(3, 6, 11, 0.42)",
				overlayOpacity: 0.55,
				pattern: isTerminal ? "scanlines" as const : isMinimal ? "none" as const : "vignette" as const,
				vignette: isMinimal ? 28 : 68,
				backdropBlur: 0,
			};

	const title = isNeon ? "SEÑAL PERDIDA"
		: isMinimal ? "ELIMINADO"
			: isTerminal ? "CONEXIÓN TERMINADA"
				: isDark ? "HAS PERECIDO"
					: isHolographic ? "OPERADOR FUERA DE LÍNEA"
						: "HAS CAÍDO EN COMBATE";
	const animation = isMinimal ? "fade" : isDark ? "blur_in" : isTerminal ? "slide_left" : isNeon ? "scale_up" : "fade";
	const duration = isMinimal ? 260 : isDark ? 1050 : isTerminal ? 340 : isNeon ? 520 : 780;
	const textColor = isMinimal ? "#f5f8fb" : isDark ? "#f0dedb" : "#f5f8ff";
	const fontFamily = isDark || templateId === "cinematic_defeat" ? "'Rajdhani', sans-serif" : "'Rajdhani', sans-serif";
	const panelStyle = isHolographic
		? { backgroundColor: "rgba(74, 204, 255, 0.1)", borderColor: "rgba(112, 227, 255, 0.5)", borderWidth: 1, borderStyle: "solid" as const, borderRadius: 4, backdropBlur: 10 }
		: isMinimal
			? { backgroundColor: "rgba(8, 13, 18, 0.68)", borderColor: "rgba(255,255,255,0.15)", borderWidth: 1, borderStyle: "solid" as const, borderRadius: 3 }
			: { backgroundColor: "rgba(7, 10, 16, 0.58)", borderColor: `${accent}66`, borderWidth: 1, borderStyle: "solid" as const, borderRadius: 3 };

	const elements: DeathScreenElement[] = [
		make("eyebrow", "Estado de la partida", "badge", 50, 32, 24, 4, isTerminal ? "// SIGNAL_LOST" : isNeon ? "VIPER.IO  /  ELIMINADO" : isDark ? "FIN DE LA PARTIDA" : "ESTADO  /  ELIMINADO", {
			...panelStyle,
			fontFamily,
			fontSize: isMinimal ? 11 : 12,
			fontWeight: 700,
			color: accent,
			textAlign: "center",
			letterSpacing: isTerminal ? 2 : 3,
			padding: 8,
		}, { type: "fade", duration: Math.max(220, duration - 180), delay: 20, easing: "easeOutCubic" }),
		make("title", "Título principal", "title", 50, 43, isMinimal ? 62 : 76, isMinimal ? 10 : 13, title, {
			fontFamily,
			fontSize: isMinimal ? 38 : isDark ? 42 : 36,
			fontWeight: 900,
			color: textColor,
			textAlign: "center",
			textTransform: "uppercase",
			letterSpacing: isMinimal ? 3 : isTerminal ? 2 : 5,
			textShadow: isTerminal ? `2px 0 ${accent}, -2px 0 #4cecff` : `0 0 22px ${accent}77`,
		}, { type: animation as NonNullable<DeathScreenElement["animation"]>["type"], duration, delay: 120, easing: isDark ? "easeOutCubic" : "easeOutBack", intensity: 0.75 }),
		make("divider", "Línea de acento", "divider", 50, 53, isMinimal ? 22 : 35, 1, "", {
			gradient: `linear-gradient(90deg, transparent, ${accent}, transparent)`,
		}, { type: "fade", duration: 360, delay: 220, easing: "easeOutCubic" }),
		make("context", "Causa de muerte", "text", 50, 59, 54, 6, isMinimal ? "{cause} · POR {killer_name}" : "{cause}  /  {details}", {
			fontFamily,
			fontSize: isMinimal ? 13 : 15,
			fontWeight: 600,
			color: isDark ? "#c8a8a5" : "rgba(228, 239, 248, 0.84)",
			textAlign: "center",
			letterSpacing: 1,
		}, { type: "fade", duration: 440, delay: 320, easing: "easeOutCubic" }),
		make("respawn", "Botón de reaparecer", "action_button", 50, 73, 27, 7, isMinimal ? "REAPARECER" : "VOLVER A LA PARTIDA", {
			fontFamily,
			fontSize: 14,
			fontWeight: 800,
			color: "#ffffff",
			textAlign: "center",
			letterSpacing: 1,
			backgroundColor: accent,
			borderColor: `${accent}cc`,
			borderStyle: "solid",
			borderWidth: 1,
			borderRadius: 3,
			boxShadow: `0 0 24px ${accent}44`,
		}, { type: "slide_up", duration: 430, delay: 440, easing: "easeOutCubic" }),
	];

	return {
		...(current || {} as DeathScreenConfig),
		version: 2,
		templateId,
		enabled: current?.enabled !== false,
		title,
		message: isMinimal ? "El combate continúa." : "Tu siguiente ronda empieza cuando vuelvas.",
		subtitle: definition.name,
		backgroundColor: "#080a0f",
		accentColor: accent,
		backgroundImage: undefined,
		background,
		screenBlur: 0,
		buttons: [{ id: `${id}_action`, label: "VOLVER A LA PARTIDA", action: "respawn", isPrimary: true }],
		transitions: { duration: 0.3, fadeIn: true, blur: 0, slowMotion: false, freezeDuration: 0 },
		accessibility: current?.accessibility || { reduceMotion: false, highContrast: false, ariaLive: "polite" },
		animations: {
			enabled: true,
			preset: isDark ? "dramatic" : isTerminal ? "arcade" : isMinimal ? "speed" : "cinematic",
			stagger: isMinimal ? 18 : isDark ? 90 : 45,
			duration,
			easing: isDark ? "easeOutCubic" : "easeOutCubic",
			exitAnimation: "fade",
		},
		elements,
	};
}
