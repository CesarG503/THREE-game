import * as THREE from "three";
import { structureMesh } from "../../blocks/StructureMesh";
import { structureType } from "../../blocks/StructureData";
import RAPIER from "@dimforge/rapier3d-compat";
import { ACTOR_LIMITS } from "../../../../server/shared/actorContract";
import type { DuplicateCommandPayload } from "../history/EditorCommandHistory";
import { payloadBounds, placePayload } from "./placePayload";

type Options = { name: string; payload: DuplicateCommandPayload; onConfirm: (payload: DuplicateCommandPayload) => void; onCancel: () => void };

/** Metres from the middle to a corner from which a prefab is a place to be in, not a thing to look at. */
const CITY_REACH = 250;

export class PrefabPlacement {
	active = false;
	private options!: Options;
	private group!: THREE.Group;
	private bar!: HTMLElement;
	private warning!: HTMLElement;
	private label!: HTMLElement;
	private caption = "";
	private magnet!: HTMLButtonElement;
	private abort?: AbortController;
	private frame = 0;
	private bounds = new THREE.Box3();
	private anchor = new THREE.Vector3();
	private target = new THREE.Vector3();
	private matrix = new THREE.Matrix4();
	private angle = 0;
	private height = 0;
	private snap = true;
	private pointer: THREE.Vector2 | null = null;
	private down: { x: number; y: number } | null = null;
	private lastCamera = "";
	private dirty = false;
	private pendingGround: THREE.Vector3 | null = null;
	private groundCollider: any;
	private lastWarning = 0;
	private overVoid = false;
	private confirming = false;
	private scene: any;

	constructor(private game: any, private spawn: (distance: number) => { x: number; y: number; z: number }, private toast: (message: string) => void) {}

