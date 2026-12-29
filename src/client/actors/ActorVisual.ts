import * as THREE from "three";
import { PolygonModelSkin } from "../character/models/polygon/PolygonModelSkin";
import { GLBModel } from "../character/models/glb/GLBModel";
import { EmotePlayer } from "../character/emotes/EmotePlayer";
import type { ActorAppearance, ActorGait } from "../../../server/shared/actorContract";
import { getAssetFileUrl } from "../platform/api";

/** Served by VIPER itself, so a character never depends on another site. */
const DEFAULT_ACTOR_MODEL = "/assets/Xbot.glb";
const NATURAL_SPEED = { walk: 1.8, run: 4 };

/** How an actor looks: skin or GLB, size, emote and walk cycle. Shared by the game and the editor portrait. */
export class ActorVisual {
	private visual: PolygonModelSkin | GLBModel | null = null;
	private appearanceKey = "";
	private scale = 1;
	private visible = true;
	private gait: "walk" | "run" = "walk";
	private speed = NATURAL_SPEED.walk;
	private disposed = false;
	loading = false;
	/** The model could not be loaded and the basic skin is standing in for it. */
	failed = false;
	onLoadError?: () => void;
	readonly emotePlayer = new EmotePlayer();

	constructor(private scene: THREE.Scene) {}

	get ready() { return !!this.visual?.model && !this.loading; }
	get root(): THREE.Object3D | null { return this.visual?.model ?? null; }
	get capabilities() {
		return this.visual instanceof GLBModel ? this.visual.capabilities : { emotes: !!this.visual, idle: !!this.visual, move: !!this.visual };
	}

	setAppearance(appearance: ActorAppearance) {
		const key = JSON.stringify(appearance);
		if (key === this.appearanceKey) return;
		this.appearanceKey = key;
		this.visual?.dispose();
		this.failed = false;
		const url = appearance.assetId ? getAssetFileUrl(appearance.assetId) : appearance.kind === "glb" ? DEFAULT_ACTOR_MODEL : undefined;
		this.loading = appearance.kind === "glb";
		if (appearance.kind === "glb") {
			const model: GLBModel = new GLBModel(this.scene, false, {
				url,
				markPlayer: false,
				onReady: () => { this.loading = false; },
				// onError can fire inside the constructor, so the fallback waits until `visual` is set.
				onError: () => queueMicrotask(() => {
					if (this.disposed || this.visual !== model) return;
					this.setAppearance({ kind: "skin", assetId: null });
					this.appearanceKey = key;
					this.failed = true;
					this.onLoadError?.();
				}),
			});
			this.visual = model;
		} else {
			const model = new PolygonModelSkin(this.scene, false);
			if (model.model) { delete model.model.userData.isPlayer; delete model.model.userData.isLocalPlayer; }
			if (url) model.setSkinUrl(url);
			this.visual = model;
		}
		this.visual.emotePlayer = this.emotePlayer;
	}
	get model(): THREE.Object3D | null { return this.visual?.model ?? null; }
	setScale(scale: number) { this.scale = scale; }
	setGait(gait: ActorGait, speed: number) { this.gait = gait === "run" ? "run" : "walk"; this.speed = speed; }
	setVisible(visible: boolean) { this.visible = visible; }

	place(position: THREE.Vector3, yaw: number) {
		if (!this.visual) return;
		const root = this.visual.model;
		if (root) { root.scale.setScalar(this.scale); root.userData.isActor = true; }
		this.visual.setPosition(position);
		// The block character is modelled facing -Z, GLB models face +Z.
		this.visual.setRotation(this.visual instanceof GLBModel ? yaw : yaw + Math.PI);
		this.visual.setVisible(this.visible);
	}
	animate(dt: number, moving: boolean) {
		if (this.visual instanceof GLBModel) {
			this.visual.actorGait = this.gait;
			this.visual.actorSpeedScale = this.speed / this.scale / NATURAL_SPEED[this.gait];
			this.visual.update(dt, moving);
		} else this.visual?.update(dt, moving, false, false, true, 0, false, false, this.gait === "run");
	}
	dispose() {
		if (this.disposed) return;
		this.disposed = true;
		this.visual?.dispose();
		this.visual = null;
	}
}
