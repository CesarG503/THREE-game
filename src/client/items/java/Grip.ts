import * as THREE from 'three';

// Palm and working end in 16 × 16 texture space, measured from the upper left.
// These are guides, not assumptions about the resolution or transparent margins.
type Guide = [number, number, number, number];
const handles: Record<string, Guide> = {
  sword: [2.5, 12.5, 14.5, 1.5],
  pickaxe: [3.5, 12, 11, 5],
  axe: [4, 12.5, 11, 5],
  shovel: [3.5, 12.5, 12, 4],
  hoe: [3.5, 12.5, 11, 4],
  mace: [3.5, 12, 11, 4],
  trident: [3, 12.5, 12, 3],
  fishing_rod: [3.5, 12.5, 14, 1.5],
  fishing_rod_cast: [3.5, 12.5, 14, 1.5],
  brush: [3.5, 12.5, 12, 4],
  shears: [5, 11, 12, 4],
  spyglass: [4.5, 11.5, 12, 4],
  bow: [4.5, 6.5, 10, 1],
  stick: [3.5, 12.5, 12, 4],
  blaze_rod: [3.5, 12.5, 12, 4],
  breeze_rod: [3.5, 12.5, 12, 4],
  arrow: [4.5, 11.5, 13, 3],
  spectral_arrow: [4.5, 11.5, 13, 3],
  bone: [4, 12, 12, 4],
  feather: [4, 12, 12, 4],
  carrot_on_a_stick: [3, 12, 14, 1],
  warped_fungus_on_a_stick: [3, 12, 14, 1],
};
export function guide(id: string): Guide | undefined {
  if (id.endsWith('_spear_in_hand')) return [10.5, 10.5, 1, 1];
  if (id.startsWith('bow_pulling_')) return handles.bow;
  const type = /_(pickaxe|axe|shovel|hoe|sword)$/.exec(id)?.[1];
  return handles[type ?? id];
}

export function gripFor(id: string, data: Uint8ClampedArray, w: number, h: number) {
  const profile = guide(id);
  const [u, v, tx, ty] = profile ?? [8, 11.6, 8, 2];
  let best = Infinity,
    x = w / 2,
    y = h / 2;
  // Snap to an opaque texel even for hollow items and resource-pack overrides.
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (data[4 * (j * w + i) + 3]! < 32) continue;
      const cost = ((i + 0.5) / w - u / 16) ** 2 + ((j + 0.5) / h - v / 16) ** 2;
      if (cost < best) {
        best = cost;
        x = i + 0.5;
        y = j + 0.5;
      }
    }
  const edge = Math.max(w, h);
  return {
    pivot: new THREE.Vector3((x - w * 0.5) / edge, (h * 0.5 - y) / edge, 0),
    angle: Math.atan2((v - ty) * h, (tx - u) * w),
  };
}

// Local +X always points along the working axis. The palm remains at the
// parent's origin through rotation, recoil, handedness and changes of camera.
export function anchor(mesh: THREE.Mesh, grip: ReturnType<typeof gripFor>) {
  mesh.rotation.z = -grip.angle;
  mesh.position.copy(grip.pivot).negate().applyQuaternion(mesh.quaternion);
}

// Reserve a narrow depth range at the near plane for the entire view model.
// Both skin layers and the item depth-test each other, so the palm can wrap
// around the shaft without a wall cutting through the forearm.
export function inFront(material: THREE.MeshBasicMaterial) {
  material.depthTest = true;
  material.depthWrite = true;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `
     #include <project_vertex>
     gl_Position.z = mix(-gl_Position.w, gl_Position.z, 0.012);
   `,
    );
  };
}
