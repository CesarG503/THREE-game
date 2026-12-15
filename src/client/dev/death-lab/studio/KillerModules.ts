/**
 * KillerModules — modules that point at the real shooter, in the real map:
 *
 * - cam_face_killer: from behind the body, the camera turns toward whoever
 *   killed you and slowly pushes in on them (zooming the field of view).
 * - fx_shot_trace: a tracer drawn from the shooter to your body.
 * - hud_killer_marker: a marker floating over the shooter with name, weapon
 *   and live distance; pinned to the screen edge when they are off-screen.
 *
 * They read `stage.killerPosition()`, which is live (the shooter keeps
 * moving) and null until the kill is verified, or when nobody killed you.
 * Without it the camera orbits the body and the tracer / marker stay hidden,
 * so the same experience works for falls, hazards and self-kills.
 */

import * as THREE from "three";
import type { DeathModule } from "./ModuleRegistry";
import type { DeathStage } from "./DeathStage";
import { applyTrackKeyframes, el, numParam, resolveDuration, spawnOwned } from "./ModuleHelpers";
import { cameraKeyframes, placeCamera } from "./CameraHelpers";
import { realTimeTicks, trackWindow } from "./Modules3D";
import { sanitizeColor, sanitizeText } from "../../../utils/sanitize";

const DEG = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);
/** Shooters farther than this are treated as unknown (bad data, other side of the map). */
const MAX_KILLER_DISTANCE = 600;
/** Where the camera looks on the body / on the shooter, above their feet. */
const BODY_CHEST = 1.0;
const KILLER_HEAD = 1.5;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const num = (params: Record<string, unknown>, name: string, fallback: number, min: number, max: number) => clamp(numParam(params, name, fallback), min, max);
const bool = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** The shooter's feet copied into `out`, or null when unknown or implausible. */
export function readKiller(stage: DeathStage, out: THREE.Vector3): THREE.Vector3 | null {
	const p = stage.killerPosition?.();
	if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) return null;
	if (p.distanceTo(stage.anchor) > MAX_KILLER_DISTANCE) return null;
	return out.copy(p);
}

// ---------------------------------------------------------------------------
// cam_face_killer
// ---------------------------------------------------------------------------

