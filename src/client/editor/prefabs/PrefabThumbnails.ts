import * as THREE from "three";
import { payloadBounds } from "./placePayload";
import type { SerializedMapObjectData } from "../clipboard/EditorClipboard";

type Entry = { element: HTMLElement; key: string; objects?: SerializedMapObjectData[]; visible: boolean; /** It was in sight at some moment: it is drawn even if it scrolled away meanwhile. */ wanted?: boolean; /** The pictures kept from other visits were looked through. */ looked?: boolean; ready?: boolean; load?: () => Promise<SerializedMapObjectData[] | null | undefined>; about?: About; tries?: number };
/** One line about what is in the picture, kept together with it. */
type About = { of(objects: SerializedMapObjectData[]): string; show(text: string): void };

// A render target keeps linear colour; the canvas expects sRGB.
const SRGB = Uint8ClampedArray.from({ length: 256 }, (_, i) => { const v = i / 255; return 255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055); });

export class ThumbnailCache {
 private urls = new Map<string, string>();
 constructor(private limit = 120) {}
 get(key: string) { const url = this.urls.get(key); if (url) { this.urls.delete(key); this.urls.set(key, url); } return url; }
 set(key: string, url: string) { const old = this.urls.get(key); if (old && old !== url) URL.revokeObjectURL(old); this.urls.delete(key); this.urls.set(key, url); while (this.urls.size > this.limit) { const first = this.urls.keys().next().value!; URL.revokeObjectURL(this.urls.get(first)!); this.urls.delete(first); } }
 clear() { for (const url of this.urls.values()) URL.revokeObjectURL(url); this.urls.clear(); }
}

const WIDTH = 192, HEIGHT = 128, KEPT = 240;
/** Behind and under a vehicle: a wall that fades and a soft shadow that puts it on the floor. */
const backdrop = new THREE.DataTexture(new Uint8Array([26, 36, 46, 255, 74, 92, 108, 255]), 1, 2); backdrop.magFilter = THREE.LinearFilter; backdrop.needsUpdate = true;
const shade = new THREE.DataTexture(Uint8Array.from({ length: 32 * 32 * 4 }, (_, i) => { const p = i >> 2, r = Math.hypot((p % 32) - 15.5, (p >> 5) - 15.5) / 15.5; return i % 4 === 3 ? 170 * Math.max(0, 1 - r) ** 1.3 : 0; }), 32, 32); shade.magFilter = THREE.LinearFilter; shade.needsUpdate = true;
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }));
/** What a texture looks like from far away: enough to recognise wood, brick or leaves without its drawing. */
type Average = { color: THREE.Color; alpha: number };
const averages = new Map<string, Promise<Average | null>>();
function averageOf(path: string): Promise<Average | null> {
	let found = averages.get(path);
	if (!found) averages.set(path, found = new Promise((resolve) => {
		const image = new Image(); image.crossOrigin = "anonymous";
		image.onerror = () => resolve(null);
		image.onload = () => { try {
			const canvas = document.createElement("canvas"); canvas.width = canvas.height = 1;
			const context = canvas.getContext("2d")!; context.imageSmoothingQuality = "high"; context.drawImage(image, 0, 0, 1, 1);
			const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
			resolve({ color: new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace), alpha: a / 255 });
		} catch { resolve(null); } };
		image.src = path;
	}));
	return found;
}
const texturesOf = (objects: SerializedMapObjectData[]) => [...new Set(objects.map((o) => o.texturePath).filter((path): path is string => !!path))];

const SHAPES: Record<string, () => THREE.BufferGeometry> = {
	box: () => new THREE.BoxGeometry(1, 1, 1), cylinder: () => new THREE.CylinderGeometry(.5, .5, 1, 12),
	cone: () => new THREE.ConeGeometry(.5, 1, 12), sphere: () => new THREE.SphereGeometry(.5, 12, 8),
};
const geometries = new Map<string, THREE.BufferGeometry>();
// Kept on purpose: disposing a material throws its program away, and compiling it again for each picture is the slow part.
const solid = new THREE.MeshLambertMaterial(), glassy = new THREE.MeshLambertMaterial({ transparent: true, opacity: .45, depthWrite: false });
function geometryOf(shape: string) { let found = geometries.get(shape); if (!found) geometries.set(shape, found = SHAPES[shape]()); return found; }

