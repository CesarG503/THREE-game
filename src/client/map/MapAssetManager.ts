import { animatedTexturePlaceholder } from "../fx/AnimatedTextureRuntime";
import { readAnimatedTexture } from "../fx/AnimatedTextureSettings";
import { loadWorldMotionTexture, readWorldMotionTexture, stopWorldMotionAnimations } from "../fx/WorldMotionTexture";
import * as THREE from "three";

export class MapAssetManager {
  private static textureLoader = new THREE.TextureLoader();
  private static textureCache = new Map<string, THREE.Texture>();
  private static loadingPromises = new Map<string, Promise<THREE.Texture>>();
  private static generation = 0;

  private static references = new Map<string, number>();

  static acquire(url: string) {
    const texture = this.loadTexture(url);
    this.references.set(url, (this.references.get(url) ?? 0) + 1);
    let released = false;
    return { texture, release: () => {
      if (released) return;
      released = true;
      const refs = this.references.get(url)! - 1;
      if (refs) { this.references.set(url, refs); return; }
      this.references.delete(url);
      texture.then(source => {
        if (this.references.has(url) || this.textureCache.get(url) !== source) return;
        this.textureCache.delete(url);
        source.dispose();
      }, () => {});
    } };
  }

  /**
   * Loads a texture from the given URL, reusing cached instances.
   */
  public static loadTexture(url: string): Promise<THREE.Texture> {
    if (!url) {
      return Promise.reject(new Error("URL is empty"));
    }

    if (readAnimatedTexture(url)) return Promise.resolve(animatedTexturePlaceholder(url));

    const cached = this.textureCache.get(url);
    if (cached) {
      return Promise.resolve(cached);
    }

    const pending = this.loadingPromises.get(url);
    if (pending) {
      return pending;
    }

    if (readWorldMotionTexture(url)) {
      const generation = this.generation;
      const motion = loadWorldMotionTexture(url).then((texture) => {
        // The map changed while the screen was rendering: do not keep it in the new map's cache.
        if (generation !== this.generation) return texture;
        this.textureCache.set(url, texture);
        this.loadingPromises.delete(url);
        return texture;
      }, (error) => { this.loadingPromises.delete(url); throw error; });
      this.loadingPromises.set(url, motion);
      return motion;
    }

    const promise = new Promise<THREE.Texture>((resolve, reject) => {
      this.textureLoader.load(
        url,
        (texture) => {
          texture.wrapS = THREE.RepeatWrapping;
          texture.wrapT = THREE.RepeatWrapping;
          texture.colorSpace = THREE.SRGBColorSpace;
          this.textureCache.set(url, texture);
          this.loadingPromises.delete(url);
          resolve(texture);
        },
        undefined,
        (err) => {
          this.loadingPromises.delete(url);
          reject(err);
        }
      );
    });

    this.loadingPromises.set(url, promise);
    return promise;
  }

  /**
   * Clears cached textures and disposes them to free GPU memory.
   */
  public static clearCache() {
    this.textureCache.forEach((texture, url) => {
      if (this.references.has(url)) return;
      this.textureCache.delete(url);
      texture.dispose();
    });
    this.textureCache.clear();
    this.loadingPromises.clear();
    this.generation++;
    stopWorldMotionAnimations();
  }
}