export const CamFaceKillerModule: DeathModule = {
	id: "cam_face_killer",
	name: "Cámara al tirador",
	category: "camera",
	description: "La cámara se pone detrás de tu cuerpo, gira hacia quien te eliminó (su posición real en el mapa) y se acerca a él. Sin tirador, orbita el cuerpo.",
	defaultParams: {
		back: 2.6,
		height: 1.7,
		side: 0.8,
		turnMs: 900,
		push: 0.35,
		pushMs: 2500,
		stopShort: 5,
		fovStart: 60,
		fovEnd: 38,
		orbitSpeed: 14,
	},
	paramSchema: [
		{ name: "back", label: "Detrás del cuerpo (m)", type: "number", min: 0.5, max: 8, step: 0.1, default: 2.6, group: "Encuadre" },
		{ name: "height", label: "Altura (m)", type: "number", min: 0.3, max: 6, step: 0.1, default: 1.7, group: "Encuadre" },
		{ name: "side", label: "Al hombro (m)", type: "number", min: -3, max: 3, step: 0.1, default: 0.8, group: "Encuadre" },
		{ name: "turnMs", label: "Giro (ms)", type: "number", min: 100, max: 4000, step: 50, default: 900, group: "Movimiento" },
		{ name: "push", label: "Avance hacia el tirador (0-1)", type: "number", min: 0, max: 0.9, step: 0.05, default: 0.35, group: "Movimiento" },
		{ name: "pushMs", label: "Tiempo de avance (ms)", type: "number", min: 0, max: 20000, step: 100, default: 2500, group: "Movimiento" },
		{ name: "stopShort", label: "Para antes del tirador (m)", type: "number", min: 1, max: 30, step: 0.5, default: 5, group: "Movimiento" },
		{ name: "fovStart", label: "Campo de visión al girar (°)", type: "number", min: 20, max: 90, step: 1, default: 60, group: "Zoom" },
		{ name: "fovEnd", label: "Campo de visión final (°)", type: "number", min: 15, max: 90, step: 1, default: 38, group: "Zoom" },
		{ name: "orbitSpeed", label: "Órbita sin tirador (°/s)", type: "number", min: 0, max: 90, step: 1, default: 14, group: "Sin tirador" },
	],
	apply(ctx, params, keyframes, offset, duration) {
		const stage = ctx.scene;
		const camera = stage.camera;
		const dur = resolveDuration(params, duration, 4000);
		const back = num(params, "back", 2.6, 0.5, 8);
		const height = num(params, "height", 1.7, 0.3, 6);
		const side = num(params, "side", 0.8, -3, 3);
		const turnMs = num(params, "turnMs", 900, 100, 4000);
		const push = num(params, "push", 0.35, 0, 0.9);
		const pushMs = num(params, "pushMs", 2500, 0, 20000);
		const stopShort = num(params, "stopShort", 5, 1, 30);
		const fovStart = num(params, "fovStart", 60, 20, 90);
		const fovEnd = num(params, "fovEnd", 38, 15, 90);
		const orbitSpeed = num(params, "orbitSpeed", 14, 0, 90) * DEG;

		const body = new THREE.Vector3();
		const killer = new THREE.Vector3();
		const dir = new THREE.Vector3();
		const right = new THREE.Vector3();
		const desired = new THREE.Vector3();
		const look = new THREE.Vector3();
		// Pose the current shot blends from; reset when the shooter appears mid-track.
		const fromPos = new THREE.Vector3();
		const fromLook = new THREE.Vector3();
		let fromFov = camera.fov;
		let since = 0;
		let mode: "none" | "orbit" | "killer" = "none";
		let orbitAngle = 0;

		const restart = (next: "orbit" | "killer", ms: number) => {
			mode = next;
			since = ms;
			fromPos.copy(camera.position);
			fromLook.copy(stage.cameraTarget);
			fromFov = camera.fov;
			const off = camera.position.clone().sub(stage.anchor);
			orbitAngle = Math.atan2(off.x, off.z);
		};

		trackWindow(ctx, offset, dur, {
			update: (t) => {
				const ms = t * dur;
				body.copy(stage.anchor).addScaledVector(UP, BODY_CHEST);
				const k = readKiller(stage, killer);
				if (k && mode !== "killer") restart("killer", ms);
				else if (!k && mode !== "orbit") restart("orbit", ms);
				const turn = easeInOutCubic(clamp((ms - since) / turnMs, 0, 1));
				let fov: number;

				if (k) {
					k.addScaledVector(UP, KILLER_HEAD);
					dir.copy(k).sub(body).setY(0);
					if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1);
					dir.normalize();
					right.crossVectors(dir, UP).normalize();
					const dist = Math.hypot(k.x - body.x, k.z - body.z);
					const travel = pushMs > 0 ? easeOutCubic(clamp((ms - since - turnMs) / pushMs, 0, 1)) : 1;
					const advance = Math.min(dist * push, Math.max(0, dist - stopShort)) * travel;
					desired.copy(body).addScaledVector(dir, advance - back).addScaledVector(right, side);
					desired.y = stage.anchor.y + height;
					look.copy(k);
					fov = turn < 1 ? lerp(fromFov, fovStart, turn) : lerp(fovStart, fovEnd, travel);
				} else {
					const angle = orbitAngle + (orbitSpeed * (ms - since)) / 1000;
					const r = back * 1.4;
					desired.set(body.x + Math.sin(angle) * r, stage.anchor.y + height, body.z + Math.cos(angle) * r);
					look.copy(body);
					fov = lerp(fromFov, fovStart, turn);
				}

				desired.lerpVectors(fromPos, desired, turn);
				look.lerpVectors(fromLook, look, turn);
				// Walls are measured from the body, not from the far-away shooter.
				stage.cameraTarget.copy(body);
				placeCamera(stage, desired.x, desired.y, desired.z);
				stage.cameraTarget.copy(look);
				if (Math.abs(camera.fov - fov) > 1e-3) {
					camera.fov = fov;
					camera.updateProjectionMatrix();
				}
				camera.lookAt(look);
			},
		});
		cameraKeyframes(ctx, keyframes, offset);
	},
};