/** Draws the pieces into `target` with the game's renderer, leaving it as it was. */
export function drawThumbnail(renderer: THREE.WebGLRenderer, objects: SerializedMapObjectData[], target: THREE.WebGLRenderTarget, textures = new Map<string, Average | null>(), vehicles = new Map<SerializedMapObjectData, THREE.Object3D>()): void {
	const scene = new THREE.Scene(), disposables: { dispose(): void }[] = [];
	const previous = { target: renderer.getRenderTarget(), viewport: renderer.getViewport(new THREE.Vector4()).clone(), scissor: renderer.getScissor(new THREE.Vector4()).clone(), scissorTest: renderer.getScissorTest(), color: renderer.getClearColor(new THREE.Color()).clone(), alpha: renderer.getClearAlpha(), autoClear: renderer.autoClear, xr: renderer.xr.enabled, shadow: renderer.shadowMap.autoUpdate };
	try {
		const shown = objects.filter((o) => !o.invisible), groups = new Map<string, { o: SerializedMapObjectData; matrix: THREE.Matrix4 }[]>();
		const euler = new THREE.Euler(), quaternion = new THREE.Quaternion();
		for (const o of shown) {
			const vehicle = vehicles.get(o);
			if (vehicle) { vehicle.position.set(o.pos.x, o.pos.y, o.pos.z); vehicle.rotation.set(o.rot.x, o.rot.y, o.rot.z); scene.add(vehicle); continue; }
			const type = o.type.toLowerCase(), shape = ["cylinder", "cone", "sphere"].find((name) => type.includes(name)) ?? "box";
			const alpha = (o.opacity ?? 1) * (textures.get(o.texturePath ?? "")?.alpha ?? 1);
			const matrix = new THREE.Matrix4().compose(new THREE.Vector3(o.pos.x, o.pos.y, o.pos.z), quaternion.setFromEuler(euler.set(o.rot.x, o.rot.y, o.rot.z)), new THREE.Vector3(o.originalScale?.x ?? 1, o.originalScale?.y ?? 1, o.originalScale?.z ?? 1));
			const key = `${shape}:${type.includes("glass") || alpha < .9 ? "glass" : ""}`; groups.set(key, [...(groups.get(key) ?? []), { o, matrix }]);
		}
		for (const [key, pieces] of groups) {
			const [shape, glass] = key.split(":");
			const mesh = new THREE.InstancedMesh(geometryOf(shape), glass ? glassy : solid, pieces.length); disposables.push(mesh);
			pieces.forEach(({ o, matrix }, i) => {
				const color = new THREE.Color((o.color ?? 0xffffff) as THREE.ColorRepresentation), texture = textures.get(o.texturePath ?? "");
				mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, texture ? color.multiply(texture.color) : color);
			});
			mesh.frustumCulled = false; scene.add(mesh);
		}
		scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f98, 1.7));
		const light = new THREE.DirectionalLight(0xffffff, 1.9); light.position.set(3, 6, -8); scene.add(light);

		const bounds = payloadBounds(shown); if (bounds.isEmpty()) bounds.set(new THREE.Vector3(-.5, -.5, -.5), new THREE.Vector3(.5, .5, .5));
		const center = bounds.getCenter(new THREE.Vector3()), reach = bounds.getSize(new THREE.Vector3()).length() + 1;
		// Homes are built with their front towards -Z.
		const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, reach * 4);
		camera.position.copy(center).addScaledVector(new THREE.Vector3(.75, .55, -1).normalize(), reach * 2); camera.lookAt(center); camera.updateMatrixWorld();
		if (vehicles.size) {
			const size = bounds.getSize(new THREE.Vector3()), rim = new THREE.DirectionalLight(0xbfe4ff, 1.5); rim.position.set(-6, 4, 7); scene.add(rim); scene.background = backdrop;
			shadow.position.set(center.x, bounds.min.y + .01, center.z); shadow.scale.set(size.x * 1.5, 1, size.z * 1.25); scene.add(shadow);
		}
		const frame = new THREE.Box3();
		for (let i = 0; i < 8; i++) frame.expandByPoint(new THREE.Vector3(i & 1 ? bounds.max.x : bounds.min.x, i & 2 ? bounds.max.y : bounds.min.y, i & 4 ? bounds.max.z : bounds.min.z).applyMatrix4(camera.matrixWorldInverse));
		const middle = frame.getCenter(new THREE.Vector3()), size = frame.getSize(new THREE.Vector3()), half = Math.max(.05, size.y / 2, (size.x / 2) * HEIGHT / WIDTH) * 1.06, wide = half * WIDTH / HEIGHT;
		camera.top = middle.y + half; camera.bottom = middle.y - half; camera.right = middle.x + wide; camera.left = middle.x - wide; camera.updateProjectionMatrix();

		renderer.xr.enabled = false; renderer.shadowMap.autoUpdate = false; renderer.autoClear = true;
		renderer.setRenderTarget(target); // it brings its own viewport, free of the screen's pixel ratio
		 renderer.setClearColor(0x3b4a57, 1);
		renderer.render(scene, camera);
	} finally {
		renderer.setRenderTarget(previous.target); renderer.setViewport(previous.viewport); renderer.setScissor(previous.scissor); renderer.setScissorTest(previous.scissorTest); renderer.setClearColor(previous.color, previous.alpha); renderer.autoClear = previous.autoClear; renderer.xr.enabled = previous.xr; renderer.shadowMap.autoUpdate = previous.shadow;
		shadow.removeFromParent(); for (const item of disposables) item.dispose();
	}
}

