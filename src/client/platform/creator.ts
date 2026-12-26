import type { EngineHealthReport, GameIdentity, GameInsights, InsightPeriod, PlatformSettings, ReportDto, ReportState, SocialSnapshot } from "../../../server/shared/platformContract";
import { apiFetch, type PlatformMap } from "./api";
import { renderAuthScreen } from "../ui/AuthScreen";

export type MapWithIdentity = PlatformMap & { identity?: GameIdentity };
export type IdentityPatch = { name: string; description: string | null; isPublished: boolean; identity: GameIdentity };
export function identityPatch(name: string, description: string, isPublished: boolean, identity: GameIdentity): IdentityPatch {
	return { name: name.trim(), description: description.trim() || null, isPublished, identity: { ...identity, tags: identity.tags.map((tag) => tag.trim()).filter(Boolean) } };
}
export function funnelPercent(value: number, previous: number): string {
	return previous > 0 ? `${Math.round(value / previous * 100)}%` : "Sin datos";
}
export function privateMetric(value: number | null, suffix = ""): string {
	return value === null ? "Todavía no hay suficientes personas (mínimo 5)" : `${value}${suffix}`;
}
export function coverCrop(width: number, height: number) {
	if (width <= 0 || height <= 0) throw new Error("El canvas no está disponible");
	const cropWidth = Math.min(width, height * 16 / 9);
	const cropHeight = cropWidth * 9 / 16;
	const scale = Math.min(1, 1280 / cropWidth, 720 / cropHeight);
	return { x: (width - cropWidth) / 2, y: (height - cropHeight) / 2, width: cropWidth, height: cropHeight, outputWidth: Math.max(1, Math.round(cropWidth * scale)), outputHeight: Math.max(1, Math.round(cropHeight * scale)) };
}
export const fetchInsights = (id: string, days: InsightPeriod, version: number | null) => apiFetch<GameInsights>(`/insights/${encodeURIComponent(id)}?days=${days}${version === null ? "" : `&version=${version}`}`);
export const fetchSocial = () => apiFetch<SocialSnapshot>("/social");
export const saveSettings = (patch: Partial<PlatformSettings>) => apiFetch<PlatformSettings>("/social/settings", { method: "PUT", body: JSON.stringify(patch) });
export const fetchReports = (cursor?: string | null) => apiFetch<{ reports: ReportDto[]; nextCursor: string | null }>(`/moderation/reports${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`);
export const resolveReport = (id: string, status: Extract<ReportState, "RESOLVED" | "DISMISSED">, resolution: string) => apiFetch<{ ok: boolean }>(`/moderation/reports/${encodeURIComponent(id)}`, { method: "POST", body: JSON.stringify({ status, resolution }) });
export const fetchEngineHealth = (days: InsightPeriod) => apiFetch<EngineHealthReport>(`/engine-health?days=${days}`);

export function openCreatorAuth(onAuthenticated: () => void): void {
	let cleanup: () => void = () => {};
	cleanup = renderAuthScreen(() => { cleanup(); onAuthenticated(); }, { onCancel: () => cleanup() });
}
