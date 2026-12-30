import { getStoredAuth, type StoredAuthSession } from "./auth";
import type { ScreenExperience, ScreenPresetKind } from "../types/screenExperience.types";

export interface MapOwner {
	id: string;
	username: string;
	displayName?: string | null;
}

export interface PlatformMap {
	id: string;
	slug: string;
	name: string;
	description?: string | null;
	isPublished: boolean;
	ownerId?: string | null;
	owner?: MapOwner | null;
	coverAssetId?: string | null;
	coverAsset?: PlatformAssetPreview | null;
	identity?: import("../../../server/shared/platformContract").GameIdentity;
	publishedAt?: string | null;
	createdAt: string;
	updatedAt: string;
	currentVersionId?: string | null;
	version: number;
	objectCount: number;
	matchCount: number;
	versionCount: number;
	currentVersion?: {
		id: string;
		version: number;
		notes?: string | null;
		createdAt: string;
		data?: unknown;
	} | null;
}

export interface MapWritePayload {
	name?: string;
	description?: string | null;
	isPublished?: boolean;
	coverAssetId?: string | null;
	data?: unknown;
	notes?: string;
}

export type AssetKind = "MAP_IMAGE" | "TEXTURE" | "CHARACTER_SKIN" | "SOUND" | "MODEL" | "VFX" | "VIDEO" | "OTHER";
export type AssetVisibility = "PRIVATE" | "UNLISTED" | "PUBLIC";

export interface PlatformAssetPreview {
	id: string;
	kind: AssetKind;
	mimeType: string;
	width?: number | null;
	height?: number | null;
	publicUrl?: string | null;
	fileUrl: string;
}

export interface PlatformAsset extends PlatformAssetPreview {
	ownerId?: string | null;
	owner?: MapOwner | null;
	visibility: AssetVisibility;
	name: string;
	description?: string | null;
	sizeBytes: number;
	durationMs?: number | null;
	storageProvider: string;
	metadata?: unknown;
	createdAt: string;
	updatedAt: string;
}

export interface AssetUploadOptions {
	kind: AssetKind;
	visibility?: AssetVisibility;
	name?: string;
	description?: string;
	metadata?: unknown;
}

export interface ScreenPresetVersionDto {
	id: string;
	version: number;
	notes?: string | null;
	createdAt: string;
	data?: ScreenExperience;
}

export interface PlatformScreenPreset {
	id: string;
	slug: string;
	name: string;
	description?: string | null;
	kind: ScreenPresetKind;
	isPublished: boolean;
	ownerId?: string | null;
	owner?: MapOwner | null;
	createdAt: string;
	updatedAt: string;
	currentVersionId?: string | null;
	version: number;
	versionCount: number;
	phaseCount: number;
	data?: ScreenExperience;
	currentVersion?: ScreenPresetVersionDto | null;
}

export interface ScreenPresetWritePayload {
	name?: string;
	description?: string | null;
	kind?: ScreenPresetKind;
	isPublished?: boolean;
	data?: ScreenExperience;
	notes?: string;
}

export interface ScreenPresetVersionPayload {
	data: ScreenExperience;
	notes?: string;
}

export async function submitAuth(
	mode: "login" | "register",
	body: { email: string; username: string; password: string },
): Promise<StoredAuthSession> {
	return apiFetch<StoredAuthSession>(`/auth/${mode}`, {
		method: "POST",
		body: JSON.stringify(body),
		auth: false,
	});
}

export async function listMaps(scope: "public" | "mine" | "all" = "public") {
	const query = scope === "public" ? "" : `?scope=${encodeURIComponent(scope)}`;
	const payload = await apiFetch<{ maps: PlatformMap[] }>(`/maps${query}`);
	return payload.maps.map(normalizeMapUrls);
}

export function getMap(identifier: string) {
	return apiFetch<PlatformMap>(`/maps/${encodeURIComponent(identifier)}`).then(normalizeMapUrls);
}

export function createMap(payload: Required<Pick<MapWritePayload, "name" | "data">> & MapWritePayload) {
	return apiFetch<PlatformMap>("/maps", {
		method: "POST",
		body: JSON.stringify(payload),
	}).then(normalizeMapUrls);
}

export function updateMap(identifier: string, payload: MapWritePayload) {
	const encodeStartedAt = performance.now();
	const body = JSON.stringify(payload);
	const encodeMs = performance.now() - encodeStartedAt;
	const requestStartedAt = performance.now();
	return apiFetch<PlatformMap>(`/maps/${encodeURIComponent(identifier)}`, {
		method: "PUT",
		body,
	}).then((saved) => {
		console.info(`[MapSave] client encode=${encodeMs.toFixed(1)}ms request+response=${(performance.now() - requestStartedAt).toFixed(1)}ms chars=${body.length}`);
		return normalizeMapUrls(saved);
	}).catch((error) => {
		console.info(`[MapSave] client encode=${encodeMs.toFixed(1)}ms request failed after ${(performance.now() - requestStartedAt).toFixed(1)}ms chars=${body.length}`);
		throw error;
	});
}

