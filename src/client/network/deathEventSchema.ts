/**
 * Client mirror of server/game/deathSchema.ts (the server build cannot import
 * from src/). tests/deathKilledEvent.test.mjs checks that the shared constants
 * stay identical. The client re-validates every incoming event as defense in
 * depth: a malformed or tampered message is dropped, never displayed.
 */

export const DEATH_SCHEMA_VERSION = 1;

export const DEATH_CAUSES = ["projectile", "fall", "environment", "vehicle", "self", "unknown"] as const;
export type DeathEventCause = (typeof DEATH_CAUSES)[number];

export const DEATH_LIMITS = {
	playerNameMax: 24,
	weaponLabelMax: 32,
	catalogIdMax: 48,
	maxAssists: 3,
	maxDamagePerHit: 500,
	maxProjectileSpeed: 2000,
	maxDistance: 5000,
	shotTtlMs: 10_000,
	creditWindowMs: 10_000,
	maxShotsPerSecond: 30,
	maxTrackedShots: 512,
} as const;

export interface PlayerKilledEvent {
	type: "playerKilled";
	v: typeof DEATH_SCHEMA_VERSION;
	victimId: string;
	killerId: string | null;
	assistIds: string[];
	cause: DeathEventCause;
	weaponId: string | null;
	weaponLabel: string | null;
	killerDamage: number;
	damageTaken: number;
	distance: number | null;
	headshot: boolean;
	serverTime: number;
}

const PLAYER_ID_RE = /^[a-z0-9_]{1,40}$/i;
const CATALOG_ID_RE = /^[a-z0-9][a-z0-9_.:-]*$/i;
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁤﻿]/g;

function boundedNumber(value: unknown, min: number, max: number): number | null {
	if (typeof value !== "number" || !Number.isFinite(value)) return null;
	return Math.min(max, Math.max(min, value));
}

function playerId(value: unknown): string | null {
	return typeof value === "string" && PLAYER_ID_RE.test(value) ? value : null;
}

function label(value: unknown, maxLen: number): string | null {
	if (typeof value !== "string") return null;
	const cleaned = value.replace(CONTROL_CHARS_RE, "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
	return cleaned ? Array.from(cleaned).slice(0, maxLen).join("") : null;
}

/** Returns a validated event, or null if anything is out of bounds. */
export function parsePlayerKilledEvent(raw: unknown): PlayerKilledEvent | null {
	if (!raw || typeof raw !== "object") return null;
	const m = raw as Record<string, unknown>;
	if (m.type !== "playerKilled" || m.v !== DEATH_SCHEMA_VERSION) return null;
	const victimId = playerId(m.victimId);
	if (!victimId) return null;
	const killerId = m.killerId === null ? null : playerId(m.killerId);
	if (m.killerId !== null && !killerId) return null;
	if (!DEATH_CAUSES.includes(m.cause as DeathEventCause)) return null;
	const weaponId = typeof m.weaponId === "string" && m.weaponId.length <= DEATH_LIMITS.catalogIdMax && CATALOG_ID_RE.test(m.weaponId) ? m.weaponId : null;
	const assistIds = Array.isArray(m.assistIds)
		? m.assistIds.map(playerId).filter((id): id is string => Boolean(id) && id !== killerId && id !== victimId).slice(0, DEATH_LIMITS.maxAssists)
		: [];
	const serverTime = boundedNumber(m.serverTime, 0, Number.MAX_SAFE_INTEGER);
	if (serverTime === null) return null;
	return {
		type: "playerKilled",
		v: DEATH_SCHEMA_VERSION,
		victimId,
		killerId,
		assistIds,
		cause: m.cause as DeathEventCause,
		weaponId,
		weaponLabel: label(m.weaponLabel, DEATH_LIMITS.weaponLabelMax),
		killerDamage: Math.round(boundedNumber(m.killerDamage, 0, 1e6) ?? 0),
		damageTaken: Math.round(boundedNumber(m.damageTaken, 0, 1e6) ?? 0),
		distance: m.distance === null ? null : boundedNumber(m.distance, 0, DEATH_LIMITS.maxDistance),
		headshot: m.headshot === true,
		serverTime,
	};
}