	start(options: Options, distance = 4.5): boolean {
		if (this.active) this.cancel();
		if (this.game.interaction && !this.game.interaction.begin("prefab-place", () => this.cancel())) {
			this.toast("No se puede colocar ahora."); return false;
		}
		this.options = options; this.active = true; this.confirming = false;
		this.angle = 0; this.height = 0; this.snap = true; this.pointer = null; this.pendingGround = null; this.overVoid = false; this.lastCamera = ""; this.lastWarning = 0;
		this.bounds = payloadBounds(options.payload.objectsData);
		if (this.bounds.isEmpty()) this.bounds.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5));
		this.anchor.set((this.bounds.min.x + this.bounds.max.x) / 2, this.bounds.min.y, (this.bounds.min.z + this.bounds.max.z) / 2);
		const initial = this.spawn(distance); this.target.set(initial.x, initial.y, initial.z);
		this.scene = this.game.sceneManager.scene;
		this.group = new THREE.Group(); this.group.userData.ignorePlacementRaycast = true;
		const geometry = new THREE.BoxGeometry(1, 1, 1);
		const material = new THREE.MeshLambertMaterial({ color: 0x9adcff, emissive: 0x16415c, transparent: true, opacity: 0.72 });
		// Lit and writing depth, so only the nearest faces show and a house reads as a house.
		const regular=options.payload.objectsData.filter(o=>o.type!==structureType);
		for(const o of options.payload.objectsData) if(o.type===structureType) {
			const structure=structureMesh(this.scene,o.logicProperties.structure);
			structure.position.set(o.pos.x,o.pos.y,o.pos.z);
			structure.rotation.set(o.rot.x,o.rot.y,o.rot.z);
			this.group.add(structure);
		}
		const mesh = new THREE.InstancedMesh(geometry, material, regular.length);
		mesh.raycast = () => {}; mesh.userData.ignorePlacementRaycast = true;
		regular.forEach((o, i) => {
			mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(o.pos.x, o.pos.y, o.pos.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rot.x, o.rot.y, o.rot.z)), new THREE.Vector3(o.originalScale?.x ?? 1, o.originalScale?.y ?? 1, o.originalScale?.z ?? 1)));
		});
		this.group.add(mesh);
		const size = this.bounds.getSize(new THREE.Vector3());
		const outlineBox = new THREE.BoxGeometry(size.x, size.y, size.z);
		const edges = new THREE.EdgesGeometry(outlineBox); outlineBox.dispose();
		const outline = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x8cddff, depthWrite: false }));
		outline.position.copy(this.bounds.getCenter(new THREE.Vector3())); outline.raycast = () => {}; outline.userData.ignorePlacementRaycast = true; this.group.add(outline);
		const arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(this.anchor.x, this.bounds.max.y + 0.2, this.anchor.z), Math.max(1, size.z * 0.2), 0x8cddff);
		arrow.traverse((o: any) => { o.raycast = () => {}; o.userData.ignorePlacementRaycast = true; }); this.group.add(arrow);
		this.scene.add(this.group);
		this.makeBar(options.name, size);
		this.abort = new AbortController(); const signal = this.abort.signal;
		const canvas = this.game.sceneManager.renderer.domElement;
		window.addEventListener("pointermove", (e: PointerEvent) => { if (e.target !== canvas) return; const rect = canvas.getBoundingClientRect(); this.pointer = new THREE.Vector2((e.clientX - rect.left) / rect.width * 2 - 1, 1 - (e.clientY - rect.top) / rect.height * 2); this.dirty = true; }, { signal });
		window.addEventListener("pointerdown", (e: PointerEvent) => { if (e.button === 0 && e.target === canvas) { this.down = { x: e.clientX, y: e.clientY }; this.game.interaction?.markHandled(e); e.stopImmediatePropagation(); } }, { capture: true, signal });
		window.addEventListener("mousedown", (e: MouseEvent) => { if (e.button === 0 && e.target === canvas) { this.game.interaction?.markHandled(e); e.stopImmediatePropagation(); } }, { capture: true, signal });
		window.addEventListener("mouseup", (e: MouseEvent) => { if (e.button === 0 && e.target === canvas) { this.game.interaction?.markHandled(e); e.stopImmediatePropagation(); } }, { capture: true, signal });
		window.addEventListener("pointerup", (e: PointerEvent) => { if (e.button !== 0 || !this.down) return; const down = this.down; this.down = null; this.game.interaction?.markHandled(e); e.stopImmediatePropagation(); if (e.target === canvas && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 6) this.confirm(); }, { capture: true, signal });
		window.addEventListener("click", (e: MouseEvent) => { if (e.target === canvas && e.button === 0) { this.game.interaction?.markHandled(e); e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true, signal });
		window.addEventListener("wheel", (e: WheelEvent) => { if (e.shiftKey && e.target === canvas) { e.preventDefault(); e.stopImmediatePropagation(); this.turn(e.deltaY > 0 ? -Math.PI / 12 : Math.PI / 12); } }, { capture: true, passive: false, signal });
		window.addEventListener("blur", () => this.cancel(), { signal });
		this.apply(); this.dirty = false;
		const tick = () => { if (!this.active) return; this.update(); if (this.active) this.frame = requestAnimationFrame(tick); };
		this.frame = requestAnimationFrame(tick);
		return true;
	}

	private makeBar(name: string, size: THREE.Vector3) {
		this.bar = document.createElement("div");
		this.bar.className = "vp-surface vp-prefab-bar";
		const label = document.createElement("span"); const n = (v: number) => v.toLocaleString("es", { maximumFractionDigits: 1 }); this.label = label; this.caption = `${name} · ${n(size.x)} × ${n(size.z)} m, ${n(size.y)} m de alto`; label.className = "vp-prefab-label"; this.bar.append(label);
		const button = (text: string, action: () => void, key = "") => { const b = document.createElement("button"); b.textContent = key ? `${text} (${key})` : text; b.setAttribute("aria-label", text); b.type = "button"; b.className = "vp-btn vp-btn--sm " + (key === "Enter" ? "vp-btn--success" : "vp-btn--secondary"); b.onclick = action; this.bar.append(b); return b; };
		button("Girar", () => this.turn(Math.PI / 2), "R"); this.magnet = button("Imán (G): sí", () => this.toggleSnap());
		button("Bajar", () => this.raise(-0.25), "Av Pág"); button("Subir", () => this.raise(0.25), "Re Pág"); button("Colocar", () => this.confirm(), "Enter"); button("Cancelar", () => this.cancel(), "Esc");
		this.warning = document.createElement("span"); this.warning.setAttribute("role", "status"); this.warning.className = "vp-prefab-warning"; this.bar.append(this.warning); document.body.append(this.bar);
	}
	private toggleSnap() { this.snap = !this.snap; this.magnet.textContent = `Imán (G): ${this.snap ? "sí" : "no"}`; this.magnet.setAttribute("aria-label", this.magnet.textContent ?? "Imán"); this.apply(); }
	private raise(n: number) { this.height += n; this.apply(); }
	private turn(n: number) { this.angle += n; this.apply(); this.dirty = !!this.pointer; }
	private apply() {
		const target = this.target.clone();
		if (this.snap) {
			const piece=this.options.payload.objectsData[0];
			if(piece?.type===structureType && this.options.payload.objectsData.length===1 && Math.abs(Math.sin(this.angle*2))<1e-6){
				const swap=Math.abs(Math.sin(this.angle))>.5;
				const halfX=piece.originalScale[swap?'z':'x']/2, halfZ=piece.originalScale[swap?'x':'z']/2;
				target.x=Math.round(target.x-halfX)+halfX;
				target.z=Math.round(target.z-halfZ)+halfZ;
			}else{
				target.x = Math.round(target.x * 2) / 2; target.z = Math.round(target.z * 2) / 2;
			}
		}
		target.y += this.height;
		this.matrix.makeTranslation(target.x, target.y, target.z).multiply(new THREE.Matrix4().makeRotationY(this.angle)).multiply(new THREE.Matrix4().makeTranslation(-this.anchor.x, -this.anchor.y, -this.anchor.z));
		const degrees = Math.round(THREE.MathUtils.euclideanModulo(THREE.MathUtils.radToDeg(this.angle), 360)) % 360;
		this.label.textContent = `${this.caption} · girado ${degrees}°${this.height ? ` · ${this.height > 0 ? "+" : ""}${this.height.toLocaleString("es")} m` : ""}`;
		this.group.matrixAutoUpdate = false; this.group.matrix.copy(this.matrix); this.group.matrixWorldNeedsUpdate = true;
	}
	private invalidContext() {
		return !!(this.game.actorStudio?.active || this.game.observerCamera?.active || this.game.sceneManager.scene !== this.scene || this.game.gameMode && this.game.gameMode !== "editor" || this.game.editorExplorer && !this.game.editorExplorer.isVisible);
	}
	update() {
		if (!this.active || this.confirming) return;
		if (this.invalidContext()) { this.cancel(); return; }
		const camera = this.game.sceneManager.camera || this.game.cameraController?.camera || this.game.camera;
		if (camera && this.pointer) {
			camera.updateMatrixWorld(); const signature = camera.matrixWorld.elements.join(",") + camera.projectionMatrix.elements.join(",");
			if (signature !== this.lastCamera) { this.lastCamera = signature; this.dirty = true; }
			if (this.dirty || this.pendingGround) {
				let origin: THREE.Vector3, direction: THREE.Vector3;
				if (this.pendingGround) { origin = this.pendingGround; direction = new THREE.Vector3(0, -1, 0); this.pendingGround = null; }
				else { const ray = new THREE.Raycaster(); ray.setFromCamera(this.pointer, camera); origin = ray.ray.origin; direction = ray.ray.direction; }
				this.dirty = false;
				const hit = this.game.world?.castRayAndGetNormal(new RAPIER.Ray(origin, direction), 200, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, (this.game.character?.rigidBody ?? this.game.character?.body));
				if (hit) {
					const point = origin.clone().addScaledVector(direction, hit.timeOfImpact ?? hit.toi);
					if (hit.normal.y < 0.7 && direction.y !== -1) { this.pendingGround = point.addScaledVector(new THREE.Vector3(hit.normal.x, 0, hit.normal.z).normalize(), 0.25).add(new THREE.Vector3(0, 1, 0)); }
					else { this.target.copy(this.clearOfCreator(point)); this.groundCollider = hit.collider; this.overVoid = false; this.apply(); }
				} else {
					const pos = this.game.character?.getPosition?.() ?? (this.game.character?.rigidBody ?? this.game.character?.body)?.translation?.() ?? { y: 0 };
					const character = this.game.character;
					const feet = pos.y + (character?.capsuleCenterOffset ?? 0) - (character?.capsuleHalfHeight ?? 0) - (character?.capsuleRadius ?? 0);
					if (Math.abs(direction.y) > 1e-6) { const t = (feet - origin.y) / direction.y; if (t >= 0 && t <= 200) { this.target.copy(this.clearOfCreator(origin.clone().addScaledVector(direction, t))); this.groundCollider = null; this.overVoid = true; this.apply(); } }
				}
			}
		}
		if (performance.now() - this.lastWarning >= 150) { this.lastWarning = performance.now(); this.checkWarnings(); }
	}
	/** A building aimed at the ground close by would land around the creator: it stops in front of them. A city does not: it would start kilometres away. */
	private clearOfCreator(point: THREE.Vector3): THREE.Vector3 {
		const me = this.game.editorView?.active ? this.game.editorView.position : this.game.character?.getPosition?.(), reach = Math.hypot(this.bounds.max.x - this.bounds.min.x, this.bounds.max.z - this.bounds.min.z) / 2;
		if (!me || reach < 2 || reach > CITY_REACH) return point;
		const away = new THREE.Vector3(point.x - me.x, 0, point.z - me.z);
		if (away.length() >= reach + 1) return point;
		if (away.lengthSq() < 0.01) this.game.sceneManager.camera.getWorldDirection(away).setY(0);
		return point.clone().set(me.x, point.y, me.z).add(away.normalize().multiplyScalar(reach + 1));
	}
	private checkWarnings() {
		const messages: string[] = []; const size = this.bounds.getSize(new THREE.Vector3()); const center = this.bounds.getCenter(new THREE.Vector3()).applyMatrix4(this.matrix);
		for (const { userData } of this.group.children) {
			if (userData.structureError) messages.push(userData.structureError);
			else if (userData.structureReady === false) messages.push("Preparando bloques…");
			else if (userData.missingBlocks) messages.push("Faltan recursos de " + userData.missingBlocks + " variantes. Revisa el pack.");
		}
		const half = size.multiplyScalar(0.5).subScalar(0.05).max(new THREE.Vector3(0.001, 0.001, 0.001)); const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.angle);
		let overlap = false;
		this.game.world?.intersectionsWithShape(center, rotation, new RAPIER.Cuboid(half.x, half.y, half.z), (collider: any) => { if (collider !== this.groundCollider && collider.handle !== this.groundCollider?.handle) { overlap = true; return false; } return true; }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, (this.game.character?.rigidBody ?? this.game.character?.body));
		if (this.overVoid) messages.push("Aquí no hay suelo: va a quedar en el aire");
		if (overlap) messages.push("Se encima con otras piezas");
		const existing = (this.game.editableMapObjects ?? []).map((o: any) => ({ type: o.userData?.type ?? o.userData?.mapObjectType, logicProperties: o.userData?.logicProperties }));
		const all = existing.concat(this.options.payload.objectsData); const actors = all.filter((o: any) => o.type === "viper_actor").length; const places = all.reduce((n: number, o: any) => n + (o.logicProperties?.places?.length ?? 0), 0);
		if (actors > ACTOR_LIMITS.actorsPerMap) messages.push("Supera el límite de personajes"); if (places > ACTOR_LIMITS.placesPerMap || all.some((o: any) => (o.logicProperties?.places?.length ?? 0) > ACTOR_LIMITS.placesPerObject)) messages.push("Supera el límite de lugares");
		this.warning.textContent = messages.join(" · ");
	}
	handleKey(event: KeyboardEvent): boolean {
		if (!this.active || event.ctrlKey || event.metaKey || event.altKey) return false;
		const key = event.key.toLowerCase(); if (key === "escape") return false;
		if (!["r", "g", "pageup", "pagedown", "enter"].includes(key)) return false;
		if (key === "enter" && this.bar.contains(event.target as Node)) return false; // it presses the focused button
		if (!event.repeat && !this.confirming) { if (key === "r") this.turn(event.shiftKey ? -Math.PI / 2 : Math.PI / 2); else if (key === "g") this.toggleSnap(); else if (key === "pageup") this.raise(0.25); else if (key === "pagedown") this.raise(-0.25); else this.confirm(); }
		return true;
	}
	private confirm() {
		if (!this.active || this.confirming) return;
		if (this.group.children.some(child => child.userData.structureReady === false)) {
			this.checkWarnings();
			return;
		}
		this.confirming = true; this.warning.textContent = "Colocando…";
		requestAnimationFrame(() => requestAnimationFrame(() => { if (!this.active || !this.confirming) return; if (this.invalidContext()) { this.cancel(); return; } try { this.options.onConfirm(placePayload(this.options.payload, this.matrix)); this.finish(false); } catch (err) { console.error("[PrefabPlacement]", err); this.toast("No se pudo colocar el prefab."); this.finish(true); } }));
	}
	cancel() { if (this.active) this.finish(true); }
	private finish(cancelled: boolean) {
		this.active = false; this.confirming = false; cancelAnimationFrame(this.frame); this.abort?.abort(); this.bar.remove(); this.scene.remove(this.group);
		for(const child of [...this.group.children]) if(child instanceof THREE.Group) child.removeFromParent();
		this.group.traverse((o: any) => { o.geometry?.dispose(); if (Array.isArray(o.material)) o.material.forEach((m: any) => m.dispose()); else o.material?.dispose(); });
		this.game.interaction?.end("prefab-place"); if (cancelled) this.options.onCancel();
	}
}
