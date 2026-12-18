// @ts-nocheck
import * as THREE from "three";
import { LayerManager } from "../vendor/shaderbrew/src/layer-manager.js";
import { Compositor } from "../vendor/shaderbrew/src/compositor.js";
import { PBRGenerator } from "../vendor/shaderbrew/src/pbr-generator.js";
import { GradientPass } from "../vendor/shaderbrew/src/gradient-pass.js";
import { readAnimatedTexture, galleryTextures } from "./AnimatedTextureSettings";
import { installGalleryMaterial } from "./ProceduralGallery";

export function animatedTexturePlaceholder(path: string) {
  const texture = new THREE.Texture();
  texture.userData.animatedPath = path;
  return texture;
}

export function clearAnimatedPBR(material) {
  if (!material.userData.animatedPBR) return;
  for (const key of ["normalMap","roughnessMap","aoMap","metalnessMap"]) material[key] = null;
  material.metalness = material.userData.previousMetalness ?? 0;
  delete material.userData.animatedPBR;
  material.needsUpdate = true;
}
export function prepareAnimatedMaterial(material, path) {
  clearAnimatedPBR(material);
  material.userData.previousMetalness = material.metalness;
  if (galleryTextures.includes(readAnimatedTexture(path)?.effect)) {
    installGalleryMaterial(material, path);
    material.map = null;
  } else {
    installGalleryMaterial(material, null);
    material.map = animatedTexturePlaceholder(path);
  }
  material.needsUpdate = true;
}

export class AnimatedTextureRuntime {
  private entries = new Map();
  private grunge = new THREE.TextureLoader().load("/shaderbrew/images/grunge.png");
  constructor(private renderer: THREE.WebGLRenderer) {}

  update(scene: THREE.Scene) {
    const needed = new Map<string, THREE.Material[]>();
    scene.traverseVisible((obj: any) => {
      if (obj.userData?.isRoadSector) return;
      for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
        const path = mat?.map?.userData?.animatedPath;
        if (path) { if (!needed.has(path)) needed.set(path, []); needed.get(path).push(mat); }
      }
    });
    const renderer = this.renderer;
    const target = renderer.getRenderTarget();
    const viewport = renderer.getViewport(new THREE.Vector4());
    const scissor = renderer.getScissor(new THREE.Vector4());
    const scissorTest = renderer.getScissorTest();
    const autoClear = renderer.autoClear;
    const clearColor = renderer.getClearColor(new THREE.Color());
    const clearAlpha = renderer.getClearAlpha();
    try {
      renderer.autoClear = true;
      renderer.setScissorTest(false);
      for (const [path, materials] of needed) {
        let entry = this.entries.get(path);
        if (!entry) {
          const recipe = readAnimatedTexture(path);
          if (!recipe) continue;
          const size = 256;
          const manager = new LayerManager(renderer);
          if (recipe.project?.layers?.length) manager.fromJSON(recipe.project.layers, size, size);
          else manager.addLayer(size, size, recipe.effect);
          const compositor = new Compositor(renderer, size, size);
          const pbr = new PBRGenerator(renderer, size, size);
          pbr.enabled = !!recipe.project?.pbr?.enabled;
          Object.assign(pbr.params, recipe.project?.pbr?.params);
          const gradient = new GradientPass(renderer, size, size);
          const canvas = document.createElement("canvas");
          canvas.width = 256; canvas.height = 1;
          const ctx = canvas.getContext("2d");
          const ramp = ctx.createLinearGradient(0, 0, 256, 0);
          for (const stop of recipe.project?.gradient?.stops || [{position:0,color:"#000000"},{position:1,color:"#ffffff"}]) {
            ramp.addColorStop(stop.position, stop.color);
          }
          ctx.fillStyle = ramp; ctx.fillRect(0, 0, 256, 1);
          entry = { recipe, manager, compositor, gradient, pbr, ramp: new THREE.CanvasTexture(canvas), start: performance.now() };
          this.entries.set(path, entry);
        }
        const time = (performance.now() - entry.start) / 1000;
        for (const layer of entry.manager.layers) {
          layer.effectController.time = layer.effectController.animate === false ? 0 : time * entry.recipe.speed;
        }
        let texture = entry.compositor.composite(entry.manager.renderAll(new THREE.Vector2(), null, this.grunge));
        if (!texture) continue;
        if (entry.recipe.project?.gradient?.enabled) {
          entry.gradient.apply(texture, entry.ramp, entry.recipe.project.gradient.intensity ?? 1, entry.gradient.renderTarget);
          texture = entry.gradient.renderTarget.texture;
        }
        texture.userData.animatedPath = path;
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.setScalar(entry.recipe.scale);
        texture.center.set(0.5, 0.5);
        texture.rotation = time * entry.recipe.spin;
        texture.updateMatrix();
        entry.pbr.generate(texture);
        for (const material of materials) {
          material.map = texture;
          if (entry.pbr.enabled && material.isMeshStandardMaterial) {
            const maps = entry.pbr.getMapTextures();
            for (const [key, map] of Object.entries({normalMap:maps.normal,roughnessMap:maps.roughness,aoMap:maps.ao,metalnessMap:maps.metallic})) {
              map.repeat.copy(texture.repeat); map.center.copy(texture.center); map.rotation=texture.rotation;
              map.wrapS=map.wrapT=THREE.RepeatWrapping; map.updateMatrix();
              if (!material[key]) material.needsUpdate = true;
              material[key] = map;
            }
            material.userData.animatedPBR = true;
            material.metalness = 1;
          }
        }
      }
      for (const [path, entry] of this.entries) {
        if (!needed.has(path)) { this.release(entry); this.entries.delete(path); }
      }
    } finally {
      renderer.setRenderTarget(target);
      renderer.setViewport(viewport);
      renderer.setScissor(scissor);
      renderer.setScissorTest(scissorTest);
      renderer.setClearColor(clearColor, clearAlpha);
      renderer.autoClear = autoClear;
    }
  }

  private release(entry) {
    for (const layer of entry.manager.layers) {
      layer.pipeline.scene.children[0].geometry.dispose();
      layer.pipeline.scene.children[0].material.dispose();
    }
    entry.manager.disposeAll();
    entry.compositor.dispose();
    entry.compositor.quad.geometry.dispose();
    entry.gradient.dispose();
    entry.gradient.quad.geometry.dispose();
    entry.ramp.dispose();
    entry.pbr.dispose();
    entry.pbr.quad.geometry.dispose();
  }
  dispose() { this.entries.forEach(entry => this.release(entry)); this.entries.clear(); this.grunge.dispose(); }
}
