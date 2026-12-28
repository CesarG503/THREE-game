/**
 * Restores the opacity a creator chose for an object of a saved map.
 *
 * Every object is saved with an opacity, and 1 only means "nobody changed it". Writing that 1 over the materials made
 * the translucent ones opaque after each reload: light halos, trigger volumes, pads, markers. Those keep their own look.
 */
export function applySavedOpacity(object: any, opacity: number) {
	if (!(opacity < 1)) return;
	for (const mesh of object.isGroup ? object.children : [object]) {
		for (const material of [mesh.material].flat()) {
			if (!material) continue;
			material.transparent = true;
			material.opacity = opacity;
			material.needsUpdate = true;
		}
	}
}
