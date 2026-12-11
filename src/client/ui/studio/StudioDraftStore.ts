/**
 * Local drafts of a Studio composition, kept apart from preferences (layout, workspaces).
 * One draft per account + map + composition. Drafts never reach the map: the creator recovers
 * or discards them, and saving to the map is still an explicit action.
 */

export const DRAFT_PREFIX = "viper_studio_draft_v1:";
const MAX_DRAFT_CHARS = 1_500_000;

export interface StudioDraftScreen {
	elements: unknown[];
	motion: unknown;
	customCss: string;
}

export interface StudioDraft {
	version: 1;
	savedAt: number;
	/** Map version the draft started from (null when the map was never saved). */
	baseVersion: number | null;
	/** Fingerprint of the composition the draft started from, to detect newer versions. */
	baseSignature: string;
	/** Last applied (valid) state with the pending changes. */
	screen: StudioDraftScreen;
	/** Code not applied yet, per layer; it may still be invalid. */
	codeDrafts: Record<string, string>;
}

export function draftKey(account: string, map: string, composition: string): string {
	const part = (v: string) => (v || "-").replace(/[^A-Za-z0-9_.:-]/g, "_").slice(0, 80);
	return `${DRAFT_PREFIX}${part(account)}/${part(map)}/${part(composition)}`;
}

/** Short fingerprint of what a draft would replace. */
export function screenSignature(screen: StudioDraftScreen): string {
	const text = JSON.stringify([screen.elements ?? [], screen.motion ?? null, screen.customCss ?? ""]);
	let h = 5381;
	for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
	return `s${(h >>> 0).toString(36)}-${text.length.toString(36)}`;
}

export function parseDraft(raw: string | null): StudioDraft | null {
	if (!raw) return null;
	try {
		const d = JSON.parse(raw) as Partial<StudioDraft>;
		if (!d || d.version !== 1 || typeof d.savedAt !== "number" || typeof d.baseSignature !== "string") return null;
		const s = d.screen as Partial<StudioDraftScreen> | undefined;
		if (!s || !Array.isArray(s.elements) || typeof s.customCss !== "string") return null;
		const codeDrafts: Record<string, string> = {};
		if (d.codeDrafts && typeof d.codeDrafts === "object") {
			for (const [k, v] of Object.entries(d.codeDrafts)) if (typeof v === "string" && k.length <= 120) codeDrafts[k] = v;
		}
		return {
			version: 1,
			savedAt: d.savedAt,
			baseVersion: typeof d.baseVersion === "number" ? d.baseVersion : null,
			baseSignature: d.baseSignature,
			screen: { elements: s.elements, motion: s.motion ?? null, customCss: s.customCss },
			codeDrafts,
		};
	} catch {
		return null;
	}
}

function storage(): Storage | null {
	try {
		return typeof localStorage === "undefined" ? null : localStorage;
	} catch {
		return null;
	}
}

export function readDraft(key: string): StudioDraft | null {
	try {
		return parseDraft(storage()?.getItem(key) ?? null);
	} catch {
		return null;
	}
}

/** Writes the draft. Very large code drafts are dropped before giving up. Returns false if it could not be kept. */
export function writeDraft(key: string, draft: StudioDraft): boolean {
	const store = storage();
	if (!store) return false;
	let text = JSON.stringify(draft);
	if (text.length > MAX_DRAFT_CHARS) text = JSON.stringify({ ...draft, codeDrafts: {} });
	if (text.length > MAX_DRAFT_CHARS) return false;
	try {
		store.setItem(key, text);
		return true;
	} catch {
		return false;
	}
}

export function clearDraft(key: string): void {
	try {
		storage()?.removeItem(key);
	} catch {
		/* ignore */
	}
}

export type DraftConflict = "none" | "newer-version";

/** A draft conflicts when the composition it was based on changed since (another save, another device). */
export function draftConflict(draft: StudioDraft, current: StudioDraftScreen, currentVersion: number | null): DraftConflict {
	if (draft.baseVersion !== null && currentVersion !== null && currentVersion > draft.baseVersion) return "newer-version";
	if (screenSignature(current) !== draft.baseSignature && currentVersion !== draft.baseVersion) return "newer-version";
	return "none";
}

/** A draft is worth offering only if it differs from what is open now. */
export function draftDiffers(draft: StudioDraft, current: StudioDraftScreen): boolean {
	return screenSignature(draft.screen) !== screenSignature(current) || Object.keys(draft.codeDrafts).length > 0;
}
