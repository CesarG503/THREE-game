import { getMap, updateMap, type PlatformMap } from "./api";
import { trackEngine } from "./telemetry";
export type { PlatformMap } from "./api";

const prefetchedMaps = new Map<string, Promise<PlatformMap | null>>();

/**
 * Starts fetching a destination map before the current game is torn down (route transitions).
 * The next loadPlatformMapForRoom for the same room consumes it, so the map is fetched only once.
 */
export function prefetchPlatformMap(roomId: string | null | undefined): Promise<PlatformMap | null> | null {
	if (!roomId || /^[A-Z0-9]{5}$/.test(roomId)) return null;
	let pending = prefetchedMaps.get(roomId);
	if (!pending) {
		pending = fetchPlatformMap(roomId);
		prefetchedMaps.set(roomId, pending);
		setTimeout(() => { if (prefetchedMaps.get(roomId) === pending) prefetchedMaps.delete(roomId); }, 30000);
	}
	return pending;
}

export async function loadPlatformMapForRoom(roomId: string | null | undefined) {
	if (!roomId) return null;
	if (/^[A-Z0-9]{5}$/.test(roomId)) return null;
	const prefetched = prefetchedMaps.get(roomId);
	if (prefetched) {
		prefetchedMaps.delete(roomId);
		return prefetched;
	}
	return fetchPlatformMap(roomId);
}

async function fetchPlatformMap(roomId: string): Promise<PlatformMap | null> {
	try {
		return await getMap(roomId);
	} catch (err) {
		console.info(`[Maps] No saved map found for room "${roomId}"`, err);
		return null;
	}
}

export async function savePlatformMapForRoom(roomId: string | null | undefined, data: unknown) {
	if (!roomId) {
		throw new Error("No hay mapa activo para guardar");
	}

	const savedMetadata = await updateMap(roomId, {
		data,
		notes: "Guardado desde Editor Studio",
	}).catch((error: Error & { status?: number }) => {
		trackEngine("save", error.status === 413 ? "too_large" : error.status && error.status < 500 ? "save_rejected" : "save_failed");
		throw error;
	});
	// The API now returns compact version metadata. Keep the submitted snapshot locally
	// so existing editor callers can replace their active map without downloading it again.
	const saved = {
		...savedMetadata,
		currentVersion: savedMetadata.currentVersion
			? { ...savedMetadata.currentVersion, data }
			: savedMetadata.currentVersion,
	};
	// Only a server-confirmed save counts as "Guardado" in the editor panels.
	if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("viper:map-saved", { detail: { roomId, data, version: (saved as any)?.version ?? null } }));
	return saved;
}

export function getMapData(map: PlatformMap | null) {
	return map?.currentVersion?.data ?? null;
}

export function resolveSingleMapSpawn(objects: unknown): { x: number; y: number; z: number } | null {
	if (!Array.isArray(objects)) return null;
	// Multiple markers require a separate spawn assignment policy.
	const markers = objects.filter(object => object?.type === "spawn_point");
	if (markers.length !== 1) return null;

	const position = markers[0].pos;
	if (!position || typeof position !== "object") return null;
	const { x, y, z } = position;
	if (![x, y, z].every(Number.isFinite)) return null;
	return { x, y, z };
}