const place = (key: string) => `/__pictures/${encodeURIComponent(key)}`;
export class PrefabThumbnails {
	private cache = new ThumbnailCache();
	private entries = new Map<HTMLElement, Entry>();
	private observer?: IntersectionObserver;
	private working = false;
	private dragging = false;

	constructor(private renderer: () => THREE.WebGLRenderer | undefined, private busy: () => boolean, private options: { /** Name of the browser store that keeps the pictures between visits. */ store?: string; /** Of the usual size. */ scale?: number } = {}) {
		if (typeof IntersectionObserver !== "undefined") this.observer = new IntersectionObserver((changes) => {
			for (const item of changes) { const entry = this.entries.get(item.target as HTMLElement); if (entry) { entry.visible = item.isIntersecting; entry.wanted ||= item.isIntersecting; this.fetch(entry); } }
			this.schedule();
		}, { rootMargin: "240px", scrollMargin: "240px" } as IntersectionObserverInit);
		window.addEventListener("dragstart", () => { this.dragging = true; }, true);
		for (const type of ["dragend", "drop"]) window.addEventListener(type, () => { this.dragging = false; }, true);
	}
	reset() { this.observer?.disconnect(); this.entries.clear(); }
	/** Forgets the cards that are no longer on the page. */
	prune() { for (const element of this.entries.keys()) if (!element.isConnected) { this.entries.delete(element); this.observer?.unobserve(element); } }
	private fetch(entry: Entry) {
		if (!entry.wanted) return;
		if (this.options.store && !entry.looked) { entry.looked = true; void this.kept(entry.key).then((found) => { if (this.entries.get(entry.element) !== entry) { if (found) URL.revokeObjectURL(found.url); return; } if (found) { this.finish(entry, found.url, found.about); return; } entry.ready = true; this.fetch(entry); this.schedule(); }); return; }
		if (this.options.store && !entry.ready) return;
		const { load } = entry; if (!load || entry.objects) return;
		entry.load = undefined;
		load().then((objects) => { if (!objects?.length) throw new Error("Sin objetos"); entry.objects = objects; this.schedule(); }).catch(() => this.failed(entry, load));
	}
	/** A network that blinked is not a vehicle without a picture: it is asked for once more. */
	private failed(entry: Entry, load?: Entry["load"]) {
		if (entry.tries || !entry.element.isConnected) { entry.element.dataset.picture = "error"; return; }
		entry.tries = 1; setTimeout(() => { entry.load = load; this.entries.set(entry.element, entry); this.fetch(entry); this.schedule(); }, 1500);
	}
	private finish(entry: Entry, url: string, about = "") { this.entries.delete(entry.element); this.observer?.unobserve(entry.element); this.cache.set(entry.key, url); if (about) this.lines.set(entry.key, about); this.show(entry.element, url); if (about) entry.about?.show(about); }
	private lines = new Map<string, string>();
	private async kept(key: string): Promise<{ url: string; about: string } | null> {
		try { const found = await (await caches.open(this.options.store!)).match(place(key)); return found ? { url: URL.createObjectURL(await found.blob()), about: decodeURIComponent(found.headers.get("x-about") ?? "") } : null; } catch { return null; }
	}
	private async keep(key: string, blob: Blob, about: string) {
		// Out of a secure page, or with the disk full, there is simply no memory between visits.
		try { const store = await caches.open(this.options.store!); await store.put(place(key), new Response(blob, { headers: { "x-about": encodeURIComponent(about) } })); const all = await store.keys(); for (const old of all.slice(0, Math.max(0, all.length - KEPT))) await store.delete(old); } catch { /* no memory */ }
	}
	/** Without `objects`, `load` brings them once the card is on screen. `data-picture` says how it goes: loading, ready or error. */
	observe(element: HTMLElement, key: string, objects?: SerializedMapObjectData[], load?: Entry["load"], about?: About) {
		const ready = this.cache.get(key);
		if (ready) { this.show(element, ready); const line = this.lines.get(key); if (line) about?.show(line); return; }
		element.dataset.picture = "loading"; this.entries.set(element, { element, key, objects, visible: false, load, about }); this.observer?.observe(element);
	}
	update(element: HTMLElement, objects?: SerializedMapObjectData[]) { const entry = this.entries.get(element); if (entry) { entry.objects = objects; this.schedule(); } }

