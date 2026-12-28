import { ENGINE_CODES, TELEMETRY_LIMITS, TELEMETRY_VERSION, type EngineArea, type MapMetric, type TelemetryEvent } from "../../../server/shared/platformContract";
import { getApiBaseUrl } from "./api";
import { getStoredAuth } from "./auth";

/**
 * Anonymous counters. Nothing here waits for the network, throws or runs per frame: if it fails, the event is lost
 * and the game goes on. Only closed codes travel: never messages, traces, names or anything about the person.
 */
const OPT_OUT_KEY = "viper.usageData";
const FLUSH_MS = 15_000;
const MAX_QUEUE = 200;
/** One failure repeating in a loop counts a few times, not thousands. */
const MAX_PER_ENGINE_CODE = 5;

let queue: TelemetryEvent[] = [];
let timer = 0;
const engineCounts = new Map<string, number>();

export function isTelemetryEnabled(): boolean {
	if (typeof window === "undefined" || typeof navigator === "undefined") return false;
	if ((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return false;
	try { return localStorage.getItem(OPT_OUT_KEY) !== "off"; } catch { return false; }
}

export function setTelemetryEnabled(enabled: boolean): void {
	try { localStorage.setItem(OPT_OUT_KEY, enabled ? "on" : "off"); } catch { /* Without storage it stays off. */ }
	if (!enabled) queue = [];
}

export function trackMap(metric: MapMetric, mapId: string, extra: { version?: number; ms?: number } = {}): void {
	push({
		kind: "map", metric, mapId,
		...(extra.version ? { version: extra.version } : {}),
		...(extra.ms !== undefined ? { ms: Math.min(TELEMETRY_LIMITS.maxDurationMs, Math.max(0, Math.round(extra.ms))) } : {}),
	});
}

/** One attempt to enter a published game. Its creator's own visits are not counted. */
export function trackJoin(map: { id: string; version: number; isPublished: boolean; ownerId?: string | null }, startedAt: number): { done(): void; failed(): void } | null {
	if (!map.isPublished || (map.ownerId && map.ownerId === getStoredAuth()?.user.id)) return null;
	const version = map.version;
	trackMap("join_attempt", map.id, { version });
	let finished = false;
	const finish = (metric: "join_ok" | "join_fail", ms?: number) => { if (!finished) { finished = true; trackMap(metric, map.id, { version, ms }); } };
	return { done: () => finish("join_ok", performance.now() - startedAt), failed: () => finish("join_fail") };
}

/** Reports a known failure of the engine. The code must exist in ENGINE_CODES for that area. */
export function trackEngine(area: EngineArea, code: string): void {
	if (!ENGINE_CODES[area]?.includes(code)) return;
	const key = `${area}:${code}`;
	const count = engineCounts.get(key) ?? 0;
	if (count >= MAX_PER_ENGINE_CODE) return;
	engineCounts.set(key, count + 1);
	push({ kind: "engine", area, code });
}

/** Called from the middle of the engine: whatever goes wrong here stays here. */
function push(event: TelemetryEvent): void {
	try {
		if (!isTelemetryEnabled() || queue.length >= MAX_QUEUE) return;
		queue.push(event);
		if (!timer) timer = window.setTimeout(() => void flushTelemetry(), FLUSH_MS);
	} catch { /* Counting never interrupts a game. */ }
}

export async function flushTelemetry(leaving = false): Promise<void> {
	clearTimeout(timer);
	timer = 0;
	if (!isTelemetryEnabled()) { queue = []; return; }
	while (queue.length) {
		const events = queue.splice(0, TELEMETRY_LIMITS.maxEvents);
		const body = JSON.stringify({ v: TELEMETRY_VERSION, id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, events });
		try {
			// keepalive lets the last batch leave while the page closes. No session token: the counters do not need it.
			const sent = fetch(`${getApiBaseUrl()}/telemetry`, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true, credentials: "omit" });
			if (!leaving) await sent; else void sent.catch(() => {});
		} catch { return; /* Lost on purpose: retrying would cost more than the number is worth. */ }
	}
}

if (typeof window !== "undefined") {
	window.addEventListener("pagehide", () => void flushTelemetry(true));
}
