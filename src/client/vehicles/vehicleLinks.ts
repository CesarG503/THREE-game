import * as THREE from "three";
import { VEHICLE_FAMILIES, type VehicleDefinition, type VehicleLink, type VehicleLinkSource } from "../../../server/shared/vehicleContract";

export type LinkValues = Partial<Record<VehicleLinkSource, number>>;
export interface VehicleLinkState { values: LinkValues; ranges?: Partial<Record<VehicleLinkSource, readonly [number, number]>> }
export interface LinkSource { id: VehicleLinkSource; name: string; min: number; max: number; estimated?: true }
export interface LinkBinding { link: VehicleLink; pivot: THREE.Group; base: THREE.Vector3; last?: number; glow?: { material: any; color?: THREE.Color; emissive?: THREE.Color }[]; glowMeshes?: { mesh: THREE.Mesh; material: THREE.Material | THREE.Material[] }[] }
export interface LinkLamp { mesh: THREE.Mesh; levels: readonly (THREE.Material | THREE.Material[])[] }
export type LinkControls = Partial<Record<"throttle" | "brake" | "handbrake" | "turbo" | "lights" | "engine" | "revs", number>>;
export function validLinkControls(value: any): boolean {
	return value === undefined || !!value && typeof value === "object" && !Array.isArray(value) &&
		(["throttle", "brake", "handbrake", "turbo", "lights", "engine", "revs"] as const).every(key => value[key] === undefined || typeof value[key] === "number" && Number.isFinite(value[key]) && value[key] >= (key === "throttle" ? -1 : 0) && value[key] <= 1);
}

/** Only sources backed by this vehicle are offered; revs are an audible estimate. */
export function linkSources(definition: VehicleDefinition, logic: Record<string, any>): LinkSource[] {
	const max = (value: unknown, fallback: number) => typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
	const sources: LinkSource[] = [
		{ id: "steering", name: "Dirección", min: -1, max: 1 }, { id: "throttle", name: "Acelerador", min: -1, max: 1 },
		{ id: "brake", name: "Freno", min: 0, max: 1 },
		{ id: "speed", name: "Velocidad", min: 0, max: max(logic.maxSpeed, 22) }, { id: "revs", ...(logic.gearbox && typeof logic.gearbox === "object" ? { name: "Revoluciones" } : { name: "Revoluciones (estimadas)", estimated: true }), min: 0, max: 1 },
		{ id: "fuel", name: "Combustible", min: 0, max: max(logic.maxConsumableUse, 60) },
		{ id: "heading", name: "Rumbo", min: -180, max: 180 }, { id: "engine", name: "Motor", min: 0, max: 1 },
	];
	if (definition.controller !== "motorbike" && definition.wheels.some(wheel => wheel.handbrake)) sources.push({ id: "handbrake", name: "Freno de mano", min: 0, max: 1 });
	if (logic.turbo && typeof logic.turbo === "object") sources.push({ id: "turbo", name: "Turbo", min: 0, max: 1 });
	if (logic.durabilityEnabled === true) sources.push({ id: "durability", name: "Durabilidad", min: 0, max: max(logic.maxDurability, 100) });
	if (VEHICLE_FAMILIES[definition.controller].medium === "air") sources.push({ id: "altitude", name: "Altitud", min: 0, max: 1000 });
	if (definition.craft) sources.push({ id: "power", name: "Potencia", min: 0, max: 1 });
	const look = definition.look, hasLamp = look.kind === "parts" ? look.parts.some(p => p.signal === "head" || p.signal === "tail" || p.signal === "nav") : look.kind === "glb" && Object.values(look.signals ?? {}).some(s => s === "head" || s === "tail" || s === "nav");
	if (hasLamp || definition.lights?.some(l => l.signal === "head" || l.signal === "tail" || l.signal === "nav")) sources.push({ id: "lights", name: "Luces", min: 0, max: 1 });
	return sources;
}

/** Undefined means there is no real value, not a zero measurement. */
export function valor(source: VehicleLinkSource, state: VehicleLinkState): number | undefined {
	const value = state.values[source]; return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Give each visual its own writable materials, retaining textures and base colours. */
export function prepareGlow(binding: LinkBinding, lamps: LinkLamp[] = [], nestedGlow: ReadonlySet<THREE.Object3D> = new Set()) {
	const glow: NonNullable<LinkBinding["glow"]> = [];
	const meshes: NonNullable<LinkBinding["glowMeshes"]> = [];
	const visit = (node: any) => {
		if (node !== binding.pivot && nestedGlow.has(node)) return;
		if (node.isMesh) {
		meshes.push({ mesh: node, material: node.material });
		const copies = new Map<THREE.Material, THREE.Material>();
		const copy = (material: any) => {
			if (copies.has(material)) return copies.get(material)!;
			const own = material.clone();
			own.onBeforeCompile = material.onBeforeCompile; own.customProgramCacheKey = material.customProgramCacheKey;
			copies.set(material, own);
			glow.push({ material: own, ...(own.color ? { color: own.color.clone() } : {}), ...(own.emissive ? { emissive: own.emissive.clone() } : {}) });
			return own;
		};
		const lamp = lamps.find(lamp => lamp.mesh === node);
		if (lamp) {
			const selected = Math.max(0, lamp.levels.indexOf(node.material));
			lamp.levels = lamp.levels.map(level => Array.isArray(level) ? level.map(copy) : copy(level));
			node.material = lamp.levels[selected];
		} else node.material = Array.isArray(node.material) ? node.material.map(copy) : copy(node.material);
		}
		for (const child of node.children) visit(child);
	};
	visit(binding.pivot);
	binding.glow = glow; binding.glowMeshes = meshes;
}

export function disposeLinks(bindings: readonly LinkBinding[], restore = false) {
	for (const binding of bindings) {
		if (restore) for (const entry of binding.glowMeshes ?? []) entry.mesh.material = entry.material;
		for (const glow of binding.glow ?? []) glow.material.dispose();
	}
}

/** A normalized change below one thousandth needs no scene writes. */
export function aplicar(bindings: readonly LinkBinding[], state: VehicleLinkState) {
	const defaults: Record<VehicleLinkSource, readonly [number, number]> = { steering: [-1, 1], throttle: [-1, 1], brake: [0, 1], handbrake: [0, 1], speed: [0, 22], revs: [0, 1], fuel: [0, 60], turbo: [0, 1], durability: [0, 100], altitude: [0, 1000], heading: [-180, 180], power: [0, 1], lights: [0, 1], engine: [0, 1] };
	for (const binding of bindings) {
		const { link, pivot } = binding, value = valor(link.source, state), natural = state.ranges?.[link.source] ?? defaults[link.source];
		const min = link.min ?? natural[0], max = link.max ?? natural[1];
		const t = value === undefined || min === max || link.from === link.to ? 0 : THREE.MathUtils.clamp((value - min) / (max - min), 0, 1);
		if (binding.last !== undefined && Math.abs(t - binding.last) <= 0.001) continue;
		binding.last = t;
		const result = link.from + (link.to - link.from) * t;
		if (link.motion === "turn") pivot.rotation[link.axis] = THREE.MathUtils.degToRad(result);
		else if (link.motion === "slide") pivot.position[link.axis] = binding.base[link.axis] + result;
		else for (const glow of binding.glow ?? []) {
			if (glow.emissive) { glow.material.emissive.copy(glow.emissive); if (glow.material.emissive.getHex() === 0 && glow.color) glow.material.emissive.copy(glow.color); glow.material.emissiveIntensity = result; }
			else if (glow.color) glow.material.color.copy(glow.color).multiplyScalar(result);
		}
	}
}
