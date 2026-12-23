import * as THREE from "three";
import { ActorVisual } from "../../actors/ActorVisual";
import { findEmote } from "../../character/emotes/emoteConfig";
import type { ActorDefinition } from "../../../../server/shared/actorContract";

const FRAME_SECONDS = 1 / 30;

/** The selected actor, always framed head to feet whatever its size, next to a 1.8 m mark. Drag to turn it. */
export class ActorPortrait {
	readonly canvas = document.createElement("canvas");
	private renderer: THREE.WebGLRenderer;
	private scene = new THREE.Scene();
	private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
	private visual = new ActorVisual(this.scene);
	private player: THREE.Mesh;
	private definition: ActorDefinition | null = null;
	private idleClip: unknown = null;
	private yaw = 0.35;
	private frame = 0;
	private last = 0;
	private origin = new THREE.Vector3();
	private events = new AbortController();
	onCapabilities?: () => void;
	private announced = "";

	constructor(private game: any) {
		this.canvas.setAttribute("role", "img");
		this.canvas.setAttribute("aria-label", "Vista del personaje. Arrastrá para girarlo.");
		this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
		this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
		const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(2, 4, 5);
		const rim = new THREE.DirectionalLight(0x6fd6ff, 1.6); rim.position.set(-3, 3, -4);
		// Height reference: a slim post as tall as a normal player.
		this.player = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.8, 0.05), new THREE.MeshBasicMaterial({ color: 0x4b6382 }));
		this.scene.add(new THREE.HemisphereLight(0xffffff, 0x33415a, 1.5), key, rim, this.player);
		const { signal } = this.events;
		this.canvas.addEventListener("pointerdown", (event) => this.canvas.setPointerCapture(event.pointerId), { signal });
		this.canvas.addEventListener("pointermove", (event) => { if (event.buttons & 1) this.yaw += event.movementX * 0.012; }, { signal });
	}
	get capabilities() { return this.visual.capabilities; }
	get loading() { return this.visual.loading; }

	show(definition: ActorDefinition) {
		this.definition = definition;
		this.visual.setAppearance(definition.appearance);
		this.visual.setScale(definition.scale);
		if (!this.frame) { this.last = performance.now(); this.frame = requestAnimationFrame(this.tick); }
	}
	/** Stops drawing while the panel is closed. */
	pause() { cancelAnimationFrame(this.frame); this.frame = 0; }

	private tick = (now: number) => {
		this.frame = requestAnimationFrame(this.tick);
		const dt = (now - this.last) / 1000;
		if (dt < FRAME_SECONDS || !this.definition) return;
		this.last = now;
		const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
		if (!width || !height) return;
		const state = `${this.loading}${JSON.stringify(this.capabilities)}`;
		if (state !== this.announced) { this.announced = state; this.onCapabilities?.(); }
		const clip = this.capabilities.emotes ? findEmote(this.game, this.definition.idleEmoteId) : undefined;
		if (clip !== this.idleClip) { this.idleClip = clip; if (clip) this.visual.emotePlayer.play({ ...clip, loop: true }); else this.visual.emotePlayer.stop(); }

		const tall = Math.max(1.8, 1.8 * this.definition.scale);
		this.player.position.set(-0.75 * this.definition.scale - 0.12, 0.9, 0);
		this.camera.aspect = width / height;
		// Head room for raised arms; off-centre so the name field never covers the character.
		this.camera.position.set(-tall * 0.32, tall * 0.55, (tall * 0.72) / Math.tan(THREE.MathUtils.degToRad(15)));
		this.camera.lookAt(-tall * 0.32, tall * 0.46, 0);
		this.camera.updateProjectionMatrix();
		this.visual.place(this.origin, this.yaw);
		this.visual.animate(Math.min(dt, 0.1), false);
		if (this.canvas.width !== Math.round(width * this.renderer.getPixelRatio()) || this.canvas.height !== Math.round(height * this.renderer.getPixelRatio())) this.renderer.setSize(width, height, false);
		this.renderer.render(this.scene, this.camera);
	};
	dispose() {
		this.pause();
		this.events.abort();
		this.visual.dispose();
		this.player.geometry.dispose();
		(this.player.material as THREE.Material).dispose();
		this.renderer.dispose();
		this.renderer.forceContextLoss();
		this.canvas.remove();
	}
}
