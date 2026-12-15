/**
 * MapLandscape — a generated 3D landscape around a map (`environmentConfig.landscape3d`).
 *
 * Two modes, chosen per map:
 * - "horizon": the landscape follows the camera on the ground plane, so it is
 *   always at the same distance — a 3D horizon that never gets closer.
 * - "fixed": anchored at the map centre; walking toward it gives real parallax.
 *
 * Either way it is scaled to fit inside the camera's far plane, ignores fog
 * (landscape materials have fog off), casts no shadows and cannot be picked
 * by raycasts, so it never interferes with the editor or gameplay.
 */

import * as THREE from "three";
import { buildLandscape, LANDSCAPE_KINDS, type LandscapeResult } from "./Landscape";

export type MapLandscapeMode = "horizon" | "fixed";

export interface MapLandscapeConfig {
	kind: string;
	seed: number;
	mode: MapLandscapeMode;
	/** Outer radius in metres. */
	radius: number;
	/** Clear radius around the centre (the playfield in "fixed" mode). */
	innerRadius: number;
	height: number;
	density: number;
	/** Empty string = the landscape's own colours. */
	color: string;
	accent: string;
	glow: number;
	detail: "low" | "medium" | "high";
	/** Vertical shift in metres (e.g. sink it under a raised map). */
	offsetY: number;
}

export const DEFAULT_MAP_LANDSCAPE: MapLandscapeConfig = {
	kind: "mountains",
	seed: 7,
	mode: "horizon",
	radius: 420,
	innerRadius: 170,
	height: 1.6,
	density: 1,
	color: "",
	accent: "",
	glow: 1,
	detail: "medium",
	offsetY: -0.5,
};

const HEX = /^#[0-9a-f]{6}$/i;
const clampNum = (v: unknown, min: number, max: number, fallback: number) =>
	typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const colorOrEmpty = (v: unknown) => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : "");

/** Saved map data → a safe config, or null when the map has no 3D landscape. */
export function normalizeMapLandscape(raw: unknown): MapLandscapeConfig | null {
	if (!raw || typeof raw !== "object") return null;
	const o = raw as Partial<MapLandscapeConfig>;
	if (!LANDSCAPE_KINDS.some((k) => k.id === o.kind)) return null;
	const d = DEFAULT_MAP_LANDSCAPE;
	const radius = clampNum(o.radius, 60, 900, d.radius);
	return {
		kind: o.kind as string,
		seed: Math.round(clampNum(o.seed, 1, 99999, d.seed)),
		mode: o.mode === "fixed" ? "fixed" : "horizon",
		radius,
		innerRadius: clampNum(o.innerRadius, 10, radius * 0.9, Math.min(d.innerRadius, radius * 0.6)),
		height: clampNum(o.height, 0.2, 4, d.height),
		density: clampNum(o.density, 0.1, 2, d.density),
		color: colorOrEmpty(o.color),
		accent: colorOrEmpty(o.accent),
		glow: clampNum(o.glow, 0, 2, d.glow),
		detail: o.detail === "low" || o.detail === "high" ? o.detail : "medium",
		offsetY: clampNum(o.offsetY, -100, 100, d.offsetY),
	};
}

const noRaycast = () => {};

/** Owns the landscape shown in a scene; rebuilds only when the config changes. */
export class MapLandscapeLayer {
	private result: LandscapeResult | null = null;
	private config: MapLandscapeConfig | null = null;
	private signature = "";

	constructor(private readonly scene: THREE.Object3D) {}

	get active(): MapLandscapeConfig | null {
		return this.config;
	}

	/** Shows `raw` (normalized here); null or invalid removes the landscape. */
	apply(raw: unknown): void {
		const config = normalizeMapLandscape(raw);
		const signature = config ? JSON.stringify(config) : "";
		if (signature === this.signature) return;
		this.clear();
		this.signature = signature;
		this.config = config;
		if (!config) return;
		const result = buildLandscape({
			kind: config.kind,
			seed: config.seed,
			radius: config.radius,
			innerRadius: config.innerRadius,
			height: config.height,
			density: config.density,
			detail: config.detail,
			glow: config.glow,
			...(config.color ? { color: config.color } : {}),
			...(config.accent ? { accent: config.accent } : {}),
		});
		result.group.name = "mapLandscape3d";
		result.group.traverse((o) => {
			o.raycast = noRaycast;
			o.castShadow = false;
			o.receiveShadow = false;
		});
		this.result = result;
		this.scene.add(result.group);
	}

	/** Per frame: follows the camera (horizon mode) and fits the far plane. */
	update(camera: THREE.PerspectiveCamera, hidden: boolean): void {
		const group = this.result?.group;
		const config = this.config;
		if (!group || !config) return;
		group.visible = !hidden;
		if (hidden) return;
		const scale = Math.min(1, (camera.far * 0.85) / config.radius);
		group.scale.setScalar(scale);
		if (config.mode === "horizon") group.position.set(camera.position.x, config.offsetY, camera.position.z);
		else group.position.set(0, config.offsetY, 0);
	}

	private clear(): void {
		if (this.result) {
			this.result.group.removeFromParent();
			this.result.dispose();
		}
		this.result = null;
		this.config = null;
		this.signature = "";
	}

	dispose(): void {
		this.clear();
	}
}
