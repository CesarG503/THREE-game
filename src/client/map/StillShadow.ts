import * as THREE from "three";

/** What it needs to know about the pieces that are drawn together. */
interface Still { shown: THREE.BatchedMesh[]; version: number }
/** Whole objects that also stand still, such as parked vehicles. They know nothing of this: they are left out of the pass of what moves. */
interface Resting { shown: readonly THREE.Object3D[]; version: string }

/**
 * The sun's shadow of everything that stands still, drawn once and kept. Each frame starts from that copy and draws only
 * what moves on top, instead of every wall and chair again. It is redone when a still piece, the sun or the area covered changes.
 */
export class StillShadow {
	static enabled = true;
	private kept: THREE.WebGLRenderTarget | null = null;
	private key = "";
	private root = new THREE.Object3D();
	private mode: "whole" | "still" | "moving" = "whole";
	/** How many times the still part has been drawn. */
	redrawn = 0;
	private hidden: THREE.Object3D[] = [];
	private release: () => void;

	constructor(private renderer: THREE.WebGLRenderer, private light: THREE.DirectionalLight, private camera: THREE.Camera, private still: () => Still, private resting: () => Resting = () => ({ shown: [], version: "" })) {
		const shadow = light.shadow, place = shadow.updateMatrices;
		// The renderer calls this for the sun with its shadow map bound and cleared, right before drawing what casts.
		shadow.updateMatrices = (from) => { place.call(shadow, from); if (this.mode !== "still") this.start(); };
		// What was left out comes back as soon as the shadow is drawn, before anything else looks at it.
		const map = renderer.shadowMap, draw = map.render;
		const own = map.render = (...pass) => { try { draw.apply(map, pass); } finally { if (this.mode !== "still") this.back(); } };
		this.release = () => { this.back(); shadow.updateMatrices = place; if (map.render === own) map.render = draw; };
	}

	/** Batches ask before drawing themselves into a shadow. */
	skips(shadowCamera: THREE.Camera): boolean { return this.mode === "moving" && shadowCamera === this.light.shadow.camera; }

	private back(): void { for (const object of this.hidden) object.visible = true; this.hidden.length = 0; }

	private start(): void {
		this.mode = "whole";
		const { renderer, light: { shadow } } = this, { shown, version } = this.still(), resting = this.resting(), map = shadow.map;
		if (!StillShadow.enabled || !map?.depthTexture || !shown.length && !resting.shown.length || renderer.shadowMap.type === THREE.VSMShadowMap) return;
		const key = `${version}|${resting.version}|${this.camera.layers.mask}|${map.width}x${map.height}|${shadow.matrix.elements.join()}`;
		if (key === this.key && this.kept) this.copy(this.kept, map);
		else {
			this.mode = "still"; this.root.children = [...shown, ...resting.shown];
			try { renderer.shadowMap.render([this.light], this.root as THREE.Scene, this.camera); } finally { this.mode = "whole"; this.root.children = []; }
			if (this.kept?.width !== map.width || this.kept.height !== map.height) {
				this.kept?.depthTexture?.dispose(); this.kept?.dispose();
				this.kept = new THREE.WebGLRenderTarget(map.width, map.height, { depthTexture: new THREE.DepthTexture(map.width, map.height, map.depthTexture.type) });
				renderer.initRenderTarget(this.kept);
			}
			this.copy(map, this.kept); this.key = key; this.redrawn++;
		}
		this.mode = "moving";
		for (const object of resting.shown) if (object.visible) { object.visible = false; this.hidden.push(object); }
	}

	private copy(from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget): void {
		const { renderer } = this, gl = renderer.getContext() as WebGL2RenderingContext;
		const frame = (target: THREE.WebGLRenderTarget) => (renderer.properties.get(target) as any).__webglFramebuffer;
		// Straight to WebGL: three remembers what it last bound for reading, and binding a frame to draw on changes that behind its back.
		gl.bindFramebuffer(gl.READ_FRAMEBUFFER, frame(from)); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, frame(to));
		gl.blitFramebuffer(0, 0, from.width, from.height, 0, 0, to.width, to.height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
		// As it was: the shadow map, which is what three believes is bound.
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame(this.light.shadow.map!));
	}

	dispose(): void { this.release(); this.kept?.depthTexture?.dispose(); this.kept?.dispose(); this.kept = null; this.key = ""; }
}

const eye = new THREE.Vector3(), basis = new THREE.Matrix4(), turn = new THREE.Quaternion(), back = new THREE.Quaternion(), zero = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
/**
 * Where to centre the sun's shadow for somebody standing at `at`: it moves in steps of about four metres, whole points of
 * the shadow map, so that edges stay where they are while walking instead of crawling.
 */
export function shadowCentre(at: THREE.Vector3, towardsSun: THREE.Vector3, span: number, points: number, out = new THREE.Vector3()): THREE.Vector3 {
	const point = span / points, step = Math.max(1, Math.round(4 / point)) * point;
	turn.setFromRotationMatrix(basis.lookAt(eye.copy(towardsSun), zero, up)); back.copy(turn).invert();
	out.copy(at).applyQuaternion(back);
	return out.set(Math.round(out.x / step) * step, Math.round(out.y / step) * step, Math.round(out.z / step) * step).applyQuaternion(turn);
}