// ---------------------------------------------------------------------------
// fx_shot_trace
// ---------------------------------------------------------------------------

export const FxShotTraceModule: DeathModule = {
	id: "fx_shot_trace",
	name: "Línea del disparo",
	category: "effect",
	description: "Un trazo de luz que va desde el tirador real hasta tu cuerpo: de dónde vino el disparo. Sin tirador no se dibuja.",
	defaultParams: {
		color: "#08d9ff",
		core: "#ffffff",
		width: 0.05,
		drawMs: 420,
		fadeOut: true,
		muzzleHeight: 1.4,
		impactHeight: 1.0,
	},
	paramSchema: [
		{ name: "color", label: "Color", type: "color", default: "#08d9ff", group: "Color" },
		{ name: "core", label: "Color del centro", type: "color", default: "#ffffff", group: "Color" },
		{ name: "width", label: "Grosor (m)", type: "number", min: 0.01, max: 0.4, step: 0.01, default: 0.05, group: "Forma" },
		{ name: "drawMs", label: "Tiempo de trazo (ms)", type: "number", min: 0, max: 3000, step: 10, default: 420, group: "Forma" },
		{ name: "fadeOut", label: "Desvanecer al final", type: "boolean", default: true, group: "Forma" },
		{ name: "muzzleHeight", label: "Altura del arma (m)", type: "number", min: 0, max: 3, step: 0.05, default: 1.4, group: "Forma" },
		{ name: "impactHeight", label: "Altura del impacto (m)", type: "number", min: 0, max: 3, step: 0.05, default: 1.0, group: "Forma" },
	],
	apply(ctx, params, keyframes, offset, duration) {
		const stage = ctx.scene;
		const dur = resolveDuration(params, duration, 2500);
		const color = sanitizeColor(params.color, "#08d9ff");
		const coreColor = sanitizeColor(params.core, "#ffffff");
		const width = num(params, "width", 0.05, 0.01, 0.4);
		const drawMs = num(params, "drawMs", 420, 0, 3000);
		const fadeOut = bool(params.fadeOut, true);
		const muzzleH = num(params, "muzzleHeight", 1.4, 0, 3);
		const impactH = num(params, "impactHeight", 1.0, 0, 3);

		const mat = (c: string, opacity: number) =>
			new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
		const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).translate(0, 0.5, 0); // base at the shooter
		const glowMat = mat(color, 0.45);
		const coreMat = mat(coreColor, 0.95);
		const glow = new THREE.Mesh(beamGeo, glowMat);
		const core = new THREE.Mesh(beamGeo, coreMat);
		const flashMat = mat(color, 0.9);
		const flash = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), flashMat);
		const ringMat = mat(color, 0.8);
		const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.85, 40), ringMat);
		ringMat.side = THREE.DoubleSide;
		const group = new THREE.Group();
		group.name = "death-shot-trace";
		const beam = new THREE.Group();
		beam.add(glow, core);
		group.add(beam, flash, ring);
		group.visible = false;
		group.traverse((o) => {
			o.raycast = () => {};
			o.frustumCulled = false;
		});
		const cleanup = spawnOwned(ctx, group);

		const from = new THREE.Vector3();
		const to = new THREE.Vector3();
		const dir = new THREE.Vector3();
		let started = -1;
		trackWindow(ctx, offset, dur, {
			update: (t) => {
				const ms = t * dur;
				if (started < 0) {
					// Snapshot where the shot came from, as soon as the shooter is known.
					if (!readKiller(stage, from)) return;
					from.addScaledVector(UP, muzzleH);
					to.copy(stage.anchor).addScaledVector(UP, impactH);
					dir.copy(to).sub(from);
					if (dir.lengthSq() < 0.25) return;
					started = ms;
					beam.position.copy(from);
					beam.quaternion.setFromUnitVectors(UP, dir.clone().normalize());
					flash.position.copy(from);
					ring.position.copy(to);
					ring.lookAt(from);
					group.visible = true;
				}
				const local = ms - started;
				const draw = drawMs > 0 ? easeOutCubic(clamp(local / drawMs, 0, 1)) : 1;
				const len = dir.length() * draw;
				glow.scale.set(width * 3, len, width * 3);
				core.scale.set(width, len, width);
				const fade = fadeOut ? 1 - clamp((ms - dur * 0.65) / (dur * 0.35), 0, 1) : 1;
				glowMat.opacity = 0.45 * fade;
				coreMat.opacity = 0.95 * fade;
				const pulse = clamp(local / 260, 0, 1);
				flash.scale.setScalar(0.05 + 0.3 * (1 - pulse));
				flashMat.opacity = 0.9 * (1 - pulse) * fade;
				const hit = draw >= 1 ? clamp((local - drawMs) / 500, 0, 1) : 0;
				ring.scale.setScalar(0.2 + hit * 0.8);
				ringMat.opacity = draw >= 1 ? 0.8 * (1 - hit) * fade : 0;
			},
			complete: () => {
				if (fadeOut) group.visible = false;
			},
		});
		applyTrackKeyframes(ctx, { object: group }, keyframes, offset);
		return cleanup;
	},
};

