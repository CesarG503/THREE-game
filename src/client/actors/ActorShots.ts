import * as THREE from "three";
import type { ActorShot } from "../../../server/shared/actorContract";
import { ActorShotDirector, type ShotSubjects } from "../camera/ActorShotDirector";

/** A route's camera moment is only for whoever is close enough to be part of it. */
const AUDIENCE_DISTANCE = 8;

/** Decides which camera moments this player sees. They never leave this screen. */
export class ActorShots {
	private director: ActorShotDirector;
	/** Route moments already seen: walking by every lap must not take the camera again. */
	private seen = new Set<string>();
	private talking: string | null = null;
	/** A moment of the route being played: moving gives the camera back, as with a cinematic emote. */
	private onRoute = false;
	private framed = false;
	private stopListening: () => void;

	constructor(private game: any) {
		this.director = new ActorShotDirector(game);
		this.stopListening = game.actorSystem.onShot((uuid: string, actionId: string, shot: ActorShot, preview: boolean) => this.offer(uuid, actionId, shot, preview));
	}
	get active() { return this.director.active; }

	private offer(uuid: string, actionId: string, shot: ActorShot, preview: boolean) {
		if (this.talking || this.busy) return;
		const key = `${uuid}:${actionId}`;
		if (!preview) {
			const player = this.game.character?.getPosition?.(), body = this.game.actorSystem.getBody(uuid);
			if (this.seen.has(key) || !player || !body || body.position.distanceTo(player) > AUDIENCE_DISTANCE) return;
			this.seen.add(key);
		}
		this.onRoute = this.director.play(shot, this.subjects(uuid), shot.seconds) && !preview;
	}
	/** The message on screen changed; without a moment the player's camera comes back. */
	talk(uuid: string, shot: ActorShot | undefined) {
		this.talking = uuid;
		this.onRoute = false;
		if (shot && !this.busy) this.director.play(shot, this.subjects(uuid), null); else this.director.stop();
		this.game.actorSystem.poseForShot(uuid, shot?.emoteId ?? null);
	}
	endTalk() { if (this.talking) { this.talking = null; this.director.stop(); } }
	/** "Ver la toma" in the editor. */
	preview(uuid: string, shot: ActorShot): boolean {
		const { actorSystem } = this.game;
		if (!this.director.play(shot, this.subjects(uuid), shot.seconds)) return false;
		if (shot.emoteId) {
			actorSystem.poseForShot(uuid, shot.emoteId);
			this.director.onEnd = () => { this.director.onEnd = null; actorSystem.poseForShot(uuid, null); };
		}
		return true;
	}
	cancel() { const active = this.active; this.director.cancel(); if (active) this.game.actorStudio?.restoreAfterShot(); }

	private get busy() {
		const { game } = this;
		return !!game.character?.isDead || !!game.vehicleSystem?.mounted || !!(game.actorView ?? game.actorDirector)?.active || !!game.deathManager?.isSpectating;
	}
	private subjects(uuid: string): ShotSubjects {
		const { game } = this;
		return {
			actor: () => {
				const body = game.actorSystem.getBody(uuid);
				return body && { position: body.position, yaw: body.yaw, height: body.height, scale: body.height / 1.8, model: body.model };
			},
			player: () => {
				const { character } = game, position: THREE.Vector3 | undefined = character?.getPosition?.();
				// The player's yaw points the opposite way from an actor's.
				return position ? { position, yaw: (character.getRotation?.() ?? 0) + Math.PI, height: 1.8, model: character.getActiveModelGroup?.() ?? null } : null;
			},
			object: (id) => game.actorSystem.getObject(id),
		};
	}
	/** After the normal camera wrote its pose. */
	update(dt: number) {
		const keys = this.game.inputManager?.keys;
		if (this.onRoute && (!this.active || keys?.forward || keys?.backward || keys?.left || keys?.right || keys?.jump)) { this.onRoute = false; this.director.stop(); }
		const active = this.active;
		this.director.update(dt);
		if (active && !this.active) this.game.actorStudio?.restoreAfterShot();
		const framed = this.active && !this.game.actorStudio?.active;
		if (framed !== this.framed) { this.framed = framed; document.body.classList.toggle("viper-actor-shot", framed); }
	}
	beforeRender() { this.director.beforeRender(); }
	afterRender() { this.director.afterRender(); }
	dispose() { this.stopListening(); this.director.dispose(); this.seen.clear(); document.body.classList.remove("viper-actor-shot"); }
}
