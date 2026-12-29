import { liftLandings, liftOf, nearestLanding, rideLift, type Ride } from "../utils/Lifts";
import { clipFor, SEAT_DROP, SEAT_SECONDS, seated, SIT } from "./seating";
import { startRelativeSequence } from "../utils/RelativeMotion";
import { fadeCharacter, fadeStep } from "../camera/characterFade";
import { doorOf, walksThrough } from "../utils/Doors";
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { ActorBody } from "./ActorBody";
import { ActorNet, type ActorRole } from "./ActorNet";
import { ActorReactions } from "./ActorReactions";
import { ActorRunner, type ActorWorld } from "./ActorRunner";
import { ACTOR_OBJECT_TYPE, MAIN_ROUTINE_ID, normalizeActor, normalizePlaces, type ActorAction, type ActorChoiceResult, type ActorDefinition, type ActorReaction, type ActorReactionEffect, type ActorShot } from "../../../server/shared/actorContract";
import { moverSignals, vehicleSignals, type ActorNetState } from "../../../server/shared/actorNet";
import { trackEngine } from "../platform/telemetry";
import { findEmote } from "../character/emotes/emoteConfig";
import type { EmoteClip } from "../character/emotes/emote.types";
import { restoreVehicleMotion } from "../vehicles/vehicleEvents";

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
	/** Sitting: from the spot in front (0) to the seat (1). */
	seat: { from: THREE.Vector3; to: THREE.Vector3; part: number } | null;
	ride: Ride | null;
	fade?: number;
	loadWait: number;
	floorWait: number;
	reactions: ActorReactions;
	/** Someone is talking to it: the routine waits and it faces them. */
	talking: string | null;
	/** A short look or emote that a reaction plays over the routine. */
	gesture: { remaining: number; look: boolean } | null;
	/** Who it is talking to in a shared room. */
	talker: string | null;
	/** Emote on the body, whoever asked for it. */
	emote: { id: string; loop: boolean } | null;
	/** An emote that belongs to a camera moment of a conversation, on this screen only. */
	shotEmote: boolean;
	/** The route's camera moment that was last offered to a guest. */
	shotSeen: string;
	/** What the host last said about it, and what this host last told the others. */
	remote: ActorNetState | null;
	sent: string;
}
export interface ActorTalkTarget { uuid: string; name: string; conversationId: string; busy: boolean }
export interface ActorLogLine { text: string; level: "info" | "warn" | "signal" }
/** `isolated` = nobody comes near and no signal arrives: only the routine is tried. */
export interface ActorPreviewState { isolated: boolean; uuid: string | null; status: "stopped" | "playing" | "paused"; label: string; log: ActorLogLine[] }

const SCAN_SECONDS = 0.25;
const LOAD_WAIT_SECONDS = 5;
const FLOOR_WARNING_SECONDS = 3;
const LOG_LINES = 30;
const LOOK_SECONDS = 2.5;
const SEND_SECONDS = 0.1;
/** Everything again, so a dropped or refused state heals by itself. */
const FULL_SEND_SECONDS = 2;
const SAY_SECONDS = 4;
/** Reach of the F key, the same as every other interaction in the game. */
export const TALK_REACH = 3;
const CHEST = 1.2;
/** Same as a character: sees walls and floors, not players or actors. */
export const SIGHT_GROUPS = (0x0002 << 16) | 0xfffd;
const RIVALS = new Set(["interaction_button", "gravity_sphere", "camera_panel", "motorbike"]);

