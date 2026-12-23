import * as THREE from "three";
import { ActorTalk } from "./ActorTalk";
import type { ActorTalkTarget } from "./ActorSystem";
import { ActorTalkView } from "../ui/actors/ActorTalkView";

const BUBBLE_DISTANCE = 25;
/** Leaving is a clear step back, not a step out of the reach of F. */
const LEAVE_DISTANCE = 6;
const TARGET_SECONDS = 0.1;

/** What the player sees and presses when characters speak: phrases over their heads, the F prompt and the conversation. */
export class ActorDialogue {
	private view = new ActorTalkView();
	private bubbles = new Map<string, number>();
	private talk: { uuid: string; machine: ActorTalk } | null = null;
	private target: ActorTalkTarget | null = null;
	private promptText: string | null = null;
	private sinceTarget = 0;
	private point = new THREE.Vector3();
	private stopListening: (() => void)[];
	/** The interaction coordinator treats the conversation as an overlay: movement and shortcuts wait, Esc leaves. */
	private overlay = { isOpen: true, hide: () => this.leave("exit"), onEscape: () => this.leave("exit") };

	constructor(private game: any) {
		const { actorSystem } = game;
		this.stopListening = [
			actorSystem.onSay((uuid: string, text: string, seconds: number) => {
				if (!text) return;
				this.bubbles.set(uuid, seconds);
				this.view.setBubble(uuid, actorSystem.getDefinition(uuid)?.name ?? "", text);
			}),
			actorSystem.onInvite((uuid: string, conversationId: string) => { if (this.canStart()) this.open(uuid, conversationId); }),
		];
	}
	get isOpen() { return !!this.talk; }

	/** F. True when an actor answered, so nothing else reacts to the key. */
	press(): boolean {
		const player = this.game.character?.getPosition?.();
		if (!player || !this.canStart()) return false;
		const target = this.game.actorSystem.talkTarget(player);
		if (!target) return false;
		if (target.busy) return true;
		return target.conversationId ? this.open(target.uuid, target.conversationId) : this.game.actorSystem.interact(target.uuid);
	}
	/** "Probar conversación": the real one, without walking up to the actor. */
	open(uuid: string, conversationId: string): boolean {
		const { actorSystem } = this.game, definition = actorSystem.getDefinition(uuid);
		const conversation = definition?.conversations.find((item: any) => item.id === conversationId);
		if (this.talk || !conversation || !actorSystem.beginTalk(uuid, conversationId)) return false;
		const machine = new ActorTalk(definition.name, conversation, {
			signal: (signal) => this.after(uuid, { type: "signal", signal }),
			emote: (emoteId) => this.after(uuid, { type: "emote", emoteId }),
			routine: (routineId) => this.after(uuid, { type: "routine", routineId }),
		}, () => this.show(), () => this.finish(uuid));
		this.talk = { uuid, machine };
		this.setPrompt(null);
		this.game.activeEmoteOverlay = this.overlay;
		this.show();
		this.game.interaction?.sync();
		return true;
	}
	leave(reason: "exit" | "away" | "lost") { this.talk?.machine.close(reason); }

	private canStart() {
		const { game } = this;
		return !this.talk && !game.character?.isDead && !game.vehicleSystem?.mounted && !game.activeEmoteOverlay?.isOpen && !["text", "menu", "overlay", "paused"].includes(game.interaction?.state);
	}
	private show() {
		const { machine } = this.talk!;
		if (machine.view) this.view.openTalk(machine.view, machine.step, { choose: (id, step) => { machine.choose(id, step); }, exit: () => this.leave("exit") });
	}
	/** Signals fire before the conversation closes; the rest after it, when the actor is free again. */
	private after(uuid: string, result: { type: "signal"; signal: string } | { type: "emote"; emoteId: string } | { type: "routine"; routineId: string }) {
		if (result.type === "signal") queueMicrotask(() => this.game.actorSystem.applyChoice(uuid, result));
		else this.game.actorSystem.applyChoice(uuid, result);
	}
	private finish(uuid: string) {
		this.talk = null;
		this.view.closeTalk();
		if (this.game.activeEmoteOverlay === this.overlay) this.game.activeEmoteOverlay = null;
		this.game.actorSystem.endTalk(uuid);
		// Reads the controls as they are now; nothing is restored from before the conversation.
		this.game.interaction?.sync();
	}

	update(dt: number) {
		this.updateBubbles(dt);
		const { game } = this, player: THREE.Vector3 | undefined = game.character?.getPosition?.();
		if (this.talk) {
			const { uuid } = this.talk, body = game.actorSystem.getBody(uuid);
			if (!body || !game.actorSystem.isTalking(uuid)) this.leave("lost");
			else if (game.character?.isDead || game.vehicleSystem?.mounted) this.leave("away");
			else if (game.gameMode !== "editor" && player && body.position.distanceTo(player) > LEAVE_DISTANCE) this.leave("away");
			return;
		}
		if ((this.sinceTarget += dt) < TARGET_SECONDS) return;
		this.sinceTarget = 0;
		this.target = player && this.canStart() ? game.actorSystem.talkTarget(player) : null;
		this.setPrompt(this.target && (this.target.busy ? `${this.target.name} está ocupado` : `F · Hablar con ${this.target.name}`));
	}
	private setPrompt(text: string | null) {
		if (text === this.promptText) return;
		this.promptText = text;
		this.view.setPrompt(text, () => { this.press(); });
	}
	private updateBubbles(dt: number) {
		if (!this.bubbles.size) return;
		const { sceneManager, actorSystem } = this.game, { camera } = sceneManager;
		const rect = sceneManager.renderer.domElement.getBoundingClientRect();
		for (const [uuid, left] of this.bubbles) {
			const body = actorSystem.getBody(uuid);
			if (!body || left - dt <= 0) { this.bubbles.delete(uuid); this.view.removeBubble(uuid); continue; }
			this.bubbles.set(uuid, left - dt);
			this.point.copy(body.position); this.point.y += body.height + 0.35;
			const near = this.point.distanceTo(camera.position) < BUBBLE_DISTANCE;
			this.point.project(camera);
			this.view.moveBubble(uuid, {
				x: rect.left + ((this.point.x + 1) / 2) * rect.width, y: rect.top + ((1 - this.point.y) / 2) * rect.height,
				visible: near && this.point.z < 1 && Math.abs(this.point.x) < 1 && Math.abs(this.point.y) < 1.1,
			});
		}
	}
	dispose() {
		this.leave("lost");
		for (const stop of this.stopListening) stop();
		this.view.dispose();
		this.bubbles.clear();
	}
}
