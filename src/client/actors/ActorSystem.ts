import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { ActorBody } from "./ActorBody";
import { ActorReactions } from "./ActorReactions";
import { ActorRunner, type ActorWorld } from "./ActorRunner";
import { ACTOR_OBJECT_TYPE, MAIN_ROUTINE_ID, normalizeActor, normalizePlaces, type ActorAction, type ActorChoiceResult, type ActorDefinition, type ActorReactionEffect } from "../../../server/shared/actorContract";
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
	reactions: ActorReactions;
	/** Someone is talking to it: the routine waits and it faces them. */
	talking: string | null;
	/** A short look or emote that a reaction plays over the routine. */
	gesture: { remaining: number; look: boolean } | null;
}
export interface ActorTalkTarget { uuid: string; name: string; conversationId: string; busy: boolean }
export interface ActorLogLine { text: string; level: "info" | "warn" | "signal" }
export interface ActorPreviewState { uuid: string | null; status: "stopped" | "playing" | "paused"; label: string; log: ActorLogLine[] }

const SCAN_SECONDS = 0.25;
const LOAD_WAIT_SECONDS = 5;
const FLOOR_WARNING_SECONDS = 3;
const LOG_LINES = 30;
const LOOK_SECONDS = 2.5;
const SAY_SECONDS = 4;
/** Reach of the F key, the same as every other interaction in the game. */
export const TALK_REACH = 3;
const CHEST = 1.2;
/** Same as a character: sees walls and floors, not players or actors. */
const SIGHT_GROUPS = (0x0002 << 16) | 0xfffd;
const RIVALS = new Set(["interaction_button", "gravity_sphere", "camera_panel", "motorbike"]);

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
	private inviteListeners = new Set<(uuid: string, conversationId: string) => void>();
	private sinceScan = SCAN_SECONDS;
	private simulating = false;
	readonly previewState: ActorPreviewState = { uuid: null, status: "stopped", label: "Detenido", log: [] };

	constructor(private game: any) {}

	onPreviewChange(cb: () => void) { return listen(this.previewListeners, cb); }
	onSay(cb: (uuid: string, text: string, seconds: number) => void) { return listen(this.sayListeners, cb); }
	onTalk(cb: (uuid: string, conversationId: string, seconds: number) => void) { return listen(this.talkListeners, cb); }
	/** A reaction opens a conversation by itself. */
	onInvite(cb: (uuid: string, conversationId: string) => void) { return listen(this.inviteListeners, cb); }
	getDefinition(uuid: string): ActorDefinition | null { return this.actors.get(uuid)?.definition ?? null; }
	getBody(uuid: string): ActorBody | null { return this.actors.get(uuid)?.body ?? null; }

	/** Which card of the routine the previewed actor is on. */
	previewAt(): { routineId: string | null; pointId: string | null; actionId: string | null } | null {
		const entry = this.actors.get(this.previewState.uuid ?? "");
		if (!entry) return null;
		const { routineId, pointIndex, actionId } = entry.runner.state;
		return { routineId, actionId, pointId: entry.definition.routines.find((r) => r.id === routineId)?.points[pointIndex]?.id ?? null };
	}
	private isActive(uuid: string) { return this.simulating || (this.previewState.uuid === uuid && this.previewState.status === "playing"); }
	/** The conversation F would open: the one offered at this point of the routine, or the one for "al hablarle". */
	private offeredTalk(entry: Entry): string | null {
		const { phase, routineId, pointIndex, actionId } = entry.runner.state;
		const action = phase === "actions" ? entry.definition.routines.find((r) => r.id === routineId)?.points[pointIndex]?.actions.find((a) => a.id === actionId) : undefined;
		const interact = entry.definition.reactions.find((r) => r.trigger === "interact");
		const id = action?.type === "talk" ? action.conversationId : interact?.effect.type === "talk" ? interact.effect.conversationId : null;
		return entry.definition.conversations.some((c) => c.id === id) ? id : null;
	}
	/** The actor in front of the player that answers to F, unless a button or a vehicle is closer. */
	talkTarget(from: THREE.Vector3): ActorTalkTarget | null {
		let best: Entry | null = null, reach = TALK_REACH;
		for (const [uuid, entry] of this.actors) {
			const distance = entry.body.position.distanceTo(from);
			if (distance < reach && this.isActive(uuid) && (this.offeredTalk(entry) || entry.reactions.hasInteract) && this.canSee(entry, from)) { best = entry; reach = distance; }
		}
		if (!best) return null;
		for (const object of this.objects.values()) if (RIVALS.has(object.userData.mapObjectType) && object.position.distanceTo(from) < reach) return null;
		return { uuid: best.object.userData.uuid, name: best.definition.name, conversationId: this.offeredTalk(best) ?? "", busy: !!best.talking };
	}
	/** F on an actor that reacts without a conversation. */
	interact(uuid: string): boolean { return this.actors.get(uuid)?.reactions.interact() ?? false; }
	/** One person at a time. The routine waits exactly where it is. */
	beginTalk(uuid: string, conversationId: string): boolean {
		const entry = this.actors.get(uuid);
		if (!entry || entry.talking || !this.isActive(uuid) || !entry.definition.conversations.some((c) => c.id === conversationId)) return false;
		this.endGesture(entry);
		entry.talking = conversationId;
		entry.runner.interrupt("talk");
		return true;
	}
	isTalking(uuid: string) { return !!this.actors.get(uuid)?.talking; }
	endTalk(uuid: string) {
		const entry = this.actors.get(uuid);
		if (!entry?.talking) return;
		entry.talking = null;
		entry.runner.talkFinished();
		entry.runner.resume();
	}
	/** What an answer does to the world, once the conversation accepted it. */
	applyChoice(uuid: string, result: ActorChoiceResult) {
		const entry = this.actors.get(uuid);
		if (entry && result.type !== "goto" && result.type !== "close") this.applyEffect(entry, result);
	}
	/** A signal of the map reached the actors. */
	onSignal(name: string) { if (this.simulating) for (const entry of [...this.actors.values()]) entry.reactions.signal(name); }

	private canSee(entry: Entry, player: THREE.Vector3): boolean {
		const from = entry.body.position.clone(), to = player.clone();
		from.y += CHEST * entry.definition.scale; to.y += CHEST;
		const direction = to.sub(from), distance = direction.length();
		if (distance < 0.01) return true;
		return !this.game.world.castRay(new RAPIER.Ray(from, direction.divideScalar(distance)), distance, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, SIGHT_GROUPS);
	}
	/** False = not now, the reaction stays ready. */
	private applyEffect(entry: Entry, effect: ActorReactionEffect): boolean {
		const uuid = entry.object.userData.uuid as string;
		if (entry.talking) return false;
		switch (effect.type) {
			case "look": case "emote": {
				if (entry.gesture) return false;
				let remaining = LOOK_SECONDS;
				if (effect.type === "emote") {
					const clip = findEmote(this.game, effect.emoteId);
					if (!clip || !entry.body.capabilities.emotes) { this.log(uuid, clip ? "Este modelo no puede hacer emotes." : "Ese emote ya no existe.", "warn"); return true; }
					entry.body.stopEmote(); entry.idle = false;
					entry.body.playEmote(clip, false);
					remaining = clip.duration / (clip.speed || 1);
				}
				entry.runner.interrupt("reaction");
				entry.gesture = { remaining, look: effect.type === "look" };
				return true;
			}
			case "say": for (const cb of [...this.sayListeners]) cb(uuid, effect.text, SAY_SECONDS); return true;
			case "talk": for (const cb of [...this.inviteListeners]) cb(uuid, effect.conversationId); return !!entry.talking;
			case "routine": {
				const { routineId, phase } = entry.runner.state;
				if (routineId === effect.routineId && phase !== "finished") return false;
				this.endGesture(entry);
				entry.runner.startRoutine(effect.routineId);
				return true;
			}
			case "signal": this.sendSignal(uuid, effect.signal); return true;
		}
	}
	private endGesture(entry: Entry) {
		if (!entry.gesture) return;
		if (!entry.gesture.look) entry.body.stopEmote();
		entry.gesture = null;
		entry.runner.resume();
	}
	private sendSignal(uuid: string, signal: string) {
		if (!signal) return;
		if (this.simulating) this.game.emitSignal?.(signal);
		else this.log(uuid, `Señal «${signal}» (en prueba no se envía)`, "signal");
	}
	private face(entry: Entry, dt: number) {
		const player = this.nearestPlayer(entry.body.position);
		if (player) entry.body.turnTowards(Math.atan2(player.x - entry.body.position.x, player.z - entry.body.position.z), dt);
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
		entry.talking = null;
		entry.gesture = null;
		this.createBrain(entry);
		entry.idle = false;
		entry.floorWait = 0;
	}
	private createBrain(entry: Entry) {
		entry.runner = new ActorRunner(entry.definition, this.makeWorld(entry));
		entry.reactions = new ActorReactions(entry.definition.reactions, (reaction) => this.applyEffect(entry, reaction.effect));
		entry.runner.onRoutineEnd = () => entry.reactions.routineEnded();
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
			emitSignal: (signal) => this.sendSignal(uuid, signal),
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
		if (running) {
			const player = this.nearestPlayer(entry.body.position);
			if (entry.talking || entry.gesture?.look) this.face(entry, dt);
			if (entry.gesture && (entry.gesture.remaining -= dt) <= 0) this.endGesture(entry);
			entry.reactions.update(dt, player ? entry.body.position.distanceTo(player) : null, () => !!player && this.canSee(entry, player));
			entry.runner.update(dt);
		}
		this.updateIdle(entry, running);
		entry.body.update(dt, standing);
		if (previewed) {
			const doing = entry.talking ? "Conversando" : entry.gesture ? "Reaccionando" : entry.runner.state.label;
			const label = active && !standing && entry.floorWait >= FLOOR_WARNING_SECONDS ? "Sin suelo debajo" : doing;
			if (label !== this.previewState.label) { this.previewState.label = label; this.notifyPreview(); }
		}
	}
	/** The waiting animation plays whenever the routine leaves the body free. */
	private updateIdle(entry: Entry, running: boolean) {
		const { phase, routineId, pointIndex, actionId } = entry.runner.state;
		const action = entry.definition.routines.find((r) => r.id === routineId)?.points[pointIndex]?.actions.find((a) => a.id === actionId);
		const busy = running && (phase === "walking" || phase === "using" || phase === "returning" || action?.type === "emote" || (!!entry.gesture && !entry.gesture.look));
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
		const entry = { object, body: new ActorBody(scene, this.game.world), definition, raw: null, emotes: null, home: new THREE.Vector3(), homeRotation: new THREE.Quaternion(), idle: false, loadWait: 0, floorWait: 0, talking: null, gesture: null } as unknown as Entry;
		entry.body.onLoadError = () => this.log(uuid, "No se pudo cargar el modelo; se usa la apariencia básica.", "warn");
		this.createBrain(entry);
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
		this.inviteListeners.clear();
	}
}