export function deleteMap(identifier: string) {
	return apiFetch<{ ok: boolean }>(`/maps/${encodeURIComponent(identifier)}`, {
		method: "DELETE",
	});
}

/** A clip stored in the account's personal emote library (normalize `clip` before using it). */
export interface LibraryEmote {
	id: string;
	name: string;
	icon: string;
	clip: unknown;
	updatedAt: string;
}

export async function listEmoteLibrary() {
	const payload = await apiFetch<{ emotes: LibraryEmote[] }>("/emote-library");
	return payload.emotes;
}

export function saveEmoteToLibrary(clip: unknown) {
	return apiFetch<LibraryEmote & { updated: boolean }>("/emote-library", {
		method: "POST",
		body: JSON.stringify({ clip }),
	});
}

export function deleteEmoteFromLibrary(id: string) {
	return apiFetch<{ ok: boolean }>(`/emote-library/${encodeURIComponent(id)}`, {
		method: "DELETE",
	});
}

export async function listScreenPresets(
	scope: "public" | "mine" | "all" = "public",
	kind?: ScreenPresetKind,
	includeData = false,
) {
	const params = new URLSearchParams();
	if (scope !== "public") params.set("scope", scope);
	if (kind) params.set("kind", kind);
	if (includeData) params.set("includeData", "true");
	const query = params.toString() ? `?${params}` : "";
	const payload = await apiFetch<{ screenPresets: PlatformScreenPreset[] }>(`/screen-presets${query}`);
	return payload.screenPresets;
}

export interface DeathLibraryPreset {
	id: string;
	name: string;
	description?: string | null;
	isPublished: boolean;
	motion: unknown;
	mine: boolean;
}

/** Death compositions saved as presets (kind DEATH): the public ones, plus the creator's own when signed in. */
export async function listDeathPresets(): Promise<DeathLibraryPreset[]> {
	const payload = await apiFetch<{ screenPresets: Array<{ id: string; name: string; description?: string | null; isPublished: boolean; data?: { motion?: unknown } }> }>(
		"/screen-presets?scope=all&kind=DEATH&includeData=true",
	);
	let mine = new Set<string>();
	try {
		const owned = await apiFetch<{ screenPresets: Array<{ id: string }> }>("/screen-presets?scope=mine&kind=DEATH");
		mine = new Set(owned.screenPresets.map((preset) => preset.id));
	} catch { /* Signed out or unavailable: presets remain read-only. */ }
	return payload.screenPresets
		.filter((preset) => preset.data?.motion)
		.map((preset) => ({ id: preset.id, name: preset.name, description: preset.description, isPublished: preset.isPublished, motion: preset.data!.motion, mine: mine.has(preset.id) }));
}

/** Saves a death composition to the preset library, private to its owner. Publishing stays an explicit, separate step. */
export function saveDeathPreset(name: string, motion: unknown, description?: string) {
	return apiFetch<{ id: string; slug: string; name: string; isPublished: boolean }>("/screen-presets", {
		method: "POST",
		body: JSON.stringify({ name, description, kind: "DEATH", isPublished: false, data: { version: 1, kind: "DEATH", motion } }),
	});
}

export interface GetScreenPresetOptions {
	version?: number;
	mapId?: string | null;
}

export function getScreenPreset(
	identifier: string,
	versionOrOptions?: number | GetScreenPresetOptions,
	mapIdArg?: string | null,
) {
	const version = typeof versionOrOptions === "number" ? versionOrOptions : versionOrOptions?.version;
	const rawMapId = typeof versionOrOptions === "object" && versionOrOptions !== null ? versionOrOptions.mapId : mapIdArg;
	const mapId = typeof rawMapId === "string" ? rawMapId.trim() : "";

	const params = new URLSearchParams();
	if (typeof version === "number" && Number.isInteger(version) && version > 0) {
		params.set("version", String(version));
	}
	if (mapId) {
		params.set("mapId", mapId);
	}
	const query = params.toString() ? `?${params}` : "";
	return apiFetch<PlatformScreenPreset>(`/screen-presets/${encodeURIComponent(identifier)}${query}`);
}

export function createScreenPreset(
	payload: Required<Pick<ScreenPresetWritePayload, "name" | "kind" | "data">> & ScreenPresetWritePayload,
) {
	return apiFetch<PlatformScreenPreset>("/screen-presets", {
		method: "POST",
		body: JSON.stringify(payload),
	});
}

export function updateScreenPreset(identifier: string, payload: ScreenPresetWritePayload) {
	return apiFetch<PlatformScreenPreset>(`/screen-presets/${encodeURIComponent(identifier)}`, {
		method: "PUT",
		body: JSON.stringify(payload),
	});
}

export function createScreenPresetVersion(identifier: string, payload: ScreenPresetVersionPayload) {
	return apiFetch<PlatformScreenPreset>(`/screen-presets/${encodeURIComponent(identifier)}/versions`, {
		method: "POST",
		body: JSON.stringify(payload),
	});
}

