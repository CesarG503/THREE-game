import type { GameInvite, PlatformSettings, SocialServerMessage, SocialSnapshot, UserSearchResult } from "../../../server/shared/platformContract";
import { apiFetch } from "./api";
import { getStoredAuth } from "./auth";

export interface SocialState {
	status: "guest" | "connecting" | "ready" | "offline";
	snapshot: SocialSnapshot | null;
	invites: GameInvite[];
	error: string | null;
}

type Listener = (state: SocialState) => void;
const listeners = new Set<Listener>();
let state: SocialState = { status: "guest", snapshot: null, invites: [], error: null };
let socket: WebSocket | null = null;
let running = false;
let generation = 0;
let attempts = 0;
let retry: ReturnType<typeof setTimeout> | undefined;
let expiry: ReturnType<typeof setTimeout> | undefined;
let pendingRefresh: Promise<void> | null = null;
let refreshAgain = false;
let settingsQueue: Promise<unknown> = Promise.resolve();
let settingsPending: Array<{ patch: Partial<PlatformSettings> }> = [];
let confirmedSettings: PlatformSettings | null = null;
const emit = (patch: Partial<SocialState>) => { state = { ...state, ...patch }; listeners.forEach((fn) => fn(state)); };
const settingsView = () => settingsPending.reduce((settings, item) => ({ ...settings, ...item.patch }), confirmedSettings!);
function applySnapshot(snapshot: SocialSnapshot) {
	confirmedSettings = snapshot.settings;
	emit({ snapshot: { ...snapshot, settings: settingsView() }, error: null });
}
function scheduleExpiry() {
	clearTimeout(expiry);
	const now = Date.now();
	const invites = state.invites.filter((invite) => Date.parse(invite.expiresAt) > now);
	if (invites.length !== state.invites.length) emit({ invites });
	if (invites.length) expiry = setTimeout(scheduleExpiry, Math.max(0, Math.min(...invites.map((invite) => Date.parse(invite.expiresAt))) - now));
}
function connect() {
	if (!running || socket) return;
	const token = getStoredAuth()?.session.token;
	if (!token) { running = false; emit({ status: "guest", snapshot: null, invites: [], error: null }); return; }
	const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
	const base = (import.meta as any).env?.VITE_GAME_SERVER_URL?.trim() || `${protocol}//${window.location.host}/ws`;
	emit({ status: "connecting", error: null });
	const ws = new WebSocket(`${base.replace(/\/+$/, "")}/social`);
	socket = ws;
	ws.onopen = () => ws.send(JSON.stringify({ type: "auth", token }));
	ws.onmessage = (event) => {
		let message: SocialServerMessage;
		try { message = JSON.parse(event.data); } catch { return; }
		if (socket !== ws) return;
		switch (message.type) {
			case "ready": attempts = 0; applySnapshot(message.snapshot); emit({ status: "ready" }); break;
			case "presence": if (state.snapshot) emit({ snapshot: { ...state.snapshot, friends: state.snapshot.friends.map((friend) => friend.id === message.userId ? { ...friend, presence: message.presence } : friend) } }); break;
			case "changed": void refresh().catch(() => {}); break;
			case "invite": emit({ invites: [...state.invites.filter((item) => item.id !== message.invite.id), message.invite] }); scheduleExpiry(); break;
			case "inviteGone": emit({ invites: state.invites.filter((item) => item.id !== message.inviteId) }); scheduleExpiry(); break;
			case "error": emit({ error: message.error }); break;
		}
	};
	ws.onclose = (event) => {
		if (socket !== ws) return;
		socket = null;
		if (!running) return;
		if (event.code === 4401) { running = false; emit({ status: "offline", snapshot: null, invites: [], error: "Sesión vencida. Entrá de nuevo." }); return; }
		if (!getStoredAuth()) { running = false; emit({ status: "guest", snapshot: null, invites: [], error: null }); return; }
		emit({ status: "offline", error: "No se pudo conectar. Reintentando." });
		const delay = Math.min(30000, 1000 * 2 ** Math.min(attempts++, 5));
		retry = setTimeout(connect, Math.min(30000, delay * (0.8 + Math.random() * 0.4)));
	};
	ws.onerror = () => ws.close();
}
function refresh(): Promise<void> {
	// The answer on its way may predate this change, so it is asked once more.
	if (pendingRefresh) { refreshAgain = true; return pendingRefresh; }
	const current = generation;
	const load = async (): Promise<void> => {
		do {
			refreshAgain = false;
			const snapshot = await apiFetch<SocialSnapshot>("/social");
			if (generation !== current) return;
			applySnapshot(snapshot);
		} while (refreshAgain);
	};
	pendingRefresh = load().catch((error: unknown) => {
		if (generation === current) emit({ error: error instanceof Error ? error.message : "No se pudo cargar." });
		throw error;
	}).finally(() => { if (generation === current) pendingRefresh = null; });
	return pendingRefresh;
}
const path = (id: string) => encodeURIComponent(id);
const post = <T>(url: string, body?: unknown) => apiFetch<T>(url, { method: "POST", ...(body ? { body: JSON.stringify(body) } : {}) });
const remove = (url: string) => apiFetch<unknown>(url, { method: "DELETE" });
const change = async (task: Promise<unknown>) => { await task; await refresh(); };
export const social = {
	get state() { return state; },
	subscribe(fn: Listener) { listeners.add(fn); fn(state); return () => { listeners.delete(fn); }; },
	start() { if (running) return; running = true; connect(); },
	stop() { running = false; generation++; pendingRefresh = null; clearTimeout(retry); clearTimeout(expiry); const ws = socket; socket = null; ws?.close(); confirmedSettings = null; emit({ status: "guest", snapshot: null, invites: [], error: null }); },
	refresh,
	searchUsers(q: string) { return apiFetch<UserSearchResult[]>(`/social/users?q=${encodeURIComponent(q)}`); },
	request(id: string) { return change(post("/social/requests", { userId: id })); },
	accept(id: string) { return change(post(`/social/requests/${path(id)}/accept`)); },
	reject(id: string) { return change(post(`/social/requests/${path(id)}/reject`)); },
	cancel(id: string) { return change(remove(`/social/requests/${path(id)}`)); },
	removeFriend(id: string) { return change(remove(`/social/friends/${path(id)}`)); },
	block(id: string) { return change(post("/social/blocks", { userId: id })); },
	unblock(id: string) { return change(remove(`/social/blocks/${path(id)}`)); },
	updateSettings(patch: Partial<PlatformSettings>) {
		if (!state.snapshot || !confirmedSettings) return Promise.reject(new Error("No se pudieron guardar los ajustes."));
		const item = { patch }; settingsPending.push(item);
		emit({ snapshot: { ...state.snapshot, settings: settingsView() } });
		const task = settingsQueue.catch(() => {}).then(() => apiFetch<PlatformSettings>("/social/settings", { method: "PUT", body: JSON.stringify(patch) })).then((settings) => { confirmedSettings = settings; }).finally(() => {
			settingsPending = settingsPending.filter((entry) => entry !== item);
			if (state.snapshot && confirmedSettings) emit({ snapshot: { ...state.snapshot, settings: settingsView() } });
		});
		settingsQueue = task; return task;
	},
	invite(id: string) { return post<unknown>("/social/invites", { userId: id }); },
	async acceptInvite(id: string) { const result = await post<{ slug: string; roomId: string }>(`/social/invites/${path(id)}/accept`); emit({ invites: state.invites.filter((item) => item.id !== id) }); scheduleExpiry(); return result; },
	async declineInvite(id: string) { await post(`/social/invites/${path(id)}/decline`); emit({ invites: state.invites.filter((item) => item.id !== id) }); scheduleExpiry(); },
	joinFriend(id: string) { return post<{ slug: string; roomId: string }>(`/social/friends/${path(id)}/join`); },
};

// Whoever signs in, from whichever screen, gets their own connection.
if (typeof window !== "undefined") window.addEventListener("viper:auth-change", () => { social.stop(); social.start(); });

export function createUserSearch(onResult: (results: UserSearchResult[], status: string) => void) {
	let version = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	return {
		search(query: string) {
			const current = ++version; clearTimeout(timer);
			if (query.trim().length < 3) { onResult([], ""); return; }
			onResult([], "Buscando…");
			timer = setTimeout(() => { void social.searchUsers(query.trim()).then((results) => { if (current === version) onResult(results, results.length ? "" : "No encontramos personas."); }).catch((error: unknown) => { if (current === version) onResult([], error instanceof Error ? error.message : "No se pudo buscar."); }); }, 300);
		},
		stop() { version++; clearTimeout(timer); },
	};
}
