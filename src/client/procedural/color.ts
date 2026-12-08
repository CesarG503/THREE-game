/**
 * Colors in generated content come from user-editable data (map settings,
 * experience params): accept "#rrggbb" strings or numbers, never throw.
 */

import * as THREE from "three";

const HEX_RE = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i;

/** A THREE.Color from "#rrggbb" / "#rgb" / 0xrrggbb, or `fallback` for anything else. */
export function parseColor(value: unknown, fallback: string | number): THREE.Color {
	if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 0xffffff) return new THREE.Color(value);
	if (typeof value === "string" && HEX_RE.test(value.trim())) {
		const raw = value.trim().replace("#", "");
		const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
		return new THREE.Color(parseInt(full, 16));
	}
	return typeof fallback === "number" ? new THREE.Color(fallback) : parseColor(fallback, 0xffffff);
}

/** Same as parseColor, as a 0xrrggbb number (map objects store colors this way). */
export function colorHex(value: unknown, fallback: string | number): number {
	return parseColor(value, fallback).getHex();
}