export function deleteScreenPreset(identifier: string) {
	return apiFetch<{ ok: boolean; id: string }>(`/screen-presets/${encodeURIComponent(identifier)}`, {
		method: "DELETE",
	});
}

export async function listAssets(scope: "public" | "mine" | "all" = "public", kind?: AssetKind) {
	const params = new URLSearchParams();
	if (scope !== "public") params.set("scope", scope);
	if (kind) params.set("kind", kind);
	const query = params.toString() ? `?${params}` : "";
	const payload = await apiFetch<{ assets: PlatformAsset[] }>(`/assets${query}`);
	return payload.assets.map(normalizeAssetUrls);
}

export async function uploadAsset(file: File, options: AssetUploadOptions) {
	const form = new FormData();
	form.set("file", file);
	form.set("kind", options.kind);
	form.set("visibility", options.visibility || "UNLISTED");
	form.set("name", options.name || file.name);
	if (options.description) form.set("description", options.description);
	if (options.metadata !== undefined) form.set("metadata", JSON.stringify(options.metadata));

	const asset = await apiFetch<PlatformAsset>("/assets", {
		method: "POST",
		body: form,
	});
	return normalizeAssetUrls(asset);
}

export function getAssetFileUrl(assetId: string) {
	return `${getApiBaseUrl()}/assets/${encodeURIComponent(assetId)}/file`;
}

/** Reads an existing MinIO resource with the same authorization as the asset API. */
export async function getAssetFileBlob(assetId: string, signal?: AbortSignal): Promise<Blob> {
	const headers = new Headers();
	const token = getStoredAuth()?.session.token;
	if (token) headers.set("Authorization", `Bearer ${token}`);
	const response = await fetch(getAssetFileUrl(assetId), { headers, signal });
	if (!response.ok) throw new Error(`Recurso no disponible (${response.status}).`);
	return response.blob();
}

export interface RemoteUiPackRecord {
	id: string;
	slug: string;
	name: string;
	description?: string | null;
	version: string;
	versionNumber: number;
	ownerId: string;
	pack: unknown;
	updatedAt: string;
}

export async function listMyUiPacksApi() {
	return apiFetch<{ uiPacks: RemoteUiPackRecord[] }>("/ui-packs");
}

export async function saveUiPackApi(pack: unknown, notes?: string) {
	return apiFetch<RemoteUiPackRecord & { updated: boolean }>("/ui-packs", {
		method: "POST",
		body: JSON.stringify({ pack, notes }),
	});
}

export async function deleteUiPackApi(idOrSlug: string) {
	return apiFetch<{ ok: boolean }>(`/ui-packs/${encodeURIComponent(idOrSlug)}`, {
		method: "DELETE",
	});
}

export async function fetchMapUiPacksApi(mapIdOrSlug: string) {
	return apiFetch<{
		uiPacks: Array<{ slug: string; name: string; version: string; pack: unknown }>;
	}>(`/maps/${encodeURIComponent(mapIdOrSlug)}/ui-packs`);
}

export async function apiFetch<T>(
	path: string,
	options: RequestInit & { auth?: boolean } = {},
): Promise<T> {
	const headers = new Headers(options.headers);
	const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
	if (options.body && !isFormData && !headers.has("Content-Type")) {
		headers.set("Content-Type", "application/json");
	}

	if (options.auth !== false) {
		const token = getStoredAuth()?.session.token;
		if (token) headers.set("Authorization", `Bearer ${token}`);
	}

	const response = await fetch(`${getApiBaseUrl()}${path}`, {
		...options,
		headers,
	});

	const payload = await response.json().catch(() => null) as { error?: string } | T | null;
	if (!response.ok) {
		const message = payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string" ? payload.error : "Error de API";
		throw Object.assign(new Error(message), { status: response.status });
	}

	return payload as T;
}

export function getApiBaseUrl() {
	const configured = (import.meta as any).env?.VITE_API_BASE_URL?.trim();
	if (configured) return configured.replace(/\/+$/, "");
	return "/api";
}

function normalizeAssetUrls<T extends { fileUrl: string; publicUrl?: string | null }>(asset: T): T {
	return {
		...asset,
		fileUrl: normalizeAssetUrl(asset.fileUrl),
		publicUrl: asset.publicUrl ? normalizeAssetUrl(asset.publicUrl) : asset.publicUrl,
	};
}

function normalizeMapUrls<T extends PlatformMap>(map: T): T {
	return {
		...map,
		coverAsset: map.coverAsset ? normalizeAssetUrls(map.coverAsset) : map.coverAsset,
	};
}

function normalizeAssetUrl(url: string) {
	if (/^https?:\/\//i.test(url)) return url;
	if (url.startsWith("/api/")) return `${getApiBaseUrl().replace(/\/api$/, "")}${url}`;
	if (url.startsWith("/")) {
		return typeof window !== "undefined" ? `${window.location.origin}${url}` : url;
	}
	return url;
}
