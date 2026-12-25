import * as THREE from "three";
import { MapAssetManager } from "./MapAssetManager";
import { hasMapZones, zoneResource } from "./MapVisualZones";
import { applyMapObjectTexture, type MapTextureSettings } from "../utils/TextureMapping";

/** Each consumer owns its UV transform. The decoded image and pending request
 * are shared until the last active consumer leaves its zone. */
export function zoneTexture(scene: THREE.Scene, target: THREE.Object3D, slot: string, url: string | null,
  apply: (texture: THREE.Texture) => void | (() => void)) {
  if (!hasMapZones(scene)) {
    if (url) MapAssetManager.loadTexture(url).then(apply).catch(error => console.warn("Textura del mapa", error));
    return;
  }
  zoneResource(scene, target, slot, url ? signal => {
    const lease = MapAssetManager.acquire(url);
    signal.addEventListener("abort", lease.release, { once: true });
    lease.texture.then(texture => {
      if (signal.aborted) return;
      const cleanup = apply(texture);
      if (cleanup) signal.addEventListener("abort", cleanup, { once: true });
    }).catch(error => {
      lease.release();
      if (!signal.aborted) console.warn("No se pudo cargar la textura del mapa", error);
    });
  } : undefined);
}

export function mapSurface(scene: THREE.Scene, target: THREE.Object3D, url: string | null,
  dimensions: any, settings: MapTextureSettings) {
  zoneTexture(scene, target, "surface", url, texture =>
    applyMapObjectTexture(target, texture, dimensions, settings));
}

export function mapDecal(scene: THREE.Scene, target: THREE.Object3D, url: string | null, spikes = false) {
  zoneTexture(scene, target, spikes ? "spikes" : "arrow", url, texture => {
    const map = texture.clone();
    const meshes = spikes ? target.children.filter(c => c.userData.isSpike) : [target];
    for (const mesh of meshes) {
      const material = (mesh as THREE.Mesh).material as THREE.MeshBasicMaterial;
      material.map = map;
      material.needsUpdate = true;
    }
    return () => {
      for (const mesh of meshes) {
        const material = (mesh as THREE.Mesh).material as THREE.MeshBasicMaterial;
        if (material.map === map) { material.map = null; material.needsUpdate = true; }
      }
      map.dispose();
    };
  });
}
