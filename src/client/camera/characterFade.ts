import type * as THREE from "three";

/**
 * Draws a character see-through for one frame and returns the way back. Their shadow stays: only what the camera sees
 * fades. The materials of a character belong to it alone, so nobody else fades with them.
 */
export function fadeCharacter(group: THREE.Object3D | null | undefined, opacity: number): () => void {
	if (!group || opacity >= 0.995) return () => {};
	const saved = new Map<THREE.Material, [boolean, number, number, boolean, boolean]>();
	group.traverse((child) => {
		const own = (child as THREE.Mesh).material;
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
	return () => {
		for (const [material, [transparent, own, alphaTest, colorWrite, depthWrite]] of saved) Object.assign(material, { transparent, opacity: own, alphaTest, colorWrite, depthWrite });
	};
}