	/** Drawing one is quick and waiting for the graphics card is not, so a few wait together. */
	private next() { const all = [...this.entries.values()].filter((entry) => entry.wanted && entry.objects && (!this.options.store || entry.ready)); return [...all.filter((entry) => entry.visible), ...all.filter((entry) => !entry.visible)].slice(0, 4); }
	private schedule(wait = 0) {
		if (this.working || !this.next().length) return;
		this.working = true;
		const run = async () => {
			let pause = 0;
			try { if (this.busy() || this.dragging) pause = 300; else await Promise.all(this.next().map((entry) => this.make(entry).catch((error) => { console.error("[PrefabThumbnails]", error); this.failed(entry); }))); }
			catch (error) { console.error("[PrefabThumbnails]", error); }
			this.working = false; this.schedule(pause);
		};
		// A game that never rests would leave the pictures waiting forever.
		const idle = () => typeof requestIdleCallback === "function" ? requestIdleCallback(() => void run(), { timeout: 120 }) : setTimeout(() => void run(), 0);
		if (wait) setTimeout(idle, wait); else idle();
	}
	private async make(entry: Entry) {
		const renderer = this.renderer(); if (!renderer) return;
		this.entries.delete(entry.element); this.observer?.unobserve(entry.element);
		const ready = this.cache.get(entry.key); if (ready) { this.finish(entry, ready, this.lines.get(entry.key)); return; }
		const about = entry.about?.of(entry.objects!) ?? "";
		const paths = texturesOf(entry.objects!), textures = new Map(await Promise.all(paths.map(async (path) => [path, await averageOf(path)] as const)));
		const vehicles = new Map<SerializedMapObjectData, THREE.Object3D>();
		const shown = entry.objects!.filter((o) => o.type === "motorbike" && !o.invisible).slice(0, 8);
		if (shown.length) { const { vehicleForPicture } = await import("../../vehicles/vehiclePreview"); for (const o of shown) { const visual = await vehicleForPicture(o); if (visual) vehicles.set(o, visual); } }
		const blob = await this.shoot(renderer, entry.objects!, textures, vehicles);
		this.finish(entry, URL.createObjectURL(blob), about); if (this.options.store) void this.keep(entry.key, blob, about);
	}
	/** One picture of something that is not saved anywhere yet. Whoever asks frees the address. */
	async portrait(model: THREE.Object3D, size: { x: number; y: number; z: number }): Promise<string> {
		const renderer = this.renderer(); if (!renderer) return "";
		const zero = { x: 0, y: 0, z: 0 }, object = { type: "motorbike", pos: zero, rot: zero, originalScale: size } as unknown as SerializedMapObjectData, holder = new THREE.Group(); holder.add(model);
		return URL.createObjectURL(await this.shoot(renderer, [object], new Map(), new Map([[object, holder]])));
	}
	private async shoot(renderer: THREE.WebGLRenderer, objects: SerializedMapObjectData[], textures: Map<string, Average | null>, vehicles: Map<SerializedMapObjectData, THREE.Object3D>): Promise<Blob> {
		const wide = Math.round(WIDTH * (this.options.scale ?? 1)), high = Math.round(HEIGHT * (this.options.scale ?? 1)), target = new THREE.WebGLRenderTarget(wide, high, { samples: 4 }), pixels = new Uint8Array(wide * high * 4);
		try {
			performance.mark("viper-thumb"); drawThumbnail(renderer, objects, target, textures, vehicles); performance.measure("viper-thumb", "viper-thumb");
			// Reading at once would stop the game until the graphics card catches up.
			await renderer.readRenderTargetPixelsAsync(target, 0, 0, wide, high, pixels);
		} finally { target.dispose(); }
		const canvas = document.createElement("canvas"); canvas.width = wide; canvas.height = high;
		const context = canvas.getContext("2d")!, image = context.createImageData(wide, high);
		for (let y = 0; y < high; y++) for (let x = 0; x < wide * 4; x++) { const value = pixels[(high - 1 - y) * wide * 4 + x]; image.data[y * wide * 4 + x] = x % 4 === 3 ? 255 : SRGB[value]; }
		context.putImageData(image, 0, 0);
		const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png")); if (!blob) throw new Error("No se pudo dibujar la miniatura");
		return blob;
	}
	/** The card is told once the picture can be painted, so it never shows an empty frame in between. */
	private async show(element: HTMLElement, url: string) { const image = new Image(); image.src = url; await image.decode?.().catch(() => {}); element.dataset.picture = "ready"; element.style.backgroundImage = `url("${url}")`; element.style.backgroundSize = "cover"; element.style.backgroundPosition = "center"; }
}
