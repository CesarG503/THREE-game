import type { PublicUser, VisibleStatus } from "../../../../server/shared/platformContract";
import { createElement } from "./dom";

/** Up to two characters that tell similar names apart: "Jugador_01" is J1 and "Jugador_02" is J2, not J0 twice. */
export function initials(name: string): string {
	const words = name.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
	const first = Array.from(words[0] ?? "")[0];
	if (!first) return "V";
	const last = words[words.length - 1]!;
	const digits = /\d+$/.exec(last)?.[0];
	if (digits) return (first + digits[digits.length - 1]).toUpperCase();
	const second = words.length > 1 ? Array.from(last)[0] : Array.from(words[0]!)[1];
	return (first + (second ?? "")).toUpperCase();
}

/** Stable number from a text, to give each person or game its own colour. */
export function hashText(text: string): number {
	let hash = 2166136261;
	for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
	return hash >>> 0;
}

export function createAvatar(user: Pick<PublicUser, "id" | "displayName">, status?: VisibleStatus): HTMLElement {
	const avatar = createElement("span", "pf-avatar", initials(user.displayName));
	avatar.style.background = `hsl(${hashText(user.id) % 360} 42% 34%)`;
	avatar.setAttribute("aria-hidden", "true");
	if (status) avatar.dataset.status = status;
	return avatar;
}
