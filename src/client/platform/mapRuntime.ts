import { getMap, updateMap, type PlatformMap } from "./api";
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

	return updateMap(roomId, {
		data,
		notes: "Guardado desde Editor Studio",
	});
}

export function getMapData(map: PlatformMap | null) {
	return map?.currentVersion?.data ?? null;
}
