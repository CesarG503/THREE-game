import * as THREE from "three";
import { ActorBody } from "./ActorBody";
import { ActorRunner, type ActorWorld } from "./ActorRunner";
import { ACTOR_OBJECT_TYPE, normalizeActor, normalizePlaces, type ActorAction, type ActorDefinition } from "../../../server/shared/actorContract";
import { findEmote } from "../character/emotes/emoteConfig";

interface Entry {
	object: THREE.Object3D;
	body: ActorBody;
	runner: ActorRunner;
	definition: ActorDefinition;
	raw: unknown;
	emotes: unknown;
	home: THREE.Vector3;
	homeRotation: THREE.Quaternion;
	idle: boolean;
	loadWait: number;
	floorWait: number;
}
export interface ActorLogLine { text: string; level: "info" | "warn" | "signal" }
export interface ActorPreviewState { uuid: string | null; status: "stopped" | "playing" | "paused"; label: string; log: ActorLogLine[] }

const SCAN_SECONDS = 0.25;
const LOAD_WAIT_SECONDS = 5;
const FLOOR_WARNING_SECONDS = 3;
const LOG_LINES = 30;

function listen<T>(set: Set<T>, callback: T): () => void {
	set.add(callback);
	return () => { set.delete(callback); };
}

/** Keeps one body and one routine per actor object of the map, and runs them in play and in "Probar". */
export class ActorSystem {
	private actors = new Map<string, Entry>();
	private objects = new Map<string, THREE.Object3D>();
	private reservations = new Map<string, string>();
	private previewListeners = new Set<() => void>();
	private sayListeners = new Set<(uuid: string, text: string, seconds: number) => void>();
	private talkListeners = new Set<(uuid: string, conversationId: string, seconds: number) => void>();
	private sinceScan = SCAN_SECONDS;
	private simulating = false;
	readonly previewState: ActorPreviewState = { uuid: null, status: "stopped", label: "Detenido", log: [] };

	constructor(private game: any) {}

	onPreviewChange(cb: () => void) { return listen(this.previewListeners, cb); }
	onSay(cb: (uuid: string, text: string, seconds: number) => void) { return listen(this.sayListeners, cb); }
	onTalk(cb: (uuid: string, conversationId: string, seconds: number) => void) { return listen(this.talkListeners, cb); }
	getBody(uuid: string): ActorBody | null { return this.actors.get(uuid)?.body ?? null; }

	/** Which card of the routine the previewed actor is on. */
	previewAt(): { routineId: string | null; pointId: string | null; actionId: string | null } | null {
		const entry = this.actors.get(this.previewState.uuid ?? "");
		if (!entry) return null;
		const { routineId, pointIndex, actionId } = entry.runner.state;
		return { routineId, actionId, pointId: entry.definition.routines.find((r) => r.id === routineId)?.points[pointIndex]?.id ?? null };
	}
	/** Runs one actor for real, alone: its signals are listed, never sent, and the map data is not touched. */
	startPreview(uuid: string): boolean {
		this.scan();
		const entry = this.actors.get(uuid);
		if (!entry || this.simulating) return false;
		this.stopPreview();
		Object.assign(this.previewState, { uuid, status: "playing", log: [] });
		this.goHome(entry);
		this.previewState.label = entry.runner.state.label;
		this.notifyPreview();
		return true;
	}
	pausePreview() { this.setPreviewStatus("playing", "paused"); }
	resumePreview() { this.setPreviewStatus("paused", "playing"); }
	restartPreview() { const { uuid } = this.previewState; if (uuid) this.startPreview(uuid); }
	stopPreview() {
		const { uuid } = this.previewState;
		if (!uuid) return;
		Object.assign(this.previewState, { uuid: null, status: "stopped", label: "Detenido" });
		const entry = this.actors.get(uuid);
		if (entry) this.goHome(entry);
		this.notifyPreview();
	}
	/** Call after changing `logicProperties.actor`, so the change shows at once. */
	notifyEdited(uuid: string) { const entry = this.actors.get(uuid); if (entry) this.configure(entry); else this.scan(); }

	private setPreviewStatus(from: ActorPreviewState["status"], to: ActorPreviewState["status"]) {
		if (this.previewState.status !== from) return;
		this.previewState.status = to;
		this.notifyPreview();
	}
	private notifyPreview() { for (const cb of [...this.previewListeners]) cb(); }
	private log(uuid: string, text: string, level: ActorLogLine["level"]) {
		if (this.previewState.uuid !== uuid) return;
		this.previewState.log.push({ text, level });
		if (this.previewState.log.length > LOG_LINES) this.previewState.log.shift();
		this.notifyPreview();
	}

