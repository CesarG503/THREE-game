import * as THREE from "three";

/** The next opacity of a character the camera is close to: hidden under `hide`, solid past `show`, never left halfway. */
export function fadeStep(current: number, distance: number, hide: number, show: number, dt: number): number {
	const goal = distance < hide ? 0 : distance > show ? 1 : current < 0.5 ? 0 : 1;
	return current + Math.max(-dt / 0.16, Math.min(dt / 0.16, goal - current));
}

/** Depth-only twins, drawn first so that a see-through body shows its nearest surface and not its insides. */
const twins = new WeakMap<THREE.Mesh, { twin: THREE.Mesh; source: THREE.Material | THREE.Material[] }>();
function depthTwin(mesh: THREE.Mesh): THREE.Mesh {
	const known = twins.get(mesh);
	if (known && known.source === mesh.material && known.twin.geometry === mesh.geometry) return known.twin;
	for (const old of known ? [known.twin.material].flat() : []) old.dispose();
	const twin = mesh.clone(false) as THREE.Mesh, depthOnly = (material: THREE.Material) => {
		const copy = material.clone();
		return Object.assign(copy, { transparent: true, colorWrite: false, depthWrite: true });
	};
	twin.material = Array.isArray(mesh.material) ? mesh.material.map(depthOnly) : depthOnly(mesh.material);
	twin.position.set(0, 0, 0); twin.quaternion.identity(); twin.scale.set(1, 1, 1);
	twin.castShadow = twin.receiveShadow = false;
	twin.raycast = () => {};
	twins.set(mesh, { twin, source: mesh.material });
	return twin;
}

/**
 * Draws a character see-through for one frame and returns the way back. Their shadow stays: only what the camera sees
 * fades. The materials of a character belong to it alone, so nobody else fades with them.
 */
export function fadeCharacter(group: THREE.Object3D | null | undefined, opacity: number): () => void {
	if (!group || opacity >= 0.995) return () => {};
	const saved = new Map<THREE.Material, [boolean, number, number, boolean, boolean]>();
	const solid: THREE.Mesh[] = [];
	group.traverse((child) => {
		const own = (child as THREE.Mesh).material;
		if (opacity > 0.02 && (child as THREE.Mesh).isMesh && child.visible && [own].flat().every((material) => material.depthWrite && material.colorWrite)) solid.push(child as THREE.Mesh);
		for (const material of Array.isArray(own) ? own : own ? [own] : []) {
			if (saved.has(material)) continue;
			saved.set(material, [material.transparent, material.opacity, material.alphaTest, material.colorWrite, material.depthWrite]);
			if (opacity <= 0.02) { material.colorWrite = false; material.depthWrite = false; continue; }
			material.transparent = true;
			material.opacity *= opacity;
			// The cut-out of a skin compares the final alpha: it has to fade along or the character would vanish halfway.
			if (material.alphaTest > 0) material.alphaTest = Math.max(0.001, material.alphaTest * opacity);
		}
	});
	const orders = solid.map((mesh) => mesh.renderOrder);
	for (const mesh of solid) { const twin = depthTwin(mesh); twin.renderOrder = 9000; mesh.renderOrder = 9001; mesh.add(twin); }
	return () => {
		solid.forEach((mesh, i) => { mesh.remove(twins.get(mesh)!.twin); mesh.renderOrder = orders[i]; });
		for (const [material, [transparent, own, alphaTest, colorWrite, depthWrite]] of saved) Object.assign(material, { transparent, opacity: own, alphaTest, colorWrite, depthWrite });
	};
}
