/**
 * Shared display sanitizers for user- or network-supplied values.
 * Use these before putting any such value into the DOM, CSS or a canvas.
 * Text always goes through `textContent`; these helpers additionally bound
 * length and remove invisible/control characters that can break layouts.
 */
export { sanitizeImageUrl } from "../types/experienceMode.types";

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁤﻿]/g;

/** Removes control/bidi/zero-width characters, collapses whitespace and caps the length (by code points). */
export function sanitizeText(value: unknown, maxLen = 64, fallback = ""): string {
	if (typeof value !== "string" && typeof value !== "number") return fallback;
	const cleaned = String(value).replace(CONTROL_CHARS_RE, "").replace(/\s+/g, " ").trim();
	if (!cleaned) return fallback;
	return Array.from(cleaned).slice(0, Math.max(0, maxLen)).join("");
}

const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNC_RE = /^(rgb|rgba|hsl|hsla)\(\s*[-\d.%]+(?:\s*[,\s]\s*[-\d.%]+){2}(?:\s*[,/]\s*[\d.%]+)?\s*\)$/i;

/**
 * Accepts only plain color literals (hex, rgb[a](), hsl[a](), "transparent").
 * Anything else — url(), expressions, extra declarations — returns the fallback,
 * so the result is safe to interpolate into a CSS declaration.
 */
export function sanitizeColor(value: unknown, fallback = "#ffffff"): string {
	if (typeof value !== "string") return fallback;
	const trimmed = value.trim();
	if (trimmed.toLowerCase() === "transparent") return "transparent";
	if (HEX_RE.test(trimmed) || FUNC_RE.test(trimmed)) return trimmed;
	return fallback;
}

const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Escapes a value for use as HTML text or a quoted attribute value. */
export function escapeHtml(value: unknown): string {
	return String(value ?? "").replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]!);
}

/**
 * Tagged template for static markup: every `${value}` is HTML-escaped, so
 * player names and other data can never become markup.
 * Usage: el.innerHTML = safeHtml`<b>${playerName}</b>`;
 */
export function safeHtml(strings: TemplateStringsArray, ...values: unknown[]): string {
	let out = strings[0] ?? "";
	for (let i = 0; i < values.length; i++) out += escapeHtml(values[i]) + (strings[i + 1] ?? "");
	return out;
}