// ---------------------------------------------------------------------------
// hud_killer_marker
// ---------------------------------------------------------------------------

export const HudKillerMarkerModule: DeathModule = {
	id: "hud_killer_marker",
	name: "Marca del tirador",
	category: "hud",
	description: "Marca sobre el tirador real: su nombre, el arma y la distancia en directo. Si está fuera de la pantalla, una flecha en el borde indica hacia dónde está.",
	defaultParams: {
		color: "#08d9ff",
		label: "TE ELIMINÓ",
		showWeapon: true,
		showDistance: true,
		height: 2.3,
		scale: 1,
	},
	paramSchema: [
		{ name: "color", label: "Color", type: "color", default: "#08d9ff", group: "Color" },
		{ name: "label", label: "Texto superior", type: "string", default: "TE ELIMINÓ", group: "Contenido" },
		{ name: "showWeapon", label: "Mostrar arma", type: "boolean", default: true, group: "Contenido" },
		{ name: "showDistance", label: "Mostrar distancia", type: "boolean", default: true, group: "Contenido" },
		{ name: "height", label: "Altura sobre el tirador (m)", type: "number", min: 0, max: 6, step: 0.1, default: 2.3, group: "Posición" },
		{ name: "scale", label: "Tamaño", type: "number", min: 0.5, max: 2.5, step: 0.05, default: 1, group: "Posición" },
	],
	apply(ctx, params, keyframes, offset, duration) {
		const stage = ctx.scene;
		const dur = resolveDuration(params, duration, 4000);
		const color = sanitizeColor(params.color, "#08d9ff");
		const label = sanitizeText(params.label, 24, "");
		const showWeapon = bool(params.showWeapon, true);
		const showDistance = bool(params.showDistance, true);
		const height = num(params, "height", 2.3, 0, 6);
		const scale = num(params, "scale", 1, 0.5, 2.5);

		const font = "font-family:'Rajdhani', 'Segoe UI', sans-serif;";
		const top = el("div", `${font} font-size:11px; font-weight:800; letter-spacing:3px; color:${color}; text-shadow:0 0 8px ${color}88;`, label);
		const name = el("div", `${font} font-size:20px; font-weight:900; letter-spacing:1px; color:#fff; text-shadow:0 2px 6px #000c; white-space:nowrap;`);
		const sub = el("div", `${font} font-size:13px; font-weight:700; color:#cbd5e1; text-shadow:0 1px 4px #000c; white-space:nowrap;`);
		const card = el("div", `display:flex; flex-direction:column; align-items:center; gap:1px; padding:6px 12px; background:rgba(6,10,20,.72); border:1px solid ${color}aa; border-radius:6px; box-shadow:0 0 18px ${color}44;`, undefined, [top, name, sub]);
		const pin = el("div", `width:14px; height:14px; margin-top:6px; background:${color}; transform:rotate(45deg); box-shadow:0 0 12px ${color};`);
		const arrow = el("div", `position:absolute; left:50%; top:50%; width:0; height:0; border-left:12px solid transparent; border-right:12px solid transparent; border-bottom:20px solid ${color}; filter:drop-shadow(0 0 6px ${color}); display:none;`);
		const body = el("div", "display:flex; flex-direction:column; align-items:center;", undefined, [card, pin]);
		const root = el("div", `position:absolute; left:0; top:0; pointer-events:none; z-index:30; visibility:hidden; will-change:transform;`, undefined, [body, arrow]);
		root.className = "studio-hud-element";
		ctx.container.appendChild(root);
		if (!label) top.style.display = "none";

		const killer = new THREE.Vector3();
		const point = new THREE.Vector3();
		let active = false;
		let shownName = "";
		let shownSub = "";
		const margin = 70;

		const place = () => {
			const k = active ? readKiller(stage, killer) : null;
			if (!k) {
				root.style.visibility = "hidden";
				return;
			}
			const nameText = sanitizeText(ctx.scenario?.killerName, 24, "TIRADOR").toUpperCase();
			const parts: string[] = [];
			const weapon = sanitizeText(ctx.scenario?.weaponName ?? ctx.scenario?.weapon, 32, "");
			if (showWeapon && weapon) parts.push(weapon);
			if (showDistance) parts.push(`${Math.round(k.distanceTo(stage.anchor))} m`);
			const subText = parts.join(" · ");
			if (nameText !== shownName) name.textContent = shownName = nameText;
			if (subText !== shownSub) {
				sub.textContent = shownSub = subText;
				sub.style.display = subText ? "" : "none";
			}

			const rect = ctx.container.getBoundingClientRect();
			const w = rect.width || window.innerWidth;
			const h = rect.height || window.innerHeight;
			point.copy(k).addScaledVector(UP, height).project(stage.camera);
			const behind = point.z > 1;
			let x = (point.x * 0.5 + 0.5) * w;
			let y = (-point.y * 0.5 + 0.5) * h;
			if (behind) {
				x = w - x;
				y = h - y;
			}
			const off = behind || x < margin || x > w - margin || y < margin || y > h - margin;
			if (off) {
				// Pin to the screen edge along the direction of the shooter.
				const cx = w / 2;
				const cy = h / 2;
				let dx = x - cx;
				let dy = y - cy;
				if (behind && Math.abs(dy) < 1) dy = h; // straight behind: point down
				const s = Math.min((cx - margin) / Math.max(1e-3, Math.abs(dx)), (cy - margin) / Math.max(1e-3, Math.abs(dy)));
				x = cx + dx * s;
				y = cy + dy * s;
				arrow.style.display = "block";
				arrow.style.transform = `translate(-50%, -50%) rotate(${Math.atan2(dy, dx) / DEG + 90}deg) translateY(-34px)`;
				body.style.transform = "translate(-50%, -50%) scale(0.8)";
			} else {
				arrow.style.display = "none";
				body.style.transform = "translate(-50%, -100%)";
			}
			root.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${scale})`;
			root.style.visibility = "visible";
		};

		const stop = realTimeTicks(ctx, offset, dur, place);
		trackWindow(ctx, offset, dur, {
			begin: () => {
				active = true;
				place();
			},
			complete: () => {
				active = false;
				root.style.visibility = "hidden";
			},
		});
		applyTrackKeyframes(ctx, { hud: card }, keyframes, offset);
		return () => {
			stop();
			root.remove();
		};
	},
};

export const KILLER_MODULES: readonly DeathModule[] = [CamFaceKillerModule, FxShotTraceModule, HudKillerMarkerModule];