const remotePosition = (player: any): THREE.Vector3 | null => player?.position ?? player?.model?.position ?? player?.targetPosition ?? null;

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
	private shotListeners = new Set<(uuid: string, actionId: string, shot: ActorShot, preview: boolean) => void>();
	private sinceScan = SCAN_SECONDS;
	private simulating = false;
	readonly previewState: ActorPreviewState = { isolated: false, uuid: null, status: "stopped", label: "Detenido", log: [] };

	private sinceSend = 0;
	private doors: THREE.Object3D[] = [];
	private doorAsked = new WeakMap<THREE.Object3D, number>();
	private sinceFullSend = 0;
	private fromServer = false;
	/** Doors, lift buttons: what moves pieces of the map when used. */
	private movers = new Set<string>();
	private vehicleSignals = new Set<string>();
	private shared: string | null = null;
	readonly net: ActorNet;

	constructor(private game: any) {
		this.net = new ActorNet(game, {
			roleChanged: (role, states) => this.changeRole(role, states),
			states: (states) => { for (const state of states) { const entry = this.actors.get(state.id); if (entry) entry.remote = state; } },
			talks: (talks) => { for (const { actorId, playerId } of talks) this.holdForTalk(actorId, playerId); },
			talk: (actorId, playerId) => this.holdForTalk(actorId, playerId),
			end: ({ actorId, effect }) => {
				this.endTalk(actorId);
				if (effect && this.net.role === "host") this.applyChoice(actorId, effect);
			},
			signal: (signal) => { this.fromServer = true; try { this.game.emitSignal?.(signal); } finally { this.fromServer = false; } },
			say: (actorId, text, seconds) => { for (const cb of [...this.sayListeners]) cb(actorId, text, seconds); },
			interact: (actorId) => { this.actors.get(actorId)?.reactions.interact(); },
			heard: (signal) => { for (const entry of [...this.actors.values()]) entry.reactions.signal(signal); },
			mapObjects: () => [...this.moverPieces(), ...[...this.actors].map(([uuid, { object }]) => ({ type: ACTOR_OBJECT_TYPE, uuid, logicProperties: { actor: object.userData.logicProperties?.actor } }))],
		});
	}
	private *moverPieces() {
		for (const [uuid, { position, userData }] of this.objects) {
			const sequences = userData.logicProperties?.sequences ?? [];
			const vehicle = userData.logicProperties?.vehicle;
			if (sequences.length || vehicle || this.movers.has(uuid)) yield { type: userData.mapObjectType, uuid, pos: { x: position.x, y: position.y, z: position.z }, originalScale: userData.originalScale, logicProperties: { sequences, vehicle } };
		}
	}
	/** The player is about to use something: the others see it too if it moves pieces of the map. */
	shareTrigger(uuid: string): void {
		if (!this.simulating || !this.net.online || !this.movers.has(uuid)) return;
		this.net.send({ op: "press", signal: uuid });
		this.shared = uuid;
	}
	shareVehicleSignal(signal: string): void {
		if (!this.simulating || !this.net.online || !this.vehicleSignals.has(signal) || this.game.roomDay?.listens(signal)) return;
		this.net.send({ op: "press", signal });
		this.shared = signal;
	}
	/** Only one client decides; the rest show it. */
	private get deciding() { return this.net.role === "solo" || this.net.role === "host"; }
	private changeRole(role: ActorRole, states: ActorNetState[]) {
		for (const state of states) { const entry = this.actors.get(state.id); if (entry) entry.remote = state; }
		if (role !== "solo" && role !== "host") return;
		// Taking over from someone else: from where the characters are, not from the start.
		for (const entry of this.actors.values()) {
			const { remote } = entry;
			entry.remote = null;
			entry.sent = "";
			entry.talking = entry.talker = null;
			if (!remote) continue;
			this.goHome(entry);
			entry.body.placeAt(new THREE.Vector3(remote.x, remote.y, remote.z), remote.yaw);
			entry.runner.restore(remote);
		}
	}
	private holdForTalk(actorId: string, playerId: string) {
		const entry = this.actors.get(actorId);
		if (!entry) return;
		this.endGesture(entry);
		entry.talking = "shared";
		entry.talker = playerId;
		if (this.net.role === "host") entry.runner.interrupt("talk");
	}
	private sendStates(dt: number) {
		this.sinceFullSend += dt;
		if ((this.sinceSend += dt) < SEND_SECONDS) return;
		this.sinceSend = 0;
		const full = this.sinceFullSend >= FULL_SEND_SECONDS, states: ActorNetState[] = [];
		if (full) this.sinceFullSend = 0;
		const round = (n: number) => Math.round(n * 1000) / 1000;
		for (const [id, entry] of this.actors) {
			const { position, yaw } = entry.body, emote = entry.body.emoteActive ? entry.emote : null;
			const state = { id, x: round(position.x), y: round(position.y), z: round(position.z), yaw: round(Math.atan2(Math.sin(yaw), Math.cos(yaw))), emoteId: emote?.id ?? null, loop: !!emote?.loop, ...entry.runner.progress };
			const key = JSON.stringify(state);
			if (full || key !== entry.sent) { entry.sent = key; states.push(state); }
		}
		if (states.length) this.net.send({ op: "states", states });
	}
	private showRemote(entry: Entry, dt: number) {
		const { remote, body } = entry;
		if (remote) {
			body.follow(remote, dt);
			// The host is on the card before `action`. The moment itself is never sent: each screen decides if it sees it.
			const card = `${remote.routineId}:${remote.point}:${remote.action}`;
			if (card !== entry.shotSeen) {
				entry.shotSeen = card;
				const action = entry.definition.routines.find((r) => r.id === remote.routineId)?.points[remote.point]?.actions[remote.action - 1];
				if (action?.type === "shot") this.offerShot(entry.object.userData.uuid, action.id, action.shot);
			}
			if (!entry.shotEmote && remote.emoteId !== (entry.emote?.id ?? null)) {
				const clip = clipFor(remote.emoteId, (id) => findEmote(this.game, id));
				if (clip && body.capabilities.emotes) this.playEmote(entry, clip, remote.loop); else this.stopEmote(entry);
			}
		} else this.updateIdle(entry, false);
		body.update(dt, false);
	}
	private playEmote(entry: Entry, own: EmoteClip, loop: boolean) { const clip = entry.seat ? seated(own) : own; entry.body.playEmote(clip, loop); entry.emote = { id: clip.id, loop }; }
	private stopEmote(entry: Entry) { entry.body.stopEmote(); entry.emote = null; }

	onPreviewChange(cb: () => void) { return listen(this.previewListeners, cb); }
	onSay(cb: (uuid: string, text: string, seconds: number) => void) { return listen(this.sayListeners, cb); }
	onTalk(cb: (uuid: string, conversationId: string, seconds: number) => void) { return listen(this.talkListeners, cb); }
	/** A camera moment of a route starts. */
	onShot(cb: (uuid: string, actionId: string, shot: ActorShot, preview: boolean) => void) { return listen(this.shotListeners, cb); }
	private offerShot(uuid: string, actionId: string, shot: ActorShot) { for (const cb of [...this.shotListeners]) cb(uuid, actionId, shot, !this.simulating); }
	/** Pose for a camera moment while talking; null ends it. */
	poseForShot(uuid: string, emoteId: string | null) {
		const entry = this.actors.get(uuid);
		if (!entry || (!emoteId && !entry.shotEmote)) return;
		const clip = emoteId ? findEmote(this.game, emoteId) : null;
		this.stopEmote(entry); entry.idle = false;
		entry.shotEmote = !!clip && entry.body.capabilities.emotes;
		if (clip && entry.shotEmote) this.playEmote(entry, clip, true);
	}
	/** Every character on the map, for whoever draws something over them. */
	*list(): Generator<{ uuid: string; body: ActorBody; definition: ActorDefinition; talking: boolean }> {
		for (const [uuid, { body, definition, talking }] of this.actors) yield { uuid, body, definition, talking: !!talking };
	}
	getObject(uuid: string): THREE.Object3D | null { return this.objects.get(uuid) ?? null; }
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
	/** For one frame, draws see-through whoever stands against the camera: they would cover the whole view. */
	fadeAgainst(camera: THREE.Vector3, dt: number): () => void {
		const undo: (() => void)[] = [];
		for (const entry of this.actors.values()) {
			const { body } = entry, feet = body.position, height = body.height, scale = height / 1.8, above = Math.max(0, camera.y - feet.y - height, feet.y - camera.y);
			const distance = Math.hypot(camera.x - feet.x, camera.z - feet.z, above);
			entry.fade = fadeStep(entry.fade ?? 1, distance, 0.7 * scale, 0.9 * scale, dt);
			if (entry.fade < 1) undo.push(fadeCharacter(body.model, entry.fade));
		}
		return () => { for (const restore of undo) restore(); };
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
		for (const object of this.objects.values()) if ((RIVALS.has(object.userData.mapObjectType) || !!doorOf(object)) && object.position.distanceTo(from) < reach) return null;
		return { uuid: best.object.userData.uuid, name: best.definition.name, conversationId: this.offeredTalk(best) ?? "", busy: !!best.talking };
	}
	/** F on an actor that reacts without a conversation. */
	interact(uuid: string): boolean {
		if (this.simulating && this.net.online) { this.net.send({ op: "interact", actorId: uuid }); return true; }
		return this.actors.get(uuid)?.reactions.interact() ?? false;
	}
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
		entry.talking = entry.talker = null;
		this.poseForShot(uuid, null);
		entry.runner.talkFinished();
		entry.runner.resume();
	}
	/** What an answer does to the world, once the conversation accepted it. */
	applyChoice(uuid: string, result: ActorChoiceResult) {
		const entry = this.actors.get(uuid);
		if (entry && result.type !== "goto" && result.type !== "close") this.applyEffect(entry, result);
	}
	/** A signal of the map reached the actors. */
	onSignal(name: string) {
		if (!this.simulating) return;
		// A button pressed on a guest's screen: the host is the one that reacts.
		const told = this.shared === name;
		this.shared = null;
		if (this.net.role === "guest") { if (!this.fromServer && !told) this.net.send({ op: "heard", signal: name }); return; }
		for (const entry of [...this.actors.values()]) entry.reactions.signal(name);
	}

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
					this.stopEmote(entry); entry.idle = false;
					this.playEmote(entry, clip, false);
					remaining = clip.duration / (clip.speed || 1);
				}
				entry.runner.interrupt("reaction");
				entry.gesture = { remaining, look: effect.type === "look" };
				return true;
			}
			case "say": this.speak(uuid, effect.text, SAY_SECONDS); return true;
			case "talk":
				if (this.simulating && this.net.role === "host") {
					const playerId = this.nearestPlayerId(entry.body.position);
					if (playerId) this.net.send({ op: "invite", actorId: uuid, conversationId: effect.conversationId, playerId });
					return !!playerId;
				}
				for (const cb of [...this.inviteListeners]) cb(uuid, effect.conversationId); return !!entry.talking;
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
		if (!entry.gesture.look) this.stopEmote(entry);
		entry.gesture = null;
		entry.runner.resume();
	}
	/** Where every character stands. */
	positions(): THREE.Vector3[] { return [...this.actors.values()].map((entry) => entry.body.position); }
	/** Reaches for the doors on the way. Asking again keeps them open while the character is still crossing. */
	private openDoors(entry: Entry, target: { x: number; z: number }) {
		const now = performance.now();
		for (const door of this.doors) {
			if (now - (this.doorAsked.get(door) ?? -Infinity) < 1000 || !walksThrough(door, entry.body.position, target)) continue;
			this.doorAsked.set(door, now);
			this.press(entry, door.userData.uuid);
		}
	}
	/** Uses a door or a button of the map. */
	private press(entry: Entry, id: string) {
		if (this.simulating) { this.sendSignal(entry.object.userData.uuid, id); return; }
		// Trying a routine in the editor sends no signals, but doors and lifts are part of the walk.
		for (const piece of this.objects.values()) for (const sequence of piece.userData.logicProperties?.sequences ?? []) if (sequence.relative && sequence.triggerSignals?.includes(id)) startRelativeSequence(piece, sequence);
	}
	private sendSignal(uuid: string, signal: string) {
		if (!signal) return;
		if (this.simulating && this.net.online) this.net.send({ op: "signal", actorId: uuid, signal });
		else if (this.simulating) this.game.emitSignal?.(signal);
		else this.log(uuid, `Señal «${signal}» (en prueba no se envía)`, "signal");
	}
	private speak(uuid: string, text: string, seconds: number) {
		for (const cb of [...this.sayListeners]) cb(uuid, text, seconds);
		if (this.simulating && this.net.role === "host") this.net.send({ op: "say", actorId: uuid, text, seconds });
	}
	private nearestPlayerId(from: THREE.Vector3): string | null {
		let best = this.net.playerId, reach = this.game.character?.getPosition?.()?.distanceTo(from) ?? Infinity;
		for (const [id, player] of this.game.networkManager?.remotePlayers ?? []) {
			const distance = remotePosition(player)?.distanceTo(from) ?? Infinity;
			if (distance < reach) { best = id; reach = distance; }
		}
		return best;
	}
	private face(entry: Entry, dt: number) {
		const talker = entry.talker && entry.talker !== this.net.playerId ? remotePosition(this.game.networkManager?.remotePlayers?.get(entry.talker)) : entry.talker ? this.game.character?.getPosition?.() : null;
		const player = talker ?? this.nearestPlayer(entry.body.position);
		if (player) entry.body.turnTowards(Math.atan2(player.x - entry.body.position.x, player.z - entry.body.position.z), dt);
	}
	/** Runs one actor for real, alone: its signals are listed, never sent, and the map data is not touched. */
	startPreview(uuid: string, isolated = false): boolean {
		this.scan();
		const entry = this.actors.get(uuid);
		if (!entry || this.simulating) return false;
		this.stopPreview();
		Object.assign(this.previewState, { uuid, isolated, status: "playing", log: [] });
		this.goHome(entry);
		this.previewState.label = entry.runner.state.label;
		this.notifyPreview();
		return true;
	}
	pausePreview() { this.setPreviewStatus("playing", "paused"); }
	resumePreview() { this.setPreviewStatus("paused", "playing"); }
	restartPreview() { const { uuid, isolated } = this.previewState; if (uuid) this.startPreview(uuid, isolated); }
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
		this.stopEmote(entry);
		entry.body.placeAt(entry.object.position, entry.object.rotation.y);
		entry.talking = entry.talker = null;
		entry.gesture = null;
		entry.shotEmote = false;
		this.createBrain(entry);
		entry.idle = false;
		entry.floorWait = 0;
	}
	private createBrain(entry: Entry) {
		entry.runner = new ActorRunner(entry.definition, this.makeWorld(entry));
		entry.reactions = new ActorReactions(entry.definition.reactions, (reaction) => this.react(entry, reaction));
		entry.runner.onRoutineEnd = () => entry.reactions.routineEnded();
	}
	/** Says out loud, while trying, why the character left its routine for a moment. */
	private react(entry: Entry, reaction: ActorReaction): boolean {
		const done = this.applyEffect(entry, reaction.effect);
		if (done && reaction.trigger === "near" && !["say", "signal"].includes(reaction.effect.type)) this.log(entry.object.userData.uuid, "Tu personaje está cerca: hace su reacción «Alguien se acerca» y después sigue. Con «Solo la rutina» lo probás sin interrupciones.", "signal");
		return done;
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
		const remote = Array.from(this.game.networkManager?.remotePlayers?.values?.() ?? [], remotePosition);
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
		return { approach: toMap(place.approach), use: toMap(place.use), yaw: Math.atan2(facing.x, facing.z), enabled: place.enabled, name: place.name, ...(place.seat ? { seat: toMap(place.seat) } : {}) };
	}
	private makeWorld(entry: Entry): ActorWorld {
		const uuid = entry.object.userData.uuid as string;
		return {
			position: () => ({ x: entry.body.position.x, y: entry.body.position.y, z: entry.body.position.z }),
			moveTowards: (target, speed, dt) => { this.openDoors(entry, target); return entry.body.moveTowards(new THREE.Vector3(target.x, target.y, target.z), speed, dt); },
			turnTowards: (yaw, dt) => !!entry.seat || entry.body.turnTowards(yaw, dt),
			sit: (seat, dt) => {
				if (!entry.seat) { this.stopEmote(entry); entry.idle = false; }
				entry.seat ??= { from: entry.body.position.clone(), to: new THREE.Vector3(seat.x, seat.y - SEAT_DROP * entry.definition.scale, seat.z), part: 0 };
				entry.seat.part = Math.min(1, entry.seat.part + dt / SEAT_SECONDS);
				return entry.seat.part >= 1;
			},
			stand: (dt, atOnce) => {
				const { seat } = entry;
				if (!seat) return true;
				seat.part = atOnce ? 0 : Math.max(0, seat.part - dt / SEAT_SECONDS);
				if (seat.part > 0) return false;
				entry.body.hold(seat.from); entry.seat = null; this.stopEmote(entry); entry.idle = false;
				return true;
			},
			faceTarget: (action) => this.lookYaw(entry, action),
			playEmote: (id, loop) => {
				const clip = findEmote(this.game, id);
				if (!clip || !entry.body.capabilities.emotes) return null;
				this.playEmote(entry, clip, loop);
				entry.idle = false;
				return clip.duration / (clip.speed || 1);
			},
			stopEmote: () => { this.stopEmote(entry); entry.idle = false; },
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
			ride: (action, dt) => {
				const cabin = action && this.objects.get(action.objectId);
				if (!cabin || !liftOf(cabin)) { entry.ride = null; return "failed"; }
				const { body } = entry;
				if (entry.ride?.key !== action.id) entry.ride = { key: action.id, from: nearestLanding(liftLandings(cabin), body.position.y), step: "call", time: 0, asked: 0, still: 2, height: 0 };
				const state = rideLift(entry.ride, cabin, (id) => this.objects.get(id), action.stop, {
					position: body.position, walk: (target) => body.moveTowards(target, entry.definition.speed, dt).arrived, hold: (at) => body.hold(at), press: (id) => this.press(entry, id),
				}, dt);
				if (state !== "going") entry.ride = null;
				return state;
			},
			say: (text, seconds) => this.speak(uuid, text, seconds),
			showShot: (actionId, shot) => this.offerShot(uuid, actionId, shot),
			openTalk: (id, seconds) => { for (const cb of [...this.talkListeners]) cb(uuid, id, seconds); },
			emitSignal: (signal) => this.sendSignal(uuid, signal),
			status: (text, level) => { this.log(uuid, text, level); if (level === "warn") trackEngine("actors", text.startsWith("El camino") ? "route_blocked" : "action_failed"); },
		};
	}

	update(dt: number) {
		this.sinceScan += dt;
		if (this.sinceScan >= SCAN_SECONDS) { this.sinceScan = 0; this.scan(); }
		const simulating = this.game.gameMode !== "editor" || !!this.game.constructionMenu?.logicSystem?.configRuntime?.isPlaying;
		if (!simulating) this.net.stop();
		if (simulating !== this.simulating) {
			if (simulating) this.stopPreview();
			this.simulating = simulating;
			for (const entry of this.actors.values()) this.goHome(entry);
		}
		// Editing is not a shared match: "Probar" and a run from the editor stay on this screen.
		if (simulating && this.game.gameMode !== "editor" && (this.actors.size || this.movers.size || this.vehicleSignals.size)) {
			if (this.game.networkManager) this.game.networkManager.onActorLateSignal = (signal: string, elapsed: number) => restoreVehicleMotion(this.game, signal, elapsed);
			this.net.update(dt);
		}
		for (const [uuid, entry] of this.actors) {
			if (simulating && !this.deciding) this.showRemote(entry, dt); else this.updateActor(uuid, entry, dt);
		}
		if (this.net.role === "host") this.sendStates(dt);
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
			if ((entry.talking || entry.gesture?.look) && !entry.seat) this.face(entry, dt);
			if (entry.gesture && (entry.gesture.remaining -= dt) <= 0) this.endGesture(entry);
			if (!previewed || !this.previewState.isolated) entry.reactions.update(dt, player ? entry.body.position.distanceTo(player) : null, () => !!player && this.canSee(entry, player));
			entry.runner.update(dt);
		}
		this.updateIdle(entry, running);
		if (entry.seat) { const { from, to, part } = entry.seat; entry.body.hold(new THREE.Vector3().lerpVectors(from, to, part * part * (3 - 2 * part))); }
		entry.body.update(dt, standing);
		if (previewed) {
			const doing = entry.talking ? "Conversando" : entry.gesture ? "Reacciona a quien se acercó; enseguida sigue" : entry.runner.state.label;
			const label = active && !standing && entry.floorWait >= FLOOR_WARNING_SECONDS ? "Sin suelo debajo" : doing;
			if (label !== this.previewState.label) { this.previewState.label = label; this.notifyPreview(); }
		}
	}
	/** The waiting animation plays whenever the routine leaves the body free. */
	private updateIdle(entry: Entry, running: boolean) {
		const { phase, routineId, pointIndex, actionId } = entry.runner.state;
		const action = entry.definition.routines.find((r) => r.id === routineId)?.points[pointIndex]?.actions.find((a) => a.id === actionId);
		const busy = running && (phase === "walking" || phase === "using" || phase === "returning" || (phase === "rising" && (entry.seat?.part ?? 0) < 0.6) || action?.type === "emote" || action?.type === "ride" || (action?.type === "shot" && !!action.shot.emoteId) || (!!entry.gesture && !entry.gesture.look));
		const free = !busy && !entry.shotEmote && !entry.body.loading;
		if (free && !entry.idle) {
			const clip = entry.seat ? SIT : findEmote(this.game, entry.definition.idleEmoteId);
			if (clip && entry.body.capabilities.emotes) { this.playEmote(entry, clip, true); entry.idle = true; }
		} else if (!free && entry.idle) { this.stopEmote(entry); entry.idle = false; }
	}

	private scan() {
		const scene: THREE.Scene | undefined = this.game.sceneManager?.scene;
		if (!scene || !this.game.world) return;
		this.objects.clear();
		for (const object of scene.children) if (typeof object.userData.uuid === "string") this.objects.set(object.userData.uuid, object);
		this.movers = new Set([...this.objects.values()].flatMap((object) => moverSignals(object.userData)));
		this.vehicleSignals = new Set([...this.objects.values()].flatMap((object) => vehicleSignals(object.userData)));
		this.doors = this.actors.size ? [...this.objects.values()].filter((object) => doorOf(object)?.characters) : [];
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
		const entry = { object, body: new ActorBody(scene, this.game.world), definition, raw: null, emotes: null, home: new THREE.Vector3(), homeRotation: new THREE.Quaternion(), idle: false, seat: null, ride: null, loadWait: 0, floorWait: 0, talking: null, gesture: null, talker: null, emote: null, shotEmote: false, shotSeen: "", remote: null, sent: "" } as unknown as Entry;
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
		this.shotListeners.clear();
	}
}