	private goHome(entry: Entry) {
		entry.runner.dispose();
		entry.body.stopEmote();
		entry.body.placeAt(entry.object.position, entry.object.rotation.y);
		entry.runner = new ActorRunner(entry.definition, this.makeWorld(entry));
		entry.idle = false;
		entry.floorWait = 0;
	}
	private configure(entry: Entry) {
		entry.raw = entry.object.userData.logicProperties?.actor;
		entry.emotes = this.game.gameConfig?.emotes;
		entry.definition = normalizeActor(entry.raw);
		entry.home.copy(entry.object.position);
		entry.homeRotation.copy(entry.object.quaternion);
		entry.body.setAppearance(entry.definition.appearance);
		entry.body.setScale(entry.definition.scale);
		entry.body.setGait(entry.definition.gait, entry.definition.speed);
		this.goHome(entry);
	}

	private nearestPlayer(from: THREE.Vector3): THREE.Vector3 | null {
		const remote = Array.from(this.game.networkManager?.remotePlayers?.values?.() ?? [], (p: any) => p.position ?? p.model?.position ?? p.targetPosition);
		let best: THREE.Vector3 | null = null;
		for (const at of [this.game.character?.getPosition?.(), ...remote]) {
			if (at && (!best || from.distanceToSquared(at) < from.distanceToSquared(best))) best = at;
		}
		return best;
	}
	private lookYaw(entry: Entry, action: ActorAction): number | null {
		if (action.type !== "look") return null;
		const from = entry.body.position;
		const target = action.target === "point" ? action.pos
			: action.target === "object" ? this.objects.get(action.objectId ?? "")?.position
			: this.nearestPlayer(from);
		return target ? Math.atan2(target.x - from.x, target.z - from.z) : null;
	}
	/** Place points are local to their object: they rotate and move with it, and ignore its scale. */
	private resolvePlace(objectId: string, placeId: string) {
		const object = this.objects.get(objectId);
		const place = object && normalizePlaces(object.userData.logicProperties?.places).find((p) => p.id === placeId);
		if (!object || !place) return null;
		const toMap = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z).applyQuaternion(object.quaternion).add(object.position);
		const facing = new THREE.Vector3(Math.sin(place.yaw), 0, Math.cos(place.yaw)).applyQuaternion(object.quaternion);
		return { approach: toMap(place.approach), use: toMap(place.use), yaw: Math.atan2(facing.x, facing.z), enabled: place.enabled, name: place.name };
	}
	private makeWorld(entry: Entry): ActorWorld {
		const uuid = entry.object.userData.uuid as string;
		return {
			position: () => ({ x: entry.body.position.x, y: entry.body.position.y, z: entry.body.position.z }),
			moveTowards: (target, speed, dt) => entry.body.moveTowards(new THREE.Vector3(target.x, target.y, target.z), speed, dt),
			turnTowards: (yaw, dt) => entry.body.turnTowards(yaw, dt),
			faceTarget: (action) => this.lookYaw(entry, action),
			playEmote: (id, loop) => {
				const clip = findEmote(this.game, id);
				if (!clip || !entry.body.capabilities.emotes) return null;
				entry.body.playEmote(clip, loop);
				entry.idle = false;
				return clip.duration / (clip.speed || 1);
			},
			stopEmote: () => { entry.body.stopEmote(); entry.idle = false; },
			resolvePlace: (objectId, placeId) => this.resolvePlace(objectId, placeId),
			claimPlace: (objectId, placeId) => {
				const key = `${objectId}:${placeId}`, owner = this.reservations.get(key);
				if (owner && owner !== uuid) return "busy";
				this.reservations.set(key, uuid);
				return "ok";
			},
			releasePlace: (objectId, placeId) => {
				const key = `${objectId}:${placeId}`;
				if (this.reservations.get(key) === uuid) this.reservations.delete(key);
			},
			say: (text, seconds) => { for (const cb of [...this.sayListeners]) cb(uuid, text, seconds); },
			openTalk: (id, seconds) => { for (const cb of [...this.talkListeners]) cb(uuid, id, seconds); },
			emitSignal: (signal) => {
				if (this.simulating) this.game.emitSignal?.(signal);
				else this.log(uuid, `Señal «${signal}» (en prueba no se envía)`, "signal");
			},
			status: (text, level) => this.log(uuid, text, level),
		};
	}

	update(dt: number) {
		this.sinceScan += dt;
		if (this.sinceScan >= SCAN_SECONDS) { this.sinceScan = 0; this.scan(); }
		const simulating = this.game.gameMode !== "editor" || !!this.game.constructionMenu?.logicSystem?.configRuntime?.isPlaying;
		if (simulating !== this.simulating) {
			if (simulating) this.stopPreview();
			this.simulating = simulating;
			for (const entry of this.actors.values()) this.goHome(entry);
		}
		for (const [uuid, entry] of this.actors) this.updateActor(uuid, entry, dt);
	}
	private updateActor(uuid: string, entry: Entry, dt: number) {
		const previewed = this.previewState.uuid === uuid;
		if (previewed && this.previewState.status === "paused") return;
		const active = this.simulating || previewed;
		const loading = entry.body.loading && entry.loadWait < LOAD_WAIT_SECONDS;
		if (loading) entry.loadWait += dt;
		// Standing at home while editing keeps the character exactly where the creator put it.
		const standing = active && entry.body.settle();
		if (active && !standing && entry.floorWait < FLOOR_WARNING_SECONDS) {
			entry.floorWait += dt;
			if (entry.floorWait >= FLOOR_WARNING_SECONDS) this.log(uuid, "No hay suelo debajo del personaje. Movelo sobre una superficie.", "warn");
		}
		const running = standing && !loading;
		if (running) entry.runner.update(dt);
		this.updateIdle(entry, running);
		entry.body.update(dt, standing);
		if (previewed) {
			const label = active && !standing && entry.floorWait >= FLOOR_WARNING_SECONDS ? "Sin suelo debajo" : entry.runner.state.label;
			if (label !== this.previewState.label) { this.previewState.label = label; this.notifyPreview(); }
		}
	}
	/** The waiting animation plays whenever the routine leaves the body free. */
	private updateIdle(entry: Entry, running: boolean) {
		const { phase, routineId, pointIndex, actionId } = entry.runner.state;
		const action = entry.definition.routines.find((r) => r.id === routineId)?.points[pointIndex]?.actions.find((a) => a.id === actionId);
		const busy = running && (phase === "walking" || phase === "using" || phase === "returning" || action?.type === "emote");
		const free = !busy && !entry.body.loading;
		if (free && !entry.idle) {
			const clip = findEmote(this.game, entry.definition.idleEmoteId);
			if (clip && entry.body.capabilities.emotes) { entry.body.playEmote(clip, true); entry.idle = true; }
		} else if (!free && entry.idle) { entry.body.stopEmote(); entry.idle = false; }
	}

	private scan() {
		const scene: THREE.Scene | undefined = this.game.sceneManager?.scene;
		if (!scene || !this.game.world) return;
		this.objects.clear();
		for (const object of scene.children) if (typeof object.userData.uuid === "string") this.objects.set(object.userData.uuid, object);
		for (const [uuid, entry] of this.actors) if (this.objects.get(uuid) !== entry.object) this.remove(uuid, entry);
		for (const key of this.reservations.keys()) if (!this.objects.has(key.split(":")[0]!)) this.reservations.delete(key);
		for (const [uuid, object] of this.objects) {
			if (object.userData.mapObjectType !== ACTOR_OBJECT_TYPE) continue;
			const entry = this.actors.get(uuid);
			if (!entry) this.add(uuid, object, scene);
			else if (entry.raw !== object.userData.logicProperties?.actor || entry.emotes !== this.game.gameConfig?.emotes
				|| !entry.home.equals(object.position) || !entry.homeRotation.equals(object.quaternion)) this.configure(entry);
		}
	}
	private add(uuid: string, object: THREE.Object3D, scene: THREE.Scene) {
		const definition = normalizeActor(object.userData.logicProperties?.actor);
		const entry = { object, body: new ActorBody(scene, this.game.world), definition, raw: null, emotes: null, home: new THREE.Vector3(), homeRotation: new THREE.Quaternion(), idle: false, loadWait: 0, floorWait: 0 } as unknown as Entry;
		entry.body.onLoadError = () => this.log(uuid, "No se pudo cargar el modelo; se usa la apariencia básica.", "warn");
		entry.runner = new ActorRunner(definition, this.makeWorld(entry));
		this.actors.set(uuid, entry);
		this.configure(entry);
	}
	private remove(uuid: string, entry: Entry) {
		this.actors.delete(uuid);
		if (this.previewState.uuid === uuid) this.stopPreview();
		entry.runner.dispose();
		entry.body.dispose();
	}
	dispose() {
		for (const [uuid, entry] of [...this.actors]) this.remove(uuid, entry);
		this.objects.clear();
		this.reservations.clear();
		this.previewListeners.clear();
		this.sayListeners.clear();
		this.talkListeners.clear();
	}
}
